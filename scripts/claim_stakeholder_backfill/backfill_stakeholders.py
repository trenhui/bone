#!/usr/bin/env python3
"""把 TPA 的「领款人 / 受益人」回填到本地 t_claim_stakeholder。

背景
----
案件聚合只持久化 `insured_id_hash`（出险人实名锚点），签收导入脚本也只为出险人落了一行
INSURED。于是审核详情页无法回答「钱付给谁」——而领款人/受益人在 TPA 是两张独立子表
（collectPerson / collectBusiness / benefitPerson），Bone 侧从未同步过。

做法
----
1. **抓取（只读）**：登录 TPA 测试站，按本地已有的 TPA 案号逐案拉三张子表，缓存到
   `outputs/tpa-claim-crawl/derived/stakeholders_all.json`（一次抓取，反复回填用）。
2. **回填（写库）**：按 (claim_id, role, person_id_hash) 幂等 upsert：
     · role=PAYEE        ← collectPerson（对公：collectBusiness）
     · role=BENEFICIARY  ← benefitPerson
   出险人（INSURED）只补空姓名/空证件，不覆盖签收链路已写的实名行。

字段口径
--------
· 姓名、证件号写**真实值**（与签收导入、`insured_id_hash` 同一实名口径），掩码只在响应侧做；
· `bank_ref` **不落完整卡号**：只存「开户行 + 尾号」，够核对不够当凭据；
· `person_id_hash` 列名沿用假名化时代的叫法，实际存真实证件号（见 ClaimStakeholder 类注）。

用法
----
    python3 scripts/claim_stakeholder_backfill/backfill_stakeholders.py            # 干跑（读缓存，缺则抓）
    python3 scripts/claim_stakeholder_backfill/backfill_stakeholders.py --apply    # 写库
    python3 scripts/claim_stakeholder_backfill/backfill_stakeholders.py --fetch --apply   # 重新抓取后写库
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

import pymysql

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CACHE = PROJECT_ROOT / "outputs" / "tpa-claim-crawl" / "derived" / "stakeholders_all.json"
ENV = PROJECT_ROOT / ".env"
TPA_BASE = "https://tpa-test.pukangbao.com"
ID_BASE = 760_000_000_000_000_000  # 回填专用 ID 段，避开雪花 ID 与 7500 签收段

PAYEE_MODELS = ["collectPerson", "collectBusiness"]
BENEFIT_MODELS = ["benefitPerson"]


def load_env() -> dict:
    out = {}
    for line in ENV.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def connect(env: dict):
    return pymysql.connect(
        host=env.get("BONE_DB_HOST", "127.0.0.1"),
        port=int(env.get("BONE_DB_PORT", "3306")),
        user=env.get("BONE_DB_USERNAME", "root"),
        password=env["BONE_DB_PASSWORD"],
        database=env.get("BONE_DB_NAME", "bone"),
        charset="utf8mb4",
        autocommit=False,
    )


# ---------------------------------------------------------------- 抓取


class TpaClient:
    def __init__(self) -> None:
        req = urllib.request.Request(
            TPA_BASE + "/admin-api/system/auth/login",
            data=json.dumps({"username": "admin", "password": "123456"}).encode(),
            headers={"Content-Type": "application/json", "tenant-id": "1"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            payload = json.loads(resp.read().decode())
        if not payload.get("success"):
            raise RuntimeError(f"TPA 登录失败: {payload.get('message')}")
        # 业务接口只认 Sa-Token Cookie，Bearer 无效
        self.cookie = "Satoken=" + payload["data"]

    def query_list(self, model: str, claim_no: str) -> list[dict]:
        body = json.dumps(
            {
                "bizIdentityCode": "1:YCBX",
                "tenantId": "1",
                "queryParams": [],
                "modelNames": [model],
                "id": claim_no,
                "pageNo": -1,
                "pageSize": -1,
            },
            ensure_ascii=False,
        ).encode()
        req = urllib.request.Request(
            TPA_BASE + "/data-api/tpa/query/list",
            data=body,
            headers={
                "Cookie": self.cookie,
                "tenant-id": "1",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=40) as resp:
                payload = json.loads(resp.read().decode())
        except urllib.error.HTTPError as exc:
            print(f"  ! {claim_no}/{model} HTTP {exc.code}", file=sys.stderr)
            return []
        if not payload.get("success"):
            return []
        data = payload.get("data") or {}
        rows = data.get("data") if isinstance(data, dict) else None
        return [unwrap(r) for r in (rows or [])]


def unwrap(row) -> dict:
    return (row or {}).get("main") or {}


def pick(*values):
    for v in values:
        if v not in (None, "", {}):
            return v
    return ""


def relation_name(row: dict, field: str) -> str:
    store = (row.get("extraStore") or {}).get(field) or {}
    return pick(store.get("name"), row.get(field + "Cn"))


def account_ref(row: dict) -> str:
    bank = pick(row.get("personBranchCodeCn"), row.get("personBankCodeCn"), row.get("personBankCode"))
    account = str(pick(row.get("personAccountNo"), ""))
    tail = account[-4:] if len(account) >= 4 else ""
    if bank and tail:
        return f"{bank} 尾号{tail}"
    if tail:
        return f"尾号{tail}"
    return ""


def fetch_all(claim_nos: list[str]) -> dict:
    client = TpaClient()
    out: dict[str, dict] = {}
    for i, claim_no in enumerate(claim_nos, 1):
        payees = []
        for model in PAYEE_MODELS:
            for row in client.query_list(model, claim_no):
                payees.append(
                    {
                        "collectType": "person" if model == "collectPerson" else "company",
                        "name": str(pick(row.get("collectName"), "")),
                        "idNo": str(pick(row.get("collectIdentityNo"), "")),
                        "phone": str(pick(row.get("collectPhone"), "")),
                        "relation": str(
                            pick(
                                relation_name(row, "collectRelationToMainInsure"),
                                row.get("collectRelationToMainInsureCn"),
                            )
                        ),
                        "accountRef": account_ref(row),
                    }
                )
        benefits = []
        for model in BENEFIT_MODELS:
            for row in client.query_list(model, claim_no):
                benefits.append(
                    {
                        "name": str(pick(row.get("benefitName"), "")),
                        "idNo": str(pick(row.get("benefitIdentityNo"), "")),
                        "relation": str(
                            pick(
                                relation_name(row, "benefitRelationToOutInsure"),
                                row.get("benefitRelationToOutInsureCn"),
                                relation_name(row, "benefitRelationToMainInsure"),
                                row.get("benefitRelationToMainInsureCn"),
                            )
                        ),
                    }
                )
        out[claim_no] = {"payees": payees, "beneficiaries": benefits}
        print(
            f"  [{i}/{len(claim_nos)}] {claim_no}: 领款人 {len(payees)} / 受益人 {len(benefits)}"
        )
    return out


# ---------------------------------------------------------------- 回填


def plan(conn, snapshot: dict) -> tuple[list[tuple], list[tuple]]:
    """返回 (inserts, updates)。按 (claim_id, role, idNo) 判重，重复则更新内容。"""
    cur = conn.cursor(pymysql.cursors.DictCursor)
    cur.execute(
        "SELECT id, claim_no, tenant_id FROM t_claim_case "
        "WHERE deleted = 0 AND claim_no REGEXP '^[0-9]+$' ORDER BY id"
    )
    cases = cur.fetchall()
    inserts: list[tuple] = []
    updates: list[tuple] = []
    seq = 0
    for case in cases:
        claim_no = case["claim_no"]
        data = snapshot.get(claim_no)
        if not data:
            continue
        cur.execute(
            "SELECT id, role, person_id_hash, name_masked, relation, phone_masked, "
            "collect_type, bank_ref FROM t_claim_stakeholder "
            "WHERE claim_id = %s AND deleted = 0",
            (case["id"],),
        )
        existing = {(r["role"], r["person_id_hash"] or ""): r for r in cur.fetchall()}
        wanted: list[tuple] = []
        for p in data.get("payees") or []:
            wanted.append(
                ("PAYEE", p["name"], p["idNo"], p["relation"], p["phone"], p["collectType"], p["accountRef"])
            )
        for b in data.get("beneficiaries") or []:
            wanted.append(("BENEFICIARY", b["name"], b["idNo"], b["relation"], "", "", ""))
        for role, name, id_no, relation, phone, collect_type, bank_ref in wanted:
            key = (role, id_no)
            hit = existing.get(key)
            if hit:
                if (
                    hit["name_masked"] != name
                    or hit["relation"] != relation
                    or hit["phone_masked"] != phone
                    or hit["collect_type"] != collect_type
                    or hit["bank_ref"] != bank_ref
                ):
                    updates.append(
                        (name, relation, phone, collect_type, bank_ref, hit["id"])
                    )
                continue
            seq += 1
            inserts.append(
                (
                    ID_BASE + seq,
                    case["id"],
                    role,
                    id_no,
                    name,
                    relation,
                    phone,
                    collect_type,
                    bank_ref,
                    case["tenant_id"],
                )
            )
    return inserts, updates


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="真正写库（默认只干跑）")
    ap.add_argument("--fetch", action="store_true", help="忽略缓存，重新抓取 TPA")
    args = ap.parse_args()

    env = load_env()
    conn = connect(env)
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT claim_no FROM t_claim_case WHERE deleted = 0 "
            "AND claim_no REGEXP '^[0-9]+$' ORDER BY id"
        )
        claim_nos = [r[0] for r in cur.fetchall()]

        if args.fetch or not CACHE.exists():
            print(f"抓取 {len(claim_nos)} 个 TPA 案件的领款人/受益人 …")
            snapshot = fetch_all(claim_nos)
            CACHE.parent.mkdir(parents=True, exist_ok=True)
            CACHE.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"缓存写入 {CACHE.relative_to(PROJECT_ROOT)}")
        else:
            snapshot = json.loads(CACHE.read_text(encoding="utf-8"))
            print(f"读缓存 {CACHE.relative_to(PROJECT_ROOT)}（--fetch 可刷新）")

        inserts, updates = plan(conn, snapshot)
        print(f"计划：新增 {len(inserts)} 行、更新 {len(updates)} 行")
        for row in inserts:
            print(f"  + claim={row[1]} {row[2]:<12} {row[4]:<10} {row[8]}")
        if not args.apply:
            print("干跑结束；加 --apply 写库")
            return 0

        with conn.cursor() as cur:
            if inserts:
                cur.executemany(
                    "INSERT INTO t_claim_stakeholder "
                    "(id, claim_id, role, person_id_hash, name_masked, relation, phone_masked, "
                    "collect_type, bank_ref, tenant_id, created_at, updated_at, version, deleted) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW(3),NOW(3),0,0)",
                    inserts,
                )
            if updates:
                cur.executemany(
                    "UPDATE t_claim_stakeholder SET name_masked=%s, relation=%s, phone_masked=%s, "
                    "collect_type=%s, bank_ref=%s, updated_at=NOW(3), version=version+1 WHERE id=%s",
                    updates,
                )
        conn.commit()
        print(f"已提交：新增 {len(inserts)} / 更新 {len(updates)}")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
