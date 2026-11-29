#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""POST /api/v1/claims/{claimId}/evidences/{evidenceId}/diff 覆盖

验证增量字段保存的请求契约：changes 为空必须被服务拒绝，匿名访问不得写入。
"""
from e2e_lib import config, http
from e2e_lib.report import check, finish, note, section

SUFFIX = config.run_suffix()
CLAIM_ID = 1
EVIDENCE_ID = 1
PATH = f"/claims/{CLAIM_ID}/evidences/{EVIDENCE_ID}/diff"
INVALID_BODY = {
    "expectedVersion": 1,
    "reasonCode": "EVIDENCE_DIFF_CORRECTION",
    "changes": {},
}


def main():
    section("POST /api/v1/claims/{claimId}/evidences/{evidenceId}/diff 覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}  SUFFIX={SUFFIX}")
    http.login()

    st, body = http.call("POST", PATH, INVALID_BODY)
    check("空变更字段被业务校验拒绝", st == 400, f"status={st} body={str(body)[:180]}")

    st, _ = http.call("POST", "/__e2e_not_exist__", {})
    check("不存在的路径不会被当成 200", st == 404, f"status={st}")

    st, _ = http.call_as(http.session_headers(""), "POST", PATH, INVALID_BODY)
    check("匿名访问被拒", st in (401, 403), f"status={st}")
    return 0


if __name__ == "__main__":
    main()
    finish("POST /api/v1/claims/{claimId}/evidences/{evidenceId}/diff 覆盖 汇总")
