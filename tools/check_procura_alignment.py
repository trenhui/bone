#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""采购域文档族机器门禁（Procura Alignment Gate）。

判据：
  A1 四份真源文档版本与 README 登记一致，且互相引用存在
  A2 跨文档 § 引用可解析，章节编号无重复（支持 ##/###/#### 与「4. 标题」点号写法）
  A3 相对链接 / assets 资产存在，SVG 可解析且不溢出 viewBox
  A4 废弃误判表述黑名单不得作为「决策」出现（允许出现在「为何改/已废弃/已校正」语境）
  A5 必备平台实证锚点存在（源码级能力校准结论）
  A6 空集合 / 缺文件 fail-closed（防恒绿）
  A7 模块详细设计族（LLD）7 卷 12 节模板、必备锚点与 10 模块覆盖
  A8 契约工件一致性：附录 B 事件注册表 ↔ AsyncAPI 零漂移、错误码/权限码唯一性与
     白名单、未登记 topic 拦截、OpenAPI/时序图资产与 v0.2 深度章节必备锚点
  A9 v0.3 逐卷可执行规格：各卷 §13 的 13.1–13.8 八子节、本卷专属锚点（防复制充数）、
     容量/SLO/FMEA/灰度回滚/保留/读模型/测试七类要素标记、§11 v0.3 探针、
     §12 引用总纲 §23，以及总纲 §23/附录 F/B12–B17/L38–L43 与上游索引登记
  A8.7/R5 外部锚点：12 个冻结事件独立硬编码，交叉比对总体 §7.1 / 领域 §6.2 /
     总纲附录 B.1 三张表（集合 + topic 一致），打破「同一渲染器重算」的闭环自证
  A10 资产裁决与收口守护（附录 F A10.1–A10.12）：README 9 行旧族状态列与作废引用、
     全族 md + 全部 SVG <text> 的废弃词与 AI 合规语境、D3-v2 唯一 payload 7 字段、
     Frozen 事件上游登记、契约工件/生成器/SVG 版本戳、一期机制表与 WBS 人力列、
     模块注册表 11 行 / ATAM ≥10 场景 ≥3 权衡点 / 答辩包 14 行 JD、
     A10.9 六卷 §6 端点 ↔ OpenAPI 方法级双向覆盖（R8 契约工件闭环）、
     A10.10 RA-2 可见性矩阵冻结安全基线（O4/R-4）、A10.11 ATAM 排序会议程+预排序（O6/R-6）、
     A10.12 一期边界最小切片骨架（O7/R-7）、
     A10.3.1 D3-v2 §2 ai_available 三态（C-B：与 §3 一致，禁 boolean）、
     A10.3.2 D3-v2 §3 算法公平与反歧视条款 + AI-5 负向用例（G15：防 AI 辅助选商/评标歧视，不得删除）、
     A10.3.3 蓝图 §5.2 G16 有界自治不稀释（人工终决红线：决策权仍在人 / 自动结案：禁止，不得回退为 AI 终决）、
     A10.4.1 InvoiceMatched **全族**字段收敛（C-A 复诊修复：解析 D3-v2 §2.1 真源字段表 →
              总体 §3.1/§7/§7.1、各卷 §7、JSON 示例、SVG、AsyncAPI 集合比对 + 漂移字段注入反证）、
     A10.13 分期唯一真源（44 周三期口径跨文档比对 + 32 周旧口径注入反证）、
     A10.14 合规工程化清单 / 能力账本 / G12 边界 / 地基层排期（复诊 P1-⑤⑥⑦⑧）、
     A10.15 最小切片事件状态与附录 B 一致（P2-7：B.1/B.2 不得互斥 + 未登记事件须显式标注）、
     A10.16 陈旧表述防回退 / A10.17 三入口**可执行**判据等价（含 continue-on-error / if /
            注释 run / 子串冒充 / run 正文 shell 层吞错 set +e、exit 0、|| true、; exit 0、trap ERR）/ A10.18 治理清单结构化 + 反复制粘贴
            （第五轮原地加固：S1–S8 可验收化 / Decision Governance 四级分层
             8 能力码不重不漏 / G10 主表分期一致性，均不新增号段）、
     A10.19–A10.28 语义判据（第十二 / 十八轮原地加固）：enum 字面量 / 核心事件字段集合 /
            L3 重试预算 / 金额裸数字 + HTML 纳管 / 新真源与射程分层 / 独立 WBS 行 /
            评测集 seed 口径由 evalset 真源单点裁决（数字不写死在判据里），
            A10.28 当前态证据清单由运行时 manifest 逐字段裁决（CI 日志留存 [MANIFEST]）、
            A10.26 CI 软件供应链基线现状由 ci.yml 动态解析（Dangerous-Workflow 恒 0 硬红线 /
            分支引用债务只减不增 / 状态列禁伪造完成）、A10.27 外部诊断证据索引
            （indexCount / git ls-files 跟踪真值 / 本机新增报告须登记 / 跨机器 outputs 为空宽容放行），
            每条均配 --self-test 注入必红反证（A10.25 / A10.17 各配正例对照防「一律 FAIL」假安全）、

用法：
  python3 tools/check_procura_alignment.py              # 全套校验，退出码 0/1
  python3 tools/check_procura_alignment.py --self-test # 注入式负向反证：转红 + 失败消息含预期 key

