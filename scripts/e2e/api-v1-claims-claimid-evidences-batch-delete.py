#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""POST /api/v1/claims/{claimId}/evidences/batch/delete 覆盖

验证批量删除的请求契约：空材料列表必须整批拒绝，不得产生半批删除。
"""
from e2e_lib import config, http
from e2e_lib.report import check, finish, note, section

SUFFIX = config.run_suffix()
CLAIM_ID = 1
PATH = f"/claims/{CLAIM_ID}/evidences/batch/delete"
INVALID_BODY = {
    "evidenceIds": [],
    "reasonCode": "EVIDENCE_DELETE_MISREGISTERED",
}


def main():
    section("POST /api/v1/claims/{claimId}/evidences/batch/delete 覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}  SUFFIX={SUFFIX}")
    http.login()

    st, body = http.call("POST", PATH, INVALID_BODY)
    check("空材料列表被业务校验拒绝", st == 400, f"status={st} body={str(body)[:180]}")

    st, _ = http.call("POST", "/__e2e_not_exist__", {})
    check("不存在的路径不会被当成 200", st == 404, f"status={st}")

    st, _ = http.call_as(http.session_headers(""), "POST", PATH, INVALID_BODY)
    check("匿名访问被拒", st in (401, 403), f"status={st}")
    return 0


if __name__ == "__main__":
    main()
    finish("POST /api/v1/claims/{claimId}/evidences/batch/delete 覆盖 汇总")
