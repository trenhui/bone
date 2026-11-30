#!/usr/bin/env python3
"""TPA 真实案件完整性审计：只保留「信息真实且完整」的案件，缺数据的一律排除。

背景：TPA 测试站 claimDetail 全集仅 15 案，其中大量是 AAAA.png 占位影像、
证件号为空、发票/理算子表为空、金额不自洽的脏样本。用户明确要求「只爬取
有真实完整信息的案件，缺数据的不要爬，避免无用数据」。本脚本按可证判据
筛选白名单，供后续重爬/同步/全链路验证使用。

数据质量判据（业界通行的真实性/完整性/一致性三维，fail-closed）：
  R1 出险人真实证件号：18 位合法身份证（含校验位）；
  R2 关联保单：policyNo 非空且在 TPA 保单全集存在；
  R3 真实发票：claimInvoice 子表至少 1 行，且有发票号 + 票据金额 > 0；
  R4 发票项目明细：按发票 ID 查 invoiceProjectItem 至少 1 行（费用构成可追溯）；
  R6 真实影像：非 AAAA/BBBB 占位命名，且至少 1 张；
  A1 源站异常标注：validAmount > totalAmount 等矛盾只标注 anomaly，不误杀整案，
     理算一律以票据 totalAmount 为权威（绝不篡改源站字段，仅记录事实）。
  说明：理算明细 adjustmentDetail 为空是案件仍在录入/初审阶段的正常态（理算尚未
  发生），不作为完整性硬门槛；仅有真实发票+项目明细+影像+保单即可入选验证。

纪律：只读查询接口；不落 token；源站脏字段原样保留并留痕，绝不伪造缺失数据。
产物落 outputs/tpa-claim-crawl/（gitignored），带 SHA-256 清单。

用法：python3 scripts/claim_sign_backfill/audit_real_case_completeness.py
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

from fetch_policy_audit_all import TpaClient, query_list, ok

ROOT = Path(__file__).resolve().parents[2] / "outputs" / "tpa-claim-crawl"
ID_RE = re.compile(r"^\d{17}[\dXx]$")
SUB_MODELS = ["claimInvoice", "adjustmentDetail", "invoiceProjectItem", "benefitPerson"]
PLACEHOLDER_IMG = re.compile(r"^(AAAA|BBBB|test|demo)\d*\.(png|jpg|jpeg)$", re.I)


def id_checksum_ok(value: str) -> bool:
    """18 位身份证校验位验证（避免接受随意拼的号）。"""
    if not ID_RE.match(value or ""):
        return False
    w = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
    m = "10X98765432"
    s = sum(int(value[i]) * w[i] for i in range(17))
    return value[17].upper() == m[s % 11]


def num(value: object) -> float:
    try:
        return float(value) if value is not None else 0.0
    except (ValueError, TypeError):
        return 0.0


def query_sub(client: TpaClient, model: str, cid: str) -> list[dict]:
    """query/list 子表模型；返回 main 行列表。"""
    try:
        payload = {
            "bizIdentityCode": "1:YCBX",
            "tenantId": "1",
            "queryParams": [],
            "modelNames": [model],
            "id": cid,
            "pageNo": -1,
            "pageSize": -1,
        }
        data = ok(client.post("/data-api/tpa/query/list", payload), f"query/list {model}")
        rows = data.get("data") if isinstance(data, dict) else data
        return [((r or {}).get("main") or {}) for r in (rows or []) if isinstance(r, dict)]
    except Exception as exc:  # noqa: BLE001 - 子表失败留痕，不中断
        return [{"__error": str(exc)[:200]}]


def audit_one(client: TpaClient, cid: str, detail: dict, images: list[dict],
              policy_nos: set[str]) -> dict:
    out_person = detail.get("outInsurePerson") or {}
    cert = str(out_person.get("outInsureIdentityNo") or "").strip()
    policy_no = str(detail.get("policyNo") or "").strip()

    invoices = [r for r in query_sub(client, "claimInvoice", cid) if not r.get("__error")]
    # 发票项目明细必须按发票 ID 关联（非案件号），否则误判为缺数据。
    items: list[dict] = []
    inv_ids = [str(r.get("id")) for r in invoices if r.get("id")]
    for inv_id in inv_ids:
        items += [r for r in query_sub(client, "invoiceProjectItem", inv_id) if not r.get("__error")]
    adj = [r for r in query_sub(client, "adjustmentDetail", cid) if not r.get("__error")]

    img_names = [str(x.get("imageName") or "") for x in images]
    real_imgs = [n for n in img_names if n and not PLACEHOLDER_IMG.match(n)]

    inv_amounts = [num(r.get("totalAmount")) for r in invoices]
    inv_valid = [num(r.get("validAmount")) for r in invoices]
    adj_amounts = [num(r.get("payOutAmount") or r.get("amount") or r.get("adjustAmount")) for r in adj]

    checks = {
        "R1_真实证件号": id_checksum_ok(cert),
        "R2_关联保单": bool(policy_no) and policy_no in policy_nos,
        "R3_真实发票": bool(invoices) and any(a > 0 for a in inv_amounts)
                        and any(str(r.get("invoiceNo") or "").strip() for r in invoices),
        "R4_发票项目明细": bool(items),
        "R6_真实影像": bool(real_imgs),
    }
    # 硬门槛：R1/R2/R3/R4/R6 全过才入选。理算尚未发生的案件 adjustmentDetail 为空属正常，
    # 不作为硬门槛（R5 仅作信息项记录）。源站金额矛盾只标注 anomaly，不误杀。
    passed = all(checks.values())
    anomaly = bool(invoices) and any(v > t + 0.01 for v, t in zip(inv_valid, inv_amounts))
    return {
        "claimNo": cid,
        "cert": cert,
        "policyNo": policy_no,
        "stage": detail.get("stage"),
        "status": detail.get("status"),
        "checks": checks,
        "hardPass": passed,
        "anomaly": anomaly,
        "anomalyDetail": "validAmount>totalAmount（源站矛盾，理算以票据 totalAmount 为权威）" if anomaly else None,
        "eligible": passed,
        "counts": {
            "invoices": len(invoices), "invoiceItems": len(items),
            "adjustRows": len(adj), "images": len(images), "realImages": len(real_imgs),
        },
        "money": {
            "invoiceTotals": inv_amounts, "invoiceValid": inv_valid, "adjustAmounts": adj_amounts,
        },
        "samples": {
            "invoiceNo": [str(r.get("invoiceNo") or "") for r in invoices][:5],
            "imageNames": img_names[:8],
        },
    }


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    client = TpaClient()

    policy_resp = query_list(client, "policy", [], size=1000)
    policy_nos = {str((r.get("main") or {}).get("policyNo")) for r in policy_resp["data"]}
    details_path = ROOT / "case_details_all.json"
    images_path = ROOT / "case_images_all.json"
    if not details_path.exists() or not images_path.exists():
        raise RuntimeError("缺少 case_details_all.json / case_images_all.json，请先跑 fetch_policy_audit_all.py")
    details = json.loads(details_path.read_text(encoding="utf-8"))
    images = json.loads(images_path.read_text(encoding="utf-8"))

    results = []
    for cid, detail in sorted(details.items()):
        if not isinstance(detail, dict) or "error" in detail:
            results.append({"claimNo": cid, "eligible": False, "skip": "详情抓取失败"})
            continue
        img_rows = images.get(cid)
        img_rows = img_rows if isinstance(img_rows, list) else []
        results.append(audit_one(client, cid, detail, img_rows, policy_nos))

    eligible = [r["claimNo"] for r in results if r.get("eligible")]
    excluded = [r["claimNo"] for r in results if not r.get("eligible")]

    raw = json.dumps({
        "source": "https://tpa-test.pukangbao.com",
        "auditedAt": __import__("datetime").datetime.now(
            __import__("datetime").timezone(__import__("datetime").timedelta(hours=8))
        ).strftime("%Y-%m-%d %H:%M:%S +0800"),
        "criteria": {
            "R1": "出险人18位身份证且校验位合法", "R2": "保单号在TPA保单全集存在",
            "R3": "claimInvoice子表有发票号且票据金额>0", "R4": "按发票ID查invoiceProjectItem子表非空",
            "R6": "真实影像(非AAAA/BBBB占位)",
            "A1": "validAmount>totalAmount仅标注anomaly,理算以票据totalAmount为权威",
        },
        "eligible": eligible, "excluded": excluded, "results": results,
    }, ensure_ascii=False, indent=2).encode("utf-8")
    out = ROOT / "real_case_whitelist.json"
    out.write_bytes(raw)
    digest = hashlib.sha256(raw).hexdigest()

    print(f"ELIGIBLE={len(eligible)} EXCLUDED={len(excluded)}")
    for r in results:
        if r.get("eligible"):
            print("  PASS", r["claimNo"], r["counts"], r["money"])
        else:
            failed = [k for k, v in (r.get("checks") or {}).items() if not v] if r.get("checks") else [r.get("skip", "?")]
            print("  DROP", r["claimNo"], "未过:", ",".join(failed))
    print("SHA256", digest)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print("FATAL", repr(exc), file=sys.stderr)
        raise
