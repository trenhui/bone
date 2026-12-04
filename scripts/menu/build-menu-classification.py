#!/usr/bin/env python3
"""从设计文档的 112 项菜单分类生成归属真源 JSON。

一次性生成器：输入是《BONE 平台外壳与 SaaS 应用 UI 衔接设计》五之三节的分类清单
（当前以 Demo 的 CLASS_ROWS 为载体），输出是 `scripts/menu/menu-classification.json`。

为什么要单独生成、而不是手写 JSON：
  112 项的 layer / 归属域 / path 之间有稳定的推导规则（path 前缀 → 应用 → 工作区），
  手写必然出现同一份数据三种写法。生成器把规则写死在一处，改规则重跑即可。

为什么输出要入仓、生成器却依赖 gitignore 的 Demo：
  迁移需要可复现的真源，所以 JSON 入仓并作为唯一真源；生成器只是「从文档搬到仓库」的
  搬运工具，Demo 本身不进版本库。JSON 里记录了来源与生成时间，人工可逐条核对。

用法：
  python3 scripts/menu/build-menu-classification.py --demo outputs/BONE平台外壳UI衔接交互Demo-20261204.html
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

# 归属域 → 工作区（SAP Fiori Space）。与管理端 APP_META 的 space 一致。
WORKSPACE_BY_APP = {
    "iam": "平台治理",
    "system": "平台治理",
    "infra": "平台治理",
    "metadata": "数据治理",
    "masterdata": "数据治理",
    "integration": "平台能力",
    "extension": "平台能力",
    "generator": "研发工具",
    "ai": "AI 中台",
    "claim": "理赔运营",
    "procure": "采购运营",
    "commerce": "商务交易",
    "expense": "财务共享",
}

# path / 权限码 → 归属域。顺序即优先级，与设计文档 realAppOf 的判定顺序一致。
APP_RULES: list[tuple[str, str]] = [
    ("=:", "iam"),  # 首页仪表盘 path 恰为 "/"
    ("/api/v1/iam", "iam"),
    ("/api/ai/v1", "ai"),
    ("/api/v1/file", "infra"),
    ("/api/v1/notification", "infra"),
    ("X-Trace-Id", "infra"),
    ("—", "infra"),
    ("expense_", "expense"),
    ("/iam", "iam"),
    ("/system", "system"),
    ("/metadata", "metadata"),
    ("/masterdata", "masterdata"),
    ("/commerce", "commerce"),
    ("/integration", "integration"),
    ("/extension", "extension"),
    ("/generator", "generator"),
    ("/sclaim/claim", "claim"),
    ("/procurement", "procure"),
]

# 清单里标了有菜单、但真实库内确认没有独立导航项的例外。
# 与 L3 不同：它们不是「故意隐藏」，而是清单把应用内页签当成了菜单。
NO_MENU_OVERRIDES = {
    "/metadata#/relations": "关系管理是元数据实体页的对象页签，库内无独立菜单项",
}

# 目录节点（type=0）的归属。目录没有 path，只能按名称匹配；名称即分组语义本身。
# 13 条来自平台租户模板（0024 起），另 2 条来自业务租户自建（智能理赔 / 报销系统）。
DIRECTORIES = [
    {"name": "组织与成员", "appId": "iam", "layer": "L0", "workspace": "平台治理"},
    {"name": "权限与角色", "appId": "iam", "layer": "L0", "workspace": "平台治理"},
    {"name": "安全与审计", "appId": "iam", "layer": "L0", "workspace": "平台治理"},
    {"name": "业务建模", "appId": "metadata", "layer": "L1", "workspace": "数据治理"},
    {"name": "主数据管理", "appId": "masterdata", "layer": "L1", "workspace": "数据治理"},
    {"name": "交易管理", "appId": "commerce", "layer": "L2", "workspace": "商务交易"},
    {"name": "集成管理", "appId": "integration", "layer": "L1", "workspace": "平台能力"},
    {"name": "扩展管理", "appId": "extension", "layer": "L1", "workspace": "平台能力"},
    {"name": "代码生成", "appId": "generator", "layer": "L1", "workspace": "研发工具"},
    {"name": "系统管理", "appId": "system", "layer": "L0", "workspace": "平台治理"},
    {"name": "智能理赔", "appId": "claim", "layer": "L2", "workspace": "理赔运营"},
    {"name": "报销系统", "appId": "expense", "layer": "L2", "workspace": "财务共享"},
    {"name": "采购", "appId": "procure", "layer": "L2", "workspace": "采购运营"},
]

# 清单 path 与真实库 path 的显式别名。每条都必须写清原因，供人工复核。
PATH_ALIASES = [
    {
        "classificationPath": "/commerce#/listings",
        "menuPath": "/commerce#/channel-products",
        "reason": "清单按业务语义命名「商品上架」，库内按渠道商品资源命名",
    },
    {
        "classificationPath": "/commerce#/inventory",
        "menuPath": "/commerce#/inventories",
        "reason": "单复数差异",
    },
    {
        "classificationPath": "/commerce#/buyer-mappings",
        "menuPath": "/commerce#/channel-buyers",
        "reason": "清单写「买家映射」，库内是渠道买家资源",
    },
    {
        "classificationPath": "/commerce#/broadcasts",
        "menuPath": "/commerce#/broadcast-tasks",
        "reason": "清单写业务名「广播任务」，库内是广播任务资源",
    },
    {
        "classificationPath": "expense_reimbursement",
        "menuPath": "/metadata#/entities/764059967975063552/data",
        "reason": "费用报销无独立路由，由元数据实体单据页承载（实体 ID 见种子 0068）",
    },
    {
        "classificationPath": "expense_category",
        "menuPath": "/metadata#/entities/9250/data",
        "reason": "费用类别同样是元数据实体页",
    },
]

# 清单之后新增、清单里没有的菜单，按语义补登（回填覆盖率要求 94/94）。
MENU_ADDITIONS = [
    {
        "name": "流程指引",
        "path": "/procurement#/guide",
        "permission": "procurement:transaction:read",
        "layer": "L2",
        "appId": "procure",
        "workspace": "采购运营",
        "intentObject": "ProcurementGuide",
        "intentAction": "display",
        "reason": "0128 之后新增的采购引导页，清单编制时尚未存在",
    },
    {
        "name": "目录自助采购",
        "path": "/procurement#/catalog",
        "permission": "procurement:catalog:read",
        "layer": "L2",
        "appId": "procure",
        "workspace": "采购运营",
        "intentObject": "Catalog",
        "intentAction": "display",
        "reason": "采购目录自助下单页，清单编制后新增",
    },
    {
        "name": "扩展总览",
        "path": "/extension#/overview",
        "permission": "extension:observe:read",
        "layer": "L1",
        "appId": "extension",
        "workspace": "平台能力",
        "intentObject": "ExtensionOverview",
        "intentAction": "display",
        "reason": "0184 给「有页面无入口」的孤儿页补的菜单，清单编制时尚未存在",
    },
    {
        "name": "沙箱环境",
        "path": "/extension#/sandbox",
        "permission": "extension:plugins:read",
        "layer": "L1",
        "appId": "extension",
        "workspace": "平台能力",
        "intentObject": "SandboxEnvironment",
        "intentAction": "display",
        "reason": "同上，0184 补的孤儿页入口",
    },
    {
        "name": "补货管理",
        "path": "/commerce#/replenishments",
        "permission": "commerce:inventory:read",
        "layer": "L2",
        "appId": "commerce",
        "workspace": "商务交易",
        "intentObject": "Replenishment",
        "intentAction": "list",
        "reason": "同上，0184 补的孤儿页入口",
    },
    {
        "name": "采购订单",
        "path": "/metadata#/runtime?entity=purchase_order",
        "permission": "metadata:runtime:read",
        "layer": "L2",
        "appId": "procure",
        "workspace": "采购运营",
        "intentObject": "PurchaseOrder",
        "intentAction": "list",
        "reason": "采购订单由元数据运行时承载，归属仍是采购域（不是通用元数据能力）",
    },
]

# 资源名 → 语义对象。匹配不到就留空，让前端退回 path 导航，不臆造对象名。
OBJECT_BY_RESOURCE = {
    # 平台内核
    "": "Console",
    "accounts": "User",
    "roles": "Role",
    "permissions": "Permission",
    "depts": "Dept",
    "organizations": "Organization",
    "tenants": "Tenant",
    "menus": "Menu",
    "apps": "Application",
    "audit-logs": "AuditLog",
    "audit-settings": "AuditSetting",
    # 元数据 / 主数据
    "entities": "Entity",
    "relations": "EntityRelation",
    "fields": "Field",
    "template-wizard": "TemplateWizard",
    "runtime": "EntityRecord",
    "workbench": "Workbench",
    "categories": "Category",
    "templates": "Template",
    "records": "Record",
    "reference-sets": "ReferenceSet",
    # 交易
    "orders": "Order",
    "payments": "Payment",
    "channels": "Channel",
    "channel-products": "ChannelProduct",
    "inventories": "Inventory",
    "channel-buyers": "ChannelBuyer",
    "broadcast-tasks": "BroadcastTask",
    # 集成 / 扩展 / 生成
    "connectors": "Connector",
    "flows": "Flow",
    "monitor": "FlowMonitor",
    "overview": "Overview",
    "points": "ExtensionPoint",
    "plugins": "Plugin",
    "deploy": "ExtensionDeploy",
    "graph": "ExtensionGraph",
    "market": "ExtensionMarket",
    "datasources": "DataSource",
    "generate": "CodeGeneration",
    "history": "GenerationHistory",
    # 系统
    "config": "SystemConfig",
    "alerts": "SystemAlert",
    "logs": "SystemLog",
    "k8s": "K8sDeployment",
    "dict": "Dict",
    "schedule": "ScheduledJob",
    # 理赔
    "pre-exam": "Claim",
    "review": "Claim",
    "adjust": "ClaimAdjustment",
    "evidence": "ClaimEvidence",
    "fund": "ClaimFund",
    "appeal": "ClaimAppeal",
    "suspend": "ClaimSuspend",
    "inspection": "ClaimInspection",
    "submit": "ClaimSubmission",
    "progress": "ClaimProgress",
    "case-query": "Claim",
    "policy": "Policy",
    "quota": "Quota",
    "library": "ClauseLibrary",
    "insurers": "Insurer",
    "mappings": "InsurerMapping",
    "ai-governance": "AiGovernance",
    "analytics": "ClaimAnalytics",
    "sign": "ClaimSign",
    # 采购
    "transactions": "PurchaseOrder",
    "suppliers": "Supplier",
    "fulfillment": "Fulfillment",
    "contract-review": "ContractReview",
    "ai-readiness": "AiReadiness",
    "governance": "AiGovernance",
    "human-review": "HumanReview",
    "guide": "ProcurementGuide",
    "catalog": "Catalog",
}

# 动作判定：先看业务语义，再看页面形态。顺序敏感的放在前面。
ACTION_RULES: list[tuple[str, str]] = [
    (r"pre-exam|/review|human-review", "approve"),
    (r"/adjust", "adjust"),
    (r"/submit", "create"),
    (r"workbench|overview|dashboard|analytics|governance|readiness|progress|fund", "display"),
    (r"guide|case-query|/", "display"),
]


def app_of(path: str) -> str:
    for needle, app in APP_RULES:
        if needle == "=:":
            if path == "/":
                return app
            continue
        if needle in path:
            return app
    return "infra"


def resource_of(path: str) -> str:
    """取 path 的末段资源名：兼容 `/iam#/accounts`、`/sclaim/claim/pre-exam`、`?entity=x`。"""
    if path in ("/", "", "—") or path.startswith("X-Trace-Id"):
        return ""
    p = path.split("?", 1)[0]
    if "#" in p:
        p = p.split("#", 1)[1]
    p = p.strip("/")
    if not p:
        return ""
    seg = p.split("/")[-1]
    # 元数据实体页形如 /entities/<snowflake>/data，资源还是 entities
    if re.fullmatch(r"\d{6,}", seg) and "/" in p:
        parts = [x for x in p.split("/") if x]
        for cand in ("entities", "runtime"):
            if cand in parts:
                return cand
    return seg


def action_of(path: str, resource: str) -> str:
    for pattern, action in ACTION_RULES:
        if re.search(pattern, path):
            # "display" 兜底规则只在资源不是列表型时生效
            if action == "display" and resource in ("accounts", "roles", "orders", "suppliers"):
                return "list"
            return action
    return "list"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--demo",
        default="outputs/BONE平台外壳UI衔接交互Demo-20261204.html",
        help="分类清单来源（Demo HTML）",
    )
    ap.add_argument("--out", default="scripts/menu/menu-classification.json")
    args = ap.parse_args()

    demo = Path(args.demo)
    if not demo.exists():
        print(f"来源不存在: {demo}", file=sys.stderr)
        return 2

    html = demo.read_text(encoding="utf-8")
    start = html.index("function rows(layer,group,arr)")
    end = html.index("APPS.map.pages")
    snippet = html[start:end]

    # 用 node 执行片段拿 CLASS_ROWS，避免手写 JS 解析器
    import subprocess
    import tempfile

    js = snippet + "\n;process.stdout.write(JSON.stringify(CLASS_ROWS));"
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as fh:
        fh.write("var APPS={};" + js)
        tmp = fh.name
    try:
        raw = subprocess.run(["node", tmp], capture_output=True, text=True, check=True).stdout
    finally:
        Path(tmp).unlink(missing_ok=True)
    rows = json.loads(raw)

    alias_by_path = {a["classificationPath"]: a["menuPath"] for a in PATH_ALIASES}
    items = []
    # 同一 path 在清单里可能出现两次（正式菜单 + 「入口」描述），只让首条持有菜单
    seen_menu_paths: set[str] = set()
    for r in rows:
        layer, group, name, path, permission = r[0], r[1], r[2], r[3], r[4]
        app = app_of(path)
        resource = resource_of(path)
        action = action_of(path, resource) if resource or path == "/" else None
        obj = OBJECT_BY_RESOURCE.get(resource) if resource or path == "/" else None
        if obj is None:
            action = None
        real_path = alias_by_path.get(path, path)
        # 库里有菜单的判定：以真实 path 形态为准，仅后端能力与隐藏路由不算
        backend_only = path.startswith("/api/") or path in ("—",) or path.startswith("X-Trace-Id")
        has_menu = path not in NO_MENU_OVERRIDES and not backend_only and layer != "L3"
        dedup_reason = None
        if has_menu and real_path in seen_menu_paths:
            has_menu = False
            dedup_reason = f"与同 path 的前一条重复描述（{real_path}），菜单归属以首条为准"
        elif has_menu:
            seen_menu_paths.add(real_path)

        items.append(
            {
                "name": name,
                "group": group,
                "layer": layer,
                "appId": app,
                "workspace": WORKSPACE_BY_APP[app],
                "path": path,
                "menuPath": real_path,
                "permission": permission,
                "intentObject": obj,
                "intentAction": action,
                "hasMenu": has_menu,
                **({"noMenuReason": dedup_reason} if dedup_reason else {}),
                **(
                    {
                        "onlyBackend": True,
                        "reason": "仅后端能力，无前端导航入口；由 API 或 Agent 工具消费",
                    }
                    if backend_only
                    else {}
                ),
                **(
                    {"noMenuReason": NO_MENU_OVERRIDES[path]}
                    if path in NO_MENU_OVERRIDES
                    else {}
                ),
            }
        )

    # 补登清单外新增菜单
    for add in MENU_ADDITIONS:
        items.append({**add, "group": "采购", "menuPath": add["path"], "hasMenu": True, "added": True})

    out = {
        "version": 1,
        "source": "BONE平台外壳与SaaS应用UI衔接设计 · 五之三 菜单功能分类 + 真实库对齐",
        "layerBuckets": {
            "L0": "平台内核",
            "L1": "平台能力",
            "L2": "业务应用",
            "L3": "应用私有",
        },
        "workspaces": WORKSPACE_BY_APP,
        "directories": DIRECTORIES,
        "pathAliases": PATH_ALIASES,
        "items": items,
    }
    Path(args.out).write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"写入 {args.out}: {len(items)} 项（其中 hasMenu=true {sum(1 for i in items if i['hasMenu'])} 项）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
