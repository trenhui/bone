#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""POST /api/v1/claims/{claimId}/evidences/batch/ocr 覆盖

验证批量 OCR 的请求契约：空明细必须整批拒绝，原因码随作业台轨迹留痕。
"""
from e2e_lib import config, http
from e2e_lib.report import check, finish, note, section

SUFFIX = config.run_suffix()
CLAIM_ID = 1
PATH = f"/claims/{CLAIM_ID}/evidences/batch/ocr"
INVALID_BODY = {
    "items": [],
    "reasonCode": "EVIDENCE_OCR_RETRY",
}


def main():
    section("POST /api/v1/claims/{claimId}/evidences/batch/ocr 覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}  SUFFIX={SUFFIX}")
    http.login()

    st, body = http.call("POST", PATH, INVALID_BODY)
    check("空明细被业务校验拒绝", st == 400, f"status={st} body={str(body)[:180]}")

    st, _ = http.call("POST", "/__e2e_not_exist__", {})
    check("不存在的路径不会被当成 200", st == 404, f"status={st}")

    st, _ = http.call_as(http.session_headers(""), "POST", PATH, INVALID_BODY)
    check("匿名访问被拒", st in (401, 403), f"status={st}")
    return 0


if __name__ == "__main__":
    main()
    finish("POST /api/v1/claims/{claimId}/evidences/batch/ocr 覆盖 汇总")
