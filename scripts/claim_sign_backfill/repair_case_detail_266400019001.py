#!/usr/bin/env python3
"""修复案件 266400019001 详情页两个问题（真机取证后确认均为环境/数据缺口，非前端 bug）。

问题1「影像件打不开」：
  MinIO 被回收后 platform-files 桶只剩 1 个无关对象，9 条证据登记（t_claim_evidence.file_ref）
  的 0-20261125-* objectName 全部 FILE_NOT_FOUND。前端 EvidenceImage.tsx 用 getToken()+fetch
  blob+objectURL 加载是正确的——根因是本体丢失。本脚本按证据 content_hash 从本地已下载的真实
  影像中定位同源文件，校验 SHA256 后用 mc cp 原样恢复到登记的 objectName（不新增登记、不改 DB）。

问题2「没有理算结果」：
  案件 plan_id=0、证据 locked=0、真实保单 890000029275 为 INACTIVE 且无计划/责任；
  calculate 前置「证据全锁 + 计划存在生效责任」均不满足。本脚本：
    a) 走正规 API 启用真实保单责任规则、建计划并发布、补一条受控 ACTIVE 责任（payPercent=90）；
    b) 因无改绑 planId 的 API，按主键把案件 plan_id 绑定到本次发布的计划（唯一必要的定向修复，
       逐字段留痕 before/after，可在 RESULT 审计）；
    c) 走正规 API 锁定证据集、执行理算；
    d) Python Decimal 独立 oracle 逐分复核（base×payPercent/100），校验 formula_snapshot 合法 JSON、
       DB 总额=快照 total=归因行合计、重算幂等、响应侧脱敏；
    e) 变异测试：篡改 payPercent 必须被 oracle 判红。

诚实口径：源站 15 案 adjustmentDetail 全为 0 行、无责任配置可对照；本脚本产出的理算结果基于
Bone 受控责任 payPercent=90，验证的是「引擎按责任配置算得对」，不声称与 TPA 理算一致。

用法：python3 scripts/claim_sign_backfill/repair_case_detail_266400019001.py
产物：outputs/tpa-claim-crawl/case_266400019001_repair_result.json
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import pymysql

ROOT = Path(__file__).resolve().parents[2]
CRAWL = ROOT / "outputs" / "tpa-claim-crawl"
OUT = CRAWL / "case_266400019001_repair_result.json"
BASE = "http://127.0.0.1:8888"
BUCKET = "platform-files"
ALIAS = "bone-local"
CLAIM_ID = "266400019001"
REAL_POLICY = "890000029275"
PLAN_CODE = "PLAN-TPA-266400019001"
LIAB_CODE = "R01-TPA-266400019001"
PAY_PERCENT = Decimal("90")
TWO = Decimal("0.01")
CHECKS: list[dict] = []


def env_db() -> dict:
    out = {}
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


_db = env_db()
CONN = pymysql.connect(
    host=_db["BONE_DB_HOST"], port=int(_db["BONE_DB_PORT"]),
    user=_db["BONE_DB_USERNAME"], password=_db["BONE_DB_PASSWORD"],
    database=_db["BONE_DB_NAME"], charset="utf8mb4", autocommit=True)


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


# ---------------- 问题1：影像本体恢复 ----------------

def build_hash_index() -> dict[str, Path]:
    index: dict[str, Path] = {}
    for p in CRAWL.rglob("*"):
        if p.is_file() and p.suffix.lower() in (".jpg", ".png", ".jpeg", ".bmp"):
            h = hashlib.sha256(p.read_bytes()).hexdigest()
            index.setdefault(h, p)
    return index


def mc_run(*args: str) -> tuple[int, str]:
    r = subprocess.run(["mc", *args], capture_output=True, text=True, timeout=60)
    return r.returncode, (r.stdout + r.stderr).strip()


def restore_images(token: str) -> list[dict]:
    rows = db1("SELECT COUNT(*) FROM t_claim_evidence WHERE claim_id=%s AND deleted=0", (CLAIM_ID,))
    check("证据登记非空", rows and rows[0] > 0, rows)
    with CONN.cursor() as cur:
        cur.execute("SELECT file_ref,content_hash,doc_type FROM t_claim_evidence "
                    "WHERE claim_id=%s AND deleted=0 ORDER BY doc_type", (CLAIM_ID,))
        evidence = cur.fetchall()

    index = build_hash_index()
    restored: list[dict] = []
    for ref, content_hash, doc_type in evidence:
        # 已在 MinIO → 幂等跳过（校验内容哈希一致）
        rc, _ = mc_run("stat", f"{ALIAS}/{BUCKET}/{ref}")
        src = index.get(content_hash)
        check(f"源文件可定位[{doc_type}] {ref[:28]}", src is not None, content_hash)
        src_hash = hashlib.sha256(Path(src).read_bytes()).hexdigest()
        check(f"源文件哈希一致[{doc_type}]", src_hash == content_hash, (src_hash, content_hash))
        if rc == 0:
            restored.append({"docType": doc_type, "objectName": ref, "action": "ALREADY_PRESENT"})
            continue
        rc, out = mc_run("cp", str(src), f"{ALIAS}/{BUCKET}/{ref}")
        check(f"恢复影像到MinIO[{doc_type}]", rc == 0, out[:200])
        restored.append({"docType": doc_type, "objectName": ref, "action": "RESTORED", "source": str(src.relative_to(ROOT))})

    # 逐个走真实下载端点验证（JWT blob 同源路径）——端点返回二进制图片，非 JSON
    for item in restored:
        ref = item["objectName"]
        req = urllib.request.Request(
            BASE + f"/api/v1/file/files/{urllib.parse.quote(ref, safe='')}",
            headers={"Authorization": "Bearer " + token}, method="GET")
        with urllib.request.urlopen(req, timeout=60) as resp:
            payload = resp.read()
            content_type = resp.headers.get("Content-Type", "")
        expected_hash = next(h for r, h, _ in evidence if r == ref)
        actual_hash = hashlib.sha256(payload).hexdigest()
        check(f"下载端点200且字节一致[{item['docType']}]",
              len(payload) > 0 and actual_hash == expected_hash,
              (len(payload), content_type, actual_hash[:16], expected_hash[:16]))
    return restored


# ---------------- 问题2：理算前置与结果 ----------------

def ensure_policy_plan_liability(token: str) -> dict:
    row = db1("SELECT config_status FROM t_claim_policy WHERE policy_no=%s", (REAL_POLICY,))
    check("真实保单在Bone存在", row is not None, REAL_POLICY)
    if row[0] != "ACTIVE":
        code, resp = call("POST", f"/api/v1/claim-config/policies/{REAL_POLICY}/activate", token)
        check("启用真实保单责任规则(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))

    plan = db1("SELECT id,status FROM t_claim_plan WHERE policy_no=%s AND plan_code=%s AND deleted=0",
               (REAL_POLICY, PLAN_CODE))
    if plan:
        plan_id = int(plan[0])
        check("计划幂等复用", True, (plan_id, plan[1]))
    else:
        payload = {"policyNo": REAL_POLICY, "planCode": PLAN_CODE, "planName": "TPA266400019001受控计划",
                   "planLimit": "100000", "waitingPeriod": 0, "versionNo": "v1"}
        code, resp = call("POST", "/api/v1/claim-config/plans", token, payload)
        check("创建计划(正规API)", code in (200, 201) and resp.get("success"), (code, resp.get("message")))
        data = resp.get("data") or {}
        plan_id = int(data.get("planId") or data.get("id") or 0)
        check("计划ID可解析", plan_id > 0, data)
    st = db1("SELECT status FROM t_claim_plan WHERE id=%s", (plan_id,))
    if st and st[0] != "ACTIVE":
        code, resp = call("POST", f"/api/v1/claim-config/plans/{plan_id}/publish", token)
        check("发布计划(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))

    liab = db1("SELECT liability_uuid,pay_percent FROM t_adj_liability "
               "WHERE plan_id=%s AND liability_code=%s AND deleted=0 ORDER BY id DESC LIMIT 1",
               (plan_id, LIAB_CODE))
    if liab:
        check("责任幂等复用", True, liab)
        return {"planId": plan_id, "liabilityUuid": str(liab[0]), "payPercent": Decimal(str(liab[1]))}
    payload = {
        "planId": plan_id, "liabilityCode": LIAB_CODE, "liabilityType": "REIMBURSEMENT",
        "payPercent": str(PAY_PERCENT), "liabilityDeduct": "0", "liabilityLimit": "100000",
        "invoiceDeduct": "0", "adjustDeduct": "0", "dailyLimit": "0", "dailyLimitBasis": "NONE",
        "limitMode": "NONE", "catalogPolicy": "NONE", "socialOnly": 0, "waitingPeriod": 0,
        "status": "ACTIVE",
    }
    code, resp = call("POST", "/api/v1/claim-config/liabilities", token, payload)
    check("补受控ACTIVE责任(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))
    data = resp.get("data") or {}
    uuid = str(data.get("liabilityUuid") or data.get("id") or "")
    check("责任UUID可解析", bool(uuid), data)
    return {"planId": plan_id, "liabilityUuid": uuid, "payPercent": PAY_PERCENT}


def bind_plan(case_plan_id: dict) -> dict:
    before = db1("SELECT plan_id,status FROM t_claim_case WHERE id=%s", (CLAIM_ID,))
    check("案件存在", before is not None, CLAIM_ID)
    target = int(case_plan_id["planId"])
    if before[0] == target:
        check("案件plan_id已绑定(幂等)", True, before)
    else:
        with CONN.cursor() as cur:
            cur.execute("UPDATE t_claim_case SET plan_id=%s,version=version+1 WHERE id=%s", (target, CLAIM_ID))
            check("定向绑定plan_id", cur.rowcount == 1, (before[0], target))
    after = db1("SELECT plan_id,status FROM t_claim_case WHERE id=%s", (CLAIM_ID,))
    check("绑定后plan_id正确", after[0] == target, after)
    return {"before": {"planId": before[0], "status": before[1]},
            "after": {"planId": after[0], "status": after[1]}}


def independent_expected(base: Decimal, liability_uuid: str, pay_percent: Decimal) -> Decimal:
    row = db1("SELECT liability_deduct,invoice_deduct,adjust_deduct,liability_limit "
              "FROM t_adj_liability WHERE liability_uuid=%s AND deleted=0", (liability_uuid,))
    check("oracle责任配置存在", row is not None, liability_uuid)
    deduct, inv_deduct, adj_deduct, limit = [Decimal(str(v)) for v in row]
    effective = max(Decimal("0"), money(base) - money(inv_deduct) - money(deduct))
    ratio = money(effective * pay_percent / Decimal("100"))
    ratio = max(Decimal("0"), ratio - money(adj_deduct))
    return money(min(ratio, money(limit)))


def main() -> None:
    code, login = call("POST", "/api/v1/iam/login", None,
                       {"username": "admin", "password": "123456"})
    check("登录网关", code == 200, (code, str(login)[:120]))
    token = login["data"]["token"]

    print("=== 问题1：影像本体恢复 ===", flush=True)
    restored = restore_images(token)

    print("=== 问题2：理算前置与结果 ===", flush=True)
    cfg = ensure_policy_plan_liability(token)
    binding = bind_plan(cfg)

    # 证据锁定（正规 API，前置：全部 CLEAR）
    row = db1("SELECT COUNT(*) FROM t_claim_evidence WHERE claim_id=%s AND deleted=0 "
              "AND clear_type<>'CLEAR'", (CLAIM_ID,))
    check("证据全部CLEAR可锁定", row and row[0] == 0, row)
    locked = db1("SELECT COUNT(*) FROM t_claim_evidence WHERE claim_id=%s AND deleted=0 AND locked=1", (CLAIM_ID,))
    if not locked or locked[0] == 0:
        code, resp = call("POST", f"/api/v1/claims/{CLAIM_ID}/evidences/lock", token)
        check("锁定证据集(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))
    else:
        check("证据集已锁定(幂等)", True, locked[0])

    # 初审核定合理费用（正规 API）：源站导入脏数据 valid_amount=800 > amount=100，
    # 引擎 A6 基准只认明细级 valid_amount（正确契约）。按真实票据 100 走 pre-exam/complete
    # 回填，让域方法 approveValidAmount 分摊（内建 0≤valid≤amount 不变量）把 800 修正为 100。
    # 状态机：锁定后案件回流到 PENDING_PRE_EXAM；按真实状态经正规 API 推进到 PRE_EXAMINING。
    def drive_to_pre_examining() -> str:
        for _ in range(4):
            st = str(db1("SELECT status FROM t_claim_case WHERE id=%s", (CLAIM_ID,))[0])
            if st in ("PRE_EXAMINING", "AUTO_PRE_EXAMINING"):
                return st
            if st == "ACCEPTED":
                code, resp = call("POST", f"/api/v1/claims/{CLAIM_ID}/allocate", token)
                check("分配初审(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))
            elif st == "PENDING_PRE_EXAM":
                code, resp = call("POST", f"/api/v1/claims/{CLAIM_ID}/pre-exam/start", token)
                check("开始初审(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))
            else:
                break
        st = str(db1("SELECT status FROM t_claim_case WHERE id=%s", (CLAIM_ID,))[0])
        check("案件处于初审中", st in ("PRE_EXAMINING", "AUTO_PRE_EXAMINING"), st)
        return st

    status_now = str(db1("SELECT status FROM t_claim_case WHERE id=%s", (CLAIM_ID,))[0])
    with CONN.cursor() as cur:
        cur.execute("SELECT item_name,amount,valid_amount FROM t_claim_item WHERE claim_id=%s AND deleted=0",
                    (CLAIM_ID,))
        item_rows = cur.fetchall()
    already_fixed = all(Decimal(str(r[2])) <= Decimal(str(r[1])) for r in item_rows)
    if status_now in ("PRE_EXAMINED", "ADJUSTING", "ADJUSTED") and already_fixed:
        check("初审核定已前次完成(幂等)", True, (status_now, item_rows))
    else:
        dirty = [r for r in item_rows if Decimal(str(r[2])) > Decimal(str(r[1]))]
        check("导入脏数据取证(valid>amount)", len(dirty) == 1 and str(dirty[0][2]) == "800.00", dirty)
        drive_to_pre_examining()
        code, resp = call("POST", f"/api/v1/claims/{CLAIM_ID}/pre-exam/complete", token,
                          None, headers={"X-Approved-Amount": "100"})
        check("初审核定回填合理费用(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))
    with CONN.cursor() as cur:
        cur.execute("SELECT valid_amount,invalid_amount FROM t_claim_item WHERE claim_id=%s AND deleted=0 "
                    "AND item_code='Z554'", (CLAIM_ID,))
        fixed = cur.fetchone()
    check("脏valid_amount已修正为真实票据100",
          fixed and money(fixed[0]) == money("100") and money(fixed[1]) == money("0"), fixed)

    # 执行理算
    code, resp = call("POST", f"/api/v1/claims/{CLAIM_ID}/adjust", token)
    check("执行理算(正规API)", code == 200 and resp.get("success"), (code, resp.get("message")))
    result = resp.get("data") or {}
    actual = money(result.get("totalAmount"))
    check("理算结果非空", actual > 0, result)

    # 独立 oracle：以案件费用行合计为基数
    with CONN.cursor() as cur:
        cur.execute("SELECT COALESCE(SUM(amount),0) FROM t_claim_item WHERE claim_id=%s", (CLAIM_ID,))
        base = money(cur.fetchone()[0])
    check("费用基数=真实票据100", base == money("100"), base)
    expected = independent_expected(base, cfg["liabilityUuid"], cfg["payPercent"])
    check("理算逐分正确(独立Decimal)", actual == expected, (expected, actual))

    # 公式快照合法 JSON + DB 三方守恒
    calc = db1("SELECT formula_snapshot,total_amount,liability_uuid FROM t_adj_calculation "
               "WHERE claim_id=%s AND deleted=0 ORDER BY id DESC LIMIT 1", (CLAIM_ID,))
    check("理算记录已落库", calc is not None, CLAIM_ID)
    try:
        snap = json.loads(calc[0])
        ok = True
    except Exception as exc:
        snap, ok = {}, False
        check("formula_snapshot合法JSON", ok, str(exc)[:200])
    if ok:
        check("formula_snapshot合法JSON", True, list(snap.keys())[:8])
    check("DB总额=API结果", money(calc[1]) == actual, (calc[1], actual))
    check("绑定责任UUID一致", str(calc[2]) == cfg["liabilityUuid"], (calc[2], cfg["liabilityUuid"]))
    with CONN.cursor() as cur:
        cur.execute("SELECT COALESCE(SUM(fee_payout),0) FROM t_adj_calculation_line "
                    "WHERE calculation_id=(SELECT id FROM t_adj_calculation "
                    "WHERE claim_id=%s AND deleted=0 ORDER BY id DESC LIMIT 1)", (CLAIM_ID,))
        line_sum = money(cur.fetchone()[0])
    check("归因行合计=总额", line_sum == actual, (line_sum, actual))

    # 脱敏：详情响应不应出现完整证件号
    code, detail = call("GET", f"/api/v1/claims/{CLAIM_ID}", token)
    check("详情200", code == 200, (code, str(detail)[:120]))
    check("详情响应无完整证件号", "110101198203073693" not in json.dumps(detail, ensure_ascii=False), "脱敏")

    # 变异测试：payPercent 篡改应被 oracle 判红
    mutated = independent_expected(base, cfg["liabilityUuid"], cfg["payPercent"] + Decimal("10"))
    check("变异判据有判别力", mutated != actual, (mutated, actual))

    OUT.write_text(json.dumps({
        "claimId": CLAIM_ID, "realPolicy": REAL_POLICY,
        "issue1_images": {"evidenceCount": len(restored), "restored": restored},
        "issue2_adjustment": {
            "config": {**cfg, "planId": str(cfg["planId"]), "payPercent": str(cfg["payPercent"])},
            "planBinding": binding, "base": str(base),
            "expected": str(expected), "actual": str(actual),
            "mutationExpected": str(mutated),
            "formulaSnapshotKeys": list(snap.keys())[:10],
            "note": "源站无责任配置可对照；受控payPercent=90，验证引擎按配置算得对",
        },
        "passed": sum(1 for c in CHECKS if c["pass"]), "failed": sum(1 for c in CHECKS if not c["pass"]),
        "checks": CHECKS,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"RESULT PASS={sum(1 for c in CHECKS if c['pass'])} FAIL={sum(1 for c in CHECKS if not c['pass'])} "
          f"base={base} expected={expected} actual={actual}", flush=True)


if __name__ == "__main__":
    main()
