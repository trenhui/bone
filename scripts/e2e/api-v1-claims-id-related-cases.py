#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GET /api/v1/claims/{id}/related-cases 覆盖

验证同被保人历史案件端点：服务端按案件 ID 关联，响应只回最小字段，
不含证件号/姓名明文，前端不需要持有证件号。

用法：
  python3 scripts/e2e/api-v1-claims-id-related-cases.py
  BONE_E2E_JUNIT_DIR=/tmp/e2e-junit python3 scripts/e2e/api-v1-claims-id-related-cases.py

约定沿用 e2e_lib：地址/凭据只从 config 取，断言只走 report，结果出口是退出码。
"""
import json
import re

from e2e_lib import config, http
from e2e_lib import fixtures as fx
from e2e_lib.report import check, finish, note, section

SUFFIX = config.run_suffix()
DS = fx.dataset(SUFFIX)
ID_NO = re.compile(r"[1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])\d{2}\d{3}[\dXx]")


def pick_claim_id():
    """第二证据源：取一条「确有同被保人历史案」的案件，避免空数组让 PII 断言恒过。"""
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
                "SELECT c.id FROM t_claim_case c "
                "JOIN (SELECT insured_id_hash FROM t_claim_case "
                "      WHERE tenant_id = 0 AND insured_id_hash IS NOT NULL "
                "        AND insured_id_hash <> '' "
                "      GROUP BY insured_id_hash HAVING COUNT(*) > 1) p "
                "  ON c.insured_id_hash = p.insured_id_hash "
                "WHERE c.tenant_id = 0 ORDER BY c.id DESC LIMIT 1"
            )
            row = cur.fetchone()
            return row[0] if row else None
    finally:
        conn.close()


def main():
    section("GET /api/v1/claims/{id}/related-cases 覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}  SUFFIX={SUFFIX}")

    claim_id = pick_claim_id()
    check("库内存在可用于关联查询的案件", claim_id is not None, f"claimId={claim_id}")
    if claim_id is None:
        return 0

    http.login()
    path = f"/claims/{claim_id}/related-cases"
    st, body = http.call("GET", path)
    data = body.get("data") if isinstance(body, dict) else None
    check(
        "关联端点 200 且 data 为数组",
        st == 200 and isinstance(data, list),
        f"status={st} body={str(body)[:160]}",
    )
    if isinstance(data, list):
        check(
            "关联查询确有命中（空数组会让 PII 断言恒过）",
            len(data) > 0,
            f"claimId={claim_id} hits={len(data)}",
        )
        check(
            "响应不含自身案件",
            all(str(hit.get("claimId")) != str(claim_id) for hit in data),
            f"claimId={claim_id} hits={str(data)[:160]}",
        )
        check(
            "响应只回最小字段，不含证件号明文",
            not ID_NO.search(json.dumps(data, ensure_ascii=False)),
            f"hits={str(data)[:160]}",
        )
        check(
            "matchedKey 是受控分类码而非 PII 原值",
            all(
                hit.get("matchedKey") in (None, "INSURED_ID")
                for hit in data
            ),
            f"hits={str(data)[:160]}",
        )

    st, _ = http.call("GET", "/__e2e_not_exist__")
    check("不存在的路径不会被当成 200", st == 404, f"status={st}")
    st, _ = http.call_as(http.session_headers(""), "GET", path)
    check("匿名访问被拒", st in (401, 403), f"status={st}")
    return 0


if __name__ == "__main__":
    main()
    finish("GET /api/v1/claims/{id}/related-cases 覆盖 汇总")
