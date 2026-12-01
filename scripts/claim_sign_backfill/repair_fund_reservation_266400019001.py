#!/usr/bin/env python3
"""修复案件 266400019001 资金链：开户 + 建结算单（软占），并独立复核三值守恒与并发幂等。

背景（取证）：该案理算已得 ¥90.00（FROZEN），但
  · settle_order 0 行 ⇒ 资金流程从未启动；
  · t_quota_account 0 行 ⇒ 个人账与责任账均未开立；
  · t_quota_transaction 0 行 ⇒ 从未软占。
因此资金页的 A5 三值全 0 是「未开户」，不是「额度为 0」，更不是理算引擎漏扣。

设计边界：
  · 理算端点不自动建单——资金是逐案受保护动作，必须人工发起；本脚本只做「建单软占」，
    不做审核通过/复核放行/支付，不代替人工终审。
  · 全部写操作走正规 API（开户 / 建单），不直接改库；失败即停（check 抛错）。
  · 幂等：开户按 (被保人, 保单, 计划, 年度, 维度, 责任) 同键复用；建单按 (claim, attempt) 复用。
  · 三值不变量由独立 Decimal oracle 复核：available = initial - claimed - frozen，
    且 frozen + claimed + available == initial；软占流水 before→after 必须为 +90。

用法：python3 scripts/claim_sign_backfill/repair_fund_reservation_266400019001.py
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path

import pymysql

ROOT = Path(__file__).resolve().parents[2]
BASE = "http://localhost:8888"
CLAIM_ID = 266400019001
ATTEMPT = 1
PERSONAL_INITIAL = Decimal("100000.00")
LIABILITY_INITIAL = Decimal("100000.00")
EXPECTED_FROZEN = Decimal("90.00")
TWO = Decimal("0.01")

CHECKS: list[dict] = []


def env_db() -> dict:
    out: dict[str, str] = {}
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


_db = env_db()
CONN = pymysql.connect(
    host=_db["BONE_DB_HOST"],
    port=int(_db["BONE_DB_PORT"]),
    user=_db["BONE_DB_USERNAME"],
    password=_db["BONE_DB_PASSWORD"],
    database=_db["BONE_DB_NAME"],
    charset="utf8mb4",
    autocommit=True,
)


def check(name: str, cond: bool, detail="") -> None:
    CHECKS.append({"name": name, "pass": bool(cond), "detail": str(detail)[:400]})
    print(
        ("PASS " if cond else "FAIL ") + name + (" | " + str(detail)[:180] if detail else ""),
        flush=True,
    )
    if not cond:
        raise AssertionError(f"{name}: {detail}")


def db1(sql: str, args=()):
    with CONN.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchone()


def dball(sql: str, args=()):
    with CONN.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchall()


def money(v) -> Decimal:
    return Decimal(str(v)).quantize(TWO)


def call(method: str, path: str, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    hdr = {}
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


def account_row(case: tuple, quota_type: str, liability_uuid: str, quota_year: int):
    return db1(
        "SELECT id,quota_type,liability_uuid,quota_initial,quota_claimed,quota_frozen,"
        "deductible_used,cap_used,version FROM t_quota_account "
        "WHERE insured_id_hash=%s AND policy_no=%s AND plan_id=%s AND quota_year=%s "
        "AND quota_type=%s AND liability_uuid=%s AND deleted=0",
        (case[0], case[1], case[2], quota_year, quota_type, liability_uuid),
    )


def verify_account(row, label: str, initial: Decimal) -> None:
    check(f"{label}账户存在", row is not None, row)
    if row is None:
        return
    init, claimed, frozen = money(row[3]), money(row[4]), money(row[5])
    available = init - claimed - frozen
    check(f"{label}初始额度正确", init == initial, (init, initial))
    check(f"{label}软占金额=90", claimed == 0 and frozen == EXPECTED_FROZEN, (claimed, frozen))
    check(
        f"{label}三值守恒(available=initial-claimed-frozen)",
        available >= 0 and claimed + frozen + available == init,
        (init, claimed, frozen, available),
    )


def concurrent_creates(token: str):
    """同一 attempt 并发重放；仅用于验证幂等，不制造新一轮占额。"""
    with ThreadPoolExecutor(max_workers=2) as pool:
        return list(
            pool.map(
                lambda _: call(
                    "POST",
                    f"/api/v1/claims/{CLAIM_ID}/settlement",
                    token,
                    {"attempt": ATTEMPT, "accountType": "PERSONAL"},
                ),
                range(2),
            )
        )


def main() -> None:
    code, login = call("POST", "/api/v1/iam/login", None, {"username": "admin", "password": "123456"})
    check("登录网关", code == 200 and login.get("success"), (code, str(login)[:160]))
    token = login["data"]["token"]

    print("=== 取证：理算有结果但资金未启动 ===", flush=True)
    case = db1(
        "SELECT insured_id_hash,policy_no,plan_id,status FROM t_claim_case "
        "WHERE id=%s AND deleted=0",
        (CLAIM_ID,),
    )
    check("案件行键齐全", case is not None and all(case[:3]), case)
    adj = db1(
        "SELECT total_amount,result_status,liability_uuid,shared_code FROM t_adj_calculation "
        "WHERE claim_id=%s AND deleted=0 ORDER BY id DESC LIMIT 1",
        (CLAIM_ID,),
    )
    check("最新理算FROZEN", adj is not None and adj[1] == "FROZEN", adj)
    check("理算金额=90", adj is not None and money(adj[0]) == EXPECTED_FROZEN, adj)
    liability_uuid = str(adj[2])
    check("责任UUID非空且非共享", bool(liability_uuid) and not adj[3], (liability_uuid, adj[3]))

    code, quota_before = call("GET", f"/api/v1/claims/{CLAIM_ID}/quota", token)
    check("修复前额度摘要可读", code == 200 and quota_before.get("success"), (code, quota_before.get("message")))
    if quota_before["data"]["opened"] is False:
        check("修复前确为未开户(opened=false)", True, quota_before["data"])
    else:
        # 幂等重放：已开户且已软占时直接进入复核，不把"已经修好"误报成失败。
        check("额度账户已开立(幂等重放)", True, quota_before["data"])
    quota_year = int(quota_before["data"].get("quotaYear") or 2026)

    print("=== 修复1：正规API开户（个人账 + 责任账）===", flush=True)
    accounts = [
        ("PERSONAL", "", PERSONAL_INITIAL),
        ("LIABILITY_CAP", liability_uuid, LIABILITY_INITIAL),
    ]
    for quota_type, liab_uuid, initial in accounts:
        payload = {
            "insuredIdHash": case[0],
            "policyNo": case[1],
            "planId": case[2],
            "quotaYear": 0,
            "quotaType": quota_type,
            "liabilityUuid": liab_uuid,
            "quotaInitial": str(initial),
            "remark": "266400019001 资金软占修复：按保单计划限额开立（幂等）",
        }
        code, resp = call("POST", "/api/v1/claim-config/quota-accounts", token, payload)
        check(
            f"开户 {quota_type}(正规API,幂等)",
            code in (200, 201) and resp.get("success"),
            (code, resp.get("message"), resp.get("data")),
        )
        row = account_row(case, quota_type, liab_uuid, quota_year)
        check(f"开户 {quota_type} 已落库", row is not None, row)

    print("=== 修复2：建结算单（软占 ¥90，不做审核/支付）===", flush=True)
    code, resp = call(
        "POST",
        f"/api/v1/claims/{CLAIM_ID}/settlement",
        token,
        {"attempt": ATTEMPT, "accountType": "PERSONAL"},
    )
    check("建结算单(正规API)", code in (200, 201) and resp.get("success"), (code, resp.get("message")))
    order = resp.get("data") or {}
    check("结算单号=SO{claim}-{attempt}", order.get("settlementNo") == f"SO{CLAIM_ID}-{ATTEMPT}", order)
    check("结算金额=90", money(order.get("amount")) == EXPECTED_FROZEN, order)
    check("状态=SOFT_RESERVED", order.get("fundingStage") == "SOFT_RESERVED", order)

    print("=== 独立复核：三值守恒 + 双账软占流水 ===", flush=True)
    orders = dball(
        "SELECT settlement_no,amount,funding_stage,attempt FROM settle_order "
        "WHERE claim_id=%s AND deleted=0",
        (CLAIM_ID,),
    )
    check("结算单唯一", len(orders) == 1, orders)
    personal = account_row(case, "PERSONAL", "", quota_year)
    liability = account_row(case, "LIABILITY_CAP", liability_uuid, quota_year)
    verify_account(personal, "个人账", PERSONAL_INITIAL)
    verify_account(liability, "责任账", LIABILITY_INITIAL)

    txns = dball(
        "SELECT quota_account_id,direction,txn_type,amount,before_amount,after_amount,idempotency_key "
        "FROM t_quota_transaction WHERE claim_id=%s AND deleted=0 ORDER BY id",
        (CLAIM_ID,),
    )
    soft = [t for t in txns if t[1] == "OCCUPY" and t[2] == "SOFT"]
    check("双账各一条SOFT流水", len(soft) == 2, soft)
    check(
        "软占金额与前后值一致(+90)",
        all(
            money(t[3]) == EXPECTED_FROZEN and money(t[5]) - money(t[4]) == EXPECTED_FROZEN
            for t in soft
        ),
        soft,
    )
    check(
        "软占落在两本不同账户",
        {t[0] for t in soft} == {personal[0], liability[0]},
        ([t[0] for t in soft], personal[0], liability[0]),
    )
    check("流水幂等键唯一", len({t[6] for t in soft}) == 2, [t[6] for t in soft])

    code, quota_after = call("GET", f"/api/v1/claims/{CLAIM_ID}/quota", token)
    check("修复后额度摘要可读", code == 200 and quota_after.get("success"), (code, quota_after.get("message")))
    q = quota_after.get("data") or {}
    check("页面侧 opened=true", q.get("opened") is True, q)
    check(
        "页面侧三值=100000/0/90/99910",
        (
            money(q.get("initial")) == PERSONAL_INITIAL
            and money(q.get("claimed")) == 0
            and money(q.get("frozen")) == EXPECTED_FROZEN
            and money(q.get("available")) == PERSONAL_INITIAL - EXPECTED_FROZEN
        ),
        q,
    )
    check("页面侧可见软占流水", len(q.get("transactions") or []) >= 1, q.get("transactions"))

    print("=== 并发安全：同 attempt 重复/并发建单不多扣 ===", flush=True)
    before_frozen = money(account_row(case, "PERSONAL", "", quota_year)[5])
    before_txns = len(dball("SELECT id FROM t_quota_transaction WHERE claim_id=%s AND deleted=0", (CLAIM_ID,)))
    for label, codes in [
        ("重复建单", [call("POST", f"/api/v1/claims/{CLAIM_ID}/settlement", token,
                       {"attempt": ATTEMPT, "accountType": "PERSONAL"})]),
        ("并发建单", concurrent_creates(token)),
    ]:
        check(f"{label}均成功且结算单相同",
              all(c in (200, 201) and r.get("success") and
                  (r.get("data") or {}).get("settlementNo") == f"SO{CLAIM_ID}-{ATTEMPT}"
                  for c, r in codes),
              [(c, r.get("message")) for c, r in codes])
    after_frozen = money(account_row(case, "PERSONAL", "", quota_year)[5])
    after_txns = len(dball("SELECT id FROM t_quota_transaction WHERE claim_id=%s AND deleted=0", (CLAIM_ID,)))
    check("重复/并发后冻结额仍=90(不多扣)", after_frozen == before_frozen == EXPECTED_FROZEN,
          (before_frozen, after_frozen))
    check("重复/并发后流水条数不变", after_txns == before_txns, (before_txns, after_txns))

    print(
        json.dumps(
            {
                "claimId": CLAIM_ID,
                "settlementNo": order.get("settlementNo"),
                "fundingStage": order.get("fundingStage"),
                "personalFrozen": str(after_frozen),
                "liabilityFrozen": str(money(account_row(case, "LIABILITY_CAP", liability_uuid, quota_year)[5])),
                "checks": len(CHECKS),
                "allPass": all(c["pass"] for c in CHECKS),
                "nextManualActions": ["audit-pass", "review-confirm(大额)", "pay"],
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAILED: {exc}", file=sys.stderr)
        raise
