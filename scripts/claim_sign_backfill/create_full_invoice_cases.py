#!/usr/bin/env python3
"""造「发票齐全 + 实名证件号 + 理算可复核」的正常案件，走完整自动链路。

与 verify_adjustment_correctness.py 的区别：每案登记齐全材料集
（2 张 INVOICE + LIST + MEDICAL_SETTLEMENT + MEDICAL_RECORD），而非仅 1 张发票，
并验证案件详情响应侧证件号掩码（实名存储、展示加星）。

用法：python3 scripts/claim_sign_backfill/create_full_invoice_cases.py

纪律：
  · 证件号用带校验位的真实格式（实名口径 insured_id_hash 存真实证件号）；
  · 理算期望值由 Python Decimal 从责任配置独立重算，不调用被测引擎代码；
  · 只写本地开发库受控案件；产物 outputs/tpa-claim-crawl/full_invoice_cases_result.json。
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import pymysql

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "outputs" / "tpa-claim-crawl" / "full_invoice_cases_result.json"
BASE = "http://127.0.0.1:8888"
AMOUNTS = ["1888", "5200", "12800"]
TWO = Decimal("0.01")

# 齐全材料集：不同 content_hash，避免单案重复登记 409；file_ref 均为已上传的真实 MinIO 对象
MATERIALS = [
    ("INVOICE", "0-20261128-e3afe7d1-0f64-4156-bb0a-f12a8d73bad5.jpg",
     "47b592a78768d2fa71119989bd6d77a2199df01e216fbe7870bec6f2deb3647b", "门诊收费票据"),
    ("INVOICE", "0-20261128-cf8e4e28-b0a5-45ca-aca3-473a9f646ead.jpg",
     "e4225afe2339bdbe1e75042d639d56fd424550178d1c4456c325efe5a457bd37", "住院收费票据"),
    ("LIST", "0-20261125-5d1ec3fd-9ac4-4b32-b075-4aa6b72a140e.jpg",
     "ef2af11d21ed761f3e6204040ca9fb43419ea1444ff11b5b1fbc847e2d32f70b", "费用明细清单"),
    ("MEDICAL_SETTLEMENT", "0-20261125-f2a08c61-03c6-43ba-8147-30fef4846c9e.jpg",
     "9984a152f20bd77ce1c8e94cd1d29b62dbfab752fca67dd85a061d716609987b", "医保结算单"),
    ("MEDICAL_RECORD", "0-20261125-286fbeff-05dc-41ff-a325-865a3f3b2ffb.png",
     "0bb53b43cae5b16a5a77a5abcfe44380935fcd8c382cea3209ee643a751fc1d5", "病历"),
]


def env_db() -> dict:
    out = {}
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


CONN = pymysql.connect(
    host=env_db()["BONE_DB_HOST"], port=int(env_db()["BONE_DB_PORT"]),
    user=env_db()["BONE_DB_USERNAME"], password=env_db()["BONE_DB_PASSWORD"],
    database=env_db()["BONE_DB_NAME"], charset="utf8mb4", autocommit=True)
CHECKS: list[dict] = []
CASES: list[dict] = []


def db1(sql, args=()):
    with CONN.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchone()


def call(method: str, path: str, token: str | None = None, body: dict | None = None, headers=None):
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    hdr = dict(headers or {})
    if token:
        hdr["Authorization"] = "Bearer " + token
    if data is not None:
        hdr["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, headers=hdr, method=method)
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", "ignore"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "ignore")
        try:
            return exc.code, json.loads(raw)
        except Exception:  # noqa: BLE001
            return exc.code, {"_raw": raw[:300]}
    except Exception as exc:  # noqa: BLE001
        return 0, {"error": str(exc)[:300]}


def check(name: str, cond: bool, detail="") -> None:
    CHECKS.append({"name": name, "pass": bool(cond), "detail": str(detail)[:400]})
    print(("PASS " if cond else "FAIL ") + name + (" | " + str(detail)[:180] if detail else ""), flush=True)
    if not cond:
        raise AssertionError(f"{name}: {detail}")


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(TWO, rounding=ROUND_HALF_UP)


def id_number(prefix17: str) -> str:
    weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
    return prefix17 + "10X98765432"[sum(int(c) * w for c, w in zip(prefix17, weights)) % 11]


def wait_case(batch_id: str):
    for _ in range(60):
        row = db1("SELECT created_case_id FROM t_claim_sign_batch_item "
                  "WHERE batch_id=%s AND created_case_id IS NOT NULL LIMIT 1", (batch_id,))
        if row and row[0]:
            return str(row[0])
        time.sleep(0.4)
    return None


def liability_rule(uuid: str) -> dict:
    row = db1(
        "SELECT pay_percent,liability_deduct,invoice_deduct,adjust_deduct,liability_limit "
        "FROM t_adj_liability WHERE liability_uuid=%s AND deleted=0", (uuid,))
    if not row:
        raise RuntimeError("责任配置不存在: " + uuid)
    return {
        "payPercent": Decimal(str(row[0])),
        "deduct": Decimal(str(row[1])),
        "invoiceDeduct": Decimal(str(row[2])),
        "adjustDeduct": Decimal(str(row[3])),
        "limit": Decimal(str(row[4])),
    }


def independent_expected(amount: Decimal, rule: dict, snap: dict) -> Decimal:
    """独立重算：发票免赔→年度免赔→比例→调整免赔→责任控额，不调用引擎。"""
    base = money(snap["base"])
    if base != amount:
        raise AssertionError(f"基数不等于回执金额: {base} != {amount}")
    effective = max(Decimal("0"), base - money(rule["invoiceDeduct"]) - money(rule["deduct"]))
    ratio = money(effective * rule["payPercent"] / Decimal("100"))
    ratio = max(Decimal("0"), ratio - money(rule["adjustDeduct"]))
    remaining = money(rule["limit"]) - money(snap.get("limitUsedBefore") or 0)
    return money(min(ratio, max(Decimal("0"), remaining)))


def verify_case(token: str, amount: Decimal, idx: int) -> dict:
    stamp = str(int(time.time() * 1000))[-9:] + str(idx)
    ident = id_number("1101011990010100" + str(idx + 2))
    code, signed = call("POST", "/api/v1/claims/sign", token, {
        "businessKey": "FIC-BIZ-" + stamp,
        "signChannel": "API_PUSH",
        "claimAmount": int(amount),
        "caseElements": [{
            "claimNo": "FIC-CLAIM-" + stamp,
            "policyNo": "E2E-POLICY-0001",
            "planId": 9001,
            "insuredName": "齐全发票" + stamp[-4:],
            "insuredIdNo": ident,
            "outInsureTime": "2026-01-09T00:00:00Z",
            "claimType": "OUTPATIENT",
            "sourceChannel": "FULL_INVOICE_CASE",
        }],
    }, {"Idempotency-Key": "fic-sign-" + stamp})
    check(f"[{amount}] 自动签收", code == 200 and signed.get("data", {}).get("created"), (code, signed.get("message")))
    batch_id = str(signed["data"]["batchId"])
    case_id = wait_case(batch_id)
    check(f"[{amount}] 自动建案", bool(case_id), batch_id)

    # 自动初审：签收后应落 AUTO_PRE_EXAMINING 且有自动建案轨迹
    row = db1("SELECT status,stage,insured_id_hash FROM t_claim_case WHERE id=%s", (case_id,))
    check(f"[{amount}] 自动初审已触发", row and row[0] == "AUTO_PRE_EXAMINING" and row[1] == "PRE_EXAM", row)
    check(f"[{amount}] 实名存储（真实证件号）", row and row[2] == ident, {"db": row[2] if row else None, "expect": ident})
    # 签收自动建案不写 t_claim_case_track（那是回填脚本专用口径）；
    # 以签收明细关联的 created_case_id 证明「签收→建案」链路闭环。
    linked = db1("SELECT COUNT(*) FROM t_claim_sign_batch_item WHERE batch_id=%s AND created_case_id=%s", (batch_id, case_id))
    check(f"[{amount}] 签收明细关联建案", linked and linked[0] >= 1, linked)

    # 发票齐全：5 份材料（2 发票 + 清单 + 结算单 + 病历），verifyValid=PASS
    for m_idx, (doc_type, file_ref, content_hash, label) in enumerate(MATERIALS, 1):
        code, ev = call("POST", f"/api/v1/claims/{case_id}/evidences", token, {
            "fileRef": file_ref, "contentHash": content_hash,
            "docType": doc_type, "verifyValid": "PASS", "originalName": label,
        }, {"Idempotency-Key": f"fic-ev-{stamp}-{m_idx}"})
        check(f"[{amount}] 登记材料{m_idx} {doc_type}", code in (200, 201), ev.get("message"))

    ev_count = db1("SELECT COUNT(*), SUM(doc_type='INVOICE') FROM t_claim_evidence WHERE claim_id=%s AND deleted=0", (case_id,))
    check(f"[{amount}] 发票齐全（5 材料/2 发票）", ev_count and ev_count[0] == 5 and ev_count[1] == 2, ev_count)

    code, locked = call("POST", f"/api/v1/claims/{case_id}/evidences/lock", token)
    check(f"[{amount}] 锁定证据", code == 200, locked.get("message"))

    code, adj = call("POST", f"/api/v1/claims/{case_id}/adjust", token)
    check(f"[{amount}] 执行理算", code == 200 and (adj.get("data") or {}).get("calculationId"), (code, adj.get("message")))
    data = adj["data"]
    calc_id = str(data["calculationId"])
    row = db1("SELECT total_amount,formula_hash,formula_snapshot,liability_uuid FROM t_adj_calculation WHERE id=%s", (calc_id,))
    check(f"[{amount}] 快照落库", bool(row), calc_id)
    snap = json.loads(row[2])
    rule = liability_rule(row[3])
    expected = independent_expected(amount, rule, snap)
    actual = money(data["totalAmount"])
    check(f"[{amount}] 独立重算金额一致", actual == expected, {"expected": str(expected), "actual": str(actual)})
    check(f"[{amount}] DB 总额一致", money(row[0]) == expected, row[0])
    check(f"[{amount}] 快照 total 一致", money(snap["total"]) == expected, snap.get("total"))
    check(f"[{amount}] 快照 base/比例守恒", money(snap["base"]) == amount and money(snap["ratioPayout"]) == expected,
          {"base": snap.get("base"), "ratio": snap.get("ratioPayout")})
    line_sum = sum((money(x["payout"]) for x in snap["lines"]), Decimal("0"))
    check(f"[{amount}] 归因明细合计守恒", line_sum == expected, str(line_sum))

    # 幂等：重算金额与快照哈希不变
    code, again = call("POST", f"/api/v1/claims/{case_id}/adjust", token)
    check(f"[{amount}] 重算幂等（金额）", code == 200 and money(again["data"]["totalAmount"]) == expected,
          (again.get("data") or {}).get("totalAmount"))
    code, fetched = call("GET", f"/api/v1/claims/{case_id}/adjust", token)
    check(f"[{amount}] 重算幂等（哈希）", code == 200 and fetched["data"].get("formulaHash") == data.get("formulaHash"),
          {"first": data.get("formulaHash"), "second": (fetched.get("data") or {}).get("formulaHash")})

    # 响应侧 PII 掩码：详情不得出现明文证件号
    code, detail = call("GET", f"/api/v1/claims/{case_id}", token)
    body = json.dumps(detail, ensure_ascii=False)
    check(f"[{amount}] 详情响应无明文证件号", code == 200 and ident not in body,
          {"code": code, "leak": ident in body})

    return {
        "amount": str(amount), "caseId": case_id, "calculationId": calc_id,
        "insuredIdNo": ident, "expected": str(expected), "actual": str(actual),
        "formulaHash": data.get("formulaHash"), "payPercent": str(rule["payPercent"]),
        "materials": 5, "invoices": 2, "lineSum": str(line_sum),
    }


def main() -> None:
    code, login = call("POST", "/api/v1/iam/login", body={"username": "admin", "password": "123456"})
    check("登录", code == 200, code)
    token = login["data"]["token"]

    for idx, raw in enumerate(AMOUNTS, 1):
        CASES.append(verify_case(token, Decimal(raw), idx))

    result = {
        "finishedAt": time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime()),
        "oracle": "Python Decimal 独立重算：发票免赔→年度免赔→比例→调整免赔→责任控额，HALF_UP 两位小数",
        "identity": "实名口径：insured_id_hash 存真实证件号（带校验位），响应侧 DisplayMask 加星",
        "passed": sum(1 for c in CHECKS if c["pass"]),
        "failed": sum(1 for c in CHECKS if not c["pass"]),
        "cases": CASES, "checks": CHECKS,
    }
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"RESULT {result['passed']}/{len(CHECKS)} PASS -> {OUT}", flush=True)


if __name__ == "__main__":
    main()
