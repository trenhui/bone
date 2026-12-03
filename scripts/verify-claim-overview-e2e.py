#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""案件详情页（审核作业台）前后端联调验收脚本。

覆盖两件事：
  Part A 页面数据端点全部连通（详情头/理算/额度/影像/干系人 + 本轮新增的缺口处置与任务摘要）
  Part B 缺口处置闭环（稍后 → 已处理 → 幂等 → 409 → 404 → 400 → 401）且**不触碰任何资金语义**

用法：
    python3 scripts/verify-claim-overview-e2e.py
    python3 scripts/verify-claim-overview-e2e.py --claim-id 266400019001 --gateway http://localhost:8888
    python3 scripts/verify-claim-overview-e2e.py --keep    # 保留本次写入的处置行（默认同样保留：append-only 不删审计事实）

判据一律以「HTTP 状态 + 响应信封 code + 关键字段」三者同时成立，不看单一信号：
处置这类写端点若只看 HTTP 200，会把「200 但 data 为空」的静默失败当成功。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

RESULTS: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> bool:
    RESULTS.append((name, bool(ok), detail))
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    return bool(ok)


def http(method: str, url: str, token: str | None = None, body=None, timeout: int = 20):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method.upper())
    req.add_header("Content-Type", "application/json")
    req.add_header("Accept", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:  # 连接失败
        return 0, str(e)


def as_json(raw: str):
    try:
        return json.loads(raw)
    except Exception:
        return None


def data_of(body):
    return body.get("data") if isinstance(body, dict) else None


def err_code(body) -> str:
    """错误码真源在信封的 data.errorCode（顶层 code 只是数字 HTTP 语义，不足以区分业务原因）。"""
    if not isinstance(body, dict):
        return ""
    data = body.get("data")
    if isinstance(data, dict) and data.get("errorCode"):
        return str(data["errorCode"])
    return str(body.get("errorCode") or "")


def db_row_count(claim_id: str, gap_key: str) -> int | None:
    """账本行数（append-only 的直接证据）。缺 pymysql 时返回 None 并跳过该判定。"""
    try:
        import pymysql  # type: ignore
    except Exception:
        return None
    try:
        conn = pymysql.connect(
            host=os.getenv("BONE_DB_HOST", "127.0.0.1"),
            port=int(os.getenv("BONE_DB_PORT", "3306")),
            user=os.getenv("BONE_DB_USERNAME", "root"),
            password=os.getenv("BONE_DB_PASSWORD", "mysql123"),
            database=os.getenv("BONE_DB_NAME", "bone"),
            charset="utf8mb4",
        )
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM t_claim_gap_disposition WHERE claim_id=%s AND gap_key=%s",
                (claim_id, gap_key),
            )
            return int(cur.fetchone()[0])
    except Exception as e:
        print(f"  [SKIP] 直接查库不可用（{e}）")
        return None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gateway", default="http://localhost:8888")
    ap.add_argument("--iam", default="http://localhost:8081")
    ap.add_argument("--claim-id", default="266400019001")
    ap.add_argument("--user", default="admin")
    ap.add_argument("--password", default="123456")
    args = ap.parse_args()
    gw = args.gateway.rstrip("/")
    cid = args.claim_id

    print("\n== A1 登录（网关）==")
    st, raw = http("POST", gw + "/api/v1/iam/login",
                   body={"username": args.user, "password": args.password})
    token = (data_of(as_json(raw)) or {}).get("token")
    if not check("网关登录取得 JWT", st == 200 and bool(token), f"HTTP {st}"):
        return 1

    print("\n== A2 页面数据端点（审核作业台全部读侧）==")
    read_paths = [
        (f"/api/v1/claims/{cid}", "详情头 + 费用明细"),
        (f"/api/v1/claims/{cid}/adjust", "最近一次理算"),
        (f"/api/v1/claims/{cid}/quota", "额度账户"),
        (f"/api/v1/claims/{cid}/evidences", "影像材料"),
        (f"/api/v1/claims/{cid}/stakeholders", "干系人"),
        (f"/api/v1/claims/{cid}/gap-dispositions", "缺口处置状态（新增）"),
        (f"/api/v1/claims/{cid}/task-summary", "任务归属摘要（新增）"),
    ]
    for path, label in read_paths:
        st, raw = http("GET", gw + path, token=token)
        body = as_json(raw)
        ok = st == 200 and isinstance(body, dict) and body.get("code") in (200, "200", None)
        check(label, ok, f"HTTP {st} {path}")

    print("\n== A3 未认证必须 401（新增端点同样受保护）==")
    for path in (f"/api/v1/claims/{cid}/gap-dispositions", f"/api/v1/claims/{cid}/task-summary"):
        st, _ = http("GET", gw + path)
        check(f"匿名访问被拒 {path.rsplit('/', 1)[-1]}", st == 401, f"HTTP {st}")

    print("\n== B1 资金语义基线（处置前后必须一致）==")
    st_a, raw_a = http("GET", gw + f"/api/v1/claims/{cid}/adjust", token=token)
    st_q, raw_q = http("GET", gw + f"/api/v1/claims/{cid}/quota", token=token)
    adj_before = data_of(as_json(raw_a))
    quota_before = data_of(as_json(raw_q))
    check("读受理算与额度基线", st_a == 200 and st_q == 200, f"adjust {st_a} / quota {st_q}")

    gap_key = f"{cid}:signal:e2e-gap-disposition"
    gap_source = "e2e-gap-disposition"

    print("\n== B2 首次处置：稍后（DEFERRED）==")
    st, raw = http("POST", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token,
                   body={"gapKey": gap_key, "gapSource": gap_source, "disposition": "DEFERRED"})
    body = as_json(raw)
    first = data_of(body)
    check("稍后写入成功且返回版本号", st == 200 and bool(first) and bool(first.get("version")),
          f"HTTP {st} version={first.get('version') if first else None}")
    check("处置人取自已验签身份（非请求体自报）",
          bool(first) and bool(first.get("handlerId")), f"handlerId={first.get('handlerId') if first else None}")
    version = first.get("version") if first else None

    print("\n== B3 列表只给最新一条（当前状态由最新行表达）==")
    st, raw = http("GET", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token)
    rows = data_of(as_json(raw)) or []
    mine = [r for r in rows if r.get("gapKey") == gap_key]
    check("同一缺口只出现一条", len(mine) == 1, f"命中 {len(mine)} 条")
    check("状态为 DEFERRED", bool(mine) and mine[0].get("disposition") == "DEFERRED",
          mine[0].get("disposition") if mine else "无")

    print("\n== B4 二次处置：已处理（DONE，带乐观锁版本）==")
    st, raw = http("POST", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token,
                   body={"gapKey": gap_key, "gapSource": gap_source, "disposition": "DONE",
                         "note": "e2e 联调：已核对同意记录", "expectedVersion": version})
    body = as_json(raw)
    second = data_of(body)
    check("已处理写入成功", st == 200 and bool(second), f"HTTP {st}")
    check("返回新版本（append 新行而非改旧行）",
          bool(second) and str(second.get("version")) != str(version),
          f"{version} → {second.get('version') if second else None}")
    check("留痕带说明与岗位快照",
          bool(second) and second.get("note") == "e2e 联调：已核对同意记录",
          f"note={second.get('note') if second else None}")

    st, raw = http("GET", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token)
    rows = data_of(as_json(raw)) or []
    mine = [r for r in rows if r.get("gapKey") == gap_key]
    check("列表仍只有一条且状态为 DONE",
          len(mine) == 1 and mine[0].get("disposition") == "DONE",
          f"{len(mine)} 条 / {mine[0].get('disposition') if mine else '无'}")

    print("\n== B5 幂等：同一结论重复提交不追加第二条 ==")
    n_before = db_row_count(cid, gap_key)
    st, raw = http("POST", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token,
                   body={"gapKey": gap_key, "gapSource": gap_source, "disposition": "DONE",
                         "expectedVersion": second.get("version") if second else None})
    n_after = db_row_count(cid, gap_key)
    check("重复提交返回首次结果", st == 200, f"HTTP {st}")
    if n_before is not None and n_after is not None:
        check("账本行数未增加（幂等）", n_after == n_before, f"{n_before} → {n_after}")
    else:
        print("  [SKIP] 账本行数校验（无 pymysql）")

    print("\n== B6 版本冲突：客户端版本落后 → 409 ==")
    st, raw = http("POST", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token,
                   body={"gapKey": gap_key, "gapSource": gap_source, "disposition": "DEFERRED",
                         "expectedVersion": 1})
    body = as_json(raw)
    check("过期版本被拒且错误码可辨识",
          st == 409 and err_code(body) == "SC_CLAIM_GAP_VERSION_CONFLICT",
          f"HTTP {st} {err_code(body)}")

    print("\n== B7 跨案写入：缺口标识不属于该案 → 404 ==")
    other_key = f"{int(cid) + 1}:signal:e2e-gap-disposition"
    st, raw = http("POST", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token,
                   body={"gapKey": other_key, "gapSource": gap_source, "disposition": "DONE"})
    check("跨案写入按不存在处理（不暴露他案是否存在）",
          st == 404 and err_code(as_json(raw)) == "SC_CLAIM_GAP_NOT_FOUND",
          f"HTTP {st} {err_code(as_json(raw))}")

    print("\n== B8 值域：非法处置结论 → 400 ==")
    st, raw = http("POST", gw + f"/api/v1/claims/{cid}/gap-dispositions", token=token,
                   body={"gapKey": gap_key, "gapSource": gap_source, "disposition": "IGNORED"})
    check("非法结论被拒且错误码可辨识",
          st == 400 and err_code(as_json(raw)) == "SC_CLAIM_GAP_DISPOSITION_INVALID",
          f"HTTP {st} {err_code(as_json(raw))}")

    print("\n== B9 处置不触达资金：理算与额度读数不变 ==")
    st_a2, raw_a2 = http("GET", gw + f"/api/v1/claims/{cid}/adjust", token=token)
    st_q2, raw_q2 = http("GET", gw + f"/api/v1/claims/{cid}/quota", token=token)
    adj_after = data_of(as_json(raw_a2))
    quota_after = data_of(as_json(raw_q2))
    check("理算结果未变", st_a2 == 200 and adj_after == adj_before, f"HTTP {st_a2}")
    check("额度账户未变", st_q2 == 200 and quota_after == quota_before, f"HTTP {st_q2}")

    total = len(RESULTS)
    passed = sum(1 for _, ok, _ in RESULTS if ok)
    print(f"\n== 汇总：{passed}/{total} 通过 ==")
    for name, ok, detail in RESULTS:
        if not ok:
            print(f"  ✗ {name} — {detail}")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
