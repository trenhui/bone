#!/usr/bin/env python3
"""procuraAI 五项 owner 裁决落地守护（D-27 L3 接入三入口判据集合）。

以 ownerRulingGate（主判据）/ ownerRulingProbe（--self-test 注入反证）两 key
接入 ci.yml / check.sh G0 / check-procura-ci.sh；只做文档族与配置真源的一致性检查。
"""

from __future__ import annotations

import pathlib
import re
import sys

BASE = pathlib.Path(__file__).resolve().parents[1]
ROOT = BASE.parents[2]

CONTROL = BASE / "config" / "control-rule-registry.yaml"
METRIC = BASE / "config" / "metric-governance-registry.yaml"
THRESHOLD = BASE / "config" / "threshold-policy.yaml"
SUMMARY = BASE / "D19-D24-Owner裁决材料化汇总附件.md"
GATE_SCRIPT = ROOT / "tools" / "check_procura_alignment.py"

SECTIONS = (
    "## 1 D-21",
    "## 2 D-24",
    "## 3 指标口径",
    "## 4 历史数字",
    "## 5 是否纳入 CI",
)

EXPECTED_IDS = tuple(f"PROC-IC-{i:02d}" for i in range(1, 12))
NEW_IDS = tuple(f"PROC-IC-{i:02d}" for i in range(7, 12))

STALE_PHRASES = (
    "待 owner 批准",
    "owner 未指派",
    "本轮未改 CI",
    "未接 CI",
    "不在 CI 三入口判据集合内",
)

GATE_KEYS_LITERAL = (
    'GATE_KEYS = ("docGate", "docProbe", "evalGate", "evalProbe", "asyncapiCheck",\n'
    '             "frontmatterGate", "frontmatterProbe", "persistenceGate", "persistenceProbe",\n'
    '             "eventChainGate", "eventChainProbe", "businessAggregateGate", "businessAggregateProbe",\n'
    '             "ownerRulingGate", "ownerRulingProbe")'
)
GATE_KEYS_TAMPERED = GATE_KEYS_LITERAL.replace('"ownerRulingProbe")', '"ownerRulingProbeX")')


def parse_scalar(value: str):
    text = value.strip()
    if text.startswith("[") and text.endswith("]"):
        return [parse_scalar(part) for part in text[1:-1].split(",") if part.strip()]
    low = text.lower()
    if low == "true":
        return True
    if low == "false":
        return False
    if low in ("null", "~"):
        return None
    if re.fullmatch(r"-?\d+", text):
        return int(text)
    if re.fullmatch(r"-?\d+\.\d+", text):
        return float(text)
    return text.strip("\"'")


def parse_yaml(text: str):
    """只解析本守护所需的最小 YAML 子集：嵌套 mapping + list of mapping。"""
    root: dict = {}
    stack = [(-1, root)]
    lines = text.splitlines()
    index = 0
    while index < len(lines):
        raw = lines[index]
        index += 1
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        indent = len(raw) - len(raw.lstrip())
        stripped = raw.strip()
        if stripped.startswith("- "):
            item_text = stripped[2:].strip()
            while stack and not isinstance(stack[-1][1], list):
                stack.pop()
            if not stack:
                continue
            parent = stack[-1][1]
            if ":" in item_text:
                key, value = item_text.split(":", 1)
                item = {key.strip(): parse_scalar(value)}
                parent.append(item)
                stack.append((indent, item))
            else:
                parent.append(parse_scalar(item_text))
            continue
        if ":" not in stripped:
            continue
        key, value = stripped.split(":", 1)
        key = key.strip()
        value = value.strip()
        while stack and stack[-1][0] >= indent:
            stack.pop()
        parent = stack[-1][1] if stack else root
        if not isinstance(parent, dict):
            continue
        if value == "":
            child = None
            for nxt in lines[index:]:
                if not nxt.strip() or nxt.lstrip().startswith("#"):
                    continue
                child = [] if nxt.strip().startswith("- ") else {}
                break
            if child is None:
                child = {}
            parent[key] = child
            stack.append((indent, child))
        else:
            parent[key] = parse_scalar(value)
    return root


def get(data, path: str, default=None):
    node = data
    for part in path.split("."):
        if not isinstance(node, dict) or part not in node:
            return default
        node = node[part]
    return node


