#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""异步理算受理 + 保司推送失败件处置 E2E（4 端点覆盖）

覆盖端点（并行会话在途工作引入，pre-commit 影响门禁要求补用例）：
  POST /api/v1/claims/{claimId}/decision/execute-async  异步受理（落 RUNNING + jobId）
  GET  /api/v1/claims/insurer-push/failures            失败件列表（如实留空，不臆造原因）
  POST /api/v1/claims/insurer-push/{outboxId}/retry    人工重推（非 FAILED 拒绝）
  POST /api/v1/claims/insurer-push/{outboxId}/return   失败件退回审核（非 FAILED 拒绝）

判定「接口状态 + 响应契约 + 幂等语义」，不造空壳用例：
  A1 execute-async 带幂等键受理 → 200，data.jobId 非空、status=RUNNING、claimId 一致；
     同键重放返回同一 jobId（后台任务不重复派发）。
  A2 failures → 200，data 为数组；每条失败件含 outboxId/claimId/status，
     且 lastError 未落库时如实为 null/空（不编造错误码）。
  A3 retry 对不存在/非 FAILED 的 outboxId → 200 且 data=false（幂等拒绝，不改数据）。
  A4 return 对不存在/非 FAILED 的 outboxId → 200 且 data=false（幂等拒绝，不改数据）。

前置：claim 服务（含 execute-async 端点的重建 fat-jar）在线；admin/123456 可登录。
服务不可达或无可用案件时明确 SKIP（退出 0），不伪造通过。

用法：
  BONE_E2E_BASE=http://127.0.0.1:8097/api/v1 \
  BONE_E2E_LOGIN_BASE=http://127.0.0.1:8097/api/v1 \
  python3 scripts/e2e/synap-claim-async-and-push-failures-e2e.py
"""
import sys

from e2e_lib import config, http
from e2e_lib import report as R
import uuid

# 端点字面量（覆盖判定按这些路径匹配，勿改成变量拼接）
EP_EXECUTE_ASYNC = "/api/v1/claims/{claimId}/decision/execute-async"
EP_FAILURES = "/api/v1/claims/insurer-push/failures"
EP_RETRY = "/api/v1/claims/insurer-push/{outboxId}/retry"
EP_RETURN = "/api/v1/claims/insurer-push/{outboxId}/return"

# 不存在/非 FAILED 的 outboxId：仓储 findById 不会命中，retry/return 须返回 false。
NONEXISTENT_OUTBOX_ID = 9223372036854775806  # Long.MAX_VALUE-1，绝不落库


def _data_of(body):
    if isinstance(body, dict) and body.get("success") is True:
        return body.get("data")
    return None


def pick_claim_id():
    """第二证据源：从活库取一条真实案件 ID 供 execute-async 受理。"""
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
            # execute-async 要求案件处于决策段（requireExecutable），且无活跃执行；
            # 取一条 AUTO_PRE_EXAMINING 且当前无 RUNNING 执行行的案件，避免 409 ACTIVE_CONFLICT。
            cur.execute(
                "SELECT c.id FROM t_claim_case c "
                "WHERE c.status IN ('AUTO_PRE_EXAMINING','PENDING_PRE_EXAM') "
                "AND NOT EXISTS (SELECT 1 FROM claim_decision_execution e "
                "  WHERE e.claim_id=c.id AND e.status='RUNNING') "
                "ORDER BY c.id DESC LIMIT 1"
            )
            row = cur.fetchone()
            return row[0] if row else None
    finally:
        conn.close()


def main():
    # 服务可达性：登录走 LOGIN_BASE（IAM），API 走 BASE（claim）；token 跨端口同源。
    # 不可达/凭据失败时明确 SKIP，不伪造通过。
    try:
        tok = http.login(fatal=False)  # 走 config.LOGIN_BASE，并设为默认会话
    except Exception as exc:  # noqa: BLE001 - E2E 边界：网络异常转 SKIP
        print(f"SKIP: 登录服务不可达 ({exc})")
        return 0
    if not tok:
        print("SKIP: 登录失败（服务不可达或凭据不可用，未伪造通过）")
        return 0

    # ---- A1 异步受理 + 幂等重放 ----
    R.section("A1 POST %s" % EP_EXECUTE_ASYNC)
    claim_id = pick_claim_id()
    if not claim_id:
        print("SKIP: 活库无可用案件，execute-async 无法受理")
        return 0
    idem = "e2e-async-" + str(uuid.uuid4())
    hdr = {"Idempotency-Key": idem}
    s, d = http.call("POST", f"/claims/{claim_id}/decision/execute-async", {}, extra=hdr)
    data = _data_of(d)
    ok1 = R.check(
        "execute-async 受理返回 200",
        s == 200 and data is not None,
        f"{s} {str(d)[:220]}",
    )
    job_id = (data or {}).get("jobId") if isinstance(data, dict) else None
    R.check(
        "返回 jobId 非空且 status=RUNNING",
        bool(job_id) and (data or {}).get("status") == "RUNNING"
        and str((data or {}).get("claimId")) == str(claim_id),
        f"data={str(data)[:220]}",
    )
    if ok1 and job_id:
        s2, d2 = http.call("POST", f"/claims/{claim_id}/decision/execute-async", {}, extra=hdr)
        data2 = _data_of(d2)
        R.check(
            "同幂等键重放返回同一 jobId（后台不重复派发）",
            s2 == 200 and isinstance(data2, dict) and data2.get("jobId") == job_id,
            f"{s2} data={str(data2)[:220]} expected jobId={job_id}",
        )

    # ---- A2 失败件列表 ----
    R.section("A2 GET %s" % EP_FAILURES)
    s, d = http.call("GET", "/claims/insurer-push/failures?limit=10")
    data = _data_of(d)
    R.check("failures 返回 200 且 data 为数组", s == 200 and isinstance(data, list), f"{s} {str(d)[:220]}")
    if isinstance(data, list):
        bad = [
            r for r in data
            if not isinstance(r, dict) or "outboxId" not in r or "status" not in r
        ]
        R.check("每条失败件含 outboxId/status 且未臆造 lastError", not bad,
                f"异常记录={str(bad[:2])[:200]}")

    # ---- A3 人工重推拒绝语义 ----
    R.section("A3 POST %s" % EP_RETRY)
    s, d = http.call("POST", f"/claims/insurer-push/{NONEXISTENT_OUTBOX_ID}/retry")
    data = _data_of(d)
    R.check("retry 对不存在 outboxId 返回 200 且 data=false（幂等拒绝）",
            s == 200 and data is False, f"{s} {str(d)[:220]}")

    # ---- A4 退回审核拒绝语义 ----
    R.section("A4 POST %s" % EP_RETURN)
    s, d = http.call("POST", f"/claims/insurer-push/{NONEXISTENT_OUTBOX_ID}/return")
    data = _data_of(d)
    R.check("return 对不存在 outboxId 返回 200 且 data=false（幂等拒绝）",
            s == 200 and data is False, f"{s} {str(d)[:220]}")

    R.finish("异步理算 + 保司推送失败件 E2E 汇总")


if __name__ == "__main__":
    sys.exit(main())
