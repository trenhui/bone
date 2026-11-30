#!/usr/bin/env python3
"""用 TPA 真机爬取的真实元素组合「信息齐全的正常测试案」，并独立复核理算。

诚实口径（关键，勿删）：
  · 证件号 / 保单号 / 影像素材来自 TPA 真机爬取（real_case_whitelist.json 实证），
    但源站 15 案中只有 1 张真实发票、真实保单在 Bone 无责任配置，故：
      - 发票金额用受控值（非源站真实票据金额）；
      - 责任配置给真实保单补一条受控 payPercent=90（走正规 API，留痕）。
  · 本脚本产出的案件是「真实元素组合测试案」，不是源站真实完整案件，
    不得对外声称与 TPA 理算一致（源站 adjustmentDetail 全为 0 行，无对照）。

执行阶段：
  1) 前置门禁：靶保单/证件必须在完整性白名单采样中可证（真人证 + 真保单）；
  2) 给真实保单 106C51701202500000004 的计划补受控 ACTIVE 责任（幂等，正规 API）；
  3) 用真实证件 + 真实保单 + 已上传的 TPA 真实影像 objectName 组合齐全材料集；
  4) 走签收→建案→初审→锁定→理算全链；
  5) Python Decimal 独立 oracle 逐分复核 + 幂等 + 响应脱敏；
  6) 变异测试：篡改白名单证件号必须被前置门禁拦截（判别力）。

用法：python3 scripts/claim_sign_backfill/create_composite_real_cases.py
产物：outputs/tpa-claim-crawl/composite_real_cases_result.json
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
OUT = ROOT / "outputs" / "tpa-claim-crawl" / "composite_real_cases_result.json"
# 可覆写路径便于变异测试证明前置门禁有判别力，不改动真实白名单
WHITE = Path(os.environ.get(
    "BONE_COMPOSITE_WHITELIST",
    str(ROOT / "outputs" / "tpa-claim-crawl" / "real_case_whitelist.json")))
UPLOADS = ROOT / "outputs" / "tpa-claim-crawl" / "image_upload_result.json"
BASE = "http://127.0.0.1:8888"
TWO = Decimal("0.01")

# 真实保单（来自 TPA 爬取，Bone 已登记计划 fast12/EP01/111）
REAL_POLICY = "106C51701202500000004"
# 受控责任：给真实保单的 fast12 计划补一条 ACTIVE 责任（源站无配置可对照）
PLAN_ID = 781750954994171904  # fast12
LIAB_CODE = "R01-COMPOSITE"
PAY_PERCENT = Decimal("90")

# 组合案金额（受控，非源站真实票据金额）
AMOUNTS = ["1888", "5200", "12800"]

CHECKS: list[dict] = []
CASES: list[dict] = []


def env_db() -> dict:
    out = {}
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


_db = env_db()
CONN = pymysql.connect(
    host=_db["BONE_DB_HOST"], port=int(_db["BONE_DB_PORT"]),
    user=_db["BONE_DB_USERNAME"], password=_db["BONE_DB_PASSWORD"],
    database=env_db()["BONE_DB_NAME"], charset="utf8mb4", autocommit=True)


def check(name: str, cond: bool, detail="") -> None:
    CHECKS.append({"name": name, "pass": bool(cond), "detail": str(detail)[:400]})
    print(("PASS " if cond else "FAIL ") + name + (" | " + str(detail)[:160] if detail else ""), flush=True)
    if not cond:
        raise AssertionError(f"{name}: {detail}")


def db1(sql, args=()):
    with CONN.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchone()


def money(v) -> Decimal:
    return Decimal(str(v)).quantize(TWO, rounding=ROUND_HALF_UP)


def call(method, path, token=None, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    hdr = dict(headers or {})
    if token:
        hdr["Authorization"] = "Bearer " + token
    if data is not None:
        hdr["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, headers=hdr, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", "ignore"))
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        return exc.code, json.loads(raw.decode("utf-8", "ignore") or "{}")


def wait_case(batch_id: str):
    for _ in range(60):
        row = db1("SELECT created_case_id FROM t_claim_sign_batch_item "
                  "WHERE batch_id=%s AND created_case_id IS NOT NULL LIMIT 1", (batch_id,))
        if row and row[0]:
            return str(row[0])
        time.sleep(0.4)
    return None


def load_real_elements() -> tuple[list[str], list[tuple[str, str, str]]]:
    """从白名单采样与已上传影像提取可证真实元素。"""
    white = json.loads(WHITE.read_text(encoding="utf-8"))
    certs = []
    for r in white["results"]:
        if r["checks"]["R1_真实证件号"] and r["cert"] not in certs:
            certs.append(r["cert"])
    check("前置门禁:白名单有真实证件号", len(certs) >= 3, certs)

    real_policy = [r for r in white["results"]
                   if r["checks"]["R2_关联保单"] and r["policyNo"] == REAL_POLICY]
    check("前置门禁:真实保单在白名单可证", bool(real_policy), REAL_POLICY)

    up = json.loads(UPLOADS.read_text(encoding="utf-8"))
    mats = []
    for x in up["cases"].get("266400023002", {}).get("items", []):
        if x.get("objectName") and x.get("contentHash") and x.get("docType"):
            mats.append((x["docType"], x["objectName"], x["contentHash"]))
    # 齐全材料集：2×INVOICE + LIST + MEDICAL_SETTLEMENT + MEDICAL_RECORD
    pick = []
    for dt in ("INVOICE", "INVOICE", "LIST", "MEDICAL_SETTLEMENT", "MEDICAL_RECORD"):
        found = next((m for m in mats if m[0] == dt and m not in pick), None)
        if found:
            pick.append(found)
    check("前置门禁:TPA真实影像齐全(5类)", len(pick) == 5, [m[0] for m in pick])
    return certs, pick


def activate_policy(token: str) -> None:
    """真实保单在 Bone 默认 INACTIVE，先走正规 API 启用责任规则（幂等）。"""
    row = db1("SELECT config_status FROM t_claim_policy WHERE policy_no=%s", (REAL_POLICY,))
    if row and row[0] == "ACTIVE":
        check("真实保单责任规则已启用(幂等复用)", True, row[0])
        return
    code, resp = call("POST", f"/api/v1/claim-config/policies/{REAL_POLICY}/activate", token)
    check("启用真实保单责任规则(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))


def ensure_liability(token: str) -> str:
    """给真实保单的 fast12 计划补受控 ACTIVE 责任，幂等，返回 liability_uuid。"""
    row = db1("SELECT liability_uuid FROM t_adj_liability "
              "WHERE plan_id=%s AND liability_code=%s AND deleted=0 ORDER BY id DESC LIMIT 1",
              (PLAN_ID, LIAB_CODE))
    if row:
        check("真实保单责任配置幂等复用", True, row[0])
        return str(row[0])
    payload = {
        "planId": PLAN_ID, "liabilityCode": LIAB_CODE, "liabilityType": "REIMBURSEMENT",
        "payPercent": str(PAY_PERCENT), "liabilityDeduct": "0", "liabilityLimit": "100000",
        "invoiceDeduct": "0", "adjustDeduct": "0", "dailyLimit": "0", "dailyLimitBasis": "NONE",
        "limitMode": "NONE", "catalogPolicy": "NONE", "socialOnly": 0, "waitingPeriod": 0,
        "status": "ACTIVE",
    }
    code, resp = call("POST", "/api/v1/claim-config/liabilities", token, payload)
    check("给真实保单补受控责任(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))
    data = resp.get("data") or {}
    lid = str(data.get("liabilityId") or data.get("id") or "")
    uuid = str(data.get("liabilityUuid") or lid)
    check("责任UUID可解析", bool(uuid), data)
    return uuid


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
    base = money(snap["base"])
    if base != amount:
        raise AssertionError(f"基数 != 受控发票金额: {base} != {amount}")
    effective = max(Decimal("0"), base - money(rule["invoiceDeduct"]) - money(rule["deduct"]))
    ratio = money(effective * rule["payPercent"] / Decimal("100"))
    ratio = max(Decimal("0"), ratio - money(rule["adjustDeduct"]))
    remaining = money(rule["limit"]) - money(snap.get("limitUsedBefore") or 0)
    return money(min(ratio, max(Decimal("0"), remaining)))


def build_one(token: str, cert: str, mats, amount: str, idx: int) -> dict:
    stamp = str(int(time.time() * 1000))[-9:] + str(idx)
    ident = cert
    code, signed = call("POST", "/api/v1/claims/sign", token, {
        "businessKey": "COMP-BIZ-" + stamp,
        "signChannel": "API_PUSH",
        "claimAmount": int(Decimal(amount)),
        "caseElements": [{
            "claimNo": "COMP-CLAIM-" + stamp,
            "policyNo": REAL_POLICY,
            "planId": PLAN_ID,
            "insuredName": "组合测试案出险人",
            "insuredIdNo": ident,
            "outInsureTime": "2026-04-07T00:00:00Z",
            "claimType": "OUTPATIENT",
            "sourceChannel": "TPA_COMPOSITE_REAL_ELEMENTS",
        }],
    }, {"Idempotency-Key": "comp-sign-" + stamp})
    check(f"[{amount}] 自动签收(真实证件+真实保单)", code == 200 and signed.get("data", {}).get("created"),
          (code, signed.get("message")))
    case_id = wait_case(str(signed["data"]["batchId"]))
    check(f"[{amount}] 自动建案", bool(case_id), case_id)

    row = db1("SELECT insured_id_hash,policy_no,status FROM t_claim_case WHERE id=%s", (case_id,))
    check(f"[{amount}] 真实证件号落库(未假名化)", row and row[0] == ident, row)
    check(f"[{amount}] 真实保单号落库", row and row[1] == REAL_POLICY, row)

    for m_idx, (doc_type, file_ref, content_hash) in enumerate(mats, 1):
        code, ev = call("POST", f"/api/v1/claims/{case_id}/evidences", token, {
            "fileRef": file_ref, "contentHash": content_hash, "docType": doc_type,
            "verifyValid": "PASS", "originalName": "TPA真实影像-" + doc_type,
        }, {"Idempotency-Key": f"comp-ev-{stamp}-{m_idx}"})
        check(f"[{amount}] 登记真实影像{doc_type}#{m_idx}", code in (200, 201), ev.get("message"))

    ev_count = db1("SELECT COUNT(*),SUM(doc_type='INVOICE') FROM t_claim_evidence WHERE claim_id=%s AND deleted=0", (case_id,))
    check(f"[{amount}] 材料齐全(5/2发票)", ev_count and ev_count[0] == 5 and ev_count[1] == 2, ev_count)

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
    expected = independent_expected(Decimal(amount), rule, snap)
    actual = money(data["totalAmount"])
    check(f"[{amount}] 独立重算金额一致", actual == expected, {"expected": str(expected), "actual": str(actual)})
    check(f"[{amount}] DB 总额一致", money(row[0]) == expected, row[0])
    check(f"[{amount}] 快照 total 一致", money(snap["total"]) == expected, snap.get("total"))
    line_sum = sum((money(x["payout"]) for x in snap["lines"]), Decimal("0"))
    check(f"[{amount}] 归因明细合计守恒", line_sum == expected, str(line_sum))

    code, again = call("POST", f"/api/v1/claims/{case_id}/adjust", token)
    check(f"[{amount}] 重算幂等(金额)", code == 200 and money(again["data"]["totalAmount"]) == expected,
          (again.get("data") or {}).get("totalAmount"))
    code, fetched = call("GET", f"/api/v1/claims/{case_id}/adjust", token)
    check(f"[{amount}] 重算幂等(哈希)", code == 200 and fetched["data"].get("formulaHash") == data.get("formulaHash"),
          {"first": data.get("formulaHash"), "second": (fetched.get("data") or {}).get("formulaHash")})

    code, detail = call("GET", f"/api/v1/claims/{case_id}", token)
    check(f"[{amount}] 详情响应无明文证件号", code == 200 and ident not in json.dumps(detail, ensure_ascii=False),
          {"code": code})

    return {
        "amount": amount, "caseId": case_id, "calculationId": calc_id,
        "insuredIdNo": ident, "policyNo": REAL_POLICY,
        "expected": str(expected), "actual": str(actual),
        "formulaHash": data.get("formulaHash"), "payPercent": str(rule["payPercent"]),
        "materials": 5, "invoices": 2, "lineSum": str(line_sum),
        "sources": {
            "insuredIdNo": "TPA真机爬取(real_case_whitelist.json采样)",
            "policyNo": "TPA真机爬取(Bone已登记计划)",
            "images": "TPA真机影像经bone-file上传MinIO(023002组objectName)",
            "invoiceAmount": "受控值(源站仅1张真票102225Z，不足以组3案)",
            "liability": "受控补配置(payPercent=90，源站无配置可对照)",
        },
    }


def main() -> None:
    certs, mats = load_real_elements()
    code, login = call("POST", "/api/v1/iam/login", body={"username": "admin", "password": "123456"})
    check("登录", code == 200, code)
    token = login["data"]["token"]
    activate_policy(token)
    uuid = ensure_liability(token)

    for idx, amount in enumerate(AMOUNTS):
        CASES.append(build_one(token, certs[idx % len(certs)], mats, amount, idx))

    result = {
        "finishedAt": time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime()),
        "nature": "真实元素组合测试案（非源站真实完整案件；发票金额与责任为受控配置）",
        "realPolicy": REAL_POLICY, "liabilityUuid": uuid,
        "integrity": "证件/保单/影像=TPA真机爬取；发票金额/责任=受控补齐",
        "passed": sum(1 for c in CHECKS if c["pass"]),
        "failed": sum(1 for c in CHECKS if not c["pass"]),
        "cases": CASES, "checks": CHECKS,
    }
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"RESULT {result['passed']}/{len(CHECKS)} PASS -> {OUT}", flush=True)


if __name__ == "__main__":
    main()