def read_or_missing(path: pathlib.Path) -> str:
    if not path.exists():
        return f"MISSING: {path.relative_to(ROOT)}"
    return path.read_text(encoding="utf-8")


def load_data() -> dict:
    return {
        "control": read_or_missing(CONTROL),
        "metric": read_or_missing(METRIC),
        "threshold": read_or_missing(THRESHOLD),
        "summary": read_or_missing(SUMMARY),
        "gate": read_or_missing(GATE_SCRIPT),
    }


def check(data: dict) -> list[str]:
    errors: list[str] = []

    control = parse_yaml(data["control"])
    expected_bi = {
        "semantics": "hrOrgForeignKey",
        "configOnly": True,
        "visibilityGrant": "none",
        "missPolicy": "TenantDefault",
        "dataVisibilityMatrixChange": False,
    }
    for key, expected in expected_bi.items():
        actual = get(control, f"businessIdentity.{key}")
        if actual != expected:
            errors.append(f"D-21 businessIdentity.{key}={actual!r} != {expected!r}")
    two_state = get(control, "businessIdentity.twoState") or []
    if not {"isolated", "shared"}.issubset(set(two_state)):
        errors.append(f"D-21 twoState 缺隔离/共享两态：{two_state!r}")

    rules = get(control, "rules") or []
    ids = [rule.get("id") for rule in rules if isinstance(rule, dict)]
    if tuple(ids) != EXPECTED_IDS:
        errors.append(f"D-24 规则编号集合不符：{ids!r}")
    for rule in rules:
        if not isinstance(rule, dict) or rule.get("id") not in NEW_IDS:
            continue
        rid = rule["id"]
        for key, expected in (
            ("namespace", "project-local"),
            ("m2Candidate", True),
            ("terminalStateEffect", "none"),
            ("aiInference", "forbidden"),
        ):
            if rule.get(key) != expected:
                errors.append(f"D-24 {rid}.{key}={rule.get(key)!r} != {expected!r}")

    metric = parse_yaml(data["metric"])
    categories = get(metric, "categories") or []
    cat_ids = [cat.get("id") for cat in categories if isinstance(cat, dict)]
    if cat_ids != ["efficiencyQuality", "valueCost", "hitlExperience", "resilience"]:
        errors.append(f"指标类目集合不符：{cat_ids!r}")
    for cat in categories:
        if not isinstance(cat, dict):
            continue
        cid = cat.get("id", "?")
        owner = cat.get("ownerRole")
        if not owner or owner == "未指派":
            errors.append(f"指标 {cid} ownerRole 未指派")
        if cat.get("baselineStatus") != "NOT_DETERMINABLE":
            errors.append(f"指标 {cid} baselineStatus 被写为 {cat.get('baselineStatus')!r}")
        if "baselineValue" in cat:
            errors.append(f"指标 {cid} 出现 baselineValue，疑似伪造基线")
    baseline_policy = get(metric, "baselinePolicy") or {}
    if baseline_policy.get("shadowWeeks") != 4:
        errors.append("基线策略 shadowWeeks != 4")

    threshold = parse_yaml(data["threshold"])
    examples = get(threshold, "historicalExamples") or []
    if len(examples) != 5:
        errors.append(f"历史示例条数 {len(examples)} != 5")
    for item in examples:
        if not isinstance(item, dict):
            continue
        key = item.get("key", "?")
        if item.get("exampleOnly") is not True:
            errors.append(f"历史示例 {key} exampleOnly 非 true")
        if item.get("commitment") is not False:
            errors.append(f"历史示例 {key} commitment 非 false")
        if item.get("truthSourceRef") != "threshold-policy.yaml":
            errors.append(f"历史示例 {key} 未指向 threshold-policy.yaml")
    if get(threshold, "antiSplitting.rollingWindowDays") != 30:
        errors.append("antiSplitting.rollingWindowDays != 30")
    if get(threshold, "authorityCeiling") != "highestRiskFactor":
        errors.append("authorityCeiling != highestRiskFactor")
    if get(threshold, "exceptionPolicy.postReview") is not True:
        errors.append("exceptionPolicy.postReview 非 true")

    for label, source, path in (
        ("ER 编号", control, "numbering"),
        ("Shadow 采集策略", metric, "shadowCollectionPolicy"),
        ("阈值冻结档位", threshold, "frozenThresholds"),
    ):
        cfg = get(source, path) or {}
        if cfg.get("status") != "Landed":
            errors.append(f"{label} status 非 Landed：{cfg.get('status')!r}")
        if cfg.get("effective") is not True:
            errors.append(f"{label} effective 非 true（正式配置应生效）")
        if cfg.get("approval") != "user-authorization-2026-11-29":
            errors.append(f"{label} 缺授权锚点 approval")

    frozen = get(threshold, "frozenThresholds.values") or {}
    expected_frozen = {
        "amountTierLow": 50000,
        "amountTierHigh": 2000000,
        "standardInterfaceCoverage": 0.90,
        "onboardingCycleDays": 15,
        "serviceOrchestrationRate": 0.80,
    }
    if frozen != expected_frozen:
        errors.append(f"阈值冻结档位被改动：{frozen!r}")

    shadow_policy = get(metric, "shadowCollectionPolicy") or {}
    if any(cat.get("baselineValue") is not None for cat in categories if isinstance(cat, dict)):
        errors.append("出现 baselineValue：基线数值必须由运行期 Shadow 实测产出，不得预置")
    if shadow_policy.get("minFullCycles") != 2:
        errors.append("shadowCollectionPolicy.minFullCycles != 2")
    if shadow_policy.get("minSamplesPerCategory") != 200:
        errors.append("shadowCollectionPolicy.minSamplesPerCategory != 200")

    summary = data["summary"]
    section_bodies = []
    for idx, heading in enumerate(SECTIONS):
        start = summary.find(heading)
        if start < 0:
            errors.append(f"汇总附件缺章节 {heading}")
            section_bodies.append("")
            continue
        end = summary.find("\n## ", start + len(heading))
        end = len(summary) if end < 0 else end
        body = summary[start:end]
        section_bodies.append(body)
        if "Accepted" not in body and "Landed" not in body:
            errors.append(f"汇总附件 {heading} 未标记 Accepted/Landed")
    for phrase in STALE_PHRASES:
        if phrase in summary:
            errors.append(f"汇总附件残留陈旧表述：{phrase}")

    if GATE_KEYS_LITERAL not in data["gate"]:
        errors.append("FULL_GATE_KEYS / GATE_KEYS 字面量被改动")

    return errors


