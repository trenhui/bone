#!/usr/bin/env python3
"""保单配置页结构化筛选的接口级独立复核（只走真实网关 API）。

对照 TPA 团险保单列表借鉴的五个结构化条件：保单号精确、保司保单号精确、
保险公司模糊、投保公司模糊、生效起/止区间。判据不是"接口 200"，而是：

1. list 的 total/records 与条件真实一致（不是前端本地过滤）；
2. count 与 records 同口径，分页不会"页面 3 条、总数 300 条"；
3. export 与 list 共用筛选：导出行数 == list.total；
4. 空白不看做过滤条件；非法/倒置时间被拒，不把脏条件打到数据库；
5. keyword、configStatus 可与结构化条件叠加而非互相覆盖。

默认只读，不创建/修改任何保单。证据写入 outputs/tpa-claim-crawl/。
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
EVENTS = ROOT / "outputs" / "tpa-claim-crawl"
DEFAULT_IAM = os.environ.get("BONE_IAM_BASE", "http://127.0.0.1:8081/api/v1")
DEFAULT_API = os.environ.get(
    "BONE_E2E_BASE", "http://127.0.0.1:8888/api/v1/claim-config"
)
USER = os.environ.get("BONE_E2E_USER", "admin")
PASSWORD = os.environ.get("BONE_E2E_PWD", "123456")
TENANT = os.environ.get("BONE_E2E_TENANT", "0")
FILTER_KEYS = (
    "policyNo",
    "insurerPolicyNo",
    "insuranceName",
    "insureName",
    "effectiveStartFrom",
    "effectiveStartTo",
    "effectiveEndFrom",
    "effectiveEndTo",
)


def request_json(
    method: str, url: str, body: dict[str, Any] | None = None, token: str | None = None
) -> tuple[int, Any]:
    headers = {"Content-Type": "application/json", "X-Tenant-Id": TENANT}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            raw = res.read().decode("utf-8", "replace")
            return res.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", "replace")
        try:
            return err.code, json.loads(raw) if raw else None
        except json.JSONDecodeError:
            return err.code, raw


def request_bytes(url: str, token: str) -> tuple[int, bytes]:
    req = urllib.request.Request(
        url, headers={"Authorization": f"Bearer {token}", "X-Tenant-Id": TENANT}
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def query_string(params: dict[str, Any]) -> str:
    kept = {k: v for k, v in params.items() if v is not None and v != ""}
    return urllib.parse.urlencode(kept)


class Verifier:
    def __init__(self, api: str, iam: str) -> None:
        self.api = api.rstrip("/")
        self.iam = iam.rstrip("/")
        self.results: list[dict[str, Any]] = []
        self.token = ""

    def check(self, name: str, ok: bool, detail: Any = "") -> bool:
        self.results.append(
            {"name": name, "status": "PASS" if ok else "FAIL", "detail": detail}
        )
        print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" :: {detail}" if detail else ""))
        return ok

    def login(self) -> None:
        status, body = request_json(
            "POST",
            f"{self.iam}/iam/login",
            {"username": USER, "password": PASSWORD},
        )
        token = (body or {}).get("data", {}).get("token") if isinstance(body, dict) else None
        self.check("管理员登录取 token", status == 200 and bool(token), f"status={status}")
        if not token:
            raise SystemExit("登录失败，后续断言无意义")
        self.token = token

    def list_policies(self, params: dict[str, Any]) -> tuple[int, Any]:
        url = f"{self.api}/policies?{query_string(params)}"
        return request_json("GET", url, token=self.token)

    def rows_of(self, body: Any) -> tuple[list[dict[str, Any]], int]:
        data = (body or {}).get("data") or {}
        return data.get("records") or [], int(data.get("total") or 0)

    def run(self) -> int:
        self.login()
        status, body = self.list_policies({"page": 1, "size": 10})
        baseline, total = self.rows_of(body)
        self.check("基线列表可读", status == 200 and bool(baseline), f"total={total}")
        if not baseline:
            raise SystemExit("开发库无保单，无法做结构化筛选复核")

        first = baseline[0]
        # 取更大样本选"字段非空"的行，避免源站部分保单保司号/保险公司为空而把用例静默跳过。
        pool, _ = self.rows_of(self.list_policies({"page": 1, "size": 100})[1])
        insurer_sample = next((r for r in pool if r.get("insurerPolicyNo")), first)
        # TPA 查询参数叫 insuranceName，Bone 响应字段叫 insurerName，二者指向同一列。
        insurance_name_sample = next((r for r in pool if r.get("insurerName")), first)
        policy_no = first["policyNo"]
        self.check("基线行含筛选所需字段", bool(policy_no and first.get("effectiveStart")))

        # 1. 精确单号：total 必须收敛到 1，且返回的就是该单。
        status, body = self.list_policies({"policyNo": policy_no})
        rows, count = self.rows_of(body)
        self.check(
            "平台保单号精确筛选",
            status == 200 and count == 1 and rows[0]["policyNo"] == policy_no,
            f"policyNo={policy_no} count={count}",
        )

        # 2. 空白不算条件（前端会把空串从 URL 过滤掉，后端也必须兜底）。
        status, body = self.list_policies({"page": 1, "size": 10, "policyNo": "   "})
        _, blank_count = self.rows_of(body)
        self.check(
            "空白筛选值不收窄结果",
            status == 200 and blank_count == total,
            f"blank={blank_count} baseline={total}",
        )

        # 3. 保司保单号精确（源站样例中该字段可能为空，空则跳过而不是伪造）。
        insurer_no = insurer_sample.get("insurerPolicyNo")
        if insurer_no:
            status, body = self.list_policies({"insurerPolicyNo": insurer_no})
            rows, count = self.rows_of(body)
            self.check(
                "保司保单号精确筛选",
                status == 200
                and count >= 1
                and all(r.get("insurerPolicyNo") == insurer_no for r in rows),
                f"insurerPolicyNo={insurer_no} count={count}",
            )

        # 4. 保险公司/投保公司模糊：任意返回行都必须真包含该子串。
        for key, label, sample, response_key in (
            ("insuranceName", "保险公司", insurance_name_sample, "insurerName"),
            ("insureName", "投保公司", first, "insureName"),
        ):
            value = sample.get(response_key)
            if not value:
                continue
            needle = value[:2]
            status, body = self.list_policies({key: needle, "size": 100})
            rows, count = self.rows_of(body)
            self.check(
                f"{label}模糊筛选",
                status == 200
                and count >= 1
                and all(needle in (r.get(response_key) or "") for r in rows),
                f"{key}={needle} count={count}",
            )

        # 5. 生效起区间：用基线记录自身的 Instant 做闭区间，边界当天/该时刻不能被排除。
        start = first["effectiveStart"]
        status, body = self.list_policies(
            {"effectiveStartFrom": start, "effectiveStartTo": start}
        )
        rows, count = self.rows_of(body)
        self.check(
            "生效起闭区间边界包含基线行",
            status == 200
            and count >= 1
            and any(r["policyNo"] == policy_no for r in rows),
            f"instant={start} count={count}",
        )

        # 6. 负向：倒置区间与非法时间必须 400，不能静默返回全量（假绿）。
        status, body = self.list_policies(
            {"effectiveStartFrom": "2026-02-01T00:00:00Z", "effectiveStartTo": "2026-01-01T00:00:00Z"}
        )
        self.check(
            "倒置生效起区间返回 400",
            status == 400,
            f"status={status} body={str(body)[:160]}",
        )
        status, body = self.list_policies({"effectiveEndFrom": "2026-01-01"})
        self.check(
            "非 ISO-8601 时间返回 400",
            status == 400,
            f"status={status} body={str(body)[:160]}",
        )

        # 7. keyword / configStatus 与结构化条件叠加，不能互相覆盖。
        status, body = self.list_policies(
            {"keyword": policy_no, "policyNo": policy_no, "configStatus": first.get("configStatus")}
        )
        rows, count = self.rows_of(body)
        self.check(
            "keyword + 结构化条件 + 规则开关叠加",
            status == 200 and count == 1 and rows[0]["policyNo"] == policy_no,
            f"count={count}",
        )

        # 8. 导出与列表同筛选：行数 == total，防"页面筛了、导出全量"。
        params = {"policyNo": policy_no, "size": 10}
        status, body = self.list_policies(params)
        _, count = self.rows_of(body)
        exp_status, raw = request_bytes(
            f"{self.api}/policies/export?{query_string(params)}", self.token
        )
        text = raw.decode("utf-8-sig", "replace") if exp_status == 200 else ""
        csv_rows = list(csv.reader(io.StringIO(text))) if text else []
        exported = max(0, len(csv_rows) - 1)
        self.check(
            "CSV 导出与列表同筛选",
            exp_status == 200 and exported == count == 1,
            f"exportRows={exported} listTotal={count}",
        )

        EVENTS.mkdir(parents=True, exist_ok=True)
        out = EVENTS / "policy_config_filter_verify.json"
        out.write_text(
            json.dumps(
                {
                    "runAt": datetime.now(timezone.utc).isoformat(),
                    "api": self.api,
                    "iam": self.iam,
                    "baselinePolicyNo": policy_no,
                    "results": self.results,
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        passed = sum(1 for r in self.results if r["status"] == "PASS")
        print(f"\n{passed}/{len(self.results)} PASS，证据：{out}")
        return 0 if passed == len(self.results) else 1


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--api", default=DEFAULT_API, help="claim-config API 根")
    parser.add_argument("--iam", default=DEFAULT_IAM, help="IAM API 根")
    args = parser.parse_args()
    return Verifier(args.api, args.iam).run()


if __name__ == "__main__":
    sys.exit(main())
