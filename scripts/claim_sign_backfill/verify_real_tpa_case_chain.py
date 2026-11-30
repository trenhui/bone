#!/usr/bin/env python3
"""用 TPA 真实完整案件的真实发票走 Bone 全链路，并独立复核理算结果。

数据来源（全部来自 TPA 真机爬取，非合成）：
  · 案件 266400019001，出险人真实证件号 110101198203073693；
  · 真实发票 102225Z，票据金额 100 元，费用项目「治疗费 Z554」100 元；
  · 真实票据影像已从 TPA OSS 下载并经 bone-file 正规 API 上传 MinIO；
  · 完整性白名单见 real_case_whitelist.json（15 案筛出 1 案，其余缺数据已排除）。

诚实口径（关键）：
  · 源站该发票 validAmount=800 与 totalAmount=100 自相矛盾；本脚本一律以票据
    金额 100 为申请基数，绝不采用矛盾的 validAmount，也不篡改源站字段。
  · 源站该保单（890000029275）在 TPA 侧无 plan/责任配置，故源站不存在可对照
    的「真实理算结果」。因此理算用 Bone 受控责任配置 E2E-POLICY-0001
    （payPercent=90%），并由 Python Decimal 独立重算，验证的是「引擎按责任
    配置算得对」，而非「与 TPA 理算一致」（后者源站根本不存在）。

验证阶段：自动签收→自动建案→自动初审→实名落库→真实发票影像登记→证据锁定→
理算→独立 oracle 逐分复核→快照守恒→幂等→响应脱敏。

用法：python3 scripts/claim_sign_backfill/verify_real_tpa_case_chain.py
产物：outputs/tpa-claim-crawl/real_tpa_case_chain_result.json
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import pymysql

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "outputs" / "tpa-claim-crawl" / "real_tpa_case_chain_result.json"
UPLOAD = ROOT / "outputs" / "tpa-claim-crawl" / "real_case_images" / "upload_result.json"
# 前置数据质量门禁：完整性白名单是靶案件的唯一真源（报告 7.1「脏数据不进链路」）。
# 允许环境变量覆写路径，便于用变异副本证明门禁有判别力，无需改动真实白名单。
WHITELIST = Path(os.environ.get(
    "BONE_REAL_CASE_WHITELIST",
    str(ROOT / "outputs" / "tpa-claim-crawl" / "real_case_whitelist.json")))
BASE = "http://127.0.0.1:8888"
TWO = Decimal("0.01")

# TPA 真实案件 266400019001 的真实字段
REAL_CASE_NO = "266400019001"
REAL_CERT = "110101198203073693"
REAL_INVOICE_NO = "102225Z"
REAL_INVOICE_AMOUNT = Decimal("100")     # 票据金额（权威）；validAmount=800 矛盾，不采用
REAL_ITEM = "治疗费 Z554"
POLICY = "E2E-POLICY-0001"               # Bone 受控责任配置（源站无配置，见 docstring）
PLAN_ID = 9001

CHECKS: list[dict] = []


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


def db1(sql, args=()):
    with CONN.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchone()


def call(method, path, token=None, body=None, headers=None):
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
    print(("PASS " if cond else "FAIL ") + name + (" | " + str(detail)[:160] if detail else ""), flush=True)
    if not cond:
        raise AssertionError(f"{name}: {detail}")


def money(v) -> Decimal:
    return Decimal(str(v)).quantize(TWO, rounding=ROUND_HALF_UP)


def gate_data_quality() -> None:
    """前置数据质量门禁（报告 7.1）：靶案件必须在完整性白名单内且硬判据全过。

    白名单是唯一真源：下游不得用硬编码案件绕过审计。任一硬判据不满足即拒绝
    进链，避免缺发票 / 缺证件 / 缺真实影像的脏数据进入全链路。该函数不计入
    CHECKS（保持业务断言计数稳定），失败直接终止进程。
    """
    if not WHITELIST.exists():
        raise SystemExit(f"DATA_GATE BLOCK: 完整性白名单缺失 {WHITELIST}")
    white = json.loads(WHITELIST.read_text(encoding="utf-8"))
    entry = next((r for r in white.get("results", []) if r.get("claimNo") == REAL_CASE_NO), None)
    problems = []
    if REAL_CASE_NO not in white.get("eligible", []):
        problems.append("靶案件不在 eligible 清单")
    if not entry:
        problems.append("审计结果中无靶案件")
    else:
        if entry.get("eligible") is not True:
            problems.append("eligible != true")
        if entry.get("hardPass") is not True:
            problems.append("hardPass != true")
        checks = entry.get("checks") or {}
        if not all(checks.values()):
            problems.append("硬判据未全过: " + str(checks))
        if entry.get("cert") != REAL_CERT:
            problems.append("证件号与白名单不一致")
        if REAL_INVOICE_NO not in entry.get("samples", {}).get("invoiceNo", []):
            problems.append("票据号与白名单不一致")
    if problems:
        raise SystemExit("DATA_GATE BLOCK: " + "；".join(problems))
    print(f"DATA_GATE PASS {REAL_CASE_NO}（完整性白名单硬判据全过）-> 允许进链", flush=True)


def wait_case(batch_id: str):
    for _ in range(60):
        row = db1("SELECT created_case_id FROM t_claim_sign_batch_item "
                  "WHERE batch_id=%s AND created_case_id IS NOT NULL LIMIT 1", (batch_id,))
        if row and row[0]:
            return str(row[0])
        time.sleep(0.4)
    return None


def liability_rule(uuid: str) -> dict:
    row = db1("SELECT pay_percent,liability_deduct,invoice_deduct,adjust_deduct,liability_limit "
              "FROM t_adj_liability WHERE liability_uuid=%s AND deleted=0", (uuid,))
    if not row:
        raise RuntimeError("责任配置不存在: " + uuid)
    return {
        "payPercent": Decimal(str(row[0])), "deduct": Decimal(str(row[1])),
        "invoiceDeduct": Decimal(str(row[2])), "adjustDeduct": Decimal(str(row[3])),
        "limit": Decimal(str(row[4])),
    }


def independent_expected(amount: Decimal, rule: dict, snap: dict) -> Decimal:
    """独立重算（不调用被测引擎）：发票免赔→年度免赔→比例→调整免赔→责任控额。"""
    base = money(snap["base"])
    if base != amount:
        raise AssertionError(f"基数 != 票据金额: {base} != {amount}")
    effective = max(Decimal("0"), base - money(rule["invoiceDeduct"]) - money(rule["deduct"]))
    ratio = money(effective * rule["payPercent"] / Decimal("100"))
    ratio = max(Decimal("0"), ratio - money(rule["adjustDeduct"]))
    remaining = money(rule["limit"]) - money(snap.get("limitUsedBefore") or 0)
    return money(min(ratio, max(Decimal("0"), remaining)))


def main() -> None:
    gate_data_quality()
    upload = json.loads(UPLOAD.read_text(encoding="utf-8"))
    object_name = upload["objectName"]
    stamp = str(int(time.time() * 1000))[-9:]
    check("真实票据影像已上传 MinIO", bool(object_name), object_name)

    code, login = call("POST", "/api/v1/iam/login", body={"username": "admin", "password": "123456"})
    check("登录", code == 200, code)
    token = login["data"]["token"]

    # 1) 自动签收：真实证件号 + 票据金额 100
    code, signed = call("POST", "/api/v1/claims/sign", token, {
        "businessKey": "RTPA-BIZ-" + stamp,
        "signChannel": "API_PUSH",
        "claimAmount": int(REAL_INVOICE_AMOUNT),
        "caseElements": [{
            "claimNo": "RTPA-CLAIM-" + stamp,
            "policyNo": POLICY,
            "planId": PLAN_ID,
            "insuredName": "真实案件出险人",
            "insuredIdNo": REAL_CERT,
            "outInsureTime": "2026-04-07T00:00:00Z",
            "claimType": "OUTPATIENT",
            "sourceChannel": "REAL_TPA_CASE",
        }],
    }, {"Idempotency-Key": "rtpa-sign-" + stamp})
    check("自动签收（真实案件）", code == 200 and signed.get("data", {}).get("created"),
          (code, signed.get("message")))
    batch_id = str(signed["data"]["batchId"])
    case_id = wait_case(batch_id)
    check("自动建案", bool(case_id), batch_id)

    # 2) 自动初审 + 实名落库
    row = db1("SELECT status,stage,insured_id_hash,claim_amount FROM t_claim_case WHERE id=%s", (case_id,))
    check("自动初审已触发", row and row[0] == "AUTO_PRE_EXAMINING" and row[1] == "PRE_EXAM", row)
    check("实名落库（真实证件号，非假名化）", row and row[2] == REAL_CERT,
          {"db": row[2] if row else None, "expect": REAL_CERT})
    check("票据金额透传", row and money(row[3]) == REAL_INVOICE_AMOUNT, row[3] if row else None)

    # 3) 真实发票影像登记（用上传的真实票据 objectName，票号写进 originalName 留痕）
    code, ev = call("POST", f"/api/v1/claims/{case_id}/evidences", token, {
        "fileRef": object_name,
        "contentHash": upload["sha256"],
        "docType": "INVOICE",
        "verifyValid": "PASS",
        "originalName": f"真实发票{REAL_INVOICE_NO}_{REAL_ITEM}.jpg",
    }, {"Idempotency-Key": f"rtpa-ev-{stamp}"})
    check("真实发票影像登记", code in (200, 201), ev.get("message"))
    ev_row = db1("SELECT doc_type,file_ref,verify_valid FROM t_claim_evidence "
                 "WHERE claim_id=%s AND deleted=0 LIMIT 1", (case_id,))
    check("证据指向真实 MinIO 对象", ev_row and ev_row[1] == object_name, ev_row)

    # 4) 证据锁定 + 理算
    code, locked = call("POST", f"/api/v1/claims/{case_id}/evidences/lock", token)
    check("证据锁定", code == 200, locked.get("message"))
    code, adj = call("POST", f"/api/v1/claims/{case_id}/adjust", token)
    check("执行理算", code == 200 and (adj.get("data") or {}).get("calculationId"),
          (code, adj.get("message")))
    data = adj["data"]
    calc_id = str(data["calculationId"])

    # 5) 独立 oracle 逐分复核
    row = db1("SELECT total_amount,formula_hash,formula_snapshot,liability_uuid "
              "FROM t_adj_calculation WHERE id=%s", (calc_id,))
    check("快照落库", bool(row), calc_id)
    snap = json.loads(row[2])
    rule = liability_rule(row[3])
    expected = independent_expected(REAL_INVOICE_AMOUNT, rule, snap)
    actual = money(data["totalAmount"])
    check("独立重算金额一致（100×90%=90）", actual == expected,
          {"expected": str(expected), "actual": str(actual)})
    check("DB 总额一致", money(row[0]) == expected, row[0])
    check("快照 total 一致", money(snap["total"]) == expected, snap.get("total"))
    line_sum = sum((money(x["payout"]) for x in snap["lines"]), Decimal("0"))
    check("归因明细合计守恒", line_sum == expected, str(line_sum))

    # 6) 幂等
    code, again = call("POST", f"/api/v1/claims/{case_id}/adjust", token)
    check("重算幂等（金额）", code == 200 and money(again["data"]["totalAmount"]) == expected,
          (again.get("data") or {}).get("totalAmount"))
    code, fetched = call("GET", f"/api/v1/claims/{case_id}/adjust", token)
    check("重算幂等（哈希）", code == 200 and fetched["data"].get("formulaHash") == data.get("formulaHash"),
          {"first": data.get("formulaHash"), "second": (fetched.get("data") or {}).get("formulaHash")})

    # 7) 响应脱敏（真实证件号不得明文出现在详情）
    code, detail = call("GET", f"/api/v1/claims/{case_id}", token)
    check("详情响应无明文证件号", code == 200 and REAL_CERT not in json.dumps(detail, ensure_ascii=False),
          {"code": code})

    result = {
        "finishedAt": time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime()),
        "sourceCase": "TPA 266400019001（15 案完整性白名单唯一合格案）",
        "realFields": {
            "cert": REAL_CERT, "invoiceNo": REAL_INVOICE_NO, "invoiceAmount": str(REAL_INVOICE_AMOUNT),
            "invoiceItem": REAL_ITEM, "sourceAnomaly": "validAmount=800 > totalAmount=100，理算以票据 100 为准",
            "objectName": object_name,
        },
        "oracle": "Python Decimal 独立重算，不调用被测引擎；责任配置 E2E-POLICY-0001 payPercent=90%",
        "caseId": case_id, "calculationId": calc_id,
        "expected": str(expected), "actual": str(actual), "formulaHash": data.get("formulaHash"),
        "passed": sum(1 for c in CHECKS if c["pass"]),
        "failed": sum(1 for c in CHECKS if not c["pass"]),
        "checks": CHECKS,
    }
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"RESULT {result['passed']}/{len(CHECKS)} PASS -> {OUT}", flush=True)


if __name__ == "__main__":
    main()
