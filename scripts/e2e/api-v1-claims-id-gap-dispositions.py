#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GET/POST /api/v1/claims/{id}/gap-dispositions 覆盖

案件详情页「缺口已处理 / 稍后」的服务端留痕闭环：
  · GET  读每个缺口的最新处置（无处置的缺口不出现，前端按 OPEN 处理）
  · POST 追加一条处置事实（append-only：新行不改旧行）

判据（三条同时成立才算过，只看 HTTP 200 会把「200 但 data 为空」当成功）：
  1. 读：状态机 DEFERRED → DONE 能被下一次 GET 看到，且同缺口只返回一条；
  2. 写：跨案 gapKey 按 404 处理（不暴露他案存在性）、过期版本 409、值域越界 400、匿名 401/403；
  3. 边界：处置只写作业状态——前后两次读理算与额度必须完全一致。

用法：
  python3 scripts/e2e/api-v1-claims-id-gap-dispositions.py
  BONE_E2E_JUNIT_DIR=/tmp/e2e-junit python3 scripts/e2e/api-v1-claims-id-gap-dispositions.py
"""
import json

from e2e_lib import config, http
from e2e_lib import fixtures as fx
from e2e_lib.report import check, finish, note, section

SUFFIX = config.run_suffix()
DS = fx.dataset(SUFFIX)


def pick_claim_id():
    """第二证据源：直接查库挑一个真实案件，避免用假 ID 让断言在 404 上也「通过」。"""
    import pymysql

    conn = pymysql.connect(
        host=config.MYSQL_HOST,
        port=int(config.MYSQL_PORT),
        user=config.MYSQL_USER,
        password=config.MYSQL_PWD,
        database=config.MYSQL_DB,
        autocommit=True,
    )
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM t_claim_case WHERE deleted = 0 ORDER BY id DESC LIMIT 1")
            row = cur.fetchone()
            return row[0] if row else None
    finally:
        conn.close()


def ledger_rows(claim_id, gap_key):
    """该缺口在留痕表里的行数：append-only 与幂等的直接证据。"""
    import pymysql

    conn = pymysql.connect(
        host=config.MYSQL_HOST,
        port=int(config.MYSQL_PORT),
        user=config.MYSQL_USER,
        password=config.MYSQL_PWD,
        database=config.MYSQL_DB,
        autocommit=True,
    )
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM t_claim_gap_disposition WHERE claim_id = %s AND gap_key = %s",
                (claim_id, gap_key),
            )
            return int(cur.fetchone()[0])
    finally:
        conn.close()


def err_code(body):
    """错误码真源在信封的 data.errorCode（顶层 code 只是数字 HTTP 语义）。"""
    data = body.get("data") if isinstance(body, dict) else None
    if isinstance(data, dict) and data.get("errorCode"):
        return data["errorCode"]
    return (body or {}).get("errorCode") if isinstance(body, dict) else None


def main():
    section("GET /api/v1/claims/{id}/gap-dispositions 覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}  SUFFIX={SUFFIX}")

    claim_id = pick_claim_id()
    check("库内存在可作业的赔案", claim_id is not None, f"claimId={claim_id}")
    if claim_id is None:
        return 0

    http.login()
    list_path = f"/claims/{claim_id}/gap-dispositions"

    st, body = http.call("GET", list_path)
    data = body.get("data") if isinstance(body, dict) else None
    check("处置状态列表 200 且 data 为数组", st == 200 and isinstance(data, list),
          f"status={st} body={str(body)[:160]}")

    # 资金基线：处置前后必须一致（处置不是资金指令）
    st_a, adj_before = http.call("GET", f"/claims/{claim_id}/adjust")
    st_q, quota_before = http.call("GET", f"/claims/{claim_id}/quota")
    check("读受理算与额度基线", st_a == 200 and st_q == 200, f"adjust={st_a} quota={st_q}")

    gap_key = f"{claim_id}:signal:e2e-{SUFFIX}-gap"
    gap_source = "e2e-gap-disposition"

    st, body = http.call("POST", list_path, body={
        "gapKey": gap_key, "gapSource": gap_source, "disposition": "DEFERRED"})
    first = body.get("data") if isinstance(body, dict) else None
    check("稍后（DEFERRED）写入成功并返回版本号",
          st == 200 and isinstance(first, dict) and bool(first.get("version")),
          f"status={st} body={str(body)[:200]}")
    check("处置人取自已验签身份（非请求体自报）",
          bool(first and first.get("handlerId")), f"handlerId={(first or {}).get('handlerId')}")
    version = (first or {}).get("version")

    st, body = http.call("GET", list_path)
    rows = [r for r in (body.get("data") or []) if r.get("gapKey") == gap_key]
    check("同一缺口只返回一条（当前状态由最新行表达）", len(rows) == 1, f"命中 {len(rows)} 条")
    check("读到 DEFERRED", bool(rows) and rows[0].get("disposition") == "DEFERRED",
          f"{(rows[0] if rows else {}).get('disposition')}")

    st, body = http.call("POST", list_path, body={
        "gapKey": gap_key, "gapSource": gap_source, "disposition": "DONE",
        "note": "e2e：已核对同意记录", "expectedVersion": version})
    second = body.get("data") if isinstance(body, dict) else None
    check("已处理（DONE）写入成功", st == 200 and isinstance(second, dict),
          f"status={st} body={str(body)[:200]}")
    check("版本号前进（append 新行而非改旧行）",
          bool(second) and str(second.get("version")) != str(version),
          f"{version} → {(second or {}).get('version')}")
    check("留痕带说明", (second or {}).get("note") == "e2e：已核对同意记录",
          f"note={(second or {}).get('note')}")

    st, body = http.call("GET", list_path)
    rows = [r for r in (body.get("data") or []) if r.get("gapKey") == gap_key]
    check("回读仍只有一条且为 DONE",
          len(rows) == 1 and rows[0].get("disposition") == "DONE",
          f"{len(rows)} 条 / {(rows[0] if rows else {}).get('disposition')}")

    before = ledger_rows(claim_id, gap_key)
    st, body = http.call("POST", list_path, body={
        "gapKey": gap_key, "gapSource": gap_source, "disposition": "DONE",
        "expectedVersion": (second or {}).get("version")})
    after = ledger_rows(claim_id, gap_key)
    check("重复提交同一结论幂等返回", st == 200, f"status={st}")
    check("账本行数未增加（幂等，不追加第二条留痕）", after == before, f"{before} → {after}")

    st, body = http.call("POST", list_path, body={
        "gapKey": gap_key, "gapSource": gap_source, "disposition": "DEFERRED",
        "expectedVersion": 1})
    check("过期版本 → 409 SC_CLAIM_GAP_VERSION_CONFLICT",
          st == 409 and err_code(body) == "SC_CLAIM_GAP_VERSION_CONFLICT",
          f"status={st} code={err_code(body)}")

    other_key = f"{int(claim_id) + 1}:signal:e2e-cross-claim"
    st, body = http.call("POST", list_path, body={
        "gapKey": other_key, "gapSource": gap_source, "disposition": "DONE"})
    check("跨案 gapKey → 404 SC_CLAIM_GAP_NOT_FOUND（不暴露他案存在性）",
          st == 404 and err_code(body) == "SC_CLAIM_GAP_NOT_FOUND",
          f"status={st} code={err_code(body)}")

    st, body = http.call("POST", list_path, body={
        "gapKey": gap_key, "gapSource": gap_source, "disposition": "IGNORED"})
    check("值域越界 → 400 SC_CLAIM_GAP_DISPOSITION_INVALID",
          st == 400 and err_code(body) == "SC_CLAIM_GAP_DISPOSITION_INVALID",
          f"status={st} code={err_code(body)}")

    st, body = http.call("GET", "/claims/1/gap-dispositions")
    check("不存在的案件 → 404 SC_CLAIM_NOT_FOUND（不返回空数组冒充「无缺口处置」）",
          st == 404 and err_code(body) == "SC_CLAIM_NOT_FOUND",
          f"status={st} code={err_code(body)}")

    st, _ = http.call_as(http.session_headers(""), "GET", list_path)
    check("匿名访问被拒", st in (401, 403), f"status={st}")

    st_a2, adj_after = http.call("GET", f"/claims/{claim_id}/adjust")
    st_q2, quota_after = http.call("GET", f"/claims/{claim_id}/quota")
    check("处置未改理算结果（只写作业状态）",
          st_a2 == 200 and (adj_after or {}).get("data") == (adj_before or {}).get("data"),
          f"status={st_a2}")
    check("处置未改额度账户（不碰资金）",
          st_q2 == 200 and (quota_after or {}).get("data") == (quota_before or {}).get("data"),
          f"status={st_q2}")

    note("留痕行不清理：append-only 表里删审计事实比留几行测试数据更糟；需要干净环境时人工确认")
    note(f"本次留痕 gapKey={gap_key}")
    return 0


if __name__ == "__main__":
    main()
    finish("GET/POST /api/v1/claims/{id}/gap-dispositions 覆盖 汇总")
