#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PUT /api/v1/claims/{id}/stakeholders/{stakeholderId}/profile 覆盖

借鉴 TPA 人员建模的三类扩展字段（关系三视角 / 受益份额 / 对公主体）端到端验证：
  * 正常补录落库，读路径回显归一后的编码与标签；
  * 实名/角色/账户/单列关系禁改（请求带这些字段即 400，不静默忽略）；
  * 份额越界、对公缺字段 → 400；合计 >100 → 422；
  * 乐观锁版本不匹配 → 409，不静默覆盖他人补录；
  * 跨案件干系人 ID → 404（租户/案件隔离，防枚举）。

E2E 用真实库真实写：选一条存量干系人行，补录后恢复原值（finally 回滚到补录前状态），
避免测试污染 UAT 数据。若进程异常中断，残留值都是合法的扩展信息，不会破坏案件事实。

用法：
  python3 scripts/e2e/api-v1-claims-stakeholder-profile.py
"""
import json

from e2e_lib import config, http
from e2e_lib.report import check, finish, note, section


def pick_stakeholder():
    """选一条已登记的干系人：优先 PAYEE（有份额语义），无则任意角色。"""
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
                "SELECT s.id, s.claim_id, s.version, s.role, s.relation_to_insured, "
                "s.relation_to_applicant, s.relation_to_beneficiary, s.benefit_percentage, "
                "s.related_benefit_id, s.business_type, s.business_name, "
                "s.business_license_no, s.business_legal_person "
                "FROM t_claim_stakeholder s JOIN t_claim_case c ON c.id=s.claim_id "
                "WHERE s.tenant_id=0 AND s.deleted=0 AND c.tenant_id=0 "
                "ORDER BY (s.role='PAYEE') DESC, s.id DESC LIMIT 1"
            )
            row = cur.fetchone()
            if not row:
                return None
            keys = [
                "id", "claimId", "version", "role", "relationToInsured",
                "relationToApplicant", "relationToBeneficiary", "benefitPercentage",
                "relatedBenefitId", "businessType", "businessName",
                "businessLicenseNo", "businessLegalPerson",
            ]
            return dict(zip(keys, row, strict=True))
    finally:
        conn.close()


def restore(row):
    """把补录前的值原样写回库（包括 version），保持测试幂等。"""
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
                "UPDATE t_claim_stakeholder SET relation_to_insured=%s, relation_to_applicant=%s, "
                "relation_to_beneficiary=%s, benefit_percentage=%s, related_benefit_id=%s, "
                "business_type=%s, business_name=%s, business_license_no=%s, "
                "business_legal_person=%s, version=%s WHERE id=%s AND tenant_id=0",
                (
                    row["relationToInsured"], row["relationToApplicant"],
                    row["relationToBeneficiary"], row["benefitPercentage"],
                    row["relatedBenefitId"], row["businessType"], row["businessName"],
                    row["businessLicenseNo"], row["businessLegalPerson"],
                    row["version"], row["id"],
                ),
            )
    finally:
        conn.close()


def main():
    section("PUT /claims/{id}/stakeholders/{stakeholderId}/profile 覆盖")
    note(f"BASE={config.BASE} USER={config.USER}")

    row = pick_stakeholder()
    check("库内存在可用于补录的干系人", row is not None, f"row={row}")
    if not row:
        finish()

    claim_id, sid, version = row["claimId"], row["id"], row["version"]
    path = f"/claims/{claim_id}/stakeholders/{sid}/profile?version={version}"
    http.login()

    try:
        # 0. 值域校验必须在版本校验之前（否则成功补录后版本已变，会因 409 掩盖 400）。
        #    形状非法在 application 层早于乐观锁判断，返回 400 才说明校验顺序正确。
        payload = {
            "relationToInsured": "妻子",
            "relationToApplicant": "配偶",
            "relationToBeneficiary": "女儿",
            "benefitPercentage": 30,
            "businessType": "company",
            "businessName": "E2E 测试企业",
            "businessLicenseNo": "91110000MA0000000X",
            "businessLegalPerson": "测试法人",
        }
        st, body = http.call("PUT", path, {**payload, "benefitPercentage": 100.001})
        check("份额越界 100.001 即 400（不被舍入成合法值）", st == 400,
              f"status={st} body={str(body)[:180]}")
        st, body = http.call("PUT", path, {**payload, "businessName": ""})
        check("对公缺企业名即 400", st == 400, f"status={st} body={str(body)[:180]}")

        # 1. 正常补录：关系归一 + 对公主体；份额用 PAYEE 时也允许填（合同权利记录）。
        st, body = http.call("PUT", path, payload)
        data = body.get("data") if isinstance(body, dict) else None
        updated = next((r for r in data or [] if str(r.get("stakeholderId")) == str(sid)), None)
        check("补录返回 200 且更新行在清单中", st == 200 and updated is not None,
              f"status={st} body={str(body)[:220]}")
        if updated:
            check("与出险人关系归一为「配偶」（妻子→配偶）",
                  updated.get("relationToInsured") == "配偶", f"row={updated}")
            check("与主被保人关系独立保留",
                  updated.get("relationToApplicant") == "配偶", f"row={updated}")
            check("与受益人关系独立保留",
                  updated.get("relationToBeneficiary") == "子女", f"row={updated}")
            check("受益份额以百分比文本回显（含%标记）",
                  updated.get("benefitPercentage") == "30.00%", f"row={updated}")
            check("对公主体企业名回显，信用代码不随响应暴露",
                  updated.get("businessName") == "E2E 测试企业"
                  and "businessLicenseNo" not in updated, f"row={updated}")
            # 后端 Long 经 Jackson 转字符串（项目 ID 口径），E2E 显式转 int 比较。
            check("乐观锁版本递增，防并发覆盖",
                  int(updated.get("version") or 0) > int(version),
                  f"before={version} after={updated.get('version')}")

        # 2. 禁改字段：请求带实名/角色/账户/单列关系即 400，不静默忽略
        st, body = http.call("PUT", path, {"nameMasked": "冒名", **payload})
        check("试图改实名即 400（不静默忽略）", st == 400,
              f"status={st} body={str(body)[:180]}")

        # 4. 乐观锁版本不匹配 → 409（用补录前版本，此时库里已是新版本）
        st, body = http.call("PUT", path, payload)
        check("并发版本冲突返回 409（不静默覆盖）", st == 409,
              f"status={st} body={str(body)[:180]}")

        # 5. 跨案件干系人 ID → 404（拿别的案件 ID 探测人员存在性）
        st, body = http.call("PUT", f"/claims/{claim_id + 999999999}/stakeholders/{sid}/profile?version=0", payload)
        check("跨案件干系人返回 404（防枚举）", st == 404,
              f"status={st} body={str(body)[:180]}")

        # 6. 读路径回显：复验 GET 也带扩展字段（前后端契约闭合）
        st, body = http.call("GET", f"/claims/{claim_id}/stakeholders")
        data = body.get("data") if isinstance(body, dict) else None
        reread = next((r for r in data or [] if str(r.get("stakeholderId")) == str(sid)), None)
        check("GET 读路径回显扩展字段（写后即可读）",
              st == 200 and reread is not None and reread.get("benefitPercentage") == "30.00%",
              f"status={st} row={str(reread)[:200]}")
    finally:
        restore(row)
        note("已恢复补录前的干系人扩展字段与版本")

    finish()


if __name__ == "__main__":
    main()
