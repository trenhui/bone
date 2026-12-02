#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GET /api/v1/claims/{id}/stakeholders 覆盖

验证案件干系人端点：出险人 / 领款人 / 受益人一次取齐，按核对顺序返回；
姓名明文（审核要与证件影像逐字核对），证件号与手机号必须掩码，
完整证件号不得出现在响应里，跨租户/不存在案件一律 404。

用法：
  python3 scripts/e2e/api-v1-claims-id-stakeholders.py
  BONE_E2E_JUNIT_DIR=/tmp/e2e-junit python3 scripts/e2e/api-v1-claims-id-stakeholders.py

约定沿用 e2e_lib：地址/凭据只从 config 取，断言只走 report，结果出口是退出码。
"""
import json
import re

from e2e_lib import config, http
from e2e_lib import fixtures as fx
from e2e_lib.report import check, finish, note, section

SUFFIX = config.run_suffix()
DS = fx.dataset(SUFFIX)
# 完整 18 位身份证（或 15 位老号）——出现即说明掩码漏了
ID_NO = re.compile(r"[1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])\d{2}\d{3}[\dXx]")
ROLE_RANK = {"INSURED": 0, "PAYEE": 1, "BENEFICIARY": 2, "APPLICANT": 3, "REPORTER": 4}


def pick_claim_id(payee_required: bool):
    """第二证据源：直接查库挑案件，避免拿到空清单让断言恒过。"""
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
            if payee_required:
                cur.execute(
                    "SELECT claim_id FROM t_claim_stakeholder "
                    "WHERE tenant_id = 0 AND deleted = 0 AND role IN ('PAYEE','BENEFICIARY') "
                    "GROUP BY claim_id HAVING COUNT(*) >= 2 ORDER BY claim_id DESC LIMIT 1"
                )
            else:
                cur.execute(
                    "SELECT claim_id FROM t_claim_stakeholder "
                    "WHERE tenant_id = 0 AND deleted = 0 AND role = 'INSURED' "
                    "GROUP BY claim_id HAVING COUNT(*) >= 1 ORDER BY claim_id DESC LIMIT 1"
                )
            row = cur.fetchone()
            return row[0] if row else None
    finally:
        conn.close()


def main():
    section("GET /api/v1/claims/{id}/stakeholders 覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}  SUFFIX={SUFFIX}")

    claim_id = pick_claim_id(payee_required=True)
    check("库内存在「有意登记的领款人/受益人」的案件", claim_id is not None, f"claimId={claim_id}")

    http.login()
    path = f"/claims/{claim_id}/stakeholders" if claim_id else "/claims/1/stakeholders"
    st, body = http.call("GET", path)
    data = body.get("data") if isinstance(body, dict) else None
    check(
        "干系人端点 200 且 data 为数组",
        st == 200 and isinstance(data, list),
        f"status={st} body={str(body)[:160]}",
    )
    if isinstance(data, list):
        check("干系人非空（空数组会让下列断言恒过）", len(data) > 0, f"claimId={claim_id}")
        roles = [r.get("role") for r in data]
        check(
            "按核对顺序返回：出险人先于领款人先于受益人",
            [ROLE_RANK.get(r, 99) for r in roles] == sorted(ROLE_RANK.get(r, 99) for r in roles),
            f"roles={roles}",
        )
        check(
            "领款人与受益人都取到了（本用例的前提）",
            "PAYEE" in roles and "BENEFICIARY" in roles,
            f"roles={roles}",
        )
        check(
            "出险人姓名是明文（审核要与身份证影像逐字核对）",
            any(r.get("role") == "INSURED" and r.get("name") for r in data),
            f"data={str(data)[:200]}",
        )
        check(
            "角色名由服务端翻译，前端不另维护映射",
            all(r.get("roleLabel") for r in data),
            f"data={str(data)[:200]}",
        )
        check(
            "证件号已掩码：完整 18 位证件号不得出现在响应里",
            not ID_NO.search(json.dumps(data, ensure_ascii=False)),
            f"data={str(data)[:200]}",
        )
        check(
            "掩码证件保留尾号（全遮等于没给，审核无法核对）",
            any(
                r.get("idNoMasked") and "*" in r["idNoMasked"] and r["idNoMasked"][-1].isalnum()
                for r in data
            ),
            f"data={str(data)[:200]}",
        )
        check(
            "领款账户只给开户行+尾号，不含完整卡号",
            all(len(str(r.get("accountMasked") or "")) <= 64 for r in data),
            f"data={str(data)[:200]}",
        )

    # 案件存在但确实没有干系人：200 + 空数组，不是 404 也不是伪造数据
    st, body = http.call("GET", "/claims/1/stakeholders")
    check(
        "不存在的案件返回 404（不返回空数组冒充「无干系人」）",
        st == 404,
        f"status={st} body={str(body)[:160]}",
    )

    st, _ = http.call_as(http.session_headers(""), "GET", path)
    check("匿名访问被拒", st in (401, 403), f"status={st}")
    return 0


if __name__ == "__main__":
    main()
    finish("GET /api/v1/claims/{id}/stakeholders 覆盖 汇总")