设计约定：纯 stdlib、零 DB / 零 JDK / 零网络；仿 synapClaim/tools/check_all.py 范式。
维护约定：新增判据必须同步扩充 --self-test 的负向探针，禁止只加判据不加反证。
"""

from __future__ import annotations

import argparse
import collections
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "doc" / "ai-product" / "procuraAI"
ASSETS = BASE / "assets"

DESIGN_DIR = BASE / "detailed-design"
CONTRACTS = DESIGN_DIR / "contracts"
DOC_FILES = {
    "总体": BASE / "采购总体架构方案.md",
    "领域": BASE / "采购领域架构设计方案.md",
    "基线": BASE / "采购域-BONE框架能力对齐与落地基线.md",
    "README": BASE / "README.md",
}
# A7：模块详细设计族（LLD，Proposal）；键「总纲」同时用于 A2 的「总纲 §x」引用解析。
DESIGN_DOCS = {
    "总纲": DESIGN_DIR / "00-总纲与统一约定.md",
    "卷01": DESIGN_DIR / "01-供应商主数据模块详细设计.md",
    "卷02": DESIGN_DIR / "02-寻源与准入模块详细设计.md",
    "卷03": DESIGN_DIR / "03-合同风险绩效与AI模块详细设计.md",
    "卷04": DESIGN_DIR / "04-采购交易与成本模块详细设计.md",
    "卷05": DESIGN_DIR / "05-履约协同与门户模块详细设计.md",
    "卷06": DESIGN_DIR / "06-编排事件与平台接入详细设计.md",
}
ALL_DOCS = {**DOC_FILES, **DESIGN_DOCS}
SOURCE_DOCS = ("总体", "领域", "基线")
LLD_SECTIONS = tuple(str(i) for i in range(1, 13))
LLD_ANCHORS = (
    "Proposal", "t_proc_", "Idempotency-Key", "@PreAuthorize",
    "N1–N6", "负向探针", "必备列",
)
LLD_MODULES = (
    "bone-procurement-supplier-mdm", "bone-procurement-sourcing",
    "bone-procurement-qualification", "bone-procurement-contract",
    "bone-procurement-transaction", "bone-procurement-fulfillment",
    "bone-procurement-risk", "bone-procurement-portal",
    "bone-procurement-app", "bone-app-purchase",
)
EXPECTED_VERSIONS = {"总体": "v0.3", "领域": "v0.3", "基线": "v0.3"}
LLD_VERSION = "v0.3"

# A9：v0.3 逐卷可执行规格（各卷 §13）判据常量。
# 专属锚点逐卷不同，防止「把别卷专题复制过来充数」；下界写死防删条目恒绿。
V03_VOLUMES = tuple(n for n in DESIGN_DOCS if n != "总纲")
V03_SUBSECTIONS = tuple(f"13.{i}" for i in range(1, 9))
V03_ANCHORS: dict[str, tuple[str, ...]] = {
    "卷01": ("survivorship", "阈值三分区", "误合并"),
    "卷02": ("双密钥分持", "hash-chained", "服务器时钟"),
    "卷03": ("义务", "漂移复跑", "override"),
    "卷04": ("条件技术", "PPV", "预算承诺"),
    "卷05": ("TDS", "例外分类", "容差"),
    "卷06": ("full jitter", "retry budget", "毒丸", "redrive"),
}
# 七类要素：子节 → 必须在该子节正文出现的可机读标记
V03_ELEMENT_RULES = (
    ("13.2", ("QPS", "索引", "草案")),
    ("13.3", ("P99", "告警", "error budget")),
    ("13.4", ("降级", "恢复与对账", "不降级")),
    ("13.5", ("feature flag", "回滚", "灰度")),
    ("13.6", ("保留", "crypto-shred", "例外台账")),
    ("13.7", ("staleness", "REBUILD", "投影")),
    ("13.8", ("测试金字塔", "覆盖率", "性能", "压测")),
)
MIN_V03_ANCHORS_PER_VOL = 3
MIN_V03_PROBES = 2
CHARTER_V03_ANCHORS = (
    "## 23. 逐卷可执行规格基线", "## 附录 F", "A9",
    "B12", "B13", "B14", "B15", "B16", "B17",
    "L38", "L39", "L40", "L41", "L42", "L43",
)
KEY_SVGS = (
    "procuraAI-采购总体逻辑架构.svg",
    "procuraAI-采购域上下文地图.svg",
    "procuraAI-BONE能力对齐图.svg",
    "procuraAI-关键链路时序.svg",
)
SEQ_SVG = "procuraAI-关键链路时序.svg"

# A8：契约工件（内容注入 Ctx，保证 --self-test 的负向探针可注入、判据不读真实磁盘）
ARTIFACT_FILES = {
    "openapi.yaml": CONTRACTS / "openapi.yaml",
    "asyncapi.yaml": CONTRACTS / "asyncapi.yaml",
    "generate_asyncapi.py": CONTRACTS / "generate_asyncapi.py",
    "D3v2": BASE / "采购AI-接口契约与数据字典-v2.md",
    SEQ_SVG: ASSETS / SEQ_SVG,
}
# A10：新增真源（不进 ALL_DOCS，避免 A1/A7 的 12 节模板约束），由 A10 独立守护。
EXTRA_DOCS = {
    "资产登记": BASE / "文档资产登记与真源裁决.md",
    "D3v2": BASE / "采购AI-接口契约与数据字典-v2.md",
    "跨域契约": BASE / "跨域契约与外部域依赖.md",
    "一期边界": BASE / "一期边界与机制触发条件.md",
    "平台RFC": BASE / "平台能力共建RFC.md",
    "ATAM": BASE / "质量属性场景与ATAM.md",
    "答辩包": BASE / "架构师答辩包.md",
    "蓝图": BASE / "采购AI原生能力蓝图.md",
    "AI接入": BASE / "AI接入判定与AI原生内核补充设计.md",
    "射程ADR": BASE / "法源射程分层与自治边界-ADR.md",
}
# 第十二轮：售前 HTML 交付物纳入门禁（此前 A10 只扫 md 与 SVG <text>，DEMO.html 完全在范围外）。
HTML_DOCS = {"DEMO.html": BASE / "procuraAI-DEMO.html"}
# A10.25：评测集 seed 口径的唯一数字真源。文档里出现「N 例 seed」/「caseCount: N」
# 一律由本 JSON 的 caseCount 裁决，禁止把数字写死在判据里（防真源扩容后全族腐烂）。
EVALSET_JSON = BASE / "eval" / "ai-decision-evalset.json"

# A10.26 / A10.27（第十八轮）：CI 软件供应链基线 + 外部诊断证据索引。
# 现状数字一律由 ci.yml / git ls-files 动态解析；判据内只保留「分支引用债务冻结上界」
# 一个常量：债务可减少（owner 修 ci.yml 并同步登记），新增则无条件判红。
CI_BRANCH_REF_CEILING = 1

# A10.28（第十九轮）：当前态证据清单 = 运行时真值的唯一机器可验证投影。
# 判据内不写死任何证据数字：真值由源码 / evalset / 登记表推导，README 的
# gateEvidenceManifest 行由 --sync-manifest 生成。历史轮次日志的 N/N 用单调上界守护，
# 不采用冻结白名单（README 里存在 30 余种历史值，白名单会退化成硬编码负担）。
MANIFEST_FIELDS = ("checks", "probes", "positiveControls", "criteriaMax",
                   "seedCaseCount", "indexCount")
MANIFEST_LINE_RE = re.compile(r"gateEvidenceManifest:\s*(\{[^}]*\})")
SELFTEST_COUNT_RE = re.compile(r"\*\*(\d+)/(\d+)\*\*")
CI_BASELINE_KEYS = (
    "permissions", "timeoutMinutes", "concurrency", "uses", "pinnedSha",
    "branchRef", "dangerousTrigger", "inlineEventExpr",
)
CIS_ROW_RE = re.compile(r"^\|\s*(CIS-\d+)\s*\|", re.M)
EVIDENCE_ROW_RE = re.compile(r"^\|\s*(E-\d+)\s*\|\s*`([^`]+)`", re.M)
SEED_CLAIM_RE = re.compile(r"(?<!\d)(\d+)\s*例\s*seed")
CASECOUNT_LITERAL_RE = re.compile(r"caseCount:\s*(\d+)")
SEED_SPLIT_RE = re.compile(r"(\d+)\s*负向\s*/\s*(\d+)\s*正向对照")
# 承载「当前态」seed 口径的文档（历史轮次台账 / 诊断时点快照不在此列，不受本判据约束）。
# key 与 all_texts 对齐：texts / extra / legacy(文件名) / html。
SEED_CURRENT_DOCS = (
    "总体", "README", "蓝图", "D3v2", "AI接入", "DEMO.html",
    "采购AI-商业化卖点与FDE落地交付方案.md",
    "采购AI-企业项目立项评估.md",
    "采购AI-项目计划与排期.md",
    "采购AI-智能风险审查与合同智能处理-PRD.md",
)
# A10.25 历史时点快照豁免：必须「明确时点」且「无完成态宣称」才能保留旧例数。
# 「历史」/「原 」这类宽词不得单独豁免——否则「历史 25 例 seed 已可复制交付」
# （即设计态声明被按已完成口径引用）会被放过，形成判据假阴。
SEED_HISTORY_MARKS = ("诊断时点", "当时", "修订前", "历史快照")
SEED_COMPLETION_MARKS = ("已交付", "可复制", "开箱即用", "已达成", "已实测", "已验证", "已具备")
# 有 D3-v2 §2.1 字段级 schema 的核心事件：x-fields（各卷 §7 生成）↔ properties（§2.1 生成）须集合一致。
CORE_SCHEMA_EVENTS = frozenset({
    "GoodsReceived", "InvoiceSubmitted", "InvoiceMatched", "PaymentRecorded",
    "PurchaseOrderCreated", "VendorActivated", "PaymentRequested",
})
# 未实测售前数字黑名单：出现即判红，杜绝「设计态声明被下游按已完成口径引用」。
UNMEASURED_CLAIM_TOKENS = (
    "Kappa 0.84", "200+ 标注样本", "200 条评测集", "评测样本 200 条",
    "对抗样本 32 条", "人工降 80%+",
)
# 原有 POC 族（历史归档 / 受限引用），A10 扫描其失效口径仍带撤销标记。
LEGACY_DOCS = tuple(sorted(p.name for p in BASE.glob("采购AI-*.md")
                            if "-v2" not in p.name))

# R5 外部冻结锚点：12 个事件名独立硬编码自「领域 §6.2」这一冻结真源，
# 不从总纲附录 B 推导，避免「期望值也来自被校验文档」的闭环自证。
FROZEN_EVENT_TYPES = (
    "SupplierChanged", "VendorActivated", "PurchaseOrderCreated",
    "PurchaseOrderAcknowledged", "AsnSubmitted", "GoodsReceived",
    "InvoiceSubmitted", "InvoiceMatched", "PaymentRequested",
    "PaymentRecorded", "ContractReviewed", "RiskAlertRaised",
)
LLD_NEW_EVENTS_FLOOR = 17  # 附录 B.2 的 LLD 级新增事件数（B.1 12 + B.2 17 = 29）
EXPECTED_REGISTRY_SIZE = len(FROZEN_EVENT_TYPES) + LLD_NEW_EVENTS_FLOOR

# --- C-A 复诊修复：InvoiceMatched 全族字段收敛 -------------------------------
# 漂移字段是「Finance 侧内部判定」，不是事件 payload 字段；硬编码为外部锚点，
# 不从被校验文档推导，避免「期望值也来自被校验文档」的闭环自证（R5 纪律）。
INVOICE_DRIFT_FIELDS = ("match_type", "tolerance_applied", "blocked_reason")
INVOICE_TRUTH_MIN_FIELDS = 7
INVOICE_PROP_RE = re.compile(r"^          ([a-z_][a-z0-9_]*):\s*$", re.M)
INVOICE_TRUTH_ROW_RE = re.compile(r"^\|\s*`([a-z_][a-z0-9_]*)`\s*\|", re.M)

# --- P0-① 分期唯一真源（44 周三期，B19 重估后）-------------------------------
PHASE_WINDOWS = ("T0+0~12 周", "T0+13~28 周", "T0+29~44 周")
STALE_PHASE_WINDOWS = ("T0+0~8", "T0+9~20", "T0+21~32")

# --- P1-⑦ 合规工程化清单（A10.14 外部锚点，不从被校验文档推导）---------------
COMPLIANCE_SECTION = "### 3.1 合规依据适用性与工程化清单"
COMPLIANCE_TOKENS = (
    "银行业保险业专用", "金融行业客户另叠加",
    "显式 + 隐式元数据双标识", "算法备案", "数据分类分级",
    "全域 kill switch", "第三方算法审计", "AI 专项应急预案",
)
COMPLIANCE_ITEM_IDS = tuple(f"C-{i}" for i in range(1, 9))
FOUNDATION_TOKENS = (
    "### 4.2 地基层", "高质量数据集 + 标注治理", "评测与模型风险工程化",
    "全域 AI 专项应急预案", "生成内容双标识与合规包",
    "### 4.3 企业侧场景补齐与依赖顺序修正", "G10 品类智能分类前移为 P2 前置",
)
WBS_FOUNDATION_HOOK = "§4.2 地基层 F1–F4"

# --- 第二轮（2026-11-10）：防回退 / 三入口判据等价 / 治理清单结构化 -----------
# A10.16：D6 闭合后禁止回流的陈旧表述。判据常量硬编码在脚本、**不在文档内复述**，
# 避免「期望值来自被校验文档」的闭环自证（R5 纪律）。
STALE_CI_PHRASES = (
    "CI 接入仍待 D6", "CI blocking 接入为待决 D6", "CI 接入待 D6",
    "待接入 CI（D6）", "不擅自改 `ci.yml`", "是否 blocking 由平台组（D6）拍板",
    "本轮不修改 `.github/workflows/` 与 `check.sh`", "本轮未改 CI", "未接 CI",
    "未改 `ci.yml`", "接入 CI 后才是 ship-ready 判据",
    "门禁脚本接入 `ci.yml` 还是新建 workflow（D6）",
    "D2/D6：平台 Outbox starter 立项、门禁接 CI",
    "三条 `ProcuraAI*` blocking", "三条 ProcuraAI* blocking",
    "`ci.yml` 三条 blocking",
)
# 当前状态正向锚点：与黑名单互补，防止「把整段删掉」绕过扫描。
CI_STATE_ANCHORS = (
    ("texts", "README", "台账阅读约定"),
    ("texts", "README", "D6 已闭合"),
    ("extra", "一期边界", "D6 已闭合"),
    ("texts", "总纲", "D6 已闭合"),
    ("texts", "基线", "已裁决（2026-11-10）"),
    ("texts", "卷06", "D6 已裁决"),
)
# A10.17：三入口判据集合（Docs-as-Code 单一真源纪律）。
# CI 与本地一键入口 = 全集；check.sh G0 = 快反馈子集（不含 --self-test）。
# D-11（2026-11-20，L3 授权）：frontmatter 语义守护由本地补充判据接入三入口，
# 新增 frontmatterGate（主判据）/ frontmatterProbe（--self-test 注入反证）两 key。
# A10.29（2026-11-20，生产化加固）：新增 persistenceGate / persistenceProbe 两 key。
# D-27（2026-11-29，L3 授权）：owner 裁决落地守护由本地 monitor 接入三入口，
# 新增 ownerRulingGate（主判据）/ ownerRulingProbe（--self-test 注入反证）两 key。
ENTRY_FILES = {
    "ci.yml": ROOT / ".github" / "workflows" / "ci.yml",
    "check.sh": ROOT / "scripts" / "check.sh",
    "check-procura-ci.sh": BASE / "scripts" / "check-procura-ci.sh",
}
# ContractReviewed 事件闭环追加 eventChainGate / eventChainProbe；
# D-27（2026-11-29）按 D-11 四入口一致流程在末尾追加 ownerRulingGate / ownerRulingProbe，
# 不改动既有 key 的语义；check.sh 快反馈子集只纳入主判据 ownerRulingGate。
GATE_KEYS = ("docGate", "docProbe", "evalGate", "evalProbe", "asyncapiCheck",
             "frontmatterGate", "frontmatterProbe", "persistenceGate", "persistenceProbe",
             "eventChainGate", "eventChainProbe", "businessAggregateGate", "businessAggregateProbe",
             "ownerRulingGate", "ownerRulingProbe")
FULL_GATE_KEYS = frozenset(GATE_KEYS)
FAST_GATE_KEYS = frozenset(("docGate", "evalGate", "asyncapiCheck", "frontmatterGate", "persistenceGate", "eventChainGate", "businessAggregateGate", "ownerRulingGate"))
CI_PROCURA_STEP_MIN = 14
CI_STEP_HEAD_RE = re.compile(r"^\s*-\s+name:\s*ProcuraAI[^\n]*\(blocking\)\s*$")
# A10.17 第十三轮加固（2026-11-12）：判据「可执行」不能只看命令集合，还要看 run 正文的
# **shell 语义**。实测：run: | 多行块内 `set +e` + `exit 0` 在 GHA 默认 shell
# `bash -e -o pipefail` 下把真实转红的主门禁压成 rc=0，而判据集合仍完整 ⇒ 假绿；
# 原有四类拦截（continue-on-error / if: / 注释 run / 子串冒充）全在 YAML 键层，够不到。
GATE_CMD_RE = re.compile(
    r"check_procura_alignment\.py|check_procura_evalset\.py|generate_asyncapi\.py|check_procura_frontmatter\.py|check_procura_persistence\.py|check_procura_event_chain\.py|check_procura_business_aggregates\.py|check_owner_ruling_landing\.py")
SHELL_SWALLOW_RULES = (
    (re.compile(r"\bset\s+\+(?:e|eo|eu|euo)\b"), "set +e 关闭 errexit"),
    (re.compile(r"\bset\s+\+o\s+(?:errexit|pipefail)\b"), "set +o 关闭 errexit/pipefail"),
    (re.compile(r"\|\|\s*(?:true|:|exit\s+0|echo\b)"), "|| 吞掉判据退出码"),
    (re.compile(r"(?<!\|)\|(?!\|)\s*(?:true|:)\b"), "管道到 true 吞掉退出码"),
    (re.compile(r";\s*(?:true|:|exit\s+0)\s*(?:$|;)"), "; 强制成功"),
    (re.compile(r"^\s*exit\s+0\s*$"), "exit 0 强制成功"),
    (re.compile(r"\btrap\b[^\n]*\bexit\s+0\b"), "trap ERR 吞错"),
)
# A10.18：治理清单表格列结构化下界（防止「只有标题 token、没有可验收动作」）。
COMPLIANCE_ROW_RE = re.compile(r"^\|\s*C-\d+\s*\|", re.M)
FOUNDATION_ROW_RE = re.compile(r"^\|\s*\*\*F\d+\*\*\s*\|", re.M)
# 第五轮 A10.18 原地加固：企业侧补齐项 / 自治分层 / 能力地图分期 / 能力码真源表。
SCENARIO_ROW_RE = re.compile(r"^\|\s*\*\*S\d+\*\*\s*\|", re.M)
TIER_ROW_RE = re.compile(r"^\|\s*\*\*T\d+\*\*\s*\|", re.M)
G10_ROW_RE = re.compile(r"^\|\s*\*\*G10\*\*\s*\|", re.M)
CAP_TRUTH_ROW_RE = re.compile(r"^\|\s*(M\d+|ORCHESTRATION)\s*\|", re.M)
MIN_ACTION_CHARS = 20


def _ci_blocking_steps(text: str) -> list[list[str]]:
    """把 ci.yml 按 `- name:` 切成 step 块，只保留 ProcuraAI* (blocking) 步骤。"""
    blocks: list[list[str]] = []
    cur: list[str] | None = None
    for ln in text.splitlines():
        if re.match(r"^\s*-\s+name:\s", ln):
            if cur is not None:
                blocks.append(cur)
            cur = [ln]
        elif cur is not None:
            cur.append(ln)
    if cur is not None:
        blocks.append(cur)
    return [b for b in blocks if b and CI_STEP_HEAD_RE.match(b[0])]


def _ci_run_commands(block: list[str]) -> list[str]:
    """只取 step 内**未被注释**的 run: 命令正文；支持 run: | 块。"""
    out: list[str] = []
    i = 0
    while i < len(block):
        ln = block[i]
        m = re.match(r"^(\s*)run:\s*(.*)$", ln)
        if m and not ln.lstrip().startswith("#"):
            body, indent = m.group(2).strip(), len(m.group(1))
            if body in ("|", "|-", ">", ">-"):
                i += 1
                parts: list[str] = []
                while i < len(block) and (not block[i].strip()
                                          or len(block[i]) - len(block[i].lstrip()) > indent):
                    parts.append(block[i].strip())
                    i += 1
                out.extend(parts)
                continue
            out.append(body)
        i += 1
    return out


def _shell_swallow_hits(lines: list[str]) -> list[tuple[str, str]]:
    """run 正文 / 判据命令行中的 shell 层吞错构造，返回 (原因, 命中行)。

    只作用于 blocking step 的 run 正文与三入口的判据命令上下文，
    避免把脚本里合法的 `|| echo` 取值兜底误判成吞错（2026-11-12 实测零误伤）。
    """
    out: list[tuple[str, str]] = []
    for raw in lines:
        ln = raw.strip()
        if not ln or ln.startswith("#"):
            continue
        for pat, why in SHELL_SWALLOW_RULES:
            if pat.search(ln):
                out.append((why, ln[:100]))
    return out


def _entry_swallow_lines(text: str) -> list[str]:
    """shell 入口里需要审 shell 语义的行：判据命令行 + 脚本级 errexit 开关。"""
    watched: list[str] = []
    for ln in text.splitlines():
        if (GATE_CMD_RE.search(ln)
                or SHELL_SWALLOW_RULES[0][0].search(ln)
                or SHELL_SWALLOW_RULES[1][0].search(ln)):
            watched.append(ln)
    return watched


def _shell_commands(text: str) -> list[str]:
    """只取 shell 脚本中**可执行**的 python3 调用行（echo/注释里的文本不算判据）。"""
    out: list[str] = []
    for ln in text.splitlines():
        st = ln.strip()
        if not st or st.startswith("#"):
            continue
        m = re.match(r"^(?:if\s+!\s*)?(?:/usr/bin/env\s+)?python3\s+(.+)$", st)
        if m:
            out.append(m.group(1))
    return out


def _parse_py_cmd(part: str) -> tuple[str, frozenset[str]] | None:
    """把一条命令归一成 (脚本路径, flag 集合)；非 python 脚本返回 None。"""
    x = part.strip().replace("2>&1", "")
    x = re.sub(r">\s*\S+", "", x)
    x = re.sub(r"\bthen\b.*$", "", x)
    x = re.sub(r"^\s*(?:/usr/bin/env\s+)?python3\s+", "", x.strip())
    toks = x.split()
    if not toks or not toks[0].endswith(".py"):
        return None
    return toks[0], frozenset(toks[1:])


def _cmd_key(path: str, flags: frozenset[str]) -> str | None:
    """按「脚本路径 + flag」精确判定判据 key，杜绝子串命中（--self-test 冒充 docGate）。"""
    if path.endswith("tools/check_procura_alignment.py"):
        return "docProbe" if "--self-test" in flags else ("docGate" if not flags else None)
    if path.endswith("scripts/check_procura_evalset.py"):
        return "evalProbe" if "--self-test" in flags else ("evalGate" if not flags else None)
    if path.endswith("generate_asyncapi.py"):
        return "asyncapiCheck" if "--check" in flags else None
    if path.endswith("check_procura_frontmatter.py"):
        return "frontmatterProbe" if "--self-test" in flags else ("frontmatterGate" if not flags else None)
    if path.endswith("check_procura_persistence.py"):
        return "persistenceProbe" if "--self-test" in flags else ("persistenceGate" if not flags else None)
    if path.endswith("check_procura_event_chain.py"):
        return "eventChainProbe" if "--self-test" in flags else ("eventChainGate" if not flags else None)
    if path.endswith("check_procura_business_aggregates.py"):
        return ("businessAggregateProbe" if "--self-test" in flags else "businessAggregateGate") if not (flags - {"--self-test"}) else None
    if path.endswith("check_owner_ruling_landing.py"):
        return "ownerRulingProbe" if "--self-test" in flags else ("ownerRulingGate" if not flags else None)
    return None


def _split_cmds(raw: str) -> list[str]:
    return [x for x in re.split(r"\s*(?:&&|;)\s*", raw) if x.strip()]


def _entry_gate_keys(text: str, kind: str) -> set[str]:
    """判据集合只从**可执行的命令**推导；ci.yml 额外限定在 blocking step 内。"""
    if kind == "ci.yml":
        raws = [x for b in _ci_blocking_steps(text) for x in _ci_run_commands(b)]
    else:
        raws = _shell_commands(text)
    keys: set[str] = set()
    for raw in raws:
        for part in _split_cmds(raw):
            parsed = _parse_py_cmd(part)
            if parsed:
                k = _cmd_key(*parsed)
                if k:
                    keys.add(k)
    return keys


def _md_cols(line: str) -> list[str]:
    return [c.strip() for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]


def _load_entries() -> tuple[dict[str, str], list[str]]:
    """三入口判据文件读入 Ctx；缺文件返回空串由 A10.17 fail-closed 判红。"""
    entries = {k: (p.read_text(encoding="utf-8") if p.is_file() else "")
               for k, p in ENTRY_FILES.items()}
    return entries, [k for k, v in entries.items() if not v]

# A10：SVG 文字层禁止残留的已判废口径（A3 只验 XML/viewBox，不读 <text>）。
SVG_BANNED_TEXTS = ("AuditBus", "A1–A6", "contract_no 主键", "全覆盖", "LLD v0.2")
# 「自动归档」只允许出现在撤销 / 禁止语境；其余一律判红。
REVOCATION_MARKERS = (
    "已撤销", "撤销", "撤回", "禁止", "不得", "失效", "否决", "废弃", "不再",
    "原为", "原「", "原口径", "历史", "误", "语境", "清零", "判废", "已删除",
    "不得再", "已停用", "不得实现", "取代", "已关闭",
)
# D3-v2 §2 定义的 ContractReviewed 唯一 payload 字段集（R3）。
CONTRACT_REVIEWED_FIELDS = (
    "review_id", "contract_no", "risk_level", "risk_items_hash",
    "review_snapshot_ref", "ai_available", "model_version_snapshot",
)

# 下界写死：防止「删条目让集合变小」造成恒绿（仿 synapClaim evalset 下界约定）。
# A6 额外校验 MIN_REGISTRY_EVENTS == EXPECTED_REGISTRY_SIZE（由外部冻结锚点推导）。
MIN_REGISTRY_EVENTS = 29
MIN_ERROR_CODES = 43
MIN_PERMISSION_RESOURCES = 33
OPENAPI_REQUIRED_PATHS = (
    "/procurement/suppliers:", "/procurement/vendor-activations:",
    "/procurement/purchase-orders:", "/portal/invoices:",
    "/procurement/webhooks/finance:", "/procurement/ops/events/{eventId}/replay:",
)
# A10.9（R8 契约工件闭环）：六卷 §6 是端点权威来源，OpenAPI 必须按 (method, path) 全覆盖。
# 下界与「仅允许存在于 OpenAPI 的端点」均写死在脚本里，作为独立于文档的外部锚点；
# 否则「LLD 删一行 + OpenAPI 删一行」会让覆盖率恒绿（同 R5 闭环自证问题）。
MIN_LLD_ENDPOINT_ROWS = 55
EXTRA_OPENAPI_ENDPOINTS = frozenset({
    ("get", "/procurement/transfers"),           # R8 只读列表投影
    ("get", "/procurement/rtvs"),                # R8 只读列表投影
    ("get", "/procurement/ops/items"),           # 跨域契约 §3 Item
    ("get", "/procurement/ops/inventory"),       # 跨域契约 §4 Inventory
    ("get", "/procurement/ops/warehouse-sites"), # 跨域契约 §5 Warehouse
    # procuraAI 合同审查 walking skeleton：源码先行、已登记进 openapi.yaml，但六卷 §6
    # 尚未补齐（§6 仍是旧的 /contracts/{no}/reviews 端点）。L3 把 §6 对齐后应移除本组豁免。
    ("post", "/procurement/contract-reviews"),
    ("get", "/procurement/contract-reviews/{reviewId}"),
    ("get", "/procurement/contract-reviews/{reviewId}/disclosure"),
    ("post", "/procurement/contract-reviews/{reviewId}/override"),
    # procuraAI 决策治理（批次1）：源码先行、已登记进 openapi.yaml，六卷 §6 待对齐后移除本组豁免。
    ("post", "/procurement/ai-governance/capabilities"),
    ("get", "/procurement/ai-governance/capabilities"),
    ("get", "/procurement/ai-governance/capabilities/{code}"),
    ("post", "/procurement/ai-governance/capabilities/{code}/state"),
    ("post", "/procurement/ai-governance/capabilities/{code}/decide"),
    ("get", "/procurement/ai-governance/capabilities/{code}/trace"),
    ("get", "/procurement/ai-governance/capabilities/{code}/overrides"),
    ("post", "/procurement/ai-governance/human-decisions"),
    # procuraAI 安全治理（批次3）：F3 kill switch / F4 双标识 / G15 公平，六卷 §6 待对齐后移除。
    ("get", "/procurement/ai-governance/safety/kill-switch"),
    ("post", "/procurement/ai-governance/safety/kill-switch/engage"),
    ("post", "/procurement/ai-governance/safety/kill-switch/disengage"),
    ("get", "/procurement/ai-governance/safety/kill-switch/drill-status"),
    ("post", "/procurement/ai-governance/safety/content-labels/check"),
    ("post", "/procurement/ai-governance/safety/fairness/evaluate"),
    # procuraAI 业务 AI 建议骨架（批次5 纯工程）：源码先行、已登记 openapi.yaml，六卷 §6 待 owner 对齐后移除本组豁免。
    ("get", "/procurement/ai-advisory/capabilities"),
    ("get", "/procurement/ai-advisory/capabilities/{code}/advice"),
})
LLD_ENDPOINT_ROW_RE = re.compile(
    r"^\|\s*`(GET|POST|PUT|PATCH|DELETE)`\s*\|\s*`(/(?:api/v1/)?[^`]+)`", re.M)
OA_PATH_RE = re.compile(r"^  (/[^\s:]*):\s*$", re.M)
OA_METHOD_RE = re.compile(r"^    (get|post|put|patch|delete):\s*$", re.M)
CHARTER_V02_ANCHORS = (
    "ISO 4217", "COMPENSATABLE", "REBUILD", "RFC 9457", "cursor",
    "aggregate_version", "tolerant reader", "A8", "FOR UPDATE SKIP LOCKED",
    "附录 A", "附录 B", "附录 C", "附录 D", "附录 E",
)
SEQ_SVG_ANCHORS = ("①", "②", "③", "REBUILD", "InvoiceMatched", "DLQ", "partition_key")
PERMISSION_ACTIONS = frozenset({"read", "write", "approve", "export", "admin"})

TOPIC_RE = re.compile(r"^domain\.procurement\.[a-z0-9_]+\.v1$")
DOMAIN_TOKEN_RE = re.compile(r"domain\.procurement\.[a-z0-9_.*]+")
ASYNC_CHANNEL_RE = re.compile(r"^  (domain\.procurement\.[a-z0-9_.]+):\s*$", re.M)
# A8.7 / A10.4：从三处真源表解析「事件 → 冻结 topic」映射（外部锚点比对用）。
FROZEN_ROW_RE = re.compile(
    r"^\|\s+`(?P<event>[A-Z][A-Za-z0-9]*)`\s+\|\s+`"
    r"(?P<topic>domain\.procurement\.[a-z0-9_.]+)`\s+\|", re.M)
ERROR_CODE_RE = re.compile(r"\b3\d{4}\b")
CATALOG_CODE_RE = re.compile(r"code: '(\d{5})'")
PERMISSION_RE = re.compile(r"\b(?:procurement|portal):([a-z][a-z0-9-]*):([a-z/]+)")
# A10：旧族状态表 / SVG 文字层 / 正文判废语境。
LEGACY_STATES = ("真源", "受限引用", "历史归档", "作废")
LEGACY_STATUS_ROW_RE = re.compile(
    r"^\|\s*\[[^\]]+\]\(\./(采购AI-[^)]+\.md)\)\s*\|\s*([^|]*?)\s*\|", re.M)
SVG_TEXT_RE = re.compile(r"<text\b[^>]*>([^<]*)</text>")
A10_MD_BANNED = ("AuditBus", "A1–A6", "LLD v0.2", "contract_no 主键")
A10_BANNED_NEG = (
    "废弃", "判废", "已删除", "删除", "原", "修订", "历史", "不得", "不新建",
    "拦截", "扫描", "清零", "已撤销", "撤销", "撤回", "失效", "取代", "校正",
    "修正", "已关闭", "禁用", "不得引用",
)

# A4：绝不允许出现的「v0.2 决策原文」，任何语境都判红。
HARD_FORBIDDEN = (
    "| **Audit** | 平台审计总线（ADR-0007 IAM 审计总线 / ADR-0009 审计日志拆分）",
    "| **EventBus/Outbox** | 事件规范 + `bp_outbox` | 跨部署单元写协作 |",
    "| 退回指定节点 | 驳回走「新建修订版本 + 重新发起」，不改写原实例 |",
    "| 委派 / 转办 / 加签 | 统一任务中心人工干预 + 平台运维兜底 |",
    "**v1 能力缺口与一期降级方案（v0.2 新增）**",
    "WF v1 实证缺子流程/退回/委派/SLA",
    "| 门禁总入口 | `scripts/check.sh` + CI | 机器可验证 gate 优先于人工 |",
    "三单匹配作为跨域强一致不变量，由采购域保证",
    "未结应付恒等于已收未付发票净额",
)

# A4：允许出现在「为何改 / 已废弃 / 已校正」语境，但不得作为决策独立出现。
CONTEXT_FORBIDDEN = (
    "平台审计总线（ADR-0007",
    "动作级细码授权（`RuntimeAccessGuard`）",
    "承接所有审批",
    "注解生成 DDL",
    "三单匹配作为跨域强一致不变量",
    "未结应付 = 已收未付发票净额",
    "结论回写 `contract_no`",
    "HC-001/006（零豁免）",
    "v1 未实现清单",
    "门禁总入口 = `scripts/check.sh`",
)
# 否定 / 修订语境标记（出现在命中点 ±70 字符内才放行）
DEPRECATION_MARKERS = (
    "废弃", "撤回", "已过时", "过时", "失真", "校正", "修正", "误用", "高估",
    "不得", "不再", "改为", "收窄", "推翻", "不成立", "并非", "不是", "否定",
    "v0.2 写法", "问题", "冲突", "已由", "→", "实为", "不存在", "清单过时",
    "禁止", "已改", "修订", "诊断", "依据", "校准", "证伪", "为何改", "已废弃",
)
EXTERNAL_REF_PREFIXES = ("合规", "规范", "指导意见", "PRD", "D3", "ADR", "195")

# A5：经源码实证校准后必须保留的能力锚点
REQUIRED_ANCHORS = {
    "总体": (
        "@PreAuthorize", "publishFrom", "TenantAbstractEntity", "bone-app-purchase",
        "ci.yml", "rejectToNode", "t_proc_outbox", "t_proc_processed_event",
        "check_procura_alignment.py", "子流程", "SLA",
    ),
    "领域": (
        "@PreAuthorize", "publishFrom", "TenantAbstractEntity", "bone-app-purchase",
        "rejectToNode", "t_proc_processed_event", "@Version", "@Sql",
        "WorkflowConditionEvaluator", "check_procura_alignment.py", "子流程", "SLA",
    ),
    "基线": (
        "@PreAuthorize", "publishFrom", "TenantAbstractEntity", "bone-app-purchase",
        "ci.yml", "t_proc_outbox", "--self-test", "rejectToNode", "子流程", "SLA",
    ),
    "README": (
        "bone-app-purchase", "check_procura_alignment.py", "真源约定", "v0.3",
        "采购域-BONE框架能力对齐与落地基线.md",
    ),
}

SECTION_RE = re.compile(r"^#{2,4}\s+(\d+(?:\.\d+)*)\.?\s", re.M)
# 总纲 v0.2 的专题子节采用「**16.8 标题**」粗体段落而非 ### 标题，
# 同样是可被 §x.y 引用的锚点；只并入可解析集合，不参与章节编号重复判据。
BOLD_SECTION_RE = re.compile(r"^\*\*(\d+(?:\.\d+)+)\s", re.M)
CROSS_REF_RE = re.compile(
    r"(总体|领域设计|领域|能力基线|基线|总纲)(?:\s*方案)?\s*§\s*(\d+(?:\.\d+)*)"
)
BARE_REF_RE = re.compile(r"(.{0,12})§\s*(\d+(?:\.\d+)*)")
LINK_RE = re.compile(r"\]\((\.{1,2}/[^)]+)\)")
VERSION_RE = re.compile(r">\s*\*\*版本\*\*：(v\d+\.\d+)")
REF_TARGET = {
    "总体": "总体", "领域": "领域", "领域设计": "领域",
    "能力基线": "基线", "基线": "基线", "总纲": "总纲",
}


@dataclass
class Ctx:
    texts: dict[str, str] = field(default_factory=dict)
    sections: dict[str, set[str]] = field(default_factory=dict)
    assets: list[Path] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)
    artifacts: dict[str, str] = field(default_factory=dict)
    artifact_missing: list[str] = field(default_factory=list)
    # A10：新增真源 / SVG 文字层 / 旧 POC 族，全部随 Ctx 注入以支持负向反证。
    extra: dict[str, str] = field(default_factory=dict)
    svgs: dict[str, str] = field(default_factory=dict)
    legacy: dict[str, str] = field(default_factory=dict)
    extra_missing: list[str] = field(default_factory=list)
    # A10.17：CI / check.sh / 本地一键入口，随 Ctx 注入以支持负向反证（不读真实磁盘）。
    entries: dict[str, str] = field(default_factory=dict)
    entry_missing: list[str] = field(default_factory=list)
    # A10.22：HTML 交付物随 Ctx 注入，支持负向反证（不读真实磁盘）。
    html: dict[str, str] = field(default_factory=dict)
    html_missing: list[str] = field(default_factory=list)
    # A10.25：评测集 JSON 真源随 Ctx 注入，支持负向反证（不读真实磁盘、不硬编码数字）。
    evalset: str = ""
    evalset_missing: list[str] = field(default_factory=list)
    # A10.27：本机 outputs 报告清单 + git 跟踪真值（跨机器 outputs 为空则宽容放行）。
    evidence_files: list[str] = field(default_factory=list)
    tracked_evidence: set[str] = field(default_factory=set)
    # A10.28：门禁自身源码快照，随 Ctx 注入以支持「真源扩容但文档未同步」负向反证。
    manifest_source: str = ""


def _sections(text: str) -> set[str]:
    return set(SECTION_RE.findall(text)) | set(BOLD_SECTION_RE.findall(text))


def _numbered_headings(text: str) -> list[str]:
    return SECTION_RE.findall(text)


def _load_artifacts() -> tuple[dict[str, str], list[str]]:
    artifacts: dict[str, str] = {}
    missing: list[str] = []
    for key, path in ARTIFACT_FILES.items():
        if path.is_file():
            artifacts[key] = path.read_text(encoding="utf-8")
        else:
            missing.append(f"{key}: {path}")
    return artifacts, missing


def _load_a10_assets() -> tuple[dict[str, str], dict[str, str], dict[str, str], list[str]]:
    """A10 资产：新增真源 / SVG 全文 / 旧 POC 族。缺文件记入 extra_missing（fail-closed）。"""
    extra: dict[str, str] = {}
    svgs: dict[str, str] = {}
    legacy: dict[str, str] = {}
    missing: list[str] = []
    for name, path in EXTRA_DOCS.items():
        if path.is_file():
            extra[name] = path.read_text(encoding="utf-8")
        else:
            missing.append(f"extra:{name}: {path}")
    for path in sorted(ASSETS.glob("*.svg")):
        svgs[path.name] = path.read_text(encoding="utf-8")
    if not svgs:
        missing.append("svgs: assets/*.svg 为空")
    for name in LEGACY_DOCS:
        path = BASE / name
        if path.is_file():
            legacy[name] = path.read_text(encoding="utf-8")
        else:
            missing.append(f"legacy:{name}")
    return extra, svgs, legacy, missing


def _load_html() -> tuple[dict[str, str], list[str]]:
    """A10.22：售前 HTML 交付物纳入 Ctx；缺文件 fail-closed。"""
    html: dict[str, str] = {}
    missing: list[str] = []
    for name, path in HTML_DOCS.items():
        if path.is_file():
            html[name] = path.read_text(encoding="utf-8")
        else:
            missing.append(f"html:{name}: {path}")
    return html, missing


def _load_evalset() -> tuple[str, list[str]]:
    """A10.25：评测集 JSON 真源纳入 Ctx；缺文件 / 空文件 fail-closed。"""
    if not EVALSET_JSON.is_file():
        return "", [f"evalset:{EVALSET_JSON}"]
    text = EVALSET_JSON.read_text(encoding="utf-8")
    return text, ([] if text.strip() else [f"evalset:empty:{EVALSET_JSON}"])


def _load_evidence() -> tuple[list[str], set[str]]:
    """A10.27：本机 outputs 诊断报告 + git 跟踪真值，随 Ctx 注入以支持负向反证。"""
    out_dir = ROOT / "outputs"
    files = sorted(p.name for p in out_dir.glob("procuraAI-*.md")) if out_dir.is_dir() else []
    try:
        res = subprocess.run(["git", "ls-files", "outputs/"], cwd=ROOT,
                             capture_output=True, text=True, timeout=10)
        tracked = {Path(x).name for x in res.stdout.splitlines() if x.strip()}
    except (OSError, subprocess.SubprocessError):
        tracked = set()
    return files, tracked


def load() -> Ctx:
    texts: dict[str, str] = {}
    missing: list[str] = []
    for name, path in ALL_DOCS.items():
        if path.is_file():
            texts[name] = path.read_text(encoding="utf-8")
        else:
            missing.append(f"{name}: {path}")
    assets = sorted(ASSETS.glob("*.svg")) if ASSETS.is_dir() else []
    artifacts, artifact_missing = _load_artifacts()
    extra, svgs, legacy, extra_missing = _load_a10_assets()
    entries, entry_missing = _load_entries()
    html, html_missing = _load_html()
    evalset, evalset_missing = _load_evalset()
    evidence_files, tracked_evidence = _load_evidence()
    manifest_source = _load_manifest_source()
    return Ctx(
        texts=texts,
        sections={k: _sections(v) for k, v in texts.items()},
        assets=assets,
        missing=missing,
        artifacts=artifacts,
        artifact_missing=artifact_missing,
        extra=extra,
        svgs=svgs,
        legacy=legacy,
        extra_missing=extra_missing,
        entries=entries,
        entry_missing=entry_missing,
        html=html,
        html_missing=html_missing,
        evalset=evalset,
        evalset_missing=evalset_missing,
        evidence_files=evidence_files,
        tracked_evidence=tracked_evidence,
        manifest_source=manifest_source,
    )


def derive(texts: dict[str, str], assets: list[Path], missing: list[str] | None = None) -> Ctx:
    """由注入后的文本重建上下文（--self-test 用）。"""
    artifacts, artifact_missing = _load_artifacts()
    extra, svgs, legacy, extra_missing = _load_a10_assets()
    entries, entry_missing = _load_entries()
    html, html_missing = _load_html()
    evalset, evalset_missing = _load_evalset()
    evidence_files, tracked_evidence = _load_evidence()
    manifest_source = _load_manifest_source()
    return Ctx(
        texts=dict(texts),
        sections={k: _sections(v) for k, v in texts.items()},
        assets=list(assets),
        missing=list(missing or []),
        artifacts=artifacts,
        artifact_missing=artifact_missing,
        extra=extra,
        svgs=svgs,
        legacy=legacy,
        extra_missing=extra_missing,
        entries=entries,
        entry_missing=entry_missing,
        html=html,
        html_missing=html_missing,
        evalset=evalset,
        evalset_missing=evalset_missing,
        evidence_files=evidence_files,
        tracked_evidence=tracked_evidence,
        manifest_source=manifest_source,
    )


# ---------------------------------------------------------------- A1
def check_a1(ctx: Ctx) -> tuple[bool, list[str]]:
    msgs: list[str] = []
    if ctx.missing:
        msgs.append(f"缺失文件：{ctx.missing}")
    readme = ctx.texts.get("README", "")
    for name in SOURCE_DOCS:
        text = ctx.texts.get(name, "")
        if not text:
            msgs.append(f"A1 缺少真源文档 {name}")
            continue
        m = VERSION_RE.search(text)
        if not m:
            msgs.append(f"A1 {name} 无版本头")
        elif m.group(1) != EXPECTED_VERSIONS[name]:
            msgs.append(f"A1 {name} 版本 {m.group(1)} != 期望 {EXPECTED_VERSIONS[name]}")
        filename = DOC_FILES[name].name
        rows = [ln for ln in readme.splitlines() if filename in ln]
        if not rows:
            msgs.append(f"A1 README 未登记 {filename}")
        elif not any(EXPECTED_VERSIONS[name] in ln for ln in rows):
            msgs.append(f"A1 README 登记行版本与 {name} 不一致")
        for other in SOURCE_DOCS:
            if other == name:
                continue
            if DOC_FILES[other].name not in text:
                msgs.append(f"A1 {name} 未互引 {other}")
        if "check_procura_alignment.py" not in text:
            msgs.append(f"A1 {name} 未登记文档族门禁脚本")
    if "真源约定" not in readme:
        msgs.append("A1 README 缺少真源约定")
    for name in DESIGN_DOCS:
        text = ctx.texts.get(name, "")
        if not text:
            msgs.append(f"A1 缺详细设计卷 {name}")
            continue
        m = VERSION_RE.search(text)
        if not m or m.group(1) != LLD_VERSION:
            msgs.append(f"A1 {name} 版本头缺失或不是 {LLD_VERSION}")
        if "**状态**：**Proposal" not in text:
            msgs.append(f"A1 {name} 状态头缺失或不是 Proposal（设计态不得写成已实现）")
        if ALL_DOCS[name].name not in readme:
            msgs.append(f"A1 README 未登记详细设计卷 {name}")
        if name != "总纲" and "00-总纲与统一约定.md" not in text:
            msgs.append(f"A1 {name} 未引用总纲")
    charter = ctx.texts.get("总纲", "")
    for src in ("采购总体架构方案.md", "采购领域架构设计方案.md",
                "采购域-BONE框架能力对齐与落地基线.md"):
        if src not in charter:
            msgs.append(f"A1 总纲未引用上游真源 {src}")
    return (not msgs), msgs


# ---------------------------------------------------------------- A2
def check_a2(ctx: Ctx) -> tuple[bool, list[str]]:
    msgs: list[str] = []
    for name in SOURCE_DOCS:
        text = ctx.texts.get(name, "")
        heads = _numbered_headings(text)
        dups = [h for h, c in collections.Counter(heads).items() if c > 1]
        if dups:
            msgs.append(f"A2 {name} 章节编号重复：{sorted(dups)}")
    union: set[str] = set()
    for s in ctx.sections.values():
        union |= s
    for name, text in ctx.texts.items():
        for prefix, num in CROSS_REF_RE.findall(text):
            target = REF_TARGET[prefix]
            if num not in ctx.sections.get(target, set()):
                msgs.append(f"A2 {name} 悬空跨文档引用 {prefix}§{num}")
        for m in BARE_REF_RE.finditer(text):
            lead, num = m.group(1), m.group(2)
            if num in ctx.sections.get(name, set()) or num in union:
                continue
            # 合规 §21–§24 / §29 等外部条文：跨行范围引用只看 12 字符 lead 会误判，
            # 因此按「所在整行」判定外部语境。
            line_start = text.rfind("\n", 0, m.start()) + 1
            line_end = text.find("\n", m.end())
            line = text[line_start: line_end if line_end >= 0 else len(text)]
            # 只有「整数条号」才可能是外部法规条文（合规 §24 / 指导意见 §29）；
            # 带小数的 §x.y 一律按内部锚点严格解析，防止借「合规」二字掩盖悬空引用。
            if (any(k in lead for k in EXTERNAL_REF_PREFIXES)
                    or (any(k in line for k in EXTERNAL_REF_PREFIXES) and "." not in num)):
                continue
            if any(k in lead for k in ("总体", "领域", "基线")):
                continue  # 已在跨文档引用判据中校验
            msgs.append(f"A2 {name} 未解析 §{num}（上下文：{lead.strip()!r}）")
    return (not msgs), msgs


# ---------------------------------------------------------------- A3
def check_a3(ctx: Ctx) -> tuple[bool, list[str]]:
    msgs: list[str] = []
    for name, text in ctx.texts.items():
        doc_dir = ALL_DOCS.get(name, BASE).parent  # LLD 卷在 detailed-design/ 子目录
        for rel in LINK_RE.findall(text):
            if not (doc_dir / rel).exists():
                msgs.append(f"A3 {name} 相对链接缺失：{rel}")
    for svg_name in KEY_SVGS:
        if not (ASSETS / svg_name).is_file():
            msgs.append(f"A3 关键架构图缺失：{svg_name}")
    for svg in ctx.assets:
        try:
            root = ET.parse(svg).getroot()
            vb = root.get("viewBox")
            if not vb:
                msgs.append(f"A3 {svg.name} 缺 viewBox")
                continue
            parts = [float(x) for x in vb.split()]
            if len(parts) != 4:
                msgs.append(f"A3 {svg.name} viewBox 非法")
                continue
            _, _, vb_w, vb_h = parts
            for el in root.iter():
                try:
                    y = float(el.get("y", "0"))
                    h = float(el.get("height", "0"))
                    x = float(el.get("x", "0"))
                    w = float(el.get("width", "0"))
                except (TypeError, ValueError):
                    continue  # 百分比 / 带单位坐标跳过
                if y > vb_h + 1 or y + h > vb_h + 1 or x > vb_w + 1 or x + w > vb_w + 1:
                    msgs.append(f"A3 {svg.name} 元素溢出 viewBox（x={x},y={y},w={w},h={h}）")
                    break
        except ET.ParseError as exc:
            msgs.append(f"A3 {svg.name} XML 解析失败：{exc}")
    return (not msgs), msgs


# ---------------------------------------------------------------- A4
def check_a4(ctx: Ctx) -> tuple[bool, list[str]]:
    msgs: list[str] = []
    for name, text in ctx.texts.items():
        for phrase in HARD_FORBIDDEN:
            if phrase in text:
                msgs.append(f"A4 {name} 出现已废弃决策原文：{phrase[:40]}…")
        for phrase in CONTEXT_FORBIDDEN:
            start = 0
            while True:
                idx = text.find(phrase, start)
                if idx < 0:
                    break
                window = text[max(0, idx - 70): idx + len(phrase) + 70]
                if not any(m in window for m in DEPRECATION_MARKERS):
                    msgs.append(f"A4 {name} 废弃表述脱离否定语境：{phrase[:36]}…")
                start = idx + len(phrase)
    return (not msgs), msgs


# ---------------------------------------------------------------- A5
def check_a5(ctx: Ctx) -> tuple[bool, list[str]]:
    msgs: list[str] = []
    for name, anchors in REQUIRED_ANCHORS.items():
        text = ctx.texts.get(name, "")
        for token in anchors:
            if token not in text:
                msgs.append(f"A5 {name} 缺平台实证锚点：{token}")
    return (not msgs), msgs


# ---------------------------------------------------------------- A6
def check_a6(ctx: Ctx) -> tuple[bool, list[str]]:
    msgs: list[str] = []
    constants = {
        "HARD_FORBIDDEN": HARD_FORBIDDEN,
        "CONTEXT_FORBIDDEN": CONTEXT_FORBIDDEN,
        "DEPRECATION_MARKERS": DEPRECATION_MARKERS,
        "REQUIRED_ANCHORS": REQUIRED_ANCHORS,
        "EXPECTED_VERSIONS": EXPECTED_VERSIONS,
        "KEY_SVGS": KEY_SVGS,
        "SOURCE_DOCS": SOURCE_DOCS,
        "DESIGN_DOCS": DESIGN_DOCS,
        "LLD_SECTIONS": LLD_SECTIONS,
        "LLD_ANCHORS": LLD_ANCHORS,
        "LLD_MODULES": LLD_MODULES,
        "ARTIFACT_FILES": ARTIFACT_FILES,
        "OPENAPI_REQUIRED_PATHS": OPENAPI_REQUIRED_PATHS,
        "EXTRA_OPENAPI_ENDPOINTS": EXTRA_OPENAPI_ENDPOINTS,
        "CHARTER_V02_ANCHORS": CHARTER_V02_ANCHORS,
        "CHARTER_V03_ANCHORS": CHARTER_V03_ANCHORS,
        "SEQ_SVG_ANCHORS": SEQ_SVG_ANCHORS,
        "PERMISSION_ACTIONS": PERMISSION_ACTIONS,
        "V03_VOLUMES": V03_VOLUMES,
        "V03_SUBSECTIONS": V03_SUBSECTIONS,
        "V03_ANCHORS": V03_ANCHORS,
        "V03_ELEMENT_RULES": V03_ELEMENT_RULES,
        "FROZEN_EVENT_TYPES": FROZEN_EVENT_TYPES,
        "EXTRA_DOCS": EXTRA_DOCS,
        "LEGACY_DOCS": LEGACY_DOCS,
        "SVG_BANNED_TEXTS": SVG_BANNED_TEXTS,
        "REVOCATION_MARKERS": REVOCATION_MARKERS,
        "CONTRACT_REVIEWED_FIELDS": CONTRACT_REVIEWED_FIELDS,
    }
    for key, value in constants.items():
        if not value:
            msgs.append(f"A6 常量集合为空（判据将恒绿）：{key}")
    for floor in (MIN_REGISTRY_EVENTS, MIN_ERROR_CODES, MIN_PERMISSION_RESOURCES,
                  MIN_V03_ANCHORS_PER_VOL, MIN_V03_PROBES, MIN_LLD_ENDPOINT_ROWS):
        if not isinstance(floor, int) or floor <= 0:
            msgs.append(f"A6 下界常量非法（判据将恒绿）：{floor!r}")
    # R5：下界必须与「外部冻结锚点 + LLD 新增下界」推导值一致，防止改小数字仍恒绿。
    if MIN_REGISTRY_EVENTS != EXPECTED_REGISTRY_SIZE:
        msgs.append(f"A6 下界常量 MIN_REGISTRY_EVENTS={MIN_REGISTRY_EVENTS} 与外部锚点推导值 "
                    f"{EXPECTED_REGISTRY_SIZE} 不一致（{len(FROZEN_EVENT_TYPES)} Frozen + "
                    f"{LLD_NEW_EVENTS_FLOOR} LLD）")
    if ctx.extra_missing or len(ctx.extra) != len(EXTRA_DOCS) or not ctx.svgs or not ctx.legacy:
        msgs.append(f"A6 A10 资产集合不完整：missing={ctx.extra_missing}, "
                    f"extra={sorted(ctx.extra)}, svgs={len(ctx.svgs)}, legacy={len(ctx.legacy)}")
    for key, text in {**ctx.extra, **ctx.svgs, **ctx.legacy}.items():
        if not text.strip():
            msgs.append(f"A6 A10 资产内容为空：{key}")
    if ctx.artifact_missing or len(ctx.artifacts) != len(ARTIFACT_FILES):
        msgs.append(f"A6 契约工件集合不完整：missing={ctx.artifact_missing}, "
                    f"got={sorted(ctx.artifacts)}")
    for key, text in ctx.artifacts.items():
        if not text.strip():
            msgs.append(f"A6 契约工件内容为空：{key}")
    if ctx.missing or len(ctx.texts) != len(ALL_DOCS):
        msgs.append(f"A6 文档集合不完整：missing={ctx.missing}, got={sorted(ctx.texts)}")
    for name, text in ctx.texts.items():
        if not text.strip():
            msgs.append(f"A6 {name} 内容为空")
    for name in SOURCE_DOCS + tuple(DESIGN_DOCS):
        if not ctx.sections.get(name):
            msgs.append(f"A6 {name} 章节集合为空")
    if not ctx.assets:
        msgs.append("A6 assets 集合为空")
    if not any(CROSS_REF_RE.findall(v) for v in ctx.texts.values()):
        msgs.append("A6 跨文档 § 引用集合为空")
    if not any(LINK_RE.findall(v) for v in ctx.texts.values()):
        msgs.append("A6 相对链接集合为空")
    return (not msgs), msgs


# ---------------------------------------------------------------- A7
def check_a7(ctx: Ctx) -> tuple[bool, list[str]]:
    """模块详细设计族（LLD）完整性与模板合规。"""
    msgs: list[str] = []
    charter = ctx.texts.get("总纲", "")
    for mod in LLD_MODULES:
        if mod not in charter:
            msgs.append(f"A7 总纲模块覆盖矩阵缺 {mod}")
    for name in DESIGN_DOCS:
        text = ctx.texts.get(name, "")
        if not text:
            msgs.append(f"A7 缺详细设计卷 {name}")
            continue
        heads = re.findall(r"^## (\d+)\. ", text, re.M)
        missing = [n for n in LLD_SECTIONS if n not in heads]
        if missing:
            msgs.append(f"A7 {name} 缺 LLD 章节：{missing}")
        dups = [h for h, c in collections.Counter(heads).items() if c > 1]
        if dups:
            msgs.append(f"A7 {name} LLD 章节编号重复：{sorted(dups)}")
        for token in LLD_ANCHORS:
            if token not in text:
                msgs.append(f"A7 {name} 缺必备锚点：{token}")
        if name != "总纲" and not re.search(r"\| L\d+ \|", text):
            msgs.append(f"A7 {name} 未登记 L 级待决项")
    return (not msgs), msgs


# ---------------------------------------------------------------- A8
# --- R5 外部冻结锚点 ---------------------------------------------------------
FROZEN_TABLE_SLICES = {
    "总体 §7.1": ("总体", "### 7.1 关键事件 payload 契约", "\n> **信封"),
    "领域 §6.2": ("领域", "### 6.2 领域事件契约", "### 6.3"),
    "总纲附录 B.1": ("总纲", "**B.1 已冻结", "**B.2 LLD 级新增"),
}


def _frozen_rows(text: str, start: str, end: str) -> dict[str, str]:
    """从上游真源表解析 eventType → topic；期望值不来自被校验的附录 B。"""
    if start not in text:
        return {}
    seg = text.split(start, 1)[1]
    if end in seg:
        seg = seg.split(end, 1)[0]
    return {e: t for e, t in FROZEN_ROW_RE.findall(seg)}


def _frozen_tables(ctx: Ctx) -> dict[str, dict[str, str]]:
    return {label: _frozen_rows(ctx.texts.get(name, ""), start, end)
            for label, (name, start, end) in FROZEN_TABLE_SLICES.items()}


def _generator_namespace(src: str) -> dict:
    """在隔离命名空间执行生成器源码（用注入内容，不读盘，保证负向探针可注入）。"""
    ns: dict = {
        "__name__": "procura_asyncapi_gen",
        "__file__": str(ARTIFACT_FILES["generate_asyncapi.py"]),
    }
    exec(compile(src, "generate_asyncapi.py", "exec"), ns)  # noqa: S102 - 仓库内可信工件
    return ns



def _invoice_truth_fields(d3: str) -> set[str]:
    """解析 D3-v2 §2.1 InvoiceMatched 子表，得到字段级真源集合（不读硬编码期望值）。"""
    if "### InvoiceMatched" not in d3:
        return set()
    seg = d3.split("### InvoiceMatched", 1)[1].split("\n### ", 1)[0]
    return set(INVOICE_TRUTH_ROW_RE.findall(seg))


def _payload_fields(text: str) -> set[str]:
    """从反引号字段列表（含逗号 / enum / 可空标记）中抽出 snake_case 字段名。"""
    out: set[str] = set()
    for chunk in re.findall(r"`([^`]+)`", text):
        for tok in re.split(r"[,/\s()\[\]?]+", chunk):
            if (tok not in ("enum", "type", "format", "description", "required")
                    and re.fullmatch(r"[a-z_][a-z0-9_]*", tok)):
                out.add(tok)
    return out


def _asyncapi_invoice_properties(yaml_text: str) -> set[str]:
    """取 AsyncAPI InvoiceMatched message 的 payload.properties 键（排除信封聚合版本戳）。"""
    m = re.search(r"^    InvoiceMatched:\s*\n(?P<body>.*?)(?=^    [A-Za-z]\w*:\s*$|\Z)",
                  yaml_text, re.M | re.S)
    if not m:
        return set()
    props = set(INVOICE_PROP_RE.findall(m.group("body")))
    props.discard("aggregate_version")
    return props


def _invoice_segments(src: str, body: str) -> list[tuple[str, int, str]]:
    """抽取 InvoiceMatched 相关片段：单行声明 + JSON 事件块 + AsyncAPI message 块。

    逐行扫描会漏掉「eventType 声明行与 payload 字段分处多行」的 JSON 示例——
    这正是 C-A 复诊发现的假绿根因之一，故此处做块级收集。
    """
    lines = body.splitlines()
    out: list[tuple[str, int, str]] = []
    i = 0
    while i < len(lines):
        ln = lines[i]
        if "InvoiceMatched" not in ln:
            i += 1
            continue
        is_json = bool(re.search(r'"eventType"\s*:\s*"InvoiceMatched"', ln)
                       or "eventType: InvoiceMatched" in ln)
        is_yaml_msg = bool(re.match(r"^    InvoiceMatched:\s*$", ln))
        if is_json or is_yaml_msg:
            block = [ln]
            j = i + 1
            while j < len(lines) and j < i + 80:
                nxt = lines[j]
                block.append(nxt)
                if is_json and (nxt.strip().startswith("```") or re.search(r'"eventType"\s*:', nxt)):
                    break
                if is_yaml_msg and re.match(r"^    [A-Za-z]\w*:\s*$", nxt):
                    break
                j += 1
            out.append((src, i + 1, "\n".join(block)))
            i = j + 1
            continue
        out.append((src, i + 1, ln))
        i += 1
    return out


def check_a8(ctx: Ctx) -> tuple[bool, list[str]]:
    """契约工件一致性：注册表 ↔ AsyncAPI 零漂移 / 码字唯一性 / topic 白名单 / 资产引用。"""
    msgs: list[str] = []
    charter = ctx.texts.get("总纲", "")
    vols = {n: ctx.texts.get(n, "") for n in DESIGN_DOCS if n != "总纲"}
    art = ctx.artifacts
    d3v2_text = art.get("D3v2", "")
    openapi = art.get("openapi.yaml", "")
    asyncapi = art.get("asyncapi.yaml", "")
    gen_src = art.get("generate_asyncapi.py", "")
    seq_svg = art.get(SEQ_SVG, "")
    for key in ARTIFACT_FILES:
        if key not in art:
            msgs.append(f"A8 缺契约工件：{key}")

    # --- 8.1 附录 B 注册表 ↔ AsyncAPI 零漂移 ---------------------------------
    gen: dict = {}
    if gen_src:
        try:
            gen = _generator_namespace(gen_src)
        except Exception as exc:  # noqa: BLE001 - 工件不可执行必须判红
            msgs.append(f"A8 生成器源码不可执行：{exc}")
    rows: list[dict[str, str]] = []
    if gen:
        try:
            rows = gen["parse_registry"](charter)
        except (SystemExit, Exception) as exc:  # noqa: B014 - 生成器主动 fail-closed
            msgs.append(f"A8 附录 B 注册表解析失败：{exc}")
    topics = [r["topic"] for r in rows]
    events = [r["event"] for r in rows]
    if len(rows) < MIN_REGISTRY_EVENTS:
        msgs.append(f"A8 注册表条目 {len(rows)} < 下界 {MIN_REGISTRY_EVENTS}（疑似被删或解析失败）")
    for label, seq in (("eventType", events), ("topic", topics)):
        for dup in sorted(k for k, c in collections.Counter(seq).items() if c > 1):
            msgs.append(f"A8 注册表 {label} 重复：{dup}")
    for t in topics:
        if not TOPIC_RE.match(t):
            msgs.append(f"A8 注册表 topic 不符命名规范：{t}")

    if gen and rows:
        try:
            fields = gen["parse_fields_from_texts"](rows, vols)
            schemas = gen["parse_payload_schemas"](d3v2_text) if d3v2_text else {}
            expected = gen["render"](rows, fields, schemas)
            if asyncapi != expected:
                exp_lines, act_lines = expected.splitlines(), asyncapi.splitlines()
                diff = next((i + 1 for i, (a, b) in enumerate(zip(exp_lines, act_lines))
                             if a != b), min(len(exp_lines), len(act_lines)) + 1)
                msgs.append(f"A8 asyncapi.yaml 与附录 B 漂移（首个差异行 {diff}；"
                            f"注册表 {len(rows)} 条），须重跑 generate_asyncapi.py")
        except (SystemExit, Exception) as exc:  # noqa: B014
            msgs.append(f"A8 零漂移重算失败：{exc}")

    # --- 8.6 核心 / INBOUND 事件 payload 非空壳（续诊 O1 闭合 payload 空壳）---
    if gen and d3v2_text:
        try:
            core_schemas = gen["parse_payload_schemas"](d3v2_text)
        except (SystemExit, Exception) as exc:  # noqa: B014
            core_schemas = {}
            msgs.append(f"A8 D3-v2 §2/§2.1 解析失败：{exc}")
        if not core_schemas:
            msgs.append("A8 未从 D3-v2 §2/§2.1 解析到核心事件 payload schema（O1 收口缺失）")
        for ev, flds in core_schemas.items():
            if len(flds) < 1:
                msgs.append(f"A8 核心事件 {ev} payload schema 字段数为 0（空壳，O1 未闭合）")

    channels = ASYNC_CHANNEL_RE.findall(asyncapi)
    for dup in sorted(k for k, c in collections.Counter(channels).items() if c > 1):
        msgs.append(f"A8 AsyncAPI channel 重复：{dup}")
    reg_set, ch_set = set(topics), set(channels)
    for t in sorted(reg_set - ch_set):
        msgs.append(f"A8 已登记事件未落 AsyncAPI channel：{t}")
    for t in sorted(ch_set - reg_set):
        msgs.append(f"A8 AsyncAPI channel 未登记注册表（禁止临时 Topic）：{t}")
    title_pairs = re.findall(
        r"^  (domain\.procurement\.[a-z0-9_.]+):\n    address: [^\n]*\n    title: (\w+)",
        asyncapi, re.M)
    want_titles = dict(zip(topics, events))
    for topic, event in title_pairs:
        if want_titles.get(topic) != event:
            msgs.append(f"A8 channel title 与注册表不符：{topic} → {event}")

    # --- 8.2 错误码唯一性与双向一致 -----------------------------------------
    a_sec = ""
    if "## 附录 A" in charter:
        a_sec = charter.split("## 附录 A", 1)[1].split("## 附录 B", 1)[0]
    else:
        msgs.append("A8 总纲缺附录 A 错误码目录")
    charter_codes = set(ERROR_CODE_RE.findall(a_sec))
    catalog = CATALOG_CODE_RE.findall(
        openapi.split("x-error-catalog:", 1)[1]) if "x-error-catalog:" in openapi else []
    if not catalog:
        msgs.append("A8 openapi.yaml 缺 x-error-catalog 或未解析到编号")
    for dup in sorted(k for k, c in collections.Counter(catalog).items() if c > 1):
        msgs.append(f"A8 错误码目录编号重复：{dup}")
    if len(catalog) < MIN_ERROR_CODES:
        msgs.append(f"A8 错误码目录 {len(set(catalog))} < 下界 {MIN_ERROR_CODES}（疑似被删）")
    catalog_set = set(catalog)
    for c in sorted(charter_codes - catalog_set):
        msgs.append(f"A8 附录 A 错误码未登记进 openapi catalog：{c}")
    for c in sorted(catalog_set - charter_codes):
        msgs.append(f"A8 openapi catalog 错误码未在附录 A 登记：{c}")
    for name in DESIGN_DOCS:
        for c in sorted(set(ERROR_CODE_RE.findall(ctx.texts.get(name, ""))) - catalog_set):
            msgs.append(f"A8 {name} 出现未登记错误码：{c}（新增须先改附录 A + catalog）")

    # --- 8.3 权限码白名单 ---------------------------------------------------
    whitelist: list[str] = []
    for line in charter.splitlines():
        if "resource 白名单" in line:
            # 同一行还有「v0.2 补齐的 6 项」短列表，必须取最长的那段才是全量白名单
            groups = re.findall(r"`([a-z-]+(?:\s/\s[a-z-]+)+)`", line)
            if groups:
                longest = max(groups, key=lambda g: len(g.split("/")))
                whitelist = [x.strip() for x in longest.split("/")]
            break
    if len(whitelist) < MIN_PERMISSION_RESOURCES:
        msgs.append(f"A8 权限码 resource 白名单 {len(whitelist)} < 下界 "
                    f"{MIN_PERMISSION_RESOURCES}（疑似被删或解析失败）")
    wl_set = set(whitelist)
    for name, text in vols.items():
        for res, acts in PERMISSION_RE.findall(text):
            if res not in wl_set:
                msgs.append(f"A8 {name} 使用白名单外 resource：{res}")
            for action in acts.split("/"):
                if action and action not in PERMISSION_ACTIONS:
                    msgs.append(f"A8 {name} 使用白名单外 action：{action}")
    c_sec = charter.split("## 附录 C", 1)[1].split("## 附录 D", 1)[0] if "## 附录 C" in charter else ""
    for n in range(1, 7):
        if not re.search(rf"^\| 0{n} \|", c_sec, re.M):
            msgs.append(f"A8 附录 C 权限码覆盖表缺 0{n} 卷")

    # --- 8.4 未登记 topic 拦截 ----------------------------------------------
    for name, text in ctx.texts.items():
        for token in DOMAIN_TOKEN_RE.findall(text):
            if token == "domain.procurement.*":
                continue  # 06 卷中继「全量通配」声明，非具体 topic
            if token.endswith((".v1", ".v2")) and token not in reg_set:
                msgs.append(f"A8 {name} 出现未登记临时 topic：{token}")
    if "platform.dead_letter.v1" not in charter or "platform.dead_letter.v1" not in asyncapi:
        msgs.append("A8 平台 DLQ 事件未在附录 B.3 与 AsyncAPI 同时登记")

    # --- 8.5 契约资产与时序图引用 -------------------------------------------
    for token in ("openapi: 3.1.0", "x-status: Proposal", "x-frozen: false",
                  "ProblemDetails", "Money", "x-error-catalog", "x-retry-policy"):
        if token not in openapi:
            msgs.append(f"A8 openapi.yaml 缺必备锚点：{token}")
    for path in OPENAPI_REQUIRED_PATHS:
        if path not in openapi:
            msgs.append(f"A8 openapi.yaml 缺关键端点：{path}")
    for token in ("asyncapi: 3.0.0", "x-generated-from", "x-gate",
                  "x-compatibility", "x-envelope", "additionalProperties: true",
                  "verb-less-topics"):
        if token not in asyncapi:
            msgs.append(f"A8 asyncapi.yaml 缺必备锚点：{token}")
    for token in ("--check", "parse_fields_from_texts", "禁止手改"):
        if token not in gen_src:
            msgs.append(f"A8 生成器缺必备能力：{token}")
    for token in SEQ_SVG_ANCHORS:
        if token not in seq_svg:
            msgs.append(f"A8 关键链路时序 SVG 缺必备锚点：{token}")
    for name, text in vols.items():
        if text.count("../assets/" + SEQ_SVG) < 2:
            msgs.append(f"A8 {name} 时序图引用不足 2 处（§2 组件视图 / §9 工程治理）")
    for token in ("contracts/openapi.yaml", "contracts/asyncapi.yaml",
                  "contracts/generate_asyncapi.py"):
        if token not in charter:
            msgs.append(f"A8 总纲未登记契约工件：{token}")

    # --- 8.6 v0.2 深度章节与上游索引 ----------------------------------------
    for n in range(14, 23):
        if str(n) not in ctx.sections.get("总纲", set()):
            msgs.append(f"A8 总纲缺 v0.2 深度章节 §{n}")
    for token in CHARTER_V02_ANCHORS:
        if token not in charter:
            msgs.append(f"A8 总纲缺 v0.2 必备锚点：{token}")
    for name in ("README", "总体", "领域", "基线"):
        if "A8" not in ctx.texts.get(name, ""):
            msgs.append(f"A8 {name} 未登记门禁 A8（索引失真）")

    # --- 8.7 R5 外部锚点：冻结事件双上游独立登记 + topic 三方一致 --------------
    frozen = _frozen_tables(ctx)
    want = set(FROZEN_EVENT_TYPES)
    for label, table in frozen.items():
        if not table:
            msgs.append(f"A8 外部锚点 {label} 解析为空（fail-closed）")
        for e in sorted(want - set(table)):
            msgs.append(f"A8 外部锚点 {label} 缺冻结事件：{e}")
        for e in sorted(set(table) - want):
            msgs.append(f"A8 外部锚点 {label} 出现硬编码清单外事件：{e}")
    for e in sorted(want):
        vals = {label: table.get(e) for label, table in frozen.items()}
        present = {v for v in vals.values() if v}
        if len(present) > 1:
            msgs.append(f"A8 外部锚点 topic 跨真源不一致：{e} → {vals}")
    reg_map = dict(zip(events, topics))
    for e in sorted(want):
        ref = frozen.get("领域 §6.2", {}).get(e)
        if ref and reg_map.get(e) and reg_map[e] != ref:
            msgs.append(f"A8 外部锚点 附录 B 注册表 {e} topic 与领域 §6.2 冻结值不一致："
                        f"{reg_map[e]} != {ref}")
    # --- 8.6+ InvoiceMatched 契约工件字段集合 ↔ D3-v2 §2.1 真源（C-A 复诊修复）---
    props = _asyncapi_invoice_properties(ctx.artifacts.get("asyncapi.yaml", ""))
    truth = _invoice_truth_fields(ctx.artifacts.get("D3v2", ""))
    if len(truth) < INVOICE_TRUTH_MIN_FIELDS or not props or props != truth:
        msgs.append(f"A8 InvoiceMatched AsyncAPI properties {sorted(props)} != "
                    f"D3-v2 §2.1 真源 {sorted(truth)}（契约工件字段集合漂移 / 空壳）")

    return (not msgs), msgs


# ---------------------------------------------------------------- A9
def check_a9(ctx: Ctx) -> tuple[bool, list[str]]:
    """v0.3 逐卷可执行规格：§13 八子节 / 专属锚点 / 七类要素 / 探针 / 总纲与索引。"""
    msgs: list[str] = []
    charter = ctx.texts.get("总纲", "")

    # --- 9.1 总纲 §23 / 附录 F / B12–B17 / L38–L43 -----------------------------
    for token in CHARTER_V03_ANCHORS:
        if token not in charter:
            msgs.append(f"A9 总纲缺 v0.3 必备锚点：{token}")

    # --- 9.2 常量集合与下界（防「删条目恒绿」） --------------------------------
    if len(V03_ANCHORS) != len(V03_VOLUMES):
        msgs.append(f"A9 专属锚点卷数 {len(V03_ANCHORS)} ≠ {len(V03_VOLUMES)}")
    for vol in V03_VOLUMES:
        anchors = V03_ANCHORS.get(vol, ())
        if len(anchors) < MIN_V03_ANCHORS_PER_VOL:
            msgs.append(f"A9 {vol} 专属锚点 {len(anchors)} < 下界 {MIN_V03_ANCHORS_PER_VOL}")
    if len(set(x for a in V03_ANCHORS.values() for x in a)) < sum(len(a) for a in V03_ANCHORS.values()):
        msgs.append("A9 专属锚点跨卷重复（差异化失效）")
    for floor in (MIN_V03_ANCHORS_PER_VOL, MIN_V03_PROBES):
        if not isinstance(floor, int) or floor <= 0:
            msgs.append(f"A9 下界常量非法：{floor!r}")

    # --- 9.3 每卷 §13 结构与差异化 ---------------------------------------------
    for name in V03_VOLUMES:
        text = ctx.texts.get(name, "")
        head = "## 13. 本卷专题深化（v0.3）"
        if head not in text:
            msgs.append(f"A9 {name} 缺 {head}")
            continue
        body = text.split(head, 1)[1]
        parts = re.split(r"^\*\*(13\.\d+)\s", body, flags=re.M)
        secs = {parts[i]: parts[i + 1] for i in range(1, len(parts) - 1, 2)}
        for sub in V03_SUBSECTIONS:
            if sub not in secs:
                msgs.append(f"A9 {name} §13 缺子节 {sub}")
        s131 = secs.get("13.1", "")
        for anchor in V03_ANCHORS.get(name, ()):
            if anchor not in s131:
                msgs.append(f"A9 {name} §13.1 缺本卷专属锚点：{anchor}")
        for sub, tokens in V03_ELEMENT_RULES:
            section = secs.get(sub, "")
            for token in tokens:
                if token not in section:
                    msgs.append(f"A9 {name} §{sub} 缺要素标记：{token}")

        # §11 v0.3 探针（按行计数，避免正文提及 v0.3 造成假绿）
        if "## 11. 测试与负向探针" in text:
            s11 = text.split("## 11. 测试与负向探针", 1)[1].split("## 12.", 1)[0]
            probes = [ln for ln in s11.splitlines()
                      if ln.startswith("| M") and "v0.3" in ln]
            if len(probes) < MIN_V03_PROBES:
                msgs.append(f"A9 {name} §11 v0.3 探针 {len(probes)} < {MIN_V03_PROBES}")
        else:
            msgs.append(f"A9 {name} 缺 §11 测试与负向探针")

        # §12 必须引用总纲 §23（v0.3 验收口径）
        s12 = (text.split("## 12. 验收与待决", 1)[1].split("## 13.", 1)[0]
               if "## 12. 验收与待决" in text else "")
        if "总纲 §23" not in s12:
            msgs.append(f"A9 {name} §12 未引用总纲 §23")

    # --- 9.4 上游索引登记 ------------------------------------------------------
    for name in ("README", "总体", "领域", "基线"):
        if "A9" not in ctx.texts.get(name, ""):
            msgs.append(f"A9 {name} 未登记门禁 A9（索引失真）")
    return (not msgs), msgs



# ---------------------------------------------------------------- A10.19–A10.28
# 第十二轮：把「只查结构不查语义」补上。所有判据均从 Ctx 注入内容读取，
# 不调用被校验对象自身的渲染器，避免「同一渲染器重算」的闭环自证。
MONEY_BARE_RE = re.compile(
    r'"(net_price|amount|invoice_amount|tax_amount|paid_amount|total_amount|line_amount)"\s*:\s*[0-9]')
EVENT_BLOCK_RE = re.compile(r"^    (?P<ev>[A-Z][A-Za-z0-9]*):\s*$", re.M)
PROP_FIELD_RE = re.compile(r"^          ([a-z_][a-z0-9_]*):\s*$", re.M)


def _norm_fields(raw: str) -> set[str]:
    """x-fields 速查串 → 字段名集合（剥离 markdown / 可空 ? / 数组 [] / 类型括注）。"""
    out: set[str] = set()
    for tok in raw.split(","):
        tok = re.sub(r"\(.*?\)", "", tok.strip().strip("`").strip())
        tok = tok.strip("?[] ").strip()
        if re.fullmatch(r"[a-z_][a-z0-9_]*", tok):
            out.add(tok)
    return out


def _seed_history_exempt(line: str) -> bool:
    """A10.25：仅「明确历史时点」且「不含完成态宣称」的行可保留旧例数。"""
    return (any(h in line for h in SEED_HISTORY_MARKS)
            and not any(c in line for c in SEED_COMPLETION_MARKS))


def _a10_semantic_checks(ctx: Ctx) -> list[str]:
    msgs: list[str] = []
    asyncapi = ctx.artifacts.get("asyncapi.yaml", "")
    gen_src = ctx.artifacts.get("generate_asyncapi.py", "")
    v06 = ctx.texts.get("卷06", "")
    overall = ctx.texts.get("总体", "")
    ai_doc = ctx.extra.get("AI接入", "")
    adr = ctx.extra.get("射程ADR", "")
    d3 = ctx.extra.get("D3v2", "")
    blueprint = ctx.extra.get("蓝图", "")
    demo = ctx.html.get("DEMO.html", "")
    all_texts = {**ctx.texts, **ctx.extra, **ctx.legacy, **ctx.html}

    # --- A10.19 enum 字面量 + 生成器渲染期自检 -------------------------------
    for ln in asyncapi.splitlines():
        if not re.match(r"^\s*enum:\s*\[", ln):
            continue
        if "`" in ln:
            msgs.append("A10.19 enum 字面量含 markdown 反引号（按此 schema 所有真实事件非法）")
            break
        body = ln.split("[", 1)[1].rstrip().rstrip("]")
        for raw in body.split(","):
            v = raw.strip().strip("'\"").strip()
            if not re.fullmatch(r"[A-Z][A-Z0-9_]*", v):
                msgs.append(f"A10.19 enum 合法值非法：{v!r}")
                break
    if "validate_rendered" not in gen_src or "_enum_literal" not in gen_src:
        msgs.append("A10.19 生成器缺渲染期语义自检（validate_rendered / _enum_literal）")

    # --- A10.20 x-fields ↔ properties 集合比对 -------------------------------
    blocks = list(EVENT_BLOCK_RE.finditer(asyncapi))
    seen_events = 0
    for i, m in enumerate(blocks):
        ev = m.group("ev")
        if ev not in CORE_SCHEMA_EVENTS:
            continue
        seen_events += 1
        end = blocks[i + 1].start() if i + 1 < len(blocks) else len(asyncapi)
        block = asyncapi[m.start():end]
        xm = re.search(r"^\s*x-fields:\s*(.*)$", block, re.M)
        pm = re.search(r"^\s*properties:\s*$", block, re.M)
        if not xm or not pm:
            msgs.append(f"A10.20 {ev} 缺 x-fields / properties（无法集合比对）")
            continue
        first = re.search(r"`([^`]*)`", xm.group(1))
        xf = _norm_fields(first.group(1) if first else xm.group(1))
        props = set(PROP_FIELD_RE.findall(block[pm.end():])) - {"aggregate_version"}
        if xf != props:
            msgs.append(f"A10.20 {ev} x-fields↔properties 字段集合漂移："
                        f"缺 {sorted(props - xf)} / 多 {sorted(xf - props)}")
    if seen_events < len(CORE_SCHEMA_EVENTS):
        msgs.append(f"A10.20 核心 schema 事件只解析到 {seen_events}/{len(CORE_SCHEMA_EVENTS)}（集合比对被绕过）")

    # --- A10.21 L3 重试预算：迁移表数值须与正文一致 --------------------------
    sm = v06.split("## 5. 状态机", 1)[1].split("## 6.", 1)[0] if "## 5. 状态机" in v06 else ""
    if not sm:
        msgs.append("A10.21 06 卷缺状态机迁移表")
    else:
        if "retry_count < 8" not in sm or "retry_count ≥ 8" not in sm or "10min" not in sm:
            msgs.append("A10.21 06 卷迁移表 L3 重试预算未对齐 ≤8 次 / 10min")
        if "retry_count < 3" in sm or "retry_count ≥ 3" in sm:
            msgs.append("A10.21 06 卷迁移表残留 L1/L2 的 3 次预算（对象混用）")
    if "≤8 次 / 累计 ≤10min" not in v06:
        msgs.append("A10.21 06 卷正文缺 L3 ≤8 次 / 10min 预算声明")

    # --- A10.22 金额裸数字 + HTML 交付物纳管 ---------------------------------
    if ctx.html_missing or not demo:
        msgs.append("A10.22 HTML 交付物未纳入扫描（DEMO.html 缺失或 Ctx 未注入）")
    for name, text in all_texts.items():
        for ln in text.splitlines():
            if MONEY_BARE_RE.search(ln):
                msgs.append(f"A10.22 {name} 示例金额裸数字（须 Money 对象，金额与币种同行）")
                break
    for token in UNMEASURED_CLAIM_TOKENS:
        if token in demo:
            msgs.append(f"A10.22 HTML 交付物出现未实测售前数字：{token}")
    for name, text in ctx.legacy.items():
        for token in UNMEASURED_CLAIM_TOKENS:
            if token in text:
                msgs.append(f"A10.22 旧族 {name} 出现未实测售前数字：{token}")
    if "Kappa" in demo and "待 owner 实测" not in demo:
        msgs.append("A10.22 DEMO.html 的 Kappa 口径未标「待 owner 实测」")

    # --- A10.23 新真源 / 射程 ADR / 三处真源引用 / 统一端口 ------------------
    for key, doc in (("AI接入", ai_doc), ("射程ADR", adr)):
        if not doc:
            msgs.append(f"A10.23 新真源 {key} 未纳入 Ctx（索引不可达）")
    for token in ("四条件", "A 档", "B 档", "C 档", "N1", "N8", "ProcurementAiOrchestrationPort"):
        if token not in ai_doc:
            msgs.append(f"A10.23 AI 接入判定真源缺 {token}")
    for token in ("档 A", "档 B", "不可稀释红线", "人工终决", "法务结论"):
        if token not in adr:
            msgs.append(f"A10.23 射程 ADR 缺 {token}")
    for name, text in (("D3-v2", d3), ("蓝图", blueprint), ("总体", overall)):
        if "法源射程分层与自治边界-ADR.md" not in text:
            msgs.append(f"A10.23 {name} 未引用射程分层 ADR（分层未反哺治理）")
    if "不可信输入隔离" not in d3:
        msgs.append("A10.23 D3-v2 §3 缺不可信输入隔离条款（推理期防御未进真源链）")
    if "一期不实现" in v06:
        msgs.append("A10.23 06 卷仍把统一端口标为「一期不实现」（双端口悬空未收敛）")

    # --- A10.24 WBS 独立行 / N 态资产 ----------------------------------------
    if "### 12.3" not in overall:
        msgs.append("A10.24 总体缺 §12.3 独立 WBS 附表（F1–F4 永不验收死锁未解）")
    sec123 = (overall.split("### 12.3", 1)[1].split("## 13.", 1)[0]
              if "### 12.3" in overall else "")
    wbs_rows = re.findall(r"^\| \*\*W-AI-(\d+)\*\* \|", sec123, re.M)
    if sorted(int(x) for x in wbs_rows) != list(range(1, 10)):
        msgs.append("A10.24 总体 §12.3 独立 WBS 行缺失 / 重复（须 W-AI-1…W-AI-9 逐行齐全）")
    if "N 态零实现资产" not in overall:
        msgs.append("A10.24 总体 §12.1 未把 procuraAI 审查流水线标为 N 态零实现资产")
    if "M04 合同（复用 procuraAI）" in overall:
        msgs.append("A10.24 总体一期交付仍把 AI 审查写成「复用 procuraAI」")

    # --- A10.25 评测集 seed 口径：数字由 evalset 真源单点裁决 ------------------
    # 不硬编码 27：真源扩容后全族任一处残留旧数字即转红；历史时点快照显式豁免。
    if ctx.evalset_missing or not ctx.evalset:
        msgs.append("A10.25 评测集真源未纳入 Ctx（seed 口径无法裁决）")
    else:
        try:
            ev = json.loads(ctx.evalset)
        except (ValueError, TypeError) as exc:
            ev = {}
            msgs.append(f"A10.25 评测集真源 JSON 不可解析：{exc}")
        case_n, neg_n = ev.get("caseCount"), ev.get("negativeCaseCount")
        if (not isinstance(case_n, int) or isinstance(case_n, bool) or case_n <= 0
                or not isinstance(neg_n, int) or isinstance(neg_n, bool) or neg_n <= 0):
            msgs.append("A10.25 评测集真源缺合法 caseCount / negativeCaseCount")
        else:
            pos_n = case_n - neg_n
            for name in SEED_CURRENT_DOCS:
                text = all_texts.get(name, "")
                claims = SEED_CLAIM_RE.findall(text)
                if str(case_n) not in claims:
                    msgs.append(f"A10.25 {name} 缺当前 seed 口径声明"
                                f"（须写明 {case_n} 例 seed，与评测集真源一致）")
                for got in claims:
                    if int(got) != case_n:
                        msgs.append(f"A10.25 {name} seed 例数 {got} != "
                                    f"评测集真源 caseCount {case_n}（口径漂移）")
                        break
                for lit in CASECOUNT_LITERAL_RE.findall(text):
                    if int(lit) != case_n:
                        msgs.append(f"A10.25 {name} `caseCount: {lit}` != 评测集真源 {case_n}")
                        break
            # 全族兜底：白名单外新增的 seed 声明同样受真源裁决。
            # 豁免只认「明确时点 + 无完成态宣称」，杜绝借「历史」二字掩盖已交付口径。
            for name, text in all_texts.items():
                if name in SEED_CURRENT_DOCS:
                    continue
                for ln in text.splitlines():
                    if _seed_history_exempt(ln):
                        continue
                    for got in SEED_CLAIM_RE.findall(ln):
                        if int(got) != case_n:
                            msgs.append(f"A10.25 {name} 出现过期 seed 口径 {got} 例"
                                        f"（真源 caseCount={case_n}）")
                            break
            split = SEED_SPLIT_RE.search(all_texts.get("D3v2", ""))
            if not split or (int(split.group(1)), int(split.group(2))) != (neg_n, pos_n):
                got = split.groups() if split else None
                msgs.append(f"A10.25 D3-v2 正/负向分子 {got} != "
                            f"评测集真源 ({neg_n} 负向 / {pos_n} 正向)")

    # --- A10.26 CI 软件供应链基线：现状由 ci.yml 动态真源单点裁决 --------------
    # 判据内不写死 0 / 20 等数字：ci.yml 加固而登记未同步 → 红；登记写假数字 → 同样红。
    # 唯一冻结常量是分支引用债务上界（只减不增），防止「同步登记」洗白新增债务。
    reg_text = ctx.extra.get("资产登记", "")
    sec10 = (reg_text.split("## 10.", 1)[1].split("\n## 11.", 1)[0]
             if "## 10." in reg_text else "")
    cis_rows = CIS_ROW_RE.findall(sec10)
    if sorted(cis_rows) != [f"CIS-{i}" for i in range(1, 7)]:
        msgs.append("A10.26 资产登记第 10 节供应链基线行缺失 / 重复（须 CIS-1…CIS-6 逐行齐全）")
    ci_text = ctx.entries.get("ci.yml", "")
    uses = re.findall(r"^\s*(?:-\s*)?uses:\s*(\S+)", ci_text, re.M)
    actual = {
        "permissions": len(re.findall(r"^\s*permissions:", ci_text, re.M)),
        "timeoutMinutes": len(re.findall(r"^\s*timeout-minutes:", ci_text, re.M)),
        "concurrency": len(re.findall(r"^\s*concurrency:", ci_text, re.M)),
        "uses": len(uses),
        "pinnedSha": sum(1 for u in uses if re.search(r"@[0-9a-f]{40}$", u)),
        "branchRef": sum(1 for u in uses if re.search(r"@(?:master|main)$", u)),
        "dangerousTrigger": len(re.findall(r"pull_request_target", ci_text)),
        "inlineEventExpr": len(re.findall(r"\$\{\{\s*github\.event\.", ci_text)),
    }
    declared: dict[str, set[int]] = {}
    for ln in sec10.splitlines():
        if not CIS_ROW_RE.match(ln):
            continue
        cells = _md_cols(ln)
        if len(cells) < 8:
            msgs.append("A10.26 供应链基线行列数不足（表格结构退化）")
            continue
        for k, v in re.findall(r"([A-Za-z][A-Za-z0-9]*):\s*(\d+)", cells[3]):
            declared.setdefault(k, set()).add(int(v))
        allowed = ("已达标（现状 0，须保持）" if cells[0] == "CIS-6"
                   else "N 态 / 待 owner 审批")
        if cells[-1] != allowed:
            msgs.append(f"A10.26 供应链基线 {cells[0]} 状态列非法 / 伪造完成：{cells[-1]!r}")
    for k in CI_BASELINE_KEYS:
        vals = declared.get(k)
        if not vals:
            msgs.append(f"A10.26 供应链基线缺现状实测声明 `{k}: N`")
        elif vals != {actual[k]}:
            msgs.append(f"A10.26 供应链基线 `{k}` 登记 {sorted(vals)} != "
                        f"ci.yml 动态真源 {actual[k]}（改 CI 须同步登记）")
    if actual["dangerousTrigger"] or actual["inlineEventExpr"]:
        msgs.append("A10.26 ci.yml 出现 pull_request_target / 内联 github.event.* "
                    "（Dangerous-Workflow 恒 0 硬红线）")
    if actual["branchRef"] > CI_BRANCH_REF_CEILING:
        msgs.append(f"A10.26 ci.yml 分支引用债务只减不增："
                    f"{actual['branchRef']} > 冻结上界 {CI_BRANCH_REF_CEILING}")

    # --- A10.27 外部诊断证据索引：结构 + 跟踪真值 + 本机新增登记 ---------------
    sec11 = reg_text.split("## 11.", 1)[1] if "## 11." in reg_text else ""
    ev_ids = [r[0] for r in EVIDENCE_ROW_RE.findall(sec11)]
    # 按编号数值排序：字符串排序会把 E-10 排在 E-2 前（E-1…E-9 时恰好掩盖，E-10 登记后暴露）。
    if sorted(int(eid.split("-", 1)[1]) for eid in ev_ids) != list(range(1, 11)):
        msgs.append("A10.27 资产登记第 11 节证据索引行缺失 / 重复（须 E-1…E-10 逐行齐全）")
    cnt = re.search(r"^\s*`?indexCount:\s*(\d+)`?\s*$", sec11, re.M)
    if not cnt or int(cnt.group(1)) != len(ev_ids):
        msgs.append("A10.27 证据索引 indexCount 与登记行数不一致")
    ev_paths: set[str] = set()
    for ln in sec11.splitlines():
        if not re.match(r"^\|\s*E-\d+\s*\|", ln):
            continue
        cells = _md_cols(ln)
        if len(cells) < 6:
            msgs.append("A10.27 证据索引行列数不足（表格结构退化）")
            continue
        name = Path(cells[1].strip("`")).name
        ev_paths.add(name)
        state = cells[4]
        if state not in ("未跟踪", "已跟踪"):
            msgs.append(f"A10.27 证据索引 {cells[0]} 跟踪状态非法：{state!r}")
        elif state == "已跟踪" and name not in ctx.tracked_evidence:
            msgs.append(f"A10.27 证据索引 {cells[0]} 伪造「已跟踪」（git ls-files 无此文件）")
    # 跨机器 clone 时 outputs/ 为空 → 跳过本机存在性校验，只校验索引结构（防门禁自身断链）
    if ctx.evidence_files:
        unregistered = [f for f in ctx.evidence_files if f not in ev_paths]
        if unregistered:
            msgs.append(f"A10.27 本机新增诊断报告未登记索引：{unregistered}")

    # --- A10.28 当前态证据清单：文档声明 ↔ 运行时真值逐字段裁决 -----------------
    # 修的是实测假阴：README 写 999/999 时门禁仍绿，因为脚本从未校验证据数字。
    truth = evidence_manifest(ctx)
    readme_now = ctx.texts.get("README", "")
    declared_lines = MANIFEST_LINE_RE.findall(readme_now)
    if len(declared_lines) != 1:
        msgs.append(f"A10.28 README 当前态证据清单行须恰好 1 条，实得 {len(declared_lines)}")
    else:
        try:
            declared = json.loads(declared_lines[0])
        except (ValueError, TypeError):
            declared = {}
            msgs.append("A10.28 README 当前态证据清单不是合法 JSON")
        if not isinstance(declared, dict):
            msgs.append("A10.28 README 当前态证据清单须为 JSON 对象")
        else:
            if set(declared) != set(MANIFEST_FIELDS):
                msgs.append(f"A10.28 证据清单字段集合不匹配：{sorted(declared)} != "
                            f"{sorted(MANIFEST_FIELDS)}")
            for key in MANIFEST_FIELDS:
                if key in declared and declared[key] != truth[key]:
                    msgs.append(f"A10.28 证据清单 `{key}` 声明 {declared[key]!r} != "
                                f"运行时真值 {truth[key]!r}（加判据后须 --sync-manifest）")
    # 单调上界：轮次日志里的 --self-test N/N 只可能 <= 当前真值；写假（999/999）
    # 或新增轮次未同步清单都会转红。当前值由唯一清单行逐字段声明并校验，
    # 不额外要求出现在轮次日志里——否则 --sync-manifest 后仍需手改历史快照，
    # 与「一条命令同步」的目标冲突（真实文件级 ⑧ 场景实测）。
    cur_probes = int(truth["probes"])
    st_counts = [int(a) for ln in readme_now.splitlines() if "--self-test" in ln
                 for a, b in SELFTEST_COUNT_RE.findall(ln) if a == b]
    over = sorted({n for n in st_counts if n > cur_probes})
    if over:
        msgs.append(f"A10.28 README --self-test 计数 {over} 超过当前反证真值 {cur_probes}"
                    "（写假或新增轮次未同步证据清单）")
    return msgs


def check_a10(ctx: Ctx) -> tuple[bool, list[str]]:
    """资产裁决与收口守护（总纲附录 F A10.1–A10.9），含 R5 冻结事件外部锚点复核。"""
    msgs: list[str] = []
    readme = ctx.texts.get("README", "")
    charter = ctx.texts.get("总纲", "")
    overall = ctx.texts.get("总体", "")
    art = ctx.artifacts
    for item in ctx.extra_missing:
        msgs.append(f"A10 新真源资产缺失：{item}")

    # --- 10.1 README 旧族状态列与作废引用 ------------------------------------
    sec = ""
    if "## 原有 POC 资产状态登记" in readme:
        sec = readme.split("## 原有 POC 资产状态登记", 1)[1].split("\n## ", 1)[0]
    else:
        msgs.append("A10 旧族状态表：README 缺资产状态登记章节")
    rows = LEGACY_STATUS_ROW_RE.findall(sec)
    if len(rows) != len(LEGACY_DOCS):
        msgs.append(f"A10 旧族状态表 {len(rows)} 行 != {len(LEGACY_DOCS)} 份（状态列缺失或重复）")
    statuses: dict[str, str] = {}
    for fname, status in rows:
        st = status.strip()
        if not st or st not in LEGACY_STATES:
            msgs.append(f"A10 旧族状态表 {fname} 状态为空或非法：{st!r}")
        statuses[fname] = st
    for name in LEGACY_DOCS:
        if name not in statuses:
            msgs.append(f"A10 旧族状态表缺登记：{name}")
    reg = ctx.extra.get("资产登记", "")
    reg_sec = (reg.split("### 3.2", 1)[1].split("## 4.", 1)[0]
               if "### 3.2" in reg else "")
    reg_names = re.findall(r"^\|\s*\d+\s*\|\s*`(采购AI-[^`]+\.md)`", reg_sec, re.M)
    if len(reg_names) != len(LEGACY_DOCS):
        msgs.append(f"A10 资产登记 §3.2 旧族 {len(reg_names)} 行 != {len(LEGACY_DOCS)} 份")
    deprecated = [f for f, s in statuses.items() if s == "作废"]
    for f in deprecated:
        for name, text in {**ctx.texts, **ctx.extra}.items():
            body = text.replace(sec, "") if name == "README" else text
            if name == "资产登记":
                body = body.replace(reg_sec, "")  # 资产登记表本身必须能列出作废资产
            if f in body:
                msgs.append(f"A10 作废文档 {f} 仍被 {name} 引用（禁止复活）")

    # --- 10.2 废弃词与 AI 合规语境 -------------------------------------------
    for name, text in {**ctx.texts, **ctx.extra, **ctx.legacy}.items():
        for i, line in enumerate(text.splitlines(), 1):
            if "自动归档" in line and not any(k in line for k in REVOCATION_MARKERS):
                msgs.append(f"A10 {name}:{i} 「自动归档」脱离撤销语境（R2 AI 合规裁决）")
            for bad in A10_MD_BANNED:
                if bad in line and not any(k in line for k in A10_BANNED_NEG):
                    msgs.append(f"A10 {name}:{i} 废弃词残留：{bad}")
    for svg_name, raw in ctx.svgs.items():
        nodes = SVG_TEXT_RE.findall(raw)
        if not nodes:
            msgs.append(f"A10 {svg_name} 未解析到 <text> 节点（SVG 文字层失效）")
        for node in nodes:
            for bad in SVG_BANNED_TEXTS:
                if bad in node:
                    msgs.append(f"A10 {svg_name} <text> 废弃词残留：{bad}")
            if "自动归档" in node and not any(k in node for k in REVOCATION_MARKERS):
                msgs.append(f"A10 {svg_name} <text> 「自动归档」脱离撤销语境")

    # --- 10.3 D3-v2 ContractReviewed 唯一 payload -----------------------------
    d3 = ctx.extra.get("D3v2", "")
    s2 = (d3.split("## 2. `ContractReviewed` 唯一 payload 定义", 1)[1].split("## 3.", 1)[0]
          if "## 2. `ContractReviewed` 唯一 payload 定义" in d3 else "")
    if not s2:
        msgs.append("A10 D3-v2 缺 §2 唯一 payload 定义")
    for f in CONTRACT_REVIEWED_FIELDS:
        if f"`{f}`" not in s2:
            msgs.append(f"A10 D3-v2 §2 唯一 payload 缺字段：{f}")
    v03_row = next((ln for ln in ctx.texts.get("卷03", "").splitlines()
                    if ln.startswith("|") and "ContractReviewed" in ln), "")
    for f in CONTRACT_REVIEWED_FIELDS:
        if f not in v03_row:
            msgs.append(f"A10 03 卷 §7 速查视图与唯一 payload 不一致，缺：{f}")
    v02_row = next((ln for ln in ctx.texts.get("卷02", "").splitlines()
                    if ln.startswith("|") and "ContractReviewed" in ln), "")
    for token in ("D3-v2 §2", "不重述", "子集"):
        if token not in v02_row:
            msgs.append(f"A10 02 卷 §7 未声明只消费子集 / 唯一 payload 引用：{token}")
    if not any("x-fields:" in ln and all(f in ln for f in CONTRACT_REVIEWED_FIELDS)
               for ln in art.get("asyncapi.yaml", "").splitlines()):
        msgs.append("A10 asyncapi.yaml 的 ContractReviewed x-fields 未投影唯一 payload 7 字段")

    # --- 10.3.1 ai_available 三态（续诊 C-B：D3-v2 §2 与 §3 一致，禁止 boolean）---
    avail_row = next((ln for ln in s2.splitlines() if "`ai_available`" in ln), "")
    if not avail_row:
        msgs.append("A10 C-B ai_available：D3-v2 §2 缺该字段行（三态校验基线缺失）")
    else:
        if "enum(" not in avail_row:
            msgs.append("A10 C-B ai_available：D3-v2 §2 未定义三态枚举（须 enum(AVAILABLE/UNAVAILABLE/UNKNOWN)，与 §3 一致）")
        if "boolean" in avail_row:
            msgs.append("A10 C-B ai_available：D3-v2 §2 仍为 boolean（与 §3 三态冲突，须改枚举）")

    # --- 10.3.2 算法公平与反歧视（G15：D3-v2 §3 公平条款 + AI-5 负向用例不得删除）---
    s3 = (d3.split("## 3. AI 合规契约", 1)[1].split("## 4.", 1)[0]
          if "## 3. AI 合规契约" in d3 else "")
    if not s3:
        msgs.append("A10 G15：D3-v2 缺 §3 AI 合规契约章节（公平治理基线缺失）")
    for token in ("系统性偏见", "按供应商所有制"):
        if token not in s3:
            msgs.append(f"A10 G15 算法公平：D3-v2 §3 缺 {token}（公平条款与 AI-5 负向用例不得删除 / 淡化）")

    # --- 10.3.3 G16 有界自治不稀释（蓝图 §5.2：人工终决红线不得回退为 AI 终决）---
    bp = ctx.extra.get("蓝图", "")
    s52 = (bp.split("### 5.2 ADR-G16", 1)[1].split("### 5.3", 1)[0]
           if "### 5.2 ADR-G16" in bp else "")
    if not s52:
        msgs.append("A10 G16：蓝图缺 §5.2 ADR-G16 章节（有界自治红线基线缺失）")
    for token in ("决策权仍在人", "自动结案：禁止"):
        if token not in s52:
            msgs.append(f"A10 G16 不稀释：蓝图 §5.2 缺「{token}」（有界自治人工终决红线不得删除 / 淡化）")

    # --- 10.4 Frozen 事件上游登记与陈旧表述 ----------------------------------
    b1 = (charter.split("**B.1 已冻结", 1)[1].split("**B.2", 1)[0]
          if "**B.1 已冻结" in charter else "")
    frozen_rows = [ln for ln in b1.splitlines() if FROZEN_ROW_RE.match(ln)]
    if len(frozen_rows) != len(FROZEN_EVENT_TYPES):
        msgs.append(f"A10 附录 B.1 Frozen 行 {len(frozen_rows)} != "
                    f"{len(FROZEN_EVENT_TYPES)}（外部锚点下界）")
    for ln in frozen_rows:
        if "Frozen" not in ln:
            msgs.append(f"A10 附录 B.1 行缺 Frozen 标记：{ln[:48]}")
    for phrase in ("总体 §7.1 未列", "未在总体 §7.1 登记"):
        if phrase in charter:
            msgs.append(f"A10 总纲残留 L37 陈旧表述：{phrase}")
    upstream = _frozen_rows(overall, "### 7.1 关键事件 payload 契约", "\n> **信封")
    for e in FROZEN_EVENT_TYPES:
        if e not in upstream:
            msgs.append(f"A10 总体 §7.1 未登记冻结事件：{e}")

    # --- 10.4.1 InvoiceMatched 全族字段收敛（C-A 复诊修复：假绿根因 = 只切 §7.1 第一行）---
    d3_truth = _invoice_truth_fields(art.get("D3v2", ""))
    if len(d3_truth) < INVOICE_TRUTH_MIN_FIELDS:
        msgs.append(f"A10 C-A 全族：D3-v2 §2.1 真源字段 {len(d3_truth)} < "
                    f"{INVOICE_TRUTH_MIN_FIELDS}（字段表被删空 / 截断）")

    # (a) 全族副本扫描：文档 / 新增真源 / SVG / 契约工件 / JSON 示例 / AsyncAPI message 块
    corpus: dict[str, str] = {}
    corpus.update({f"doc:{k}": v for k, v in ctx.texts.items()})
    corpus.update({f"extra:{k}": v for k, v in ctx.extra.items()})
    corpus.update({f"svg:{k}": v for k, v in ctx.svgs.items()})
    corpus.update({f"artifact:{k}": v for k, v in art.items()})
    for src, body in corpus.items():
        for _label, lineno, seg in _invoice_segments(src, body):
            for drift in INVOICE_DRIFT_FIELDS:
                if drift in seg:
                    msgs.append(f"A10 C-A 全族：{src}:{lineno} InvoiceMatched 片段残留 Finance 内部字段 "
                                f"{drift}（字段级真源 D3-v2 §2.1；不得出现在 payload / 副本 / 示例 / SVG）")

    # (b) 正向集合比对：总体 §7.1 必须是真源全集，各卷 §7 必须是真源子集（允许显式子集消费）
    s71 = overall.split("### 7.1 关键事件 payload 契约", 1)[1] if "### 7.1 关键事件 payload 契约" in overall else ""
    if "\n> **信封" in s71:
        s71 = s71.split("\n> **信封", 1)[0]
    inv_line = next((ln for ln in s71.splitlines()
                     if "InvoiceMatched" in ln and ln.strip().startswith("|")), "")
    if not inv_line:
        msgs.append("A10 C-A 全族：总体 §7.1 缺 InvoiceMatched 行（INBOUND 事件登记缺失）")
    else:
        got71 = _payload_fields(inv_line)
        missing71 = d3_truth - got71
        if missing71:
            msgs.append(f"A10 C-A 全族：总体 §7.1 缺真源字段 {sorted(missing71)}（须与 D3-v2 §2.1 全集一致）")
        stray71 = got71 - d3_truth
        if stray71:
            msgs.append(f"A10 C-A 全族：总体 §7.1 出现真源外字段 {sorted(stray71)}")
    for vol in ("卷01", "卷03", "卷04", "卷05"):
        body = ctx.texts.get(vol, "")
        sec7 = (body.split("## 7. 事件契约", 1)[1].split("\n## 8.", 1)[0]
                if "## 7. 事件契约" in body else "")
        if not sec7:
            msgs.append(f"A10 C-A 全族：{vol} 缺 §7 事件契约区段")
            continue
        line = next((ln for ln in sec7.splitlines()
                     if "InvoiceMatched" in ln and ln.strip().startswith("|")
                     and ("消费" in ln or "INBOUND" in ln)), "")
        fields = _payload_fields(line)
        if not fields:
            msgs.append(f"A10 C-A 全族：{vol} §7 缺 InvoiceMatched INBOUND 字段行")
        elif not fields <= d3_truth:
            msgs.append(f"A10 C-A 全族：{vol} §7 出现真源外字段 {sorted(fields - d3_truth)}")

    # (c) AsyncAPI 契约工件字段集合（A8.6+ 同源判据，此处给出 A10 侧可注入证据）
    props = _asyncapi_invoice_properties(art.get("asyncapi.yaml", ""))
    if not props or props != d3_truth:
        msgs.append(f"A10 C-A 全族：AsyncAPI InvoiceMatched properties {sorted(props)} != "
                    f"D3-v2 §2.1 真源 {sorted(d3_truth)}")

    # --- 10.13 分期唯一真源（P0-①：44 周三期口径跨文档守护）----------------------
    phase_sources = {k: ctx.texts.get(k, "") for k in ("总体", "领域", "总纲")}
    phase_sources["一期边界"] = ctx.extra.get("一期边界", "")
    for name, body in phase_sources.items():
        for win in PHASE_WINDOWS:
            if win not in body:
                msgs.append(f"A10.13 分期：{name} 缺 44 周真源时间窗 {win}"
                            "（须与总体 §12 / 一期边界 §4 逐字一致）")
    for src, body in corpus.items():
        for stale in STALE_PHASE_WINDOWS:
            if stale in body:
                msgs.append(f"A10.13 分期：{src} 残留已废止的 32 周旧口径时间窗 {stale}")

    # --- 10.14 合规工程化清单 / 能力账本 / G12 边界（复诊 P1-⑤⑥⑦）-------------
    d3_extra = ctx.extra.get("D3v2", "")
    sec31 = (d3_extra.split(COMPLIANCE_SECTION, 1)[1].split("## 4.", 1)[0]
             if COMPLIANCE_SECTION in d3_extra else "")
    if not sec31:
        msgs.append("A10.14 合规：D3-v2 缺 §3.1 合规依据适用性与工程化清单（依据未重挂）")
    else:
        for token in COMPLIANCE_TOKENS:
            if token not in sec31:
                msgs.append(f"A10.14 合规：D3-v2 §3.1 缺「{token}」（可验收动作 / 适用性裁决不得删除）")
        for cid in COMPLIANCE_ITEM_IDS:
            if cid not in sec31:
                msgs.append(f"A10.14 合规：D3-v2 §3.1 缺义务条目 {cid}（八条清单不可删）")
    s11 = (d3_extra.split("### 1.1", 1)[1].split("### 1.2", 1)[0]
           if "### 1.1" in d3_extra else "")
    for cap in ("| M3 |", "| M6 |", "ORCHESTRATION", "M10 澄清"):
        if cap not in s11:
            msgs.append(f"A10.14 能力账本：D3-v2 §1.1 缺 {cap}（M3/M6 悬空或编排治理码未澄清）")
    bp = ctx.extra.get("蓝图", "")
    if "| **G15**" not in bp:
        msgs.append("A10.14 能力账本：蓝图缺 G15 算法公平 / 偏见治理卡片")
    if "不涉围串标定性" not in bp or "只出线索、不出结论" not in bp:
        msgs.append("A10.14 G12 边界：蓝图 G12 缺「不涉围串标定性 / 只出线索不出结论」重裁声明")
    if "G1–G16" not in ctx.extra.get("资产登记", ""):
        msgs.append("A10.14 资产登记：能力地图编号仍为 G1–G13（须更新至 G1–G16）")
    for token in FOUNDATION_TOKENS:
        if token not in bp:
            msgs.append(f"A10.14 地基层：蓝图缺「{token}」（P0 治理前置 / 依赖顺序修正不得删除）")
    if WBS_FOUNDATION_HOOK not in ctx.texts.get("总体", ""):
        msgs.append(f"A10.14 地基层：总体 §12 缺 WBS 估工挂钩 {WBS_FOUNDATION_HOOK}（不得只写条款不排期）")

    # --- 10.15 D6 陈旧表述防回退（第二轮：上轮同步遗漏 9 处，含同节自相矛盾）----
    stale_corpus: dict[str, str] = {}
    stale_corpus.update({f"texts:{k}": v for k, v in ctx.texts.items()})
    stale_corpus.update({f"extra:{k}": v for k, v in ctx.extra.items()})
    stale_corpus.update({f"legacy:{k}": v for k, v in ctx.legacy.items()})
    for src, body in stale_corpus.items():
        for phrase in STALE_CI_PHRASES:
            if phrase in body:
                msgs.append(f"A10.16 陈旧表述回流：{src} 残留已废止的「{phrase}」"
                            "（D6 已闭合，当前状态以 ci.yml blocking 为准）")
    for bucket, key, anchor in CI_STATE_ANCHORS:
        body = (ctx.texts if bucket == "texts" else ctx.extra).get(key, "")
        if anchor not in body:
            msgs.append(f"A10.16 当前状态锚点缺失：{bucket}:{key} 缺「{anchor}」"
                        "（不得用删除整段的方式绕过陈旧表述扫描）")

    # --- 10.16 三入口判据集合受控一致（CI / 本地一键 = 全集；check.sh = 快反馈子集）---
    if ctx.entry_missing:
        msgs.append(f"A10.17 判据入口文件缺失或读取失败：{sorted(ctx.entry_missing)}（fail-closed）")
    ci = ctx.entries.get("ci.yml", "")
    sh = ctx.entries.get("check.sh", "")
    loc = ctx.entries.get("check-procura-ci.sh", "")
    steps = _ci_blocking_steps(ci)
    if len(steps) < CI_PROCURA_STEP_MIN:
        msgs.append(f"A10.17 ci.yml ProcuraAI* (blocking) 步骤 {len(steps)} < "
                    f"{CI_PROCURA_STEP_MIN}（判据被删 / 降级为 report-only）")
    # 名为 blocking 不等于真 blocking：显式拦截 continue-on-error / if / 空 run / 注释 run。
    for block in steps:
        name = block[0].strip()
        body_lines = block[1:]
        body = "\n".join(body_lines)
        if re.search(r"^\s*continue-on-error:\s*(?:true|yes|1)\b", body, re.M | re.I):
            msgs.append(f"A10.17 {name} 带 continue-on-error: true（标着 blocking 却从不拦）")
        if re.search(r"^\s*if:", body, re.M):
            msgs.append(f"A10.17 {name} 带 if: 条件跳过（blocking 步骤不得条件化）")
        run_lines = _ci_run_commands(block)
        if not run_lines:
            msgs.append(f"A10.17 {name} 无可执行 run: 命令（判据被注释 / 换成占位命令）")
        # YAML 键层之外，还要审 run 正文的 shell 语义：多行 run: | 块可关掉 -e 再强制成功。
        for why, ln in _shell_swallow_hits(run_lines):
            msgs.append(f"A10.17 {name} run 正文含 shell 层吞错构造「{why}」：{ln}"
                        "（标着 blocking 却从不拦；set +e + exit 0 在 GHA 默认 -e 下实测 rc=0）")
    # shell 入口：判据命令行 / 脚本级 errexit 开关不得吞掉失败（G0 的 if ! 亦靠退出码）。
    for label, body in (("check.sh", sh), ("check-procura-ci.sh", loc)):
        for why, ln in _shell_swallow_hits(_entry_swallow_lines(body)):
            msgs.append(f"A10.17 {label} 判据上下文含 shell 层吞错构造「{why}」：{ln}"
                        "（判据命令文本仍在但失败不会传导）")
    for label, body, kind, expect in (("ci.yml", ci, "ci.yml", FULL_GATE_KEYS),
                                      ("check-procura-ci.sh", loc, "sh", FULL_GATE_KEYS),
                                      ("check.sh", sh, "sh", FAST_GATE_KEYS)):
        got = _entry_gate_keys(body, kind)
        if got != expect:
            msgs.append(f"A10.17 {label} 判据集合 {sorted(got)} != 期望 {sorted(expect)}"
                        "（缺=" + str(sorted(expect - got)) + "，多=" + str(sorted(got - expect)) + "）")

    # --- 10.17 治理清单「可验收动作」结构化（防止只写条款 / 只留标题 token）------
    if sec31:
        c_rows = [ln for ln in sec31.splitlines() if COMPLIANCE_ROW_RE.match(ln)]
        if len(c_rows) != len(COMPLIANCE_ITEM_IDS):
            msgs.append(f"A10.18 合规清单 C 行 {len(c_rows)} != "
                        f"{len(COMPLIANCE_ITEM_IDS)}（工程化清单不可删）")
        for ln in c_rows:
            cols = _md_cols(ln)
            if len(cols) != 5:
                msgs.append(f"A10.18 合规清单列数 {len(cols)} != 5：{ln[:48]}")
                continue
            if len(cols[3]) < MIN_ACTION_CHARS or not cols[4]:
                msgs.append(f"A10.18 合规清单 {cols[0]} 缺可验收动作 / 状态列（不得只留条款标题）")
    if len(c_rows) == len(COMPLIANCE_ITEM_IDS):
        c_actions = [_md_cols(ln)[3].strip().lower() for ln in c_rows
                     if len(_md_cols(ln)) == 5]
        if len(c_actions) == len(c_rows) and len(set(c_actions)) != len(c_actions):
            msgs.append("A10.18 合规清单出现复制粘贴的可验收动作（8 条义务须逐条可区分，"
                        "不得以同一段占位文字充数）")
    s42 = (bp.split("### 4.2", 1)[1].split("### 4.3", 1)[0]
           if "### 4.2" in bp and "### 4.3" in bp else "")
    if not s42:
        msgs.append("A10.18 地基层：蓝图缺 §4.2 → §4.3 区间（结构化校验不可达）")
    f_rows = [ln for ln in s42.splitlines() if FOUNDATION_ROW_RE.match(ln)]
    if len(f_rows) != 4:
        msgs.append(f"A10.18 地基层 F 行 {len(f_rows)} != 4（F1–F4 不可删）")
    for ln in f_rows:
        cols = _md_cols(ln)
        if len(cols) != 6:
            msgs.append(f"A10.18 地基层 {cols[0] if cols else '?'} 列数 {len(cols)} != 6：{ln[:48]}")
            continue
        if not all(cols[3:6]) or len(cols[3]) < MIN_ACTION_CHARS:
            msgs.append(f"A10.18 地基层 {cols[0]} 缺可验收动作 / Owner / 验收判据列")
    if len(f_rows) == 4:
        f_criteria = [_md_cols(ln)[5].strip().lower() for ln in f_rows
                      if len(_md_cols(ln)) == 6]
        if len(f_criteria) == 4 and len(set(f_criteria)) != len(f_criteria):
            msgs.append("A10.18 地基层出现复制粘贴的验收判据（F1–F4 须各自可验收，"
                        "不得以同一段占位文字充数）")

    # --- 10.18（第五轮原地加固）S1–S8 / 四级分层 / G10 分期一致性 ---------------
    # 判据真源：D3-v2 第 1.1 节能力码表（外部结构化真源），不从蓝图自身推导。
    s43 = (bp.split("### 4.3", 1)[1].split("## 5.", 1)[0]
           if "### 4.3" in bp and "## 5." in bp else "")
    if not s43:
        msgs.append("A10.18 场景补齐：蓝图缺第 4.3 节 → 第 5 节区间（结构化校验不可达）")
    s_rows = [ln for ln in s43.splitlines() if SCENARIO_ROW_RE.match(ln)]
    if len(s_rows) != 8:
        msgs.append(f"A10.18 场景补齐 S 行 {len(s_rows)} != 8（S1–S8 不可删）")
    for ln in s_rows:
        cols = _md_cols(ln)
        if len(cols) != 7:
            msgs.append(f"A10.18 场景补齐 {cols[0] if cols else '?'} 列数 {len(cols)} != 7")
            continue
        if not all(cols[4:7]) or len(cols[4]) < MIN_ACTION_CHARS:
            msgs.append(f"A10.18 场景补齐 {cols[0]} 缺可验收动作 / Owner / 验收判据列")
    if len(s_rows) == 8:
        s_criteria = [_md_cols(ln)[6].strip().lower() for ln in s_rows
                      if len(_md_cols(ln)) == 7]
        if len(s_criteria) == 8 and len(set(s_criteria)) != len(s_criteria):
            msgs.append("A10.18 场景补齐出现复制粘贴的验收判据（S1–S8 须各自可验收，"
                        "不得以同一段占位文字充数）")
    t_rows = [ln for ln in s43.splitlines() if TIER_ROW_RE.match(ln)]
    if len(t_rows) != 4:
        msgs.append(f"A10.18 分层 T 行 {len(t_rows)} != 4（四级治理分层不可删）")
    tier_codes: list[str] = []
    for ln in t_rows:
        cols = _md_cols(ln)
        if len(cols) != 6:
            msgs.append(f"A10.18 分层 {cols[0] if cols else '?'} 列数 {len(cols)} != 6")
            continue
        if not all(cols[4:6]) or len(cols[4]) < MIN_ACTION_CHARS:
            msgs.append(f"A10.18 分层 {cols[0]} 缺附加护栏 / 升级审批条件")
        found = re.findall(r"\b(M\d+|ORCHESTRATION)\b", cols[3])
        if not found:
            msgs.append(f"A10.18 分层 {cols[0]} 未登记任何能力码（每级须显式映射）")
        tier_codes.extend(found)
    truth_codes = CAP_TRUTH_ROW_RE.findall(s11) if s11 else []
    if len(truth_codes) != 8 or len(set(truth_codes)) != 8:
        msgs.append("A10.18 分层：D3-v2 第 1.1 节能力码真源表须 8 行且主键唯一（fail-closed）")
    if sorted(truth_codes) != sorted(tier_codes):
        msgs.append(f"A10.18 分层能力码集合 {sorted(tier_codes)} != 真源 "
                    f"{sorted(truth_codes)}（不重不漏；漏码 / 越界码 / 重复落层均判红）")
    g10_rows = [ln for ln in bp.splitlines() if G10_ROW_RE.match(ln)]
    if len(g10_rows) != 1:
        msgs.append("A10.18 分期：蓝图能力地图 G10 行缺失或重复")
    else:
        g10_cols = _md_cols(g10_rows[0])
        if (len(g10_cols) != 6 or "P2" not in g10_cols[5] or "P4" in g10_cols[5]
                or "品类智能分类" not in g10_rows[0]):
            msgs.append("A10.18 分期：G10 主表须标 P2 且写明品类智能分类（不得回退 P4，"
                        "与第 4.1 节阶段表互斥即判红）")

    if "12 条全部补齐" not in ctx.texts.get("领域", ""):
        msgs.append("A10 领域 §6.2 缺「12 条全部补齐」收口说明")

    # --- 10.15 最小切片事件状态与附录 B 一致（P2-7：B.1/B.2 不得互斥 + 未登记事件须显式标注）---
    b2 = (charter.split("**B.2 LLD 级新增", 1)[1].split("**B.3", 1)[0]
          if "**B.2 LLD 级新增" in charter else "")
    b2_events = set(re.findall(r"`([A-Z][A-Za-z]+)`", b2))
    frozen_set = set(FROZEN_EVENT_TYPES)
    scope = ctx.extra.get("一期边界", "")
    s75 = (scope.split("### 7.5 事件", 1)[1].split("### 7.6", 1)[0]
           if "### 7.5 事件" in scope else "")
    if not s75:
        msgs.append("A10.15 切片事件：一期边界缺 §7.5 事件表（最小切片事件登记基线缺失）")
    for ln in s75.splitlines():
        if not ln.strip().startswith("|"):
            continue
        toks = re.findall(r"`([A-Z][A-Za-z]+)`", ln)
        if not toks:
            continue
        ev = toks[0]
        if ev in frozen_set:
            if "B.2" in ln and "Proposal" in ln:
                msgs.append(f"A10.15 切片事件状态冲突：一期边界 §7.5 的 {ev} 标为 B.2 Proposal，但附录 B.1 为 Frozen（状态互斥）")
        elif ev in b2_events:
            if "B.1" in ln and "Frozen" in ln:
                msgs.append(f"A10.15 切片事件状态冲突：一期边界 §7.5 的 {ev} 标为 B.1 Frozen，但附录 B.2 为本族 Proposal（状态互斥）")
        else:
            if not any(k in ln for k in ("未登记", "待登记", "未注册")):
                msgs.append(f"A10.15 切片事件未登记：一期边界 §7.5 的 {ev} 不在附录 B 注册表（B.1/B.2 均无），须显式标「未登记 / 待登记」或移入附录 B")

    # --- 10.5 契约工件 / 生成器 / SVG 版本戳 --------------------------------
    for key in ("openapi.yaml", "asyncapi.yaml"):
        body = art.get(key, "")
        if "version: 0.3.0" not in body:
            msgs.append(f"A10 {key} 版本戳不是 0.3.0")
        if "version: 0.2.0" in body:
            msgs.append(f"A10 {key} 残留 0.2.0 版本戳")
    gen = art.get("generate_asyncapi.py", "")
    for token in ("版本 v0.3", '"  version: 0.3.0"'):
        if token not in gen:
            msgs.append(f"A10 生成器版本戳缺：{token}")
    for name in KEY_SVGS:
        svg = ctx.svgs.get(name, "")
        if "v0.3" not in svg:
            msgs.append(f"A10 {name} 缺 v0.3 版本戳")
        if "v0.2" in svg:
            msgs.append(f"A10 {name} 残留 v0.2 版本戳")

    # --- 10.6 一期边界 / 重试分层 / WBS / 新真源可达 -------------------------
    scope = ctx.extra.get("一期边界", "")
    t2 = (scope.split("## 2. 机制 → 一期状态 → 启用触发条件", 1)[1].split("## 3.", 1)[0]
          if "## 2. 机制 → 一期状态 → 启用触发条件" in scope else "")
    mech = [ln for ln in t2.splitlines() if re.match(r"^\| T\d+ \|", ln)]
    if len(mech) != 14:
        msgs.append(f"A10 一期机制表 {len(mech)} 行 != 14")
    for ln in mech:
        # 转义竖线（如 REBUILD\|REDELIVER）不是列分隔符
        cols = [c.strip() for c in re.split(r"(?<!\\)\|", ln.strip().strip("|"))]
        if len(cols) < 4 or not cols[3]:
            msgs.append(f"A10 一期机制表行缺触发条件：{ln[:40]}")
        elif not any(k in cols[2] for k in ("一期启用", "设计储备", "不实现", "分期启用")):
            msgs.append(f"A10 一期机制表行缺一期状态：{ln[:40]}")
    t3 = (scope.split("## 3. 重试预算分层表", 1)[1].split("## 4.", 1)[0]
          if "## 3. 重试预算分层表" in scope else "")
    layers = [ln for ln in t3.splitlines() if re.match(r"^\| L[1-4] \|", ln)]
    if len(layers) != 4:
        msgs.append(f"A10 重试分层表 {len(layers)} 行 != 4")
    if "不同对象" not in t3:
        msgs.append("A10 重试分层表缺「不同对象」显式说明（R6）")
    wbs = (overall.split("## 12. 实施路线与 WBS", 1)[1].split("### 12.1", 1)[0]
           if "## 12. 实施路线与 WBS" in overall else "")
    if "人力（草案" not in wbs:
        msgs.append("A10 WBS 缺人力列（R7 / B19）")
    if "专职率" not in wbs:
        msgs.append("A10 WBS 缺专职率列（R7 / B19）")
    for vol in V03_VOLUMES:
        if "一期状态（R6 / B20，A10 守护）" not in ctx.texts.get(vol, ""):
            msgs.append(f"A10 {vol} §13 缺一期状态标记（须指向机制表编号）")
    for name, path in EXTRA_DOCS.items():
        fn = path.name
        if fn not in readme and fn not in charter:
            msgs.append(f"A10 新真源 {name}（{fn}）未在 README / 总纲登记，索引不可达")

    # --- 10.7 模块注册表 / ATAM / 答辩包 ------------------------------------
    reg6 = (reg.split("## 6. 模块注册表", 1)[1].split("## 7.", 1)[0]
            if "## 6. 模块注册表" in reg else "")
    mods = [ln for ln in reg6.splitlines() if re.match(r"^\| M\d\d \|", ln)]
    if len(mods) != 11:
        msgs.append(f"A10 模块注册表 {len(mods)} 行 != 11（R13 编号唯一性）")
    atam = ctx.extra.get("ATAM", "")
    s3 = (atam.split("## 3. 质量属性场景", 1)[1].split("## 4.", 1)[0]
          if "## 3. 质量属性场景" in atam else "")
    scen = [ln for ln in s3.splitlines() if re.match(r"^\| S\d+ \|", ln)]
    if len(scen) < 10:
        msgs.append(f"A10 ATAM 质量属性场景 {len(scen)} < 10")
    for ln in scen:
        if "**H**" not in ln:
            continue
        cols = [c.strip() for c in re.split(r"(?<!\\)\|", ln.strip().strip("|"))]
        if len(cols) < 9 or any(c in ("", "—", "-", "TBD") for c in cols[-2:]):
            msgs.append(f"A10 ATAM H 场景缺架构决策 / 负向探针：{ln[:48]}")
    s4 = (atam.split("## 4. 敏感点", 1)[1].split("## 5.", 1)[0]
          if "## 4. 敏感点" in atam else "")
    tps = [ln for ln in s4.splitlines() if re.match(r"^\| \*\*TP-\d+\*\* \|", ln)]
    if len(tps) < 3:
        msgs.append(f"A10 ATAM 权衡点 {len(tps)} < 3")
    brief = ctx.extra.get("答辩包", "")
    b2 = (brief.split("## 2. JD 14 项逐条映射", 1)[1].split("## 3.", 1)[0]
          if "## 2. JD 14 项逐条映射" in brief else "")
    jd = [ln for ln in b2.splitlines() if re.match(r"^\| (?:职责|要求)\d \|", ln)]
    if len(jd) != 14:
        msgs.append(f"A10 答辩包 JD 14 项映射 {len(jd)} 行 != 14")

    # --- 10.8 跨域契约三域（R8「明示边界 + 最小契约」分支） -------------------
    cross = ctx.extra.get("跨域契约", "")
    for n, token in ((3, "Item"), (4, "Inventory"), (5, "Warehouse")):
        if not re.search(rf"^## {n}\. .*{token}", cross, re.M):
            msgs.append(f"A10 跨域契约缺 §{n} {token} 域章节")
    if "不生产、不裁决、不写入" not in cross:
        msgs.append("A10 跨域契约缺边界声明（R8 明示边界分支）")
    for path in ("/procurement/ops/items:", "/procurement/ops/inventory:",
                 "/procurement/ops/warehouse-sites:"):
        if path not in art.get("openapi.yaml", ""):
            msgs.append(f"A10 OpenAPI 缺跨域只读投影端点：{path}")

    # --- 10.9 六卷 §6 端点 ↔ OpenAPI 方法级双向覆盖（R8 契约工件闭环） ---------
    # 闭合诊断 R8 的验收判据「openapi 端点数 ≥ 各卷 §6 的 55」。
    # 判据读两处独立文本（LLD §6 表 / OpenAPI paths），下界与投影白名单写死在脚本，
    # 避免「两边同时删一行 → 覆盖率恒绿」的闭环自证。
    lld_pairs: set[tuple[str, str]] = set()
    lld_rows = 0
    for vol in V03_VOLUMES:
        vlines = ctx.texts.get(vol, "").splitlines()
        s6 = next((i for i, ln in enumerate(vlines) if re.match(r"^## 6\.", ln)), None)
        if s6 is None:
            msgs.append(f"A10 端点覆盖 {vol} 缺 §6 API 契约章节")
            continue
        e6 = next((i for i in range(s6 + 1, len(vlines))
                   if re.match(r"^## 7\.", vlines[i])), len(vlines))
        for m in LLD_ENDPOINT_ROW_RE.finditer("\n".join(vlines[s6:e6])):
            lld_rows += 1
            lld_pairs.add((m.group(1).lower(), re.sub(r"^/api/v1", "", m.group(2))))
    oa_text = art.get("openapi.yaml", "")
    oa_pairs: set[tuple[str, str]] = set()
    if "\npaths:\n" in oa_text:
        oa_body = oa_text.split("\npaths:\n", 1)[1].split("\ncomponents:\n", 1)[0]
        cur_path = ""
        for ln in oa_body.splitlines():
            pm = OA_PATH_RE.match(ln)
            if pm:
                cur_path = pm.group(1)
                continue
            mm = OA_METHOD_RE.match(ln)
            if mm and cur_path:
                oa_pairs.add((mm.group(1), cur_path))
    else:
        msgs.append("A10 端点覆盖 OpenAPI 缺 paths 段")
    if lld_rows < MIN_LLD_ENDPOINT_ROWS:
        msgs.append(f"A10 端点覆盖 LLD §6 行数 {lld_rows} < 外部锚点下界 "
                    f"{MIN_LLD_ENDPOINT_ROWS}（疑似删行 / 解析失败）")
    if not oa_pairs:
        msgs.append("A10 端点覆盖 OpenAPI paths 解析为空（契约工件不可读）")
    for method, path in sorted(lld_pairs - oa_pairs):
        msgs.append(f"A10 端点覆盖 OpenAPI 缺 {method.upper()} {path}（六卷 §6 已声明）")
    for method, path in sorted(oa_pairs - lld_pairs - EXTRA_OPENAPI_ENDPOINTS):
        msgs.append(f"A10 端点覆盖 OpenAPI 未登记端点 {method.upper()} {path}"
                    "（须先补六卷 §6 或登记为跨域只读投影）")
    for method, path in sorted(EXTRA_OPENAPI_ENDPOINTS - oa_pairs):
        msgs.append(f"A10 端点覆盖 缺跨域只读投影端点 {method.upper()} {path}")

    # --- 10.10 RA-2 多租户可见性矩阵冻结安全基线（续诊 O4 闭合 R-4 安全基线悬空）---
    o91 = (overall.split("### 9.1", 1)[1].split("\n## ", 1)[0]
           if "### 9.1" in overall else "")
    if not o91:
        msgs.append("A10 总体 §9.1 缺多租户维度模型章节（RA-2 载体）")
    else:
        if "Frozen-Draft" not in o91 and "Frozen v" not in o91:
            msgs.append("A10 RA-2 可见性矩阵未标冻结基线版本戳（R-4 安全基线悬空）")
        if "会签" not in o91 and "签名" not in o91:
            msgs.append("A10 RA-2 可见性矩阵缺审批签名栏（冻结基线须待会签生效）")
        for role in ("平台管理员", "集团采购", "法人采购", "供应商门户账号"):
            if role not in o91:
                msgs.append(f"A10 RA-2 可见性矩阵缺角色行：{role}")

    # --- 10.11 ATAM 正式排序会议程 + H/M 预排序（续诊 O6 闭合 R-6 排序会待做）---
    atam7 = (atam.split("## 7.", 1)[1] if "## 7." in atam else "")
    if not atam7:
        msgs.append("A10 ATAM 缺 §7 正式排序会议程（O6 / R-6 排序会待做）")
    else:
        if "排序会" not in atam7 or "预排序" not in atam7:
            msgs.append("A10 ATAM §7 缺排序会议程或 H/M 预排序（O6 须含二者）")
        if "S1" not in atam7 or "S12" not in atam7:
            msgs.append("A10 ATAM §7 预排序未覆盖全量场景（须含 S1–S12）")
        if "待评审会确认" not in atam7 and "待确认" not in atam7:
            msgs.append("A10 ATAM §7 未诚实标注排序为 owner 边界（须待评审会确认）")

    # --- 10.12 一期边界工程落地最小切片骨架（续诊 O7 闭合 R-7 开工蓝图）---
    scope7 = (scope.split("## 7.", 1)[1] if "## 7." in scope else "")
    if not scope7:
        msgs.append("A10 一期边界缺 §7 工程落地最小切片骨架（O7 / R-7 开工蓝图）")
    else:
        if "切片" not in scope7:
            msgs.append("A10 一期边界 §7 缺最小切片范围描述（O7）")
        if "t_proc_" not in scope7:
            msgs.append("A10 一期边界 §7 缺 t_proc_ DDL 草案块（O7 开工蓝图）")
        if "bone-init.sql" not in scope7 or "Proposal" not in scope7:
            msgs.append("A10 一期边界 §7 缺 Proposal / 不写 bone-init.sql 诚实边界标注（O7）")

    for name in ("README", "总体", "领域", "基线"):
        if "A10" not in ctx.texts.get(name, ""):
            msgs.append(f"A10 {name} 未登记门禁 A10（索引失真）")
    msgs.extend(_a10_semantic_checks(ctx))
    return (not msgs), msgs


CHECKS: dict[str, Callable[[Ctx], tuple[bool, list[str]]]] = {
    "A1": check_a1,
    "A2": check_a2,
    "A3": check_a3,
    "A4": check_a4,
    "A5": check_a5,
    "A6": check_a6,
    "A7": check_a7,
    "A8": check_a8,
    "A9": check_a9,
    "A10": check_a10,
}

DESCRIPTIONS = {
    "A1": "版本与真源互引",
    "A2": "§ 引用可解析 / 编号不重复",
    "A3": "链接与 SVG 资产",
    "A4": "废弃误判表述",
    "A5": "平台实证锚点",
    "A6": "空集合 fail-closed",
    "A7": "LLD 族 12 节模板与模块覆盖",
    "A8": "契约工件一致性 / 码字唯一性 / topic 白名单 / InvoiceMatched 字段集合",
    "A9": "逐卷可执行规格 §13 八子节 / 专属锚点 / 七类要素 / v0.3 探针",
    "A10": "资产裁决 / AI 合规 / 外部锚点 / 版本戳 / 一期边界 / 新资产索引 / 全族字段收敛 / 分期真源 / 合规清单 / 能力账本 / 切片事件状态 / 语义判据 A10.19–A10.28 / CI 供应链基线 / 证据索引 / 当前态证据清单 SSOT",
}


def run(ctx: Ctx) -> dict[str, tuple[bool, list[str]]]:
    return {name: fn(ctx) for name, fn in CHECKS.items()}


def _load_manifest_source() -> str:
    """A10.28：门禁自身源码快照（真源之一），随 Ctx 注入以支持负向反证。"""
    return Path(__file__).read_text(encoding="utf-8")


@lru_cache(maxsize=8)
def _manifest_static(src: str) -> tuple[int, int, str]:
    """源码派生字段是进程内常量；--self-test 会跑 146 次 run()，缓存避免对
    196KB 源码重复做全量正则（实测每次省约 8ms，全程约 1s）。
    以源码字符串为 key：真源扩容的注入反证自然得到不同 key，不影响裁决。
    注：曾怀疑 A10.28 导致 26.4s→48.5s 回归，A/B 对照（完整 277.8ms/run vs
    剥离 A10.28 285.4ms/run）证伪——波动来自沙箱文件代理的 SVG XML 解析，
    本缓存只是小幅优化，不是那 22s 的修复。"""
    # 用 rsplit 取最后一处：mutator 定义里含 "    mutations = [" 字面量，
    # 用 split 会命中该字面量而得到空段（实测 probes=0），必须以真实列表为准。
    mut_seg = (src.rsplit("    mutations = [", 1)[1].split("    all_ok = True", 1)[0]
               if "    mutations = [" in src else "")
    probes = len(re.findall(r'^\s*\("A\d+",', mut_seg, re.M))
    positives = len(re.findall(r"^\s*positive_ok\d*\s*=", src, re.M))
    crit_ids = [int(x) for x in re.findall(r"A10\.(\d+)", src)]
    return probes, positives, (f"A10.{max(crit_ids)}" if crit_ids else "")


def evidence_manifest(ctx: Ctx) -> dict[str, object]:
    """当前态证据真值：全部由源码 / evalset / 资产登记表推导，判据内不写死数字。

    与 A10.25（evalset.caseCount）/ A10.26（ci.yml）同一模式：真源在代码与工件里，
    文档声明是被校验对象，避免「期望值来自被校验对象」的闭环自证。
    """
    probes, positives, crit_max = _manifest_static(
        ctx.manifest_source or _load_manifest_source())
    try:
        seed = int(json.loads(ctx.evalset)["caseCount"])
    except (ValueError, KeyError, TypeError):
        seed = -1
    idx_match = re.search(r"indexCount:\s*(\d+)", ctx.extra.get("资产登记", ""))
    idx = int(idx_match.group(1)) if idx_match else -1
    return {
        "checks": len(CHECKS),
        "probes": probes,
        "positiveControls": positives,
        "criteriaMax": crit_max,
        "seedCaseCount": seed,
        "indexCount": idx,
    }


def sync_manifest() -> int:
    """把 README 唯一当前态证据清单行同步为运行时真值（仅开发期显式调用，CI 不调用）。"""
    truth = evidence_manifest(load())
    path = ALL_DOCS["README"]
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines(keepends=True)
    hits = [i for i, ln in enumerate(lines) if "gateEvidenceManifest:" in ln]
    if len(hits) != 1:
        print(f"[SYNC] FAIL: README 中证据清单行须恰好 1 条，实得 {len(hits)}")
        return 1
    old = lines[hits[0]].rstrip("\n")
    # 只替换 JSON 对象，保留人类可读前缀（上一版整行覆盖会吞掉标题）。
    prefix = old.split("`gateEvidenceManifest:")[0]
    line = prefix + "`gateEvidenceManifest: " + json.dumps(truth, ensure_ascii=False, sort_keys=True) + "`"
    if old == line:
        print("[SYNC] 已一致，无需更新：" + line)
        return 0
    lines[hits[0]] = line + "\n"
    path.write_text("".join(lines), encoding="utf-8")
    print("[SYNC] 旧：" + old)
    print("[SYNC] 新：" + line)
    return 0


def report(results: dict[str, tuple[bool, list[str]]]) -> bool:
    ok = True
    for name, (passed, msgs) in results.items():
        print(f"[{'PASS' if passed else 'FAIL'}] {name} {DESCRIPTIONS[name]}")
        if not passed:
            ok = False
            for m in msgs:
                print(f"       - {m}")
    return ok


def _mutate(ctx: Ctx, texts: dict[str, str] | None = None,
            assets: list[Path] | None = None,
            sections: dict[str, set[str]] | None = None,
            missing: list[str] | None = None,
            artifacts: dict[str, str] | None = None,
            extra: dict[str, str] | None = None,
            svgs: dict[str, str] | None = None,
            legacy: dict[str, str] | None = None,
            extra_missing: list[str] | None = None,
            entries: dict[str, str] | None = None,
            entry_missing: list[str] | None = None,
            html: dict[str, str] | None = None,
            html_missing: list[str] | None = None,
            evalset: str | None = None,
            evalset_missing: list[str] | None = None,
            evidence_files: list[str] | None = None,
            tracked_evidence: set[str] | None = None,
            manifest_source: str | None = None) -> Ctx:
    new_texts = dict(ctx.texts if texts is None else texts)
    new_secs = {k: _sections(v) for k, v in new_texts.items()} if sections is None else sections
    return Ctx(
        texts=new_texts,
        sections=new_secs,
        assets=list(ctx.assets if assets is None else assets),
        missing=list(ctx.missing if missing is None else missing),
        artifacts=dict(ctx.artifacts if artifacts is None else artifacts),
        artifact_missing=list(ctx.artifact_missing),
        extra=dict(ctx.extra if extra is None else extra),
        svgs=dict(ctx.svgs if svgs is None else svgs),
        legacy=dict(ctx.legacy if legacy is None else legacy),
        extra_missing=list(ctx.extra_missing if extra_missing is None else extra_missing),
        entries=dict(ctx.entries if entries is None else entries),
        entry_missing=list(ctx.entry_missing if entry_missing is None else entry_missing),
        html=dict(ctx.html if html is None else html),
        html_missing=list(ctx.html_missing if html_missing is None else html_missing),
        evalset=ctx.evalset if evalset is None else evalset,
        evalset_missing=list(ctx.evalset_missing if evalset_missing is None else evalset_missing),
        evidence_files=list(ctx.evidence_files if evidence_files is None else evidence_files),
        tracked_evidence=set(ctx.tracked_evidence if tracked_evidence is None else tracked_evidence),
        manifest_source=ctx.manifest_source if manifest_source is None else manifest_source,
    )


def self_test() -> int:
    base = load()
    baseline = run(base)
    if not report(baseline):
        print("\n[SELF-TEST] 基线未全绿，负向反证无意义，先修复真实问题。")
        return 1
    print(f"\n[SELF-TEST] 基线 {len(CHECKS)}/{len(CHECKS)} 全绿，开始注入式负向反证：\n")

    # ---- 第十二轮 A10.19–A10.25 注入反证 ---------------------------------
    # （第十八轮 A10.26 / A10.27 反证见下方独立块；第十九轮 A10.28 见 mutations 前的独立块）
    def m_new_enum_backtick(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["asyncapi.yaml"] = a["asyncapi.yaml"].replace(
            "enum: ['MATCHED', 'EXCEPTION', 'REVIEW']",
            "enum: ['`MATCHED`', 'EXCEPTION', 'REVIEW']", 1)
        return _mutate(c, artifacts=a)

    def m_new_enum_illegal(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["asyncapi.yaml"] = a["asyncapi.yaml"].replace(
            "enum: ['MATCHED', 'EXCEPTION', 'REVIEW']",
            "enum: ['matched', 'EXCEPTION', 'REVIEW']", 1)
        return _mutate(c, artifacts=a)

    def m_new_gen_selfcheck(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["generate_asyncapi.py"] = a["generate_asyncapi.py"].replace("validate_rendered", "vr_disabled")
        return _mutate(c, artifacts=a)

    def m_new_xfields_drift(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["asyncapi.yaml"] = a["asyncapi.yaml"].replace(
            'x-fields: "`po_no, tenant_id', 'x-fields: "`po_no_x, tenant_id', 1)
        return _mutate(c, artifacts=a)

    def m_new_retry(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["卷06"] = x["卷06"].replace("retry_count < 8", "retry_count < 3", 1)
        return _mutate(c, texts=x)

    def m_new_money_bare(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["卷04"] = x["卷04"] + "\n> 注入探针：{\"amount\": 4250.00}\n"
        return _mutate(c, texts=x)

    def m_new_html_unmeasured(c: Ctx) -> Ctx:
        h = dict(c.html)
        h["DEMO.html"] = h["DEMO.html"].replace("待 owner 实测", "Kappa 0.84", 1)
        return _mutate(c, html=h)

    def m_new_html_missing(c: Ctx) -> Ctx:
        return _mutate(c, html={}, html_missing=["html:DEMO.html: injected"])

    def m_new_adr_dropped(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["射程ADR"] = e["射程ADR"].replace("档 B", "档 X")
        return _mutate(c, extra=e)

    def m_new_injection_clause(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["D3v2"] = e["D3v2"].replace("不可信输入隔离", "输入隔离（已删）")
        return _mutate(c, extra=e)

    def m_new_scope_ref(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["蓝图"] = e["蓝图"].replace("法源射程分层与自治边界-ADR.md", "不存在的ADR.md")
        return _mutate(c, extra=e)

    def m_new_port_placeholder(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["卷06"] = x["卷06"] + "\n> 注入探针：一期不实现\n"
        return _mutate(c, texts=x)

    def m_new_wbs_row(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["总体"] = x["总体"].replace("| **W-AI-1** |", "| ~~已删~~ |", 1)
        return _mutate(c, texts=x)

    def m_new_reuse_claim(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["总体"] = x["总体"].replace(
            "M04 合同（**AI 审查为 N 态新建，非复用既有实现**", "M04 合同（复用 procuraAI）", 1)
        return _mutate(c, texts=x)

    def m_new_seed_drift(c: Ctx) -> Ctx:
        # 旧族口径回退到 25 例 seed：真源仍是 27，必须转红
        l = dict(c.legacy)
        k = "采购AI-商业化卖点与FDE落地交付方案.md"
        l[k] = l[k].replace("27 例 seed", "25 例 seed")
        return _mutate(c, legacy=l)

    def m_new_seed_truth_drift(c: Ctx) -> Ctx:
        # 只改真源 caseCount（文档不动）：证明判据读真源而非把 27 写死在脚本里
        d = json.loads(c.evalset)
        d["caseCount"] = d["caseCount"] + 1
        return _mutate(c, evalset=json.dumps(d, ensure_ascii=False))

    def m_new_seed_dropped(c: Ctx) -> Ctx:
        # HTML 交付物删光 seed 声明：防「全删了反而恒绿」
        h = dict(c.html)
        h["DEMO.html"] = h["DEMO.html"].replace("27 例 seed", "seed 评测集")
        return _mutate(c, html=h)

    def m_new_seed_split(c: Ctx) -> Ctx:
        # D3-v2 正/负向分子回退：分子也须由真源裁决
        e = dict(c.extra)
        e["D3v2"] = e["D3v2"].replace("18 负向 / 9 正向对照", "17 负向 / 8 正向对照", 1)
        return _mutate(c, extra=e)

    def _seed_probe(c: Ctx, line: str) -> Ctx:
        # 在非白名单旧族文档尾部注入一行（白名单一律不豁免，故用旧族验证兜底判据）
        l = dict(c.legacy)
        k = "采购AI-方案包完整性评估与文档补齐计划.md"
        l[k] = l[k] + "\n" + line + "\n"
        return _mutate(c, legacy=l)

    def m_new_seed_exempt_abuse(c: Ctx) -> Ctx:
        # 「历史」宽词 + 完成态宣称：修复前被宽豁免放过（真实假阴），必须转红
        return _seed_probe(c, "> 历史：25 例 seed 已可复制交付。")

    def m_new_seed_exempt_completion(c: Ctx) -> Ctx:
        # 精确历史时点标记 + 完成态宣称：完成态不得借历史豁免蒙混
        return _seed_probe(c, "> 诊断时点（当时）：25 例 seed 已实测达标。")

    def m_new_seed_history_ok(c: Ctx) -> Ctx:
        # 正例对照：合法的历史时点快照不应被误杀（防「一律 FAIL」假安全）
        return _seed_probe(c, "> 诊断时点（当时）：25 例 seed 为当时快照，尚未扩容。")

    def m_a1(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总体"] = t["总体"].replace("> **版本**：v0.3", "> **版本**：v9.9", 1)
        return _mutate(c, texts=t)

    def m_a2(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["领域"] = t["领域"] + "\n\n> 注入探针：参见 总体 §99.99。\n"
        return _mutate(c, texts=t)

    def m_a2_bare(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总纲"] = t["总纲"] + "\n> 注入探针：参见 §98.7（带小数的悬空内部锚点）。\n"
        return _mutate(c, texts=t)

    def m_a3(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["README"] = t["README"].replace(
            "](./assets/procuraAI-BONE能力对齐图.svg)",
            "](./assets/procuraAI-不存在的图.svg)", 1)
        return _mutate(c, texts=t)

    def m_a4(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["领域"] = t["领域"] + "\n\n> 注入探针：本方案采用承接所有审批的单一流程。\n"
        return _mutate(c, texts=t)

    def m_a5(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["基线"] = t["基线"].replace("publishFrom", "")  # 全量删除，避免残留导致判据假绿
        return _mutate(c, texts=t)

    def m_a6(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t.pop("领域", None)
        return _mutate(c, texts=t, missing=["领域: injected"])

    def m_a1_lld(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷01"] = t["卷01"].replace(f"> **版本**：{LLD_VERSION}", "> **版本**：v9.9", 1)
        return _mutate(c, texts=t)

    def m_a3_lld(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷01"] = t["卷01"].replace(
            "](../采购总体架构方案.md)", "](../不存在的真源.md)", 1)
        return _mutate(c, texts=t)

    def m_a7_section(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷04"] = t["卷04"].replace("## 5. 状态机", "## 5X. 状态机", 1)
        return _mutate(c, texts=t)

    def m_a7_coverage(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总纲"] = t["总纲"].replace("bone-procurement-risk", "", 1)
        return _mutate(c, texts=t)

    def m_a8_registry(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总纲"] = t["总纲"].replace(
            "| `ProspectCreated` | `domain.procurement.prospect_created.v1` | 02 | 01 | "
            "`tenant_id + supplier_id` | — |\n", "", 1)
        return _mutate(c, texts=t)

    def m_a8_channel(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["asyncapi.yaml"] = a["asyncapi.yaml"].replace(
            "domain.procurement.recon_diff_found.v1:",
            "domain.procurement.ghost_event.v1:", 1)
        return _mutate(c, artifacts=a)

    def m_a8_error_code(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷04"] = t["卷04"] + "\n> 注入探针：错误码 39999 未登记。\n"
        return _mutate(c, texts=t)

    def m_a8_permission(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷01"] = t["卷01"] + "\n> 注入探针：权限 `procurement:ghost-resource:write`。\n"
        return _mutate(c, texts=t)

    def m_a8_topic(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷02"] = t["卷02"] + "\n> 注入探针：临时 topic `domain.procurement.temp_adhoc.v1`。\n"
        return _mutate(c, texts=t)

    def m_a8_seq_ref(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷03"] = t["卷03"].replace(
            "[关键链路时序图](../assets/procuraAI-关键链路时序.svg) 序列",
            "（时序图引用被删）序列", 1)
        return _mutate(c, texts=t)

    def m_a8_catalog(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["openapi.yaml"] = a["openapi.yaml"].replace(
            "    - { code: '31710', desc: '分页超 max_page_size', volume: '总纲 §17.4' }\n", "", 1)
        return _mutate(c, artifacts=a)

    def m_a8_openapi_path(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["openapi.yaml"] = a["openapi.yaml"].replace(
            "  /portal/invoices:", "  /portal/_invoices_removed:", 1)
        return _mutate(c, artifacts=a)

    def m_a9_subsection(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷01"] = re.sub(r"^\*\*13\.4 [^\n]*\n", "", t["卷01"], count=1, flags=re.M)
        return _mutate(c, texts=t)

    def m_a9_anchor(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷02"] = t["卷02"].replace("双密钥分持", "密钥托管")
        return _mutate(c, texts=t)

    def m_a9_probe(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷05"] = re.sub(r"^\| M5-1[23] \|[^\n]*\n", "", t["卷05"], flags=re.M)
        return _mutate(c, texts=t)

    def m_a8_external_topic(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["领域"] = t["领域"].replace(
            "| `SupplierChanged` | `domain.procurement.supplier_changed.v1` |",
            "| `SupplierChanged` | `domain.procurement.supplier_changed_alt.v1` |", 1)
        return _mutate(c, texts=t)

    def m_a8_external_missing(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总体"] = "".join(ln for ln in t["总体"].splitlines(keepends=True)
                            if not ln.startswith("| `RiskAlertRaised` |"))
        return _mutate(c, texts=t)

    def m_a10_status(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["README"] = t["README"].replace("| 历史归档 | ADR-06 已撤销", "|  | ADR-06 已撤销", 1)
        return _mutate(c, texts=t)

    def m_a10_deprecated(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["README"] = t["README"].replace("| 历史归档 | ADR-06 已撤销", "| 作废 | ADR-06 已撤销", 1)
        t["总纲"] = t["总纲"] + "\n> 注入探针：参见 采购AI-智能风险审查与合同智能处理-PRD.md。\n"
        return _mutate(c, texts=t)

    def m_legacy_file_dropped(c: Ctx) -> Ctx:
        """D-12 负向：模拟一份旧族文档从磁盘消失（legacy 少一份 + extra_missing 标记），
        须命中 A6「判据语料不完整 / extra_missing」转红（旧族作为反向守护语料必须在场）。"""
        lg = dict(c.legacy)
        dropped = sorted(lg)[0]
        lg.pop(dropped)
        return _mutate(c, legacy=lg, extra_missing=[f"legacy:{dropped}"] + list(c.extra_missing))

    def m_a10_svg_banned(c: Ctx) -> Ctx:
        s = dict(c.svgs)
        k = "procuraAI-技术架构.svg"
        s[k] = s[k].replace("</svg>", '<text x="1" y="1">AuditBus</text>\n</svg>', 1)
        return _mutate(c, svgs=s)

    def m_a10_svg_ai(c: Ctx) -> Ctx:
        s = dict(c.svgs)
        k = "procuraAI-业务闭环.svg"
        s[k] = s[k].replace("</svg>", '<text x="1" y="1">低风险自动归档</text>\n</svg>', 1)
        return _mutate(c, svgs=s)

    def m_a10_revocation(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷03"] = t["卷03"] + "\n> 注入探针：低风险条目自动归档，无需人工确认。\n"
        return _mutate(c, texts=t)

    def m_a10_payload(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["D3v2"] = re.sub(r"^\| `ai_available` \| .*\n", "", e["D3v2"], count=1, flags=re.M)
        return _mutate(c, extra=e)

    def m_a10_frozen_row(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总纲"] = "".join(
            ln for ln in t["总纲"].splitlines(keepends=True)
            if not ln.startswith("| `SupplierChanged` | `domain.procurement.supplier_changed.v1` | 01 MDM"))
        return _mutate(c, texts=t)

    def m_a10_version(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["openapi.yaml"] = a["openapi.yaml"].replace("version: 0.3.0", "version: 0.2.0", 1)
        return _mutate(c, artifacts=a)

    def m_a10_mechanism(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["一期边界"] = "".join(ln for ln in e["一期边界"].splitlines(keepends=True)
                                if not ln.startswith("| T14 |"))
        return _mutate(c, extra=e)

    def m_a10_wbs(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总体"] = t["总体"].replace("人力（草案，待评审冻结）", "范围（草案）", 1)
        return _mutate(c, texts=t)

    def m_a10_phase_marker(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷01"] = t["卷01"].replace("一期状态（R6 / B20，A10 守护）", "（标记被删）", 1)
        return _mutate(c, texts=t)

    def m_a10_newdoc(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e.pop("ATAM", None)
        return _mutate(c, extra=e, extra_missing=["extra:ATAM: injected"])

    def m_a10_tradeoff(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["ATAM"] = "".join(
            ln for ln in e["ATAM"].splitlines(keepends=True)
            if not ln.startswith(("| **TP-3** |", "| **TP-4** |", "| **TP-5** |")))
        return _mutate(c, extra=e)

    def m_a10_jd(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["答辩包"] = "".join(ln for ln in e["答辩包"].splitlines(keepends=True)
                              if not ln.startswith("| 要求7 |"))
        return _mutate(c, extra=e)

    def m_a8_closed_loop(c: Ctx) -> Ctx:
        """R5 核心反证：注册表改错 + 同步重生成工件，零漂移仍绿，只有外部锚点能抓。"""
        t = dict(c.texts)
        t["总纲"] = t["总纲"].replace(
            "| `SupplierChanged` | `domain.procurement.supplier_changed.v1` | 01 MDM / OUT |",
            "| `SupplierChanged` | `domain.procurement.supplier_changed_alt.v1` | 01 MDM / OUT |", 1)
        gen = _generator_namespace(c.artifacts["generate_asyncapi.py"])
        rows = gen["parse_registry"](t["总纲"])
        vols = {n: t.get(n, "") for n in DESIGN_DOCS if n != "总纲"}
        fields = gen["parse_fields_from_texts"](rows, vols)
        a = dict(c.artifacts)
        a["asyncapi.yaml"] = gen["render"](rows, fields)
        return _mutate(c, texts=t, artifacts=a)

    def m_a9_s12(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷01"] = t["卷01"].replace(
            "（总纲 §23 / 门禁 A9）", "（引用被删 / 门禁 A9）", 1)
        return _mutate(c, texts=t)

    def m_a10_reg_sec(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["资产登记"] = "".join(
            ln for ln in e["资产登记"].splitlines(keepends=True)
            if not ln.startswith("| 1 | `采购AI-智能风险审查与合同智能处理-PRD.md`"))
        return _mutate(c, extra=e)

    def m_a10_v03_fields(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷03"] = t["卷03"].replace(
            "review_snapshot_ref, ai_available, model_version_snapshot",
            "review_snapshot_ref, model_version_snapshot", 1)
        return _mutate(c, texts=t)

    def m_a10_stale_l37(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["总纲"] = t["总纲"] + "\n> 注入探针：总体 §7.1 未列该事件。\n"
        return _mutate(c, texts=t)

    def m_a10_svg_version(c: Ctx) -> Ctx:
        s = dict(c.svgs)
        k = "procuraAI-采购总体逻辑架构.svg"
        s[k] = s[k].replace("v0.3", "（版本戳被删）", 1)
        return _mutate(c, svgs=s)

    def m_a10_retry(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["一期边界"] = "".join(ln for ln in e["一期边界"].splitlines(keepends=True)
                                if not ln.startswith("| L4 |"))
        return _mutate(c, extra=e)

    def m_a10_modules(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["资产登记"] = "".join(ln for ln in e["资产登记"].splitlines(keepends=True)
                                if not ln.startswith("| M11 |"))
        return _mutate(c, extra=e)

    def m_a10_scenarios(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["ATAM"] = "".join(
            ln for ln in e["ATAM"].splitlines(keepends=True)
            if not ln.startswith(("| S10 |", "| S11 |", "| S12 |")))
        return _mutate(c, extra=e)

    def m_a10_index(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["基线"] = t["基线"].replace("A10", "")
        return _mutate(c, texts=t)

    def m_a10_cross_chapter(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["跨域契约"] = e["跨域契约"].replace(
            "## 4. Inventory（库存）域", "## 4X. Inventory（库存）域", 1)
        return _mutate(c, extra=e)

    def m_a10_cross_endpoint(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["openapi.yaml"] = a["openapi.yaml"].replace(
            "  /procurement/ops/items:", "  /_items_removed:", 1)
        return _mutate(c, artifacts=a)

    def m_a10_scenario_probe(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["ATAM"] = e["ATAM"].replace(
            "| AD-1/AD-2 | `03 卷 §11` M3-13 |", "| AD-1/AD-2 | — |", 1)
        return _mutate(c, extra=e)

    def m_a10_endpoint_missing(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["openapi.yaml"] = a["openapi.yaml"].replace(
            "  /procurement/requisitions:\n", "  /_requisitions_removed:\n", 1)
        return _mutate(c, artifacts=a)

    def m_a10_endpoint_lld_row(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["卷01"] = "".join(ln for ln in t["卷01"].splitlines(keepends=True)
                            if "`/api/v1/procurement/vendors`" not in ln)
        return _mutate(c, texts=t)

    def m_a10_endpoint_stray(c: Ctx) -> Ctx:
        a = dict(c.artifacts)
        a["openapi.yaml"] = a["openapi.yaml"].replace(
            "\ncomponents:\n",
            "\n  /procurement/stray-probe:\n    get:\n      operationId: strayProbe\n"
            "      responses:\n        '200': { $ref: '#/components/responses/Ok' }\n"
            "\ncomponents:\n", 1)
        return _mutate(c, artifacts=a)

    def m_a8_core_payload(c: Ctx) -> Ctx:
        """续诊 O1 反证：清空 D3-v2 §2.1 中 GoodsReceived 子表字段行（保留标题），制造核心事件空壳。"""
        a = dict(c.artifacts)
        d3 = a["D3v2"]
        new = re.sub(
            r"(### GoodsReceived（INBOUND.*?\n)((?:^\|.*\n)+)",
            lambda m: m.group(1), d3, flags=re.M | re.S)
        a["D3v2"] = new
        return _mutate(c, artifacts=a)

    def m_a10_ra2(c: Ctx) -> Ctx:
        """续诊 O4 反证：删除 §9.1 整个 RA-2 冻结状态段（版本戳 + 会签栏），使 10.10 转红。"""
        t = dict(c.texts)
        t["总体"] = re.sub(r"> \*\*冻结状态：Frozen-Draft.*?安全基线悬空）。\n", "", t["总体"], flags=re.S)
        return _mutate(c, texts=t)

    def m_a10_atam7(c: Ctx) -> Ctx:
        """续诊 O6 反证：删除 ATAM §7 整个排序会议程段，使 10.11 转红。"""
        e = dict(c.extra)
        e["ATAM"] = re.sub(r"\n## 7\..*", "", e["ATAM"], flags=re.S)
        return _mutate(c, extra=e)

    def m_a10_slice(c: Ctx) -> Ctx:
        """续诊 O7 反证：删除一期边界 §7 整个最小切片骨架段，使 10.12 转红。"""
        e = dict(c.extra)
        e["一期边界"] = re.sub(r"\n## 7\..*", "", e["一期边界"], flags=re.S)
        return _mutate(c, extra=e)

    def m_a10_ca(c: Ctx) -> Ctx:
        """续诊 C-A 反证：把总体 §7.1 InvoiceMatched 行字段改回漂移版（match_type/tolerance_applied/blocked_reason），使 10.4.1 转红。"""
        t = dict(c.texts)
        good = ("match_id, invoice_no, po_no, match_status(enum MATCHED/EXCEPTION/REVIEW), "
                "matched_amount, exception_code?, matched_at")
        drifted = "invoice_no, match_type(2W/3W), tolerance_applied, exception_code?, blocked_reason?, matched_amount"
        t["总体"] = t["总体"].replace(good, drifted, 1)
        return _mutate(c, texts=t)

    def m_a10_cb(c: Ctx) -> Ctx:
        """续诊 C-B 反证：把 D3-v2 §2 ai_available 改回 boolean，使 10.3.1 转红。"""
        e = dict(c.extra)
        e["D3v2"] = e["D3v2"].replace(
            "| `ai_available` | enum(`AVAILABLE`/`UNAVAILABLE`/`UNKNOWN`) | ✅ |",
            "| `ai_available` | boolean | ✅ |", 1)
        return _mutate(c, extra=e)

    def m_a10_fairness(c: Ctx) -> Ctx:
        """G15 反证：删除 D3-v2 §3 的算法公平条款行与 AI-5 负向用例行，使 10.3.2 转红。"""
        e = dict(c.extra)
        d3 = e["D3v2"]
        d3 = re.sub(r"^\| 算法公平与反歧视 \|.*\n", "", d3, count=1, flags=re.M)
        d3 = re.sub(r"^\| AI-5 \|.*\n", "", d3, count=1, flags=re.M)
        e["D3v2"] = d3
        return _mutate(c, extra=e)

    # --- C-A 复诊反证：全族副本逐处注入漂移字段，任一处都必须让 A10 转红 ---
    def _inject_line(text: str, needle: str, old: str, new: str) -> str:
        lines = text.splitlines(keepends=True)
        for i, ln in enumerate(lines):
            if needle in ln and old in ln:
                lines[i] = ln.replace(old, new, 1)
                return "".join(lines)
        raise AssertionError(f"inject anchor not found: {needle}")

    def m_ca_p31(c: Ctx) -> Ctx:
        """总体 §3.1 职责表注入 Finance 内部字段（复诊 INJECT A 上半）。"""
        t = dict(c.texts)
        t["总体"] = _inject_line(t["总体"], "三单匹配、容差判定", "match_id", "match_type")
        return _mutate(c, texts=t)

    def m_ca_integration(c: Ctx) -> Ctx:
        """总体 §7 集成图注入漂移字段（复诊 INJECT A 下半）。"""
        t = dict(c.texts)
        t["总体"] = _inject_line(t["总体"], "Finance → 采购域：InvoiceMatched",
                                 "match_id", "tolerance_applied")
        return _mutate(c, texts=t)

    def m_ca_json(c: Ctx) -> Ctx:
        """05 卷 JSON 事件示例注入漂移字段（复诊发现的第五份副本，逐行扫描会漏）。"""
        t = dict(c.texts)
        t["卷05"] = t["卷05"].replace(
            '    "match_id": "MATCH-2026-0917",',
            '    "match_id": "MATCH-2026-0917",\n    "match_type": "3W",', 1)
        return _mutate(c, texts=t)

    def m_ca_v03(c: Ctx) -> Ctx:
        """03 卷 §7 消费子集注入漂移字段（复诊 INJECT B）。"""
        t = dict(c.texts)
        t["卷03"] = _inject_line(t["卷03"], "InvoiceMatched`（**INBOUND** / Finance，只读）",
                                 "match_status", "blocked_reason")
        return _mutate(c, texts=t)

    def m_ca_svg(c: Ctx) -> Ctx:
        """上下文地图 SVG 文字层注入漂移字段。"""
        sv = dict(c.svgs)
        key = "procuraAI-采购域上下文地图.svg"
        sv[key] = sv[key].replace("InvoiceMatched（match_id", "InvoiceMatched（match_type", 1)
        return _mutate(c, svgs=sv)

    def m_ca_asyncapi(c: Ctx) -> Ctx:
        """AsyncAPI InvoiceMatched x-fields / properties 注入漂移字段。"""
        a = dict(c.artifacts)
        a["asyncapi.yaml"] = a["asyncapi.yaml"].replace(
            'x-fields: "`match_id, invoice_no, po_no, match_status, matched_amount, exception_code?, matched_at`',
            'x-fields: "`match_type, invoice_no, po_no, match_status, matched_amount, exception_code?, matched_at`', 1)
        return _mutate(c, artifacts=a)

    def m_ca_truth(c: Ctx) -> Ctx:
        """真源字段表删一行 → 集合比对必须转红（防真源被静默稀释）。"""
        a = dict(c.artifacts)
        a["D3v2"] = a["D3v2"].replace("| `matched_at` | date-time | ✅ | 匹配时间 |\n", "", 1)
        return _mutate(c, artifacts=a)

    def m_phase_stale(c: Ctx) -> Ctx:
        """总体 §12 三期时间窗回退到 32 周旧口径 → A10.13 转红。"""
        t = dict(c.texts)
        t["总体"] = t["总体"].replace("T0+29~44 周", "T0+21~32 周", 1)
        return _mutate(c, texts=t)

    def m_phase_drop(c: Ctx) -> Ctx:
        """领域 §10 抹掉二期真源时间窗 → 正向锚点缺失 → A10.13 转红。"""
        t = dict(c.texts)
        t["领域"] = t["领域"].replace("T0+13~28 周", "T0+13~XX 周", 1)
        return _mutate(c, texts=t)

    def m_gate_kill(c: Ctx) -> Ctx:
        """D3-v2 §3.1 删「全域」限定，回退成只有自治车道有 kill switch。"""
        e = dict(c.extra)
        e["D3v2"] = e["D3v2"].replace("全域 kill switch", "kill switch", 1)
        return _mutate(c, extra=e)

    def m_gate_label(c: Ctx) -> Ctx:
        """D3-v2 §3.1 删显式 + 隐式双标识义务。"""
        e = dict(c.extra)
        e["D3v2"] = e["D3v2"].replace("**显式 + 隐式元数据双标识**", "生成内容标识", 1)
        return _mutate(c, extra=e)

    def m_gate_audit(c: Ctx) -> Ctx:
        """D3-v2 §3.1 删 C-5 第三方算法审计条目。"""
        e = dict(c.extra)
        e["D3v2"] = e["D3v2"].replace("| C-5 | 第三方算法审计 / 偏见定期复检", "| C-5 | 偏见定期复检", 1)
        return _mutate(c, extra=e)

    def m_gate_g15(c: Ctx) -> Ctx:
        """蓝图删 G15 公平治理卡片。"""
        e = dict(c.extra)
        e["蓝图"] = "\n".join(ln for ln in e["蓝图"].splitlines()
                              if not ln.startswith("| **G15** |"))
        return _mutate(c, extra=e)

    def m_gate_g12(c: Ctx) -> Ctx:
        """蓝图 G12 重裁声明被抹掉，回退为越界定性。"""
        e = dict(c.extra)
        e["蓝图"] = e["蓝图"].replace("不涉围串标定性", "围串标定性", 1)
        return _mutate(c, extra=e)

    def m_gate_cap_m3(c: Ctx) -> Ctx:
        """D3-v2 §1.1 删 M3 登记（能力账本悬空回退）。"""
        e = dict(c.extra)
        e["D3v2"] = re.sub(r"^\| M3 \| .*\n", "", e["D3v2"], count=1, flags=re.M)
        return _mutate(c, extra=e)

    def m_gate_foundation(c: Ctx) -> Ctx:
        """蓝图删 §4.2 地基层整节（P0 治理前置回退）。"""
        e = dict(c.extra)
        bp = e["蓝图"]
        st, en = bp.find("### 4.2 地基层"), bp.find("### 4.3", bp.find("### 4.2 地基层") + 1)
        e["蓝图"] = bp[:st] + bp[en:] if st >= 0 and en > st else bp
        return _mutate(c, extra=e)

    def m_gate_wbs_hook(c: Ctx) -> Ctx:
        """总体 §12 抹掉地基层 WBS 估工挂钩（只写条款不排期回退）。"""
        t = dict(c.texts)
        t["总体"] = t["总体"].replace(WBS_FOUNDATION_HOOK, "AI 能力扩展", 1)
        return _mutate(c, texts=t)

    def m_a10_g16(c: Ctx) -> Ctx:
        """G16 反证：删除蓝图 §5.2 的「决策权仍在人」与「自动结案：禁止」不稀释声明，使 10.3.3 转红。"""
        e = dict(c.extra)
        bp = e["蓝图"]
        bp = bp.replace("决策权仍在人", "决策权", 1)
        bp = bp.replace("自动结案：禁止", "自动结案", 1)
        e["蓝图"] = bp
        return _mutate(c, extra=e)

    def m_a10_slice_status(c: Ctx) -> Ctx:
        """P2-7(c) 反证：把一期边界 §7.5 一个 B.1 Frozen 事件改标 B.2 Proposal → A10.15 转红。"""
        e = dict(c.extra)
        s = e["一期边界"]
        s = s.replace("`VendorActivated`（B.1 Frozen）", "`VendorActivated`（B.2 Proposal）", 1)
        e["一期边界"] = s
        return _mutate(c, extra=e)

    def m_a10_slice_unregistered(c: Ctx) -> Ctx:
        """P2-7(b) 反证：抹掉一期边界 §7.5 StockSnapshot 的「未登记」标注 → A10.15 转红。"""
        e = dict(c.extra)
        s = e["一期边界"]
        s = s.replace("；**未登记**入附录 B", "", 1)
        e["一期边界"] = s
        return _mutate(c, extra=e)

    # --- 第二轮反证：陈旧表述回流 / 三入口漂移 / 治理清单退化 --------------------
    def m_stale_readme(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["README"] = t["README"].replace("## 定位", "（CI 接入待 D6）\n\n## 定位", 1)
        return _mutate(c, texts=t)

    def m_stale_scope(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["一期边界"] = e["一期边界"].replace(
            "## 5. CI 接入", "是否 blocking 由平台组（D6）拍板\n\n## 5. CI 接入", 1)
        return _mutate(c, extra=e)

    def m_stale_anchor(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["README"] = t["README"].replace("台账阅读约定（2026-11-10）", "台账说明", 1)
        return _mutate(c, texts=t)

    def m_stale_count(c: Ctx) -> Ctx:
        t = dict(c.texts)
        t["README"] = t["README"].replace("## 定位", "三条 `ProcuraAI*` blocking\n\n## 定位", 1)
        return _mutate(c, texts=t)

    def m_ci_drop_check(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace("generate_asyncapi.py --check",
                                            "generate_asyncapi.py", 1)
        return _mutate(c, entries=en)

    def m_local_drop_check(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check-procura-ci.sh"] = en["check-procura-ci.sh"].replace(
            "generate_asyncapi.py --check", "generate_asyncapi.py", 1)
        return _mutate(c, entries=en)

    def m_ci_drop_frontmatter(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "check_procura_frontmatter.py", "check_procura_frontmatter_X.py", 1)
        return _mutate(c, entries=en)

    def m_local_drop_frontmatter(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check-procura-ci.sh"] = en["check-procura-ci.sh"].replace(
            "check_procura_frontmatter.py", "check_procura_frontmatter_X.py", 1)
        return _mutate(c, entries=en)

    def m_checksh_drop_frontmatter(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace(
            "check_procura_frontmatter.py", "check_procura_frontmatter_X.py", 1)
        return _mutate(c, entries=en)

    def m_ci_drop_persistence(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "check_procura_persistence.py", "check_procura_persistence_X.py", 1)
        return _mutate(c, entries=en)

    def m_local_drop_persistence(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check-procura-ci.sh"] = en["check-procura-ci.sh"].replace(
            "check_procura_persistence.py", "check_procura_persistence_X.py", 1)
        return _mutate(c, entries=en)

    def m_checksh_drop_persistence(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace(
            "check_procura_persistence.py", "check_procura_persistence_X.py", 1)
        return _mutate(c, entries=en)

    def m_checksh_drop_eval(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace("scripts/check_procura_evalset.py",
                                                "scripts/ZZZ_removed.py")
        return _mutate(c, entries=en)

    def m_ci_drop_event_chain(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "check_procura_event_chain.py", "check_procura_event_chain_X.py", 1)
        return _mutate(c, entries=en)

    def m_local_drop_event_chain(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check-procura-ci.sh"] = en["check-procura-ci.sh"].replace(
            "check_procura_event_chain.py", "check_procura_event_chain_X.py", 1)
        return _mutate(c, entries=en)

    def m_checksh_drop_event_chain(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace(
            "check_procura_event_chain.py", "check_procura_event_chain_X.py", 1)
        return _mutate(c, entries=en)

    def m_ci_drop_business_aggregates(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "check_procura_business_aggregates.py", "check_procura_business_aggregates_X.py", 1)
        return _mutate(c, entries=en)

    def m_local_drop_business_aggregates(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check-procura-ci.sh"] = en["check-procura-ci.sh"].replace(
            "check_procura_business_aggregates.py", "check_procura_business_aggregates_X.py", 1)
        return _mutate(c, entries=en)

    def m_checksh_drop_business_aggregates(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace(
            "check_procura_business_aggregates.py", "check_procura_business_aggregates_X.py", 1)
        return _mutate(c, entries=en)

    def m_ci_drop_owner_ruling(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "check_owner_ruling_landing.py", "check_owner_ruling_landing_X.py", 1)
        return _mutate(c, entries=en)

    def m_local_drop_owner_ruling(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check-procura-ci.sh"] = en["check-procura-ci.sh"].replace(
            "check_owner_ruling_landing.py", "check_owner_ruling_landing_X.py", 1)
        return _mutate(c, entries=en)

    def m_checksh_drop_owner_ruling(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace(
            "check_owner_ruling_landing.py", "check_owner_ruling_landing_X.py", 1)
        return _mutate(c, entries=en)

    def m_compliance_empty_action(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["D3v2"] = e["D3v2"].replace(
            "覆盖 M1–M7 与编排层的统一停用开关、降级演练、RTO/RPO 与责任人；"
            "现仅 G16 自治车道有 kill switch，**须扩到全域**", "待补", 1)
        return _mutate(c, extra=e)

    def m_foundation_empty_owner(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["蓝图"] = e["蓝图"].replace(
            "| 数据 owner + 采购域 TL；**人月待估，须在 WBS 单列，不并入 96 人月** |",
            "|  |", 1)
        return _mutate(c, extra=e)

    def m_foundation_drop_column(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["蓝图"] = e["蓝图"].replace(
            "| 数据集版本可追溯、冻结集零污染、标注一致性达 owner 设定阈值；"
            "`groundTruthRef` 逐步从文档锚点重定向到源码契约 |", "|", 1)
        return _mutate(c, extra=e)

    def m_ci_continue(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "      - name: ProcuraAI Doc Alignment Gate (blocking)\n",
            "      - name: ProcuraAI Doc Alignment Gate (blocking)\n"
            "        continue-on-error: true\n", 1)
        return _mutate(c, entries=en)

    def m_ci_if_false(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "      - name: ProcuraAI Doc Alignment Gate (blocking)\n",
            "      - name: ProcuraAI Doc Alignment Gate (blocking)\n"
            "        if: false\n", 1)
        return _mutate(c, entries=en)

    def m_ci_comment_run(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "        run: /usr/bin/env python3 tools/check_procura_alignment.py\n",
            "        # run: /usr/bin/env python3 tools/check_procura_alignment.py\n"
            "        run: /usr/bin/env true\n", 1)
        return _mutate(c, entries=en)

    def m_ci_probe_only(c: Ctx) -> Ctx:
        """docGate 步骤被换成 --self-test：子串式判据会把 docGate 误判为仍存在。"""
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            "        run: /usr/bin/env python3 tools/check_procura_alignment.py\n",
            "        run: /usr/bin/env python3 tools/check_procura_alignment.py --self-test\n", 1)
        return _mutate(c, entries=en)

    def m_checksh_comment(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace(
            "if ! python3 tools/check_procura_alignment.py > /dev/null; then",
            "# if ! python3 tools/check_procura_alignment.py > /dev/null; then", 1)
        return _mutate(c, entries=en)

    # ---- 第十三轮 A10.17 shell 层吞错反证（判据集合完整但失败不传导）----------
    CI_DOC_RUN = "        run: /usr/bin/env python3 tools/check_procura_alignment.py\n"

    def m_ci_run_swallow_block(c: Ctx) -> Ctx:
        """真实假绿主场景：run: | 多行块 set +e 关掉 GHA 默认 -e，再 exit 0 强制成功。"""
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            CI_DOC_RUN,
            "        run: |\n"
            "          set +e\n"
            "          /usr/bin/env python3 tools/check_procura_alignment.py\n"
            "          exit 0\n", 1)
        return _mutate(c, entries=en)

    def m_ci_run_semicolon_exit(c: Ctx) -> Ctx:
        """单行 ; exit 0：_split_cmds 忽略非 python 段 ⇒ 集合完整（原假阴）。"""
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            CI_DOC_RUN,
            "        run: /usr/bin/env python3 tools/check_procura_alignment.py; exit 0\n", 1)
        return _mutate(c, entries=en)

    def m_ci_run_trap_err(c: Ctx) -> Ctx:
        """trap ERR 吞错：失败后 ERR trap 强制 exit 0。"""
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            CI_DOC_RUN,
            "        run: |\n"
            "          trap 'exit 0' ERR\n"
            "          /usr/bin/env python3 tools/check_procura_alignment.py\n", 1)
        return _mutate(c, entries=en)

    def m_checksh_set_plus_e(c: Ctx) -> Ctx:
        """check.sh 脚本级关掉 errexit：G0 的 if ! 之外所有判据失败都不再熔断。"""
        en = dict(c.entries)
        en["check.sh"] = en["check.sh"].replace("set -euo pipefail", "set +e", 1)
        return _mutate(c, entries=en)

    def m_local_or_true(c: Ctx) -> Ctx:
        """本地一键入口判据行加 || true：set -e 被 || 条件列表短路。"""
        en = dict(c.entries)
        en["check-procura-ci.sh"] = en["check-procura-ci.sh"].replace(
            "python3 tools/check_procura_alignment.py\n",
            "python3 tools/check_procura_alignment.py || true\n", 1)
        return _mutate(c, entries=en)

    def m_ci_run_multiline_ok(c: Ctx) -> Ctx:
        """正例：合法多行 run: | 块（仅判据命令、无吞错构造）不得被一律 FAIL。"""
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"].replace(
            CI_DOC_RUN,
            "        run: |\n"
            "          /usr/bin/env python3 tools/check_procura_alignment.py\n", 1)
        return _mutate(c, entries=en)

    def m_compliance_copy(c: Ctx) -> Ctx:
        e = dict(c.extra)
        out, n = [], 0
        for ln in e["D3v2"].splitlines(keepends=True):
            if COMPLIANCE_ROW_RE.match(ln):
                parts = ln.rstrip("\n").split("|")
                if len(parts) == 7:
                    parts[4] = " 同一段可验收动作占位文字复制粘贴八次用于测试门禁是否识别重复 "
                    ln = "|".join(parts) + "\n"
                    n += 1
            out.append(ln)
        assert n == 8, n
        e["D3v2"] = "".join(out)
        return _mutate(c, extra=e)

    def m_foundation_copy(c: Ctx) -> Ctx:
        e = dict(c.extra)
        out, n = [], 0
        for ln in e["蓝图"].splitlines(keepends=True):
            if FOUNDATION_ROW_RE.match(ln):
                parts = ln.rstrip("\n").split("|")
                if len(parts) == 8:
                    parts[6] = " 同一段验收判据占位文字复制粘贴四次用于测试 "
                    ln = "|".join(parts) + "\n"
                    n += 1
            out.append(ln)
        assert n == 4, n
        e["蓝图"] = "".join(out)
        return _mutate(c, extra=e)

    # --- 第五轮：S1–S8 / 四级分层 / G10 分期一致性注入反证 -----------------------
    def _edit_bp_row(c, row_re, edit, expect_n):
        e = dict(c.extra)
        out, n = [], 0
        for ln in e["蓝图"].splitlines(keepends=True):
            if row_re.match(ln):
                ln = edit(ln)
                n += 1
            out.append(ln)
        assert n == expect_n, n
        e["蓝图"] = "".join(out)
        return _mutate(c, extra=e)

    def m_scenario_empty_action(c):
        """S3 可验收动作清空：只留标题 token 的结构退化必须转红。"""
        def edit(ln):
            parts = ln.rstrip("\n").split("|")
            if len(parts) == 9:
                parts[5] = " "
            return "|".join(parts) + "\n"
        return _edit_bp_row(c, re.compile(r"^\|\s*\*\*S3\*\*\s*\|"), edit, 1)

    def m_scenario_drop_column(c):
        """S1 删掉验收判据列：7 列结构不可缩水。"""
        def edit(ln):
            parts = ln.rstrip("\n").split("|")
            if len(parts) == 9:
                parts.pop(7)
            return "|".join(parts) + "\n"
        return _edit_bp_row(c, re.compile(r"^\|\s*\*\*S1\*\*\s*\|"), edit, 1)

    def m_scenario_copy(c):
        """8 条 S 验收判据复制粘贴同一段占位文字。"""
        def edit(ln):
            parts = ln.rstrip("\n").split("|")
            if len(parts) == 9:
                parts[7] = " 同一段验收判据占位文字复制粘贴八次用于测试 "
            return "|".join(parts) + "\n"
        return _edit_bp_row(c, SCENARIO_ROW_RE, edit, 8)

    def m_tier_drop_row(c):
        """删掉 T4 平台治理层：四级缺一 + ORCHESTRATION 漏码。"""
        e = dict(c.extra)
        e["蓝图"] = "".join(ln for ln in e["蓝图"].splitlines(keepends=True)
                            if not re.match(r"^\|\s*\*\*T4\*\*\s*\|", ln))
        return _mutate(c, extra=e)

    def m_tier_missing_code(c):
        """T1 覆盖能力码删掉 M7：真源 8 码不重不漏判据转红。"""
        def edit(ln):
            return ln.replace("M1 / M2 / M5 / M6 / M7", "M1 / M2 / M5 / M6", 1)
        return _edit_bp_row(c, re.compile(r"^\|\s*\*\*T1\*\*\s*\|"), edit, 1)

    def m_tier_duplicate_code(c):
        """T4 重复登记 M1：一个能力码不得落多个自治层级。"""
        def edit(ln):
            return ln.replace("ORCHESTRATION |", "ORCHESTRATION / M1 |", 1)
        return _edit_bp_row(c, re.compile(r"^\|\s*\*\*T4\*\*\s*\|"), edit, 1)

    def m_g10_revert_p4(c):
        """G10 主表分期回退 P4，与第 4.1 节阶段表 P2 互斥。"""
        e = dict(c.extra)
        old = "| `CategoryInsightPort` | **P2** |"
        assert old in e["蓝图"]
        e["蓝图"] = e["蓝图"].replace(old, "| `CategoryInsightPort` | P4 |", 1)
        return _mutate(c, extra=e)

    # ---- 第十八轮 A10.26 / A10.27 注入反证 ---------------------------------
    def m_cis_drop_row(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["资产登记"] = "\n".join(ln for ln in e["资产登记"].splitlines()
                               if not ln.startswith("| CIS-4 |"))
        return _mutate(c, extra=e)

    def m_cis_fake_current(c: Ctx) -> Ctx:
        e = dict(c.extra)
        # D-13 后基线 permissions=2；注入一个不符真源的假数字（9）须转红。
        e["资产登记"] = e["资产登记"].replace(
            "| `permissions: 2` | workflow 级", "| `permissions: 9` | workflow 级", 1)
        return _mutate(c, extra=e)

    def m_cis_fake_status(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["资产登记"] = e["资产登记"].replace(
            "| N 态 / 待 owner 审批 |", "| 已修复 |", 1)
        return _mutate(c, extra=e)

    def m_ci_dangerous_trigger(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"] + "\n# 注入探针\n  pull_request_target: probe\n"
        return _mutate(c, entries=en)

    def m_ci_branch_added(c: Ctx) -> Ctx:
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"] + "\n      - uses: probe/unpinned-action@main\n"
        return _mutate(c, entries=en)

    def m_ci_drop_permissions(c: Ctx) -> Ctx:
        # D-13 负向：删掉顶层 permissions 块 → 计数 2→1，与文档登记 2 不符须转红。
        en = dict(c.entries)
        en["ci.yml"] = re.sub(r"\npermissions:\n  contents: read\n", "\n", en["ci.yml"], count=1)
        return _mutate(c, entries=en)

    def m_cis_supply_fixed_ok(c: Ctx) -> Ctx:
        # 正例：owner 进一步加固 ci.yml（多一个 job 级 permissions）并同步登记 → 判据须放行，
        # 证明 A10.26 数字由真源动态裁决而非写死。D-13 后基线 permissions=2，这里 +1→3 并同步文档。
        en = dict(c.entries)
        en["ci.yml"] = en["ci.yml"] + "\n  probe-perms:\n    permissions:\n      contents: read\n"
        e = dict(c.extra)
        e["资产登记"] = e["资产登记"].replace(
            "| `permissions: 2` | workflow 级", "| `permissions: 3` | workflow 级", 1)
        return _mutate(c, entries=en, extra=e)

    def m_ev_drop_row(c: Ctx) -> Ctx:
        # 同时删 E-9 / E-10：一个探针守护「原有行」与「第二十六轮新增登记行」都不可缺失。
        e = dict(c.extra)
        e["资产登记"] = "\n".join(ln for ln in e["资产登记"].splitlines()
                               if not ln.startswith(("| E-9 |", "| E-10 |")))
        return _mutate(c, extra=e)

    def m_ev_fake_tracked(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["资产登记"] = e["资产登记"].replace(
            "| 未跟踪 | 按路径原文引用，不回改当时数字 |",
            "| 已跟踪 | 按路径原文引用，不回改当时数字 |", 1)
        return _mutate(c, extra=e)

    def m_ev_index_count(c: Ctx) -> Ctx:
        e = dict(c.extra)
        e["资产登记"] = e["资产登记"].replace(
            "`indexCount: 10`\n\n| 编号", "`indexCount: 9`\n\n| 编号", 1)
        return _mutate(c, extra=e)

    def m_ev_new_report(c: Ctx) -> Ctx:
        return _mutate(c, evidence_files=list(c.evidence_files)
                       + ["procuraAI-新诊断报告-2026-11-12.md"])

    def m_ev_clone_ok(c: Ctx) -> Ctx:
        # 正例：跨机器 clone 时 outputs/ 为空，索引结构校验仍须放行
        return _mutate(c, evidence_files=[], tracked_evidence=set())


    # ---- 第十九轮 A10.28 注入反证 -------------------------------------------
    def m_manifest_fake_probes(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["README"] = re.sub(r'("probes":\s*)\d+', r'\g<1>9999', x["README"], count=1)
        return _mutate(c, texts=x)

    def m_manifest_drop_line(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["README"] = "\n".join(ln for ln in x["README"].splitlines()
                                if "gateEvidenceManifest:" not in ln) + "\n"
        return _mutate(c, texts=x)

    def m_manifest_missing_field(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["README"] = re.sub(r', "indexCount":\s*\d+', '', x["README"], count=1)
        return _mutate(c, texts=x)

    def m_manifest_extra_field(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["README"] = re.sub(r'("checks":\s*\d+)', r'\1, "bogus": 1',
                             x["README"], count=1)
        return _mutate(c, texts=x)

    def m_selftest_fake_count(c: Ctx) -> Ctx:
        x = dict(c.texts)
        x["README"] += "\n> 探针：主门禁 `--self-test` **9999/9999**。\n"
        return _mutate(c, texts=x)

    def m_manifest_source_grew(c: Ctx) -> Ctx:
        # 真源扩容（新增一条反证）但 README 清单未同步 → 必须转红
        head, sep, tail = c.manifest_source.rpartition("    mutations = [\n")
        assert sep, "真源扩容探针锚点缺失"
        src = head + sep + '        ("A10", "探针", m_a1, "x"),\n' + tail
        return _mutate(c, manifest_source=src)

    def m_manifest_stale_criteria(c: Ctx) -> Ctx:
        # 校验字段不止 probes：判据上限回退同样须转红
        x = dict(c.texts)
        x["README"] = re.sub(r'"criteriaMax": "A10\.\d+"',
                             '"criteriaMax": "A10.27"', x["README"], count=1)
        return _mutate(c, texts=x)

    def m_manifest_history_ok(c: Ctx) -> Ctx:
        # 正例：合法历史快照行不得被单调上界误杀
        x = dict(c.texts)
        x["README"] += "\n> 历史轮次探针：`--self-test` **130/130**（当时快照）。\n"
        return _mutate(c, texts=x)

    def m_manifest_synced_ok(c: Ctx) -> Ctx:
        # 正例：真源扩容 + 清单同步 + 当前态声明同步 → 须仍绿（证明数字非写死）
        cur = int(evidence_manifest(c)["probes"])
        head, sep, tail = c.manifest_source.rpartition("    mutations = [\n")
        assert sep, "正例真源扩容探针锚点缺失"
        src = head + sep + '        ("A10", "探针", m_a1, "x"),\n' + tail
        x = dict(c.texts)
        x["README"] = re.sub(r'("probes":\s*)\d+', rf'\g<1>{cur + 1}',
                             x["README"], count=1)
        x["README"] = x["README"].replace(f"**{cur}/{cur}**", f"**{cur + 1}/{cur + 1}**", 1)
        return _mutate(c, texts=x, manifest_source=src)

    mutations = [
        ("A1", "版本号漂移（v0.3 → v9.9）", m_a1, "版本 v9.9"),
        ("A1", f"LLD 卷版本头漂移（{LLD_VERSION} → v9.9）", m_a1_lld, "版本头缺失"),
        ("A2", "注入悬空跨文档引用 总体§99.99", m_a2, "悬空跨文档引用"),
        ("A2", "注入带小数的悬空内部锚点 §98.7", m_a2_bare, "未解析 §98.7"),
        ("A3", "注入缺失 SVG 相对链接", m_a3, "相对链接缺失"),
        ("A3", "注入 LLD 卷缺失上游链接", m_a3_lld, "相对链接缺失"),
        ("A4", "注入脱离否定语境的废弃决策表述", m_a4, "废弃表述脱离否定语境"),
        ("A5", "删除平台实证锚点 publishFrom", m_a5, "缺平台实证锚点"),
        ("A6", "删除一份真源文档（空集合 / 缺文件）", m_a6, "文档集合不完整"),
        ("A6", "旧族文档少一份（D-12 反向守护语料缺失）", m_legacy_file_dropped, "资产集合不完整"),
        ("A7", "删除一卷 §5 状态机章节", m_a7_section, "缺 LLD 章节"),
        ("A7", "总纲模块覆盖矩阵删掉一个模块", m_a7_coverage, "模块覆盖矩阵缺"),
        ("A8", "附录 B 注册表删掉一条事件（零漂移 + 下界）", m_a8_registry, "注册表条目"),
        ("A8", "AsyncAPI 注入未登记 channel", m_a8_channel, "漂移"),
        ("A8", "卷内注入未登记错误码 39999", m_a8_error_code, "未登记错误码"),
        ("A8", "卷内注入白名单外权限 resource", m_a8_permission, "白名单外 resource"),
        ("A8", "卷内注入未登记临时 topic", m_a8_topic, "未登记临时 topic"),
        ("A8", "删除一卷的时序图引用（§2/§9 双引用）", m_a8_seq_ref, "时序图引用不足"),
        ("A8", "openapi catalog 删掉一条错误码（反向一致性）", m_a8_catalog, "错误码目录"),
        ("A8", "openapi.yaml 删掉一个关键端点", m_a8_openapi_path, "缺关键端点"),
        ("A9", "删掉一卷 §13.4 子节标题（八子节完整性）", m_a9_subsection, "缺子节 13.4"),
        ("A9", "删掉 02 卷专属锚点「双密钥分持」（防复制充数）", m_a9_anchor, "缺本卷专属锚点"),
        ("A9", "删掉 05 卷两条 v0.3 探针（§11 探针下界）", m_a9_probe, "v0.3 探针"),
        ("A8", "领域 §6.2 改一条冻结 topic（外部锚点三方比对）", m_a8_external_topic, "外部锚点"),
        ("A8", "总体 §7.1 删一条冻结事件（外部锚点下界）", m_a8_external_missing, "外部锚点"),
        ("A10", "README 旧族状态列删一个值", m_a10_status, "旧族状态"),
        ("A10", "把一份旧文档改判作废且仍被新族引用", m_a10_deprecated, "作废文档"),
        ("A10", "SVG <text> 注入已判废词 AuditBus", m_a10_svg_banned, "废弃词"),
        ("A10", "SVG <text> 注入无语境自动归档", m_a10_svg_ai, "撤销语境"),
        ("A10", "正文注入无语境自动归档", m_a10_revocation, "撤销语境"),
        ("A10", "D3-v2 唯一 payload 删一个字段", m_a10_payload, "唯一 payload"),
        ("A10", "附录 B.1 删一条 Frozen 行", m_a10_frozen_row, "B.1"),
        ("A10", "openapi 版本戳退回 0.2.0", m_a10_version, "版本戳"),
        ("A10", "一期机制表删一行", m_a10_mechanism, "机制表"),
        ("A10", "WBS 删人力列", m_a10_wbs, "WBS"),
        ("A10", "一卷删 §13 一期状态标记", m_a10_phase_marker, "一期状态"),
        ("A10", "删掉一份新增真源资产", m_a10_newdoc, "新真源"),
        ("A10", "ATAM 删到只剩 2 个权衡点", m_a10_tradeoff, "权衡点"),
        ("A10", "答辩包删一行 JD 映射", m_a10_jd, "JD 14"),
        ("A8", "注册表改错并重生成工件（R5 闭环自证反证）", m_a8_closed_loop, "外部锚点"),
        ("A9", "一卷 §12 删掉总纲 §23 引用", m_a9_s12, "§12 未引用"),
        ("A10", "资产登记 §3.2 删一行旧族", m_a10_reg_sec, "§3.2"),
        ("A10", "03 卷 §7 速查视图删一个 payload 字段", m_a10_v03_fields, "03 卷 §7"),
        ("A10", "总纲注入 L37 陈旧表述", m_a10_stale_l37, "陈旧表述"),
        ("A10", "一张新 SVG 删掉 v0.3 版本戳", m_a10_svg_version, "版本戳"),
        ("A10", "重试分层表删一行", m_a10_retry, "重试分层表"),
        ("A10", "模块注册表删一行", m_a10_modules, "模块注册表"),
        ("A10", "ATAM 场景删到 9 个", m_a10_scenarios, "质量属性场景"),
        ("A10", "ATAM 一个 H 场景删掉负向探针", m_a10_scenario_probe, "H 场景缺"),
        ("A10", "上游索引删掉 A10 登记", m_a10_index, "未登记门禁 A10"),
        ("A10", "跨域契约删一个域章节标题", m_a10_cross_chapter, "域章节"),
        ("A10", "OpenAPI 删跨域只读投影端点", m_a10_cross_endpoint, "跨域只读投影端点"),
        ("A10", "OpenAPI 删一条六卷 §6 已声明端点", m_a10_endpoint_missing, "端点覆盖 OpenAPI 缺"),
        ("A10", "六卷 §6 删一行端点（外部锚点下界）", m_a10_endpoint_lld_row, "外部锚点下界"),
        ("A10", "OpenAPI 注入未登记端点（双向覆盖）", m_a10_endpoint_stray, "未登记端点"),
        ("A8", "D3-v2 §2.1 核心事件 GoodsReceived 子表清空（O1 收口空壳）", m_a8_core_payload, "空壳"),
        ("A10", "总体 §9.1 RA-2 冻结基线版本戳 + 会签栏被抹（O4 回退）", m_a10_ra2, "冻结基线"),
        ("A10", "ATAM §7 排序会议程 + 预排序被删（O6 回退）", m_a10_atam7, "排序会议程"),
        ("A10", "一期边界 §7 最小切片骨架被删（O7 回退）", m_a10_slice, "切片骨架"),
        ("A10", "总体 §7.1 InvoiceMatched 改回漂移字段（C-A 第三份副本回退）", m_a10_ca, "C-A 全族"),
        ("A10", "D3-v2 §2 ai_available 改回 boolean（C-B 三态回退）", m_a10_cb, "C-B ai_available"),
        ("A10", "D3-v2 §3 删算法公平条款与 AI-5 负向用例（G15 回退）", m_a10_fairness, "G15 算法公平"),
        ("A10", "蓝图 §5.2 删 G16 不稀释声明（自治红线回退）", m_a10_g16, "G16 不稀释"),
        ("A10", "总体 §3.1 注入漂移字段（C-A 复诊 INJECT A 上）", m_ca_p31, "C-A 全族"),
        ("A10", "总体 §7 集成图注入漂移字段（C-A 复诊 INJECT A 下）", m_ca_integration, "C-A 全族"),
        ("A10", "05 卷 JSON 事件示例注入漂移字段（第五份副本）", m_ca_json, "C-A 全族"),
        ("A10", "03 卷 §7 消费子集注入漂移字段（C-A 复诊 INJECT B）", m_ca_v03, "C-A 全族"),
        ("A10", "上下文地图 SVG 文字层注入漂移字段", m_ca_svg, "C-A 全族"),
        ("A10", "AsyncAPI InvoiceMatched x-fields 注入漂移字段", m_ca_asyncapi, "C-A 全族"),
        ("A10", "D3-v2 §2.1 真源字段表删一行（集合比对反证）", m_ca_truth, "C-A 全族"),
        ("A10", "总体 §12 三期时间窗回退 32 周旧口径（分期）", m_phase_stale, "A10.13"),
        ("A10", "领域 §10 抹掉二期真源时间窗（分期）", m_phase_drop, "A10.13"),
        ("A10", "D3-v2 §3.1 删全域 kill switch 限定（合规）", m_gate_kill, "A10.14 合规"),
        ("A10", "D3-v2 §3.1 删显式+隐式双标识义务（合规）", m_gate_label, "A10.14 合规"),
        ("A10", "D3-v2 §3.1 删第三方算法审计条目（合规）", m_gate_audit, "A10.14 合规"),
        ("A10", "蓝图删 G15 公平治理卡片（能力账本）", m_gate_g15, "A10.14 能力账本"),
        ("A10", "蓝图 G12 抹掉不涉定性重裁声明（边界）", m_gate_g12, "A10.14 G12"),
        ("A10", "D3-v2 §1.1 删 M3 登记（能力账本）", m_gate_cap_m3, "A10.14 能力账本"),
        ("A10", "蓝图删 §4.2 地基层整节（治理前置回退）", m_gate_foundation, "A10.14 地基层"),
        ("A10", "总体 §12 抹掉地基层 WBS 估工挂钩（排期回退）", m_gate_wbs_hook, "A10.14 地基层"),
        ("A10", "一期边界 §7.5 把 B.1 Frozen 事件改标 B.2 Proposal（P2-7c 状态互斥）", m_a10_slice_status, "A10.15 切片事件状态冲突"),
        ("A10", "一期边界 §7.5 抹掉 StockSnapshot 未登记标注（P2-7b 未登记混入）", m_a10_slice_unregistered, "A10.15 切片事件未登记"),
        ("A10", "README 回流已废止的「CI 接入待 D6」（陈旧表述）", m_stale_readme, "A10.16"),
        ("A10", "一期边界回流「是否 blocking 由平台组拍板」（同节矛盾）", m_stale_scope, "A10.16"),
        ("A10", "README 抹掉台账阅读约定（当前状态锚点）", m_stale_anchor, "A10.16"),
        ("A10", "README 回流「三条 ProcuraAI* blocking」旧计数", m_stale_count, "A10.16"),
        ("A10", "ci.yml 去掉 generate_asyncapi.py --check（CI 判据漂移）", m_ci_drop_check, "A10.17"),
        ("A10", "本地一键入口去掉 --check（判据集合漂移）", m_local_drop_check, "A10.17"),
        ("A10", "check.sh G0 删掉评测集判据（快反馈子集被破坏）", m_checksh_drop_eval, "A10.17"),
        ("A10", "ci.yml 删掉 frontmatterGate 判据（D-11 接入被回退）", m_ci_drop_frontmatter, "A10.17"),
        ("A10", "本地一键入口删掉 frontmatter 判据（D-11 接入被回退）", m_local_drop_frontmatter, "A10.17"),
        ("A10", "check.sh G0 删掉 frontmatterGate 判据（D-11 快反馈被回退）", m_checksh_drop_frontmatter, "A10.17"),
        ("A10", "ci.yml 删掉 persistenceGate 判据（加固门禁被回退）", m_ci_drop_persistence, "A10.17"),
        ("A10", "本地一键入口删掉 persistence 判据（加固门禁被回退）", m_local_drop_persistence, "A10.17"),
        ("A10", "check.sh G0 删掉 persistenceGate 判据（加固快反馈被回退）", m_checksh_drop_persistence, "A10.17"),
        ("A10", "ci.yml 删掉 eventChainGate 判据（事件闭环接入被回退）", m_ci_drop_event_chain, "A10.17"),
        ("A10", "本地一键入口删掉事件闭环判据（事件闭环接入被回退）", m_local_drop_event_chain, "A10.17"),
        ("A10", "check.sh G0 删掉 eventChainGate 判据（快反馈事件闭环被回退）", m_checksh_drop_event_chain, "A10.17"),
        ("A10", "ci.yml 删掉 businessAggregateGate 判据（业务聚合接入被回退）", m_ci_drop_business_aggregates, "A10.17"),
        ("A10", "本地一键入口删掉业务聚合判据（业务聚合接入被回退）", m_local_drop_business_aggregates, "A10.17"),
        ("A10", "check.sh G0 删掉 businessAggregateGate 判据（快反馈业务聚合被回退）", m_checksh_drop_business_aggregates, "A10.17"),
        ("A10", "ci.yml 删掉 ownerRulingGate 判据（D-27 接入被回退）", m_ci_drop_owner_ruling, "A10.17"),
        ("A10", "本地一键入口删掉 owner 裁决判据（D-27 接入被回退）", m_local_drop_owner_ruling, "A10.17"),
        ("A10", "check.sh G0 删掉 ownerRulingGate 判据（D-27 快反馈被回退）", m_checksh_drop_owner_ruling, "A10.17"),
        ("A10", "C-4 可验收动作清空（合规清单退化成条款）", m_compliance_empty_action, "A10.18"),
        ("A10", "F1 Owner 列清空（地基层缺责任人）", m_foundation_empty_owner, "A10.18"),
        ("A10", "F1 验收判据列删掉（表格结构退化）", m_foundation_drop_column, "A10.18"),
        ("A10", "ci.yml blocking 步骤加 continue-on-error: true", m_ci_continue, "A10.17"),
        ("A10", "ci.yml blocking 步骤加 if: false", m_ci_if_false, "A10.17"),
        ("A10", "ci.yml 判据命令移入注释 + run: true", m_ci_comment_run, "A10.17"),
        ("A10", "ci.yml docGate 步骤换成 --self-test（子串冒充）", m_ci_probe_only, "A10.17"),
        ("A10", "check.sh G0 主门禁被注释（文本仍在）", m_checksh_comment, "A10.17"),
        ("A10", "C-1–C-8 可验收动作全部复制粘贴", m_compliance_copy, "A10.18"),
        ("A10", "F1–F4 验收判据全部复制粘贴", m_foundation_copy, "A10.18"),
        ("A10", "S3 可验收动作清空", m_scenario_empty_action, "A10.18 场景补齐"),
        ("A10", "S1 删掉验收判据列", m_scenario_drop_column, "A10.18 场景补齐"),
        ("A10", "S1–S8 验收判据全部复制粘贴", m_scenario_copy, "A10.18 场景补齐"),
        ("A10", "删掉 T4 平台治理层", m_tier_drop_row, "A10.18 分层"),
        ("A10", "T1 漏登记 M7 能力码", m_tier_missing_code, "A10.18 分层"),
        ("A10", "T4 重复登记 M1（跨层）", m_tier_duplicate_code, "A10.18 分层"),
        ("A10", "G10 主表分期回退 P4", m_g10_revert_p4, "A10.18 分期"),
        ("A10", "AsyncAPI enum 字面量注入 markdown 反引号", m_new_enum_backtick, "A10.19 enum 字面量含 markdown"),
        ("A10", "AsyncAPI enum 合法值注入小写非法值", m_new_enum_illegal, "A10.19 enum 合法值非法"),
        ("A10", "生成器抹掉渲染期语义自检", m_new_gen_selfcheck, "A10.19 生成器缺渲染期语义自检"),
        ("A10", "PO 事件 x-fields 注入漂移字段（集合比对）", m_new_xfields_drift, "A10.20"),
        ("A10", "06 卷迁移表重试预算回退 3 次", m_new_retry, "A10.21"),
        ("A10", "04 卷注入裸金额数字", m_new_money_bare, "A10.22"),
        ("A10", "DEMO.html 注入未实测 Kappa 0.84", m_new_html_unmeasured, "A10.22 HTML 交付物出现未实测"),
        ("A10", "HTML 交付物从扫描范围移除", m_new_html_missing, "A10.22 HTML 交付物未纳入扫描"),
        ("A10", "射程 ADR 删掉档 B 分层", m_new_adr_dropped, "A10.23 射程 ADR 缺"),
        ("A10", "D3-v2 §3 删不可信输入隔离条款", m_new_injection_clause, "A10.23 D3-v2 §3 缺不可信输入隔离"),
        ("A10", "蓝图抹掉射程 ADR 引用", m_new_scope_ref, "A10.23 蓝图 未引用射程分层 ADR"),
        ("A10", "06 卷回流统一端口「一期不实现」", m_new_port_placeholder, "A10.23 06 卷仍把统一端口"),
        ("A10", "总体 §12.3 删 W-AI-1 独立行", m_new_wbs_row, "A10.24 总体 §12.3 独立 WBS 行"),
        ("A10", "总体一期交付回流「复用 procuraAI」", m_new_reuse_claim, "A10.24 总体一期交付仍把"),
        ("A10", "旧族 seed 口径回退 25 例（真源已 27）", m_new_seed_drift,
         "A10.25 采购AI-商业化卖点与FDE落地交付方案.md seed 例数 25"),
        ("A10", "评测集真源 caseCount 扩容但文档未同步", m_new_seed_truth_drift,
         "A10.25 总体 seed 例数 27"),
        ("A10", "DEMO.html 删光 seed 口径声明", m_new_seed_dropped,
         "A10.25 DEMO.html 缺当前 seed 口径声明"),
        ("A10", "D3-v2 正/负向分子回退 17/8", m_new_seed_split,
         "A10.25 D3-v2 正/负向分子"),
        ("A10", "借「历史」宽词掩盖 25 例 seed 已交付（判据假阴回归）", m_new_seed_exempt_abuse,
         "A10.25 采购AI-方案包完整性评估与文档补齐计划.md 出现过期 seed 口径 25 例"),
        ("A10", "历史时点标记 + 完成态宣称不得豁免", m_new_seed_exempt_completion,
         "A10.25 采购AI-方案包完整性评估与文档补齐计划.md 出现过期 seed 口径 25 例"),
        ("A10", "ci.yml run: | 多行块 set +e + exit 0（真实假绿主场景）", m_ci_run_swallow_block,
         "A10.17 - name: ProcuraAI Doc Alignment Gate (blocking) run 正文含 shell 层吞错构造"),
        ("A10", "ci.yml 单行 ; exit 0（集合完整型假阴）", m_ci_run_semicolon_exit,
         "A10.17 - name: ProcuraAI Doc Alignment Gate (blocking) run 正文含 shell 层吞错构造"),
        ("A10", "ci.yml run 块 trap ERR 强制 exit 0", m_ci_run_trap_err,
         "A10.17 - name: ProcuraAI Doc Alignment Gate (blocking) run 正文含 shell 层吞错构造"),
        ("A10", "check.sh 脚本级 set +e 关掉 errexit", m_checksh_set_plus_e,
         "A10.17 check.sh 判据上下文含 shell 层吞错构造"),
        ("A10", "本地一键入口判据行加 || true", m_local_or_true,
         "A10.17 check-procura-ci.sh 判据上下文含 shell 层吞错构造"),
        ("A10", "§10 删掉 CIS-4 供应链基线行", m_cis_drop_row,
         "A10.26 资产登记第 10 节供应链基线行缺失"),
        ("A10", "§10 现状实测写假数字 permissions: 3", m_cis_fake_current,
         "A10.26 供应链基线 `permissions` 登记"),
        ("A10", "§10 状态列伪造完成态", m_cis_fake_status,
         "A10.26 供应链基线 CIS-1 状态列非法"),
        ("A10", "ci.yml 注入 pull_request_target", m_ci_dangerous_trigger,
         "A10.26 ci.yml 出现 pull_request_target"),
        ("A10", "ci.yml 新增 @main 分支引用", m_ci_branch_added,
         "A10.26 ci.yml 分支引用债务只减不增"),
        ("A10", "ci.yml 删掉顶层 permissions 块（D-13 加固被回退）", m_ci_drop_permissions,
         "A10.26 供应链基线 `permissions` 登记"),
        ("A10", "§11 删掉 E-9/E-10 证据索引行", m_ev_drop_row,
         "A10.27 资产登记第 11 节证据索引行缺失"),
        ("A10", "§11 伪造「已跟踪」", m_ev_fake_tracked,
         "A10.27 证据索引 E-1 伪造"),
        ("A10", "§11 indexCount 与行数不一致", m_ev_index_count,
         "A10.27 证据索引 indexCount 与登记行数不一致"),
        ("A10", "本机新增诊断报告未登记索引", m_ev_new_report,
         "A10.27 本机新增诊断报告未登记索引"),
        ("A10", "证据清单 probes 写假数字 9999", m_manifest_fake_probes,
         "A10.28 证据清单 `probes` 声明"),
        ("A10", "删掉唯一证据清单行", m_manifest_drop_line,
         "A10.28 README 当前态证据清单行须恰好 1 条"),
        ("A10", "证据清单缺 indexCount 字段", m_manifest_missing_field,
         "A10.28 证据清单字段集合不匹配"),
        ("A10", "证据清单多出未知字段", m_manifest_extra_field,
         "A10.28 证据清单字段集合不匹配"),
        ("A10", "README --self-test 写假 9999/9999", m_selftest_fake_count,
         "A10.28 README --self-test 计数"),
        ("A10", "真源新增反证但清单未同步", m_manifest_source_grew,
         "A10.28 证据清单 `probes` 声明"),
        ("A10", "清单 criteriaMax 回退 A10.27", m_manifest_stale_criteria,
         "A10.28 证据清单 `criteriaMax` 声明"),
    ]
    all_ok = True
    for target, desc, mutator, expect in mutations:
        mutated = mutator(base)
        res = run(mutated)
        errs = res[target][1]
        turned_red = not res[target][0]
        key_hit = any(expect in m for m in errs)
        ok = turned_red and key_hit
        print(f"[{'PASS' if ok else 'FAIL'}] 负向 {target}：{desc}")
        if not turned_red:
            print(f"       - 注入后 {target} 仍为绿 = 判据假绿")
        elif not key_hit:
            print(f"       - 转红但失败消息未含预期 key {expect!r}：{errs[0] if errs else '(空)'}")
        else:
            print(f"       - 转红证据：{next(m for m in errs if expect in m)}")
        all_ok = all_ok and ok
    # 正例对照：合法历史时点快照须仍判绿，防「一律 FAIL」式假安全
    positive_ok = all(passed for passed, _ in run(m_new_seed_history_ok(base)).values())
    print(f"[{'PASS' if positive_ok else 'FAIL'}] 正例：合法历史时点快照未被误杀（防一律 FAIL 假安全）")
    all_ok = all_ok and positive_ok
    positive_ok2 = all(passed for passed, _ in run(m_ci_run_multiline_ok(base)).values())
    print(f"[{'PASS' if positive_ok2 else 'FAIL'}] 正例：合法多行 run: | 块无吞错构造，未被误杀"
          "（防 A10.17 一律 FAIL 假安全）")
    if not positive_ok2:
        print("       - 误杀证据：" + str([m for _, e in run(m_ci_run_multiline_ok(base)).values() for m in e][:2]))
    all_ok = all_ok and positive_ok2
    positive_ok3 = all(passed for passed, _ in run(m_cis_supply_fixed_ok(base)).values())
    print(f"[{'PASS' if positive_ok3 else 'FAIL'}] 正例：ci.yml 加固并同步登记后仍判绿"
          "（证明 A10.26 数字由真源动态裁决，非写死 0）")
    if not positive_ok3:
        print("       - 误杀证据：" + str([m for _, e in run(m_cis_supply_fixed_ok(base)).values() for m in e][:2]))
    all_ok = all_ok and positive_ok3
    positive_ok4 = all(passed for passed, _ in run(m_ev_clone_ok(base)).values())
    print(f"[{'PASS' if positive_ok4 else 'FAIL'}] 正例：跨机器 outputs/ 为空仍判绿"
          "（防 A10.27 自身断链）")
    all_ok = all_ok and positive_ok4
    positive_ok5 = all(passed for passed, _ in run(m_manifest_history_ok(base)).values())
    print(f"[{'PASS' if positive_ok5 else 'FAIL'}] 正例：合法历史快照 N/N 未被单调上界误杀")
    all_ok = all_ok and positive_ok5
    positive_ok6 = all(passed for passed, _ in run(m_manifest_synced_ok(base)).values())
    print(f"[{'PASS' if positive_ok6 else 'FAIL'}] 正例：真源扩容并同步清单后仍判绿"
          "（证明 A10.28 数字由运行时真值裁决，非写死）")
    if not positive_ok6:
        print("       - 误杀证据：" + str([m for _, e in run(m_manifest_synced_ok(base)).values() for m in e][:2]))
    all_ok = all_ok and positive_ok6
    print("[MANIFEST] " + json.dumps(evidence_manifest(base), ensure_ascii=False, sort_keys=True))
    print(f"\n[SELF-TEST] {len(mutations)}/{len(mutations)} 负向探针全部转红且命中预期 key" if all_ok
          else "\n[SELF-TEST] 存在未转红、key 未命中或正例被误杀的判据，需修复")
    return 0 if all_ok else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="采购域文档族机器门禁")
    ap.add_argument("--self-test", action="store_true", help="注入式负向反证")
    ap.add_argument("--manifest", action="store_true", help="输出运行时证据真值 JSON（只读）")
    ap.add_argument("--sync-manifest", action="store_true",
                    help="把 README 当前态证据清单同步为运行时真值（仅开发期显式调用）")
    args = ap.parse_args()
    if args.manifest:
        print(json.dumps(evidence_manifest(load()), ensure_ascii=False, sort_keys=True))
        return 0
    if args.sync_manifest:
        return sync_manifest()
    if args.self_test:
        return self_test()
    results = run(load())
    ok = report(results)
    print(f"\n=== {'全部通过 (' + str(len(CHECKS)) + '/' + str(len(CHECKS)) + ')' if ok else '未通过'} ===")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
