#!/usr/bin/env python3
"""校验菜单归属分类真源自身的完备性，并可选地与真实菜单树做双向比对。

默认（**静态模式，不依赖数据库**）：只校验 `menu-classification.json` 自身的健全性。
这是 pre-commit / CI 该跑的那一档 —— 门禁若要连 MySQL 才能执行，在 CI 上就永远是「跳过」，
跳过等于没有保护。静态判据足够挡住「真源写坏」这一类：

  S1. 分类项与目录的 appId 必须是十三域之一、layer 必须是 L0–L3
  S2. 有菜单的项（hasMenu=true）必须有非空 workspace
  S3. 无菜单的项（hasMenu=false）必须有可解释理由：layer=L3 / onlyBackend / noMenuReason / reason
  S4. menuPath 不得重复（重复会让迁移静默丢一行，侧栏少一个菜单而无人报错）
  S5. 别名目标必须是本真源内 hasMenu=true 的 menuPath，且别名源不得与真实 menuPath 撞车
  S6. 目录名不得重复，且目录不得声明 intent（目录不可导航，有 intent 说明是复制粘贴错的）

`--db`（真机验证用）：在静态判据之上，再与活库 `iam_menu` 双向比对：

  D1. 库内每一条 type=1 菜单都能按 path 映射到 hasMenu=true 的分类项
  D2. 库内每一条 type=0 目录都能按 name 映射到 directories 条目
  D3. 每个 hasMenu=true 的分类项在库内都有对应菜单（无幽灵项）
  D4. 每条 pathAlias 的目标在库内真实存在（否则别名表过期）

为什么需要这个脚本：分类真源是迁移的输入。真源与库漂移时，迁移会把「错的归属」写进数据，
而且不会有任何报错 —— 菜单照常显示，只是分错组。这类错误只能靠双向比对发现，不能靠人眼扫 JSON。

用法：
  python3 scripts/menu/check-menu-classification.py                    # 静态（门禁默认）
  python3 scripts/menu/check-menu-classification.py --db               # 追加与活库比对
  python3 scripts/menu/check-menu-classification.py --menus-file x.tsv # 追加与导出清单比对（无库环境）
  python3 scripts/menu/check-menu-classification.py --json             # 机器可读
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLASSIFICATION = ROOT / "scripts/menu/menu-classification.json"
MYSQL = "/usr/local/mysql/bin/mysql"

# 与 MenuClassification.APP_IDS / LAYERS 同源（Java 侧真源）。两处任一新增，这里必须同步，
# 否则会出「管理员能存进去、门禁判它非法」或反向的假绿。
APP_IDS = {
    "iam",
    "system",
    "metadata",
    "masterdata",
    "integration",
    "extension",
    "generator",
    "ai",
    "claim",
    "procure",
    "commerce",
    "expense",
    "infra",
}
LAYERS = {"L0", "L1", "L2", "L3"}


def load_menus_from_db() -> list[dict]:
    sql = (
        "SELECT CONCAT_WS('|', type, IFNULL(path,''), name) FROM iam_menu "
        "WHERE deleted=0 AND tenant_id=0 AND type IN (0,1) ORDER BY type, order_no;"
    )
    out = subprocess.run(
        [MYSQL, "-S", "/tmp/mysql.sock", "-uroot", "-pmysql123", "bone", "-N", "-e", sql],
        capture_output=True,
        text=True,
    )
    if out.returncode != 0:
        raise SystemExit(f"读取 iam_menu 失败: {out.stderr.strip()[:400]}")
    return parse_menus(out.stdout.splitlines())


def load_menus_from_file(path: Path) -> list[dict]:
    return parse_menus(path.read_text(encoding="utf-8").splitlines())


def parse_menus(lines: list[str]) -> list[dict]:
    rows = []
    for line in lines:
        line = line.rstrip("\n")
        if not line.strip():
            continue
        parts = line.split("|")
        if len(parts) < 3:
            continue
        node_type, path, name = parts[0], parts[1], "|".join(parts[2:])
        rows.append({"type": int(node_type), "path": path, "name": name})
    return rows


def check_static(data: dict) -> list[str]:
    """真源自身的健全性：不依赖任何外部数据。"""
    problems: list[str] = []
    items = data.get("items", [])
    directories = data.get("directories", [])

    menu_items = [i for i in items if i.get("hasMenu")]
    menu_paths = [i["menuPath"] for i in menu_items]

    # S1 枚举合法
    for entry in list(items) + list(directories):
        label = entry.get("menuPath") or entry.get("path") or entry.get("name")
        if entry.get("appId") not in APP_IDS:
            problems.append(f"S1 未知归属域 appId={entry.get('appId')} @ {label}")
        if entry.get("layer") not in LAYERS:
            problems.append(f"S1 非法层级 layer={entry.get('layer')} @ {label}")

    # S2 导航项必须有工作区
    for i in menu_items:
        if not (i.get("workspace") or "").strip():
            problems.append(f"S2 有菜单但缺 workspace: {i['menuPath']} ({i['name']})")

    # S3 无菜单项必须可解释
    for i in items:
        if i.get("hasMenu"):
            continue
        explained = (
            i.get("layer") == "L3"
            or i.get("onlyBackend")
            or i.get("noMenuReason")
            or i.get("reason")
        )
        if not explained:
            problems.append(f"S3 hasMenu=false 但无理由: {i['path']} ({i['name']})")

    # S4 menuPath 不得重复
    seen: set[str] = set()
    for p in menu_paths:
        if p in seen:
            problems.append(f"S4 menuPath 重复（迁移会静默丢一行）: {p}")
        seen.add(p)

    # S5 别名
    for alias in data.get("pathAliases", []):
        src = alias.get("classificationPath")
        dst = alias.get("menuPath")
        if dst not in seen:
            problems.append(f"S5 别名目标不是 hasMenu=true 的分类项: {src} → {dst}")
        if src in seen:
            problems.append(f"S5 别名源与真实 menuPath 撞车: {src}")

    # S6 目录
    dir_names: set[str] = set()
    for d in directories:
        if d["name"] in dir_names:
            problems.append(f"S6 目录名重复: {d['name']}")
        dir_names.add(d["name"])
        if d.get("intentObject") or d.get("intentAction"):
            problems.append(f"S6 目录不可导航，不应声明 intent: {d['name']}")

    return problems


def check_against_menus(data: dict, menus: list[dict]) -> list[str]:
    """与活库（或导出清单）双向比对。"""
    problems: list[str] = []
    leaves = [m for m in menus if m["type"] == 1]
    dirs = [m for m in menus if m["type"] == 0]

    items = data["items"]
    menu_items = [i for i in items if i.get("hasMenu")]
    menu_paths = {i["menuPath"] for i in menu_items}
    dir_names = {d["name"] for d in data.get("directories", [])}
    db_paths = {m["path"] for m in leaves}

    for m in leaves:
        if m["path"] not in menu_paths:
            problems.append(f"D1 库内菜单未分类: {m['path']} ({m['name']})")

    for d in dirs:
        if d["name"] not in dir_names:
            problems.append(f"D2 库内目录未分类: {d['name']}")

    for i in menu_items:
        if i["menuPath"] not in db_paths:
            problems.append(f"D3 分类项在库内无对应菜单: {i['menuPath']} ({i['name']})")

    for alias in data.get("pathAliases", []):
        if alias["menuPath"] not in db_paths:
            problems.append(
                f"D4 别名目标不存在（别名表过期）: "
                f"{alias['classificationPath']} → {alias['menuPath']}"
            )

    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", action="store_true", help="追加与活库 iam_menu 的双向比对")
    ap.add_argument("--menus-file", help="导出的菜单清单（type|path|name 每行一条），替代 --db")
    ap.add_argument("--classification", default=str(CLASSIFICATION))
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    data = json.loads(Path(args.classification).read_text(encoding="utf-8"))
    items = data.get("items", [])
    menu_items = [i for i in items if i.get("hasMenu")]

    problems = check_static(data)

    menus: list[dict] | None = None
    if args.menus_file:
        menus = load_menus_from_file(Path(args.menus_file))
    elif args.db:
        menus = load_menus_from_db()
    if menus is not None:
        problems.extend(check_against_menus(data, menus))

    result = {
        "mode": "db" if menus is not None else "static",
        "items": len(items),
        "itemsWithMenu": len(menu_items),
        "directories": len(data.get("directories", [])),
        "aliases": len(data.get("pathAliases", [])),
        "menusInDb": None if menus is None else len([m for m in menus if m["type"] == 1]),
        "directoriesInDb": None if menus is None else len([m for m in menus if m["type"] == 0]),
        "problems": problems,
    }

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        scope = "静态" if menus is None else "静态 + 库内双向"
        print(
            f"分类真源 {len(items)} 项（含菜单 {len(menu_items)}）"
            f" · 目录 {len(data.get('directories', []))}"
            f" · 别名 {len(data.get('pathAliases', []))}"
            f" · 校验范围：{scope}"
        )
        if menus is not None:
            print(f"库内：菜单 {result['menusInDb']} · 目录 {result['directoriesInDb']}")
        if problems:
            print(f"\n发现 {len(problems)} 个问题：")
            for p in problems:
                print(f"  ✗ {p}")
        else:
            print("✓ 通过：真源自身健全" + ("，且与库内菜单双向一致" if menus else ""))

    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