def self_test() -> int:
    base = load_data()
    mutations = {
        "删 D-21 勾选语义": ("control", "semantics: hrOrgForeignKey", "semantics: newEntity"),
        "删 D-24 规范编号": ("control", "id: PROC-IC-07", "id: PROC-IC-XX"),
        "指标 owner 回退未指派": ("metric", "ownerRole: 采购域 TL", "ownerRole: 未指派"),
        "阈值示例伪装为承诺": ("threshold", "exampleOnly: true", "exampleOnly: false"),
        "裁决状态回退 Draft": ("summary", "- **状态**：Landed", "- **状态**：Draft / 待 owner 批准"),
        "判据集合字面量被改动": ("gate", GATE_KEYS_LITERAL, GATE_KEYS_TAMPERED),
        "ER 编号回退未生效": ("control", "status: Landed", "status: Proposal"),
        "Shadow 策略缺失生效锚点": ("metric", "status: Landed", "status: Proposal"),
        "阈值档位被篡改": ("threshold", "amountTierLow: 50000", "amountTierLow: 1"),
        "基线数值被预置": ("metric", "baselineStatus: NOT_DETERMINABLE", "baselineStatus: NOT_DETERMINABLE\n    baselineValue: 0.9"),
    }
    failures = 0
    for name, (key, old, new) in mutations.items():
        mutated = dict(base)
        mutated[key] = base[key].replace(old, new, 1)
        errors = check(mutated)
        if errors:
            print(f"[OK] 反证命中：{name} -> {errors[0]}")
        else:
            print(f"[FAIL] 反证未命中：{name}")
            failures += 1
    if failures:
        print(f"[FAIL] 注入反证 {len(mutations) - failures}/{len(mutations)} 命中")
        return 1
    print(f"[PASS] 注入反证 {len(mutations)}/{len(mutations)} 全部命中")
    return 0


def main() -> int:
    if "--self-test" in sys.argv:
        return self_test()
    errors = check(load_data())
    if errors:
        print("[FAIL] owner 裁决落地守护未通过")
        for error in errors:
            print(f"  - {error}")
        return 1
    print("[PASS] owner 裁决落地守护通过：D-21 / D-24 / D-25 / D-26 / D-27 状态与配置真源一致")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
