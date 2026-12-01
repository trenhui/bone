#!/usr/bin/env python3
"""清理「已补录真实费用」案件中的签收导入占位费用行（SIGN-IMPORT）。

背景
----
签收管线为尚无明细的案件创建 `SIGN-IMPORT` 占位行来承载签收回执金额，供任务分配与
理算使用。真实费用导入后该行变成冗余：审核页会显示「费用明细 2 行」，而实际只有 1 项
医疗收费。前端已按事实分层隐藏它；本脚本负责把库里的冗余行软删除，让多个页面与导出
口径一致。

安全边界
--------
1. 默认 dry-run，必须显式 `--apply` 才写库；
2. 只处理**同时满足**：占位行 deleted=0、金额与核定均为 0、同案已有真实费用行；
3. 只有占位行（尚未补录真实费用）的案件一律跳过——占位行仍承载回执金额，删掉会破坏
   任务分配与零赔付理算链路；
4. 只做 `deleted=1`（软删除），不物理删除、不改金额字段；重复执行恒等；
5. 写库后通过正规 API 复核费用行数、金额合计与理算结果不变。

用法：
    python3 cleanup_sign_import_placeholders.py                 # 全量 dry-run
    python3 cleanup_sign_import_placeholders.py --case 266400019001 --apply
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime
from typing import Any

import pymysql

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from repair_case_detail_266400019001 import env_db  # noqa: E402

BASE_URL = "http://localhost:8888"
PLACEHOLDER_CODE = "SIGN-IMPORT"
CHECKS: list[tuple[str, bool, Any]] = []


def check(name: str, ok: bool, detail: Any = None) -> None:
    CHECKS.append((name, bool(ok), detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}" + (f" :: {detail}" if detail is not None else ""), flush=True)


def call(path: str, token: str | None = None, method: str = "GET", body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE_URL + path,
        data=data,
        method=method,
        headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + token} if token else {})},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def login() -> str:
    return call("/api/v1/iam/login", method="POST", body={"username": "admin", "password": "123456"})["data"]["token"]


def connect() -> pymysql.connections.Connection:
    c = env_db()
    return pymysql.connect(
        host=c["BONE_DB_HOST"], port=int(c["BONE_DB_PORT"]), user=c["BONE_DB_USERNAME"],
        password=c["BONE_DB_PASSWORD"], database=c["BONE_DB_NAME"], charset="utf8mb4",
    )


def candidate_rows(conn: pymysql.connections.Connection, cases: list[str]) -> list[dict]:
    sql = """
        SELECT p.id, p.claim_id, p.item_name, p.amount, p.valid_amount
        FROM t_claim_item p
        WHERE p.item_code=%s AND p.deleted=0 AND p.amount=0 AND p.valid_amount=0
          AND EXISTS (
            SELECT 1 FROM t_claim_item r
            WHERE r.claim_id=p.claim_id AND r.deleted=0 AND r.item_code<>%s
          )
    """
    params: list[Any] = [PLACEHOLDER_CODE, PLACEHOLDER_CODE]
    if cases:
        sql += " AND p.claim_id IN (" + ",".join(["%s"] * len(cases)) + ")"
        params.extend(int(c) for c in cases)
    sql += " ORDER BY p.claim_id"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, row)) for row in cur.fetchall()]


def skip_reasons(conn: pymysql.connections.Connection, cases: list[str]) -> list[dict]:
    """列出被保护、不处理的占位行（只有占位行/金额非零），便于审计说明。"""
    sql = """
        SELECT p.claim_id, p.amount, p.valid_amount,
               CASE WHEN EXISTS (
                 SELECT 1 FROM t_claim_item r
                 WHERE r.claim_id=p.claim_id AND r.deleted=0 AND r.item_code<>%s
               ) THEN 'REAL_ITEM_EXISTS' ELSE 'PLACEHOLDER_ONLY' END AS kind
        FROM t_claim_item p
        WHERE p.item_code=%s AND p.deleted=0 AND (p.amount<>0 OR p.valid_amount<>0)
    """
    params: list[Any] = [PLACEHOLDER_CODE, PLACEHOLDER_CODE]
    if cases:
        sql += " AND p.claim_id IN (" + ",".join(["%s"] * len(cases)) + ")"
        params.extend(int(c) for c in cases)
    with conn.cursor() as cur:
        cur.execute(sql, params)
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, row)) for row in cur.fetchall()]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="真正软删除；默认只打印")
    ap.add_argument("--case", action="append", default=[], help="限定 claimId，可重复")
    args = ap.parse_args()

    conn = connect()
    try:
        candidates = candidate_rows(conn, args.case)
        protected = skip_reasons(conn, args.case)
        print(f"候选占位行 {len(candidates)} 条；保护跳过（金额非零）{len(protected)} 条", flush=True)

        before: dict[str, dict] = {}
        token = login()
        for row in candidates:
            claim_id = str(row["claim_id"])
            detail = call(f"/api/v1/claims/{claim_id}", token)["data"]
            real_items = [r for r in detail if r.get("itemId") and r.get("itemCode") != PLACEHOLDER_CODE]
            before[claim_id] = {
                "items": [r["itemId"] for r in real_items],
                "amount": round(sum(float(r.get("itemAmount") or 0) for r in real_items), 2),
                "adjust": (call(f"/api/v1/claims/{claim_id}/adjust", token).get("data") or {}).get("totalAmount"),
            }

        if not args.apply:
            for row in candidates:
                print(f"DRY-RUN would soft-delete id={row['id']} claim={row['claim_id']} name={row['item_name']}", flush=True)
            check("dry-run 未写库", True, f"{len(candidates)} 条待处理")
            return 0 if all(ok for _, ok, _ in CHECKS) else 1

        now = datetime.now()
        with conn.cursor() as cur:
            for row in candidates:
                affected = cur.execute(
                    "UPDATE t_claim_item SET deleted=1, updated_at=%s WHERE id=%s AND deleted=0",
                    (now, row["id"]),
                )
                check(f"软删除占位行 id={row['id']} claim={row['claim_id']}", affected == 1, affected)
        conn.commit()

        for claim_id, expected in before.items():
            detail = call(f"/api/v1/claims/{claim_id}", token)["data"]
            items = [r for r in detail if r.get("itemId")]
            amount = round(sum(float(r.get("itemAmount") or 0) for r in items), 2)
            check(
                f"claim={claim_id} 费用行只剩真实明细",
                [r["itemId"] for r in items] == expected["items"],
                {"before": expected["items"], "after": [r["itemId"] for r in items]},
            )
            check(f"claim={claim_id} 费用合计不变", abs(amount - expected["amount"]) <= 0.01,
                  {"before": expected["amount"], "after": amount})
            adjust = (call(f"/api/v1/claims/{claim_id}/adjust", token).get("data") or {}).get("totalAmount")
            check(f"claim={claim_id} 理算金额不变", adjust == expected["adjust"],
                  {"before": expected["adjust"], "after": adjust})

        remain = candidate_rows(conn, args.case)
        check("重跑候选为空（幂等）", len(remain) == 0, len(remain))
        return 0 if all(ok for _, ok, _ in CHECKS) else 1
    except Exception as exc:  # noqa: BLE001 - 脚本需把异常转成非零退出码
        print(f"ERROR {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
        conn.rollback()
        return 1
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
