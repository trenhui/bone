#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""`scripts/menu/check-menu-classification.py` 的判据单测。

为什么要有这组测试：这个脚本是「分类真源」唯一的守门人。它一旦恒绿，
真源就可以随便写坏（层级写成 LX、导航项丢了 workspace、别名指向不存在的路径），
而迁移会把这些错误静默写进库 —— 菜单照常显示，只是分错组，没有任何报错。

做法与 `test_check_gate_liveness.py` 一致：用 importlib 加载**真实脚本**，
传临时真源文件，断言退出码与判据编号（S1…S6）。每个用例都对应一条判据的
反向变异，删掉对应判据即转红。
"""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CHECKER = REPO / "scripts" / "menu" / "check-menu-classification.py"
REAL = REPO / "scripts" / "menu" / "menu-classification.json"


def load_checker():
    spec = importlib.util.spec_from_file_location("check_menu_classification", CHECKER)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def minimal_data():
    """一份最小的合法真源：一条菜单 + 一个目录 + 一条别名 + 一条无菜单项。"""
    return {
        "items": [
            {
                "menuPath": "/x#/a",
                "name": "功能 A",
                "hasMenu": True,
                "appId": "claim",
                "layer": "L2",
                "workspace": "理赔运营",
                "intentObject": "Claim",
                "intentAction": "list",
            },
            {
                "path": "/api/v1/x/b",
                "name": "后端接口 B",
                "hasMenu": False,
                "appId": "claim",
                "layer": "L1",
                "workspace": "理赔运营",
                "onlyBackend": True,
            },
        ],
        "directories": [
            {"name": "理赔目录", "appId": "claim", "layer": "L2", "workspace": "理赔运营"}
        ],
        "pathAliases": [],
    }


class StaticJudgementTest(unittest.TestCase):
    """静态判据：不依赖数据库，pre-commit / CI 跑的就是这一档。"""

    @classmethod
    def setUpClass(cls):
        cls.checker = load_checker()

    def test_real_source_passes(self):
        """仓库里的真实真源必须过全部静态判据（否则门禁天天红，最终被整体关掉）。"""
        data = json.loads(REAL.read_text(encoding="utf-8"))
        self.assertEqual(self.checker.check_static(data), [])

    def test_accepts_minimal_valid_source(self):
        self.assertEqual(self.checker.check_static(minimal_data()), [])

    def test_rejects_unknown_layer(self):
        data = minimal_data()
        data["items"][0]["layer"] = "LX"
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S1") for p in problems), problems)

    def test_rejects_unknown_app_id(self):
        data = minimal_data()
        data["items"][0]["appId"] = "claimx"
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S1") and "claimx" in p for p in problems), problems)

    def test_rejects_navigation_item_without_workspace(self):
        data = minimal_data()
        data["items"][0]["workspace"] = "   "
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S2") for p in problems), problems)

    def test_rejects_unexplained_item_without_menu(self):
        data = minimal_data()
        entry = data["items"][1]
        entry.pop("onlyBackend")
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S3") for p in problems), problems)

    def test_accepts_l3_item_without_menu_without_extra_reason(self):
        """L3（应用私有）本身就说明「没有独立菜单」，不该再逼人写理由。"""
        data = minimal_data()
        entry = data["items"][1]
        entry.pop("onlyBackend")
        entry["layer"] = "L3"
        self.assertEqual(self.checker.check_static(data), [])

    def test_rejects_duplicate_menu_path(self):
        data = minimal_data()
        duplicate = dict(data["items"][0])
        data["items"].append(duplicate)
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S4") for p in problems), problems)

    def test_rejects_alias_target_that_is_not_a_menu(self):
        data = minimal_data()
        data["pathAliases"].append(
            {"classificationPath": "/x#/alias", "menuPath": "/x#/missing"}
        )
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S5") for p in problems), problems)

    def test_rejects_alias_source_colliding_with_real_menu(self):
        data = minimal_data()
        data["pathAliases"].append(
            {"classificationPath": "/x#/a", "menuPath": "/x#/a"}
        )
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S5") and "撞车" in p for p in problems), problems)

    def test_rejects_duplicate_directory_name(self):
        data = minimal_data()
        data["directories"].append(dict(data["directories"][0]))
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S6") for p in problems), problems)

    def test_rejects_directory_with_intent(self):
        data = minimal_data()
        data["directories"][0]["intentObject"] = "Claim"
        problems = self.checker.check_static(data)
        self.assertTrue(any(p.startswith("S6") and "intent" in p for p in problems), problems)


class DatabaseCrossCheckTest(unittest.TestCase):
    """库内双向比对（`--db`）。用导出清单替代活库，保证无库环境也能验判据。"""

    @classmethod
    def setUpClass(cls):
        cls.checker = load_checker()

    def _menus(self, lines):
        return self.checker.parse_menus(lines)

    def test_consistent_menus_pass(self):
        data = minimal_data()
        menus = self._menus(["1|/x#/a|功能 A", "0||理赔目录"])
        self.assertEqual(self.checker.check_against_menus(data, menus), [])

    def test_reports_unclassified_menu_in_db(self):
        data = minimal_data()
        menus = self._menus(["1|/x#/a|功能 A", "1|/x#/zzz|库里新加的菜单"])
        problems = self.checker.check_against_menus(data, menus)
        self.assertTrue(any(p.startswith("D1") and "/x#/zzz" in p for p in problems), problems)

    def test_reports_unclassified_directory_in_db(self):
        data = minimal_data()
        menus = self._menus(["1|/x#/a|功能 A", "0||库里新加的目录"])
        problems = self.checker.check_against_menus(data, menus)
        self.assertTrue(any(p.startswith("D2") for p in problems), problems)

    def test_reports_ghost_classification_item(self):
        """真源里有、库里没有 = 迁移回填时会静默少一条（侧栏少菜单而无人报错）。"""
        data = minimal_data()
        menus = self._menus(["0||理赔目录"])
        problems = self.checker.check_against_menus(data, menus)
        self.assertTrue(any(p.startswith("D3") and "/x#/a" in p for p in problems), problems)

    def test_cli_exit_code_and_json_contract(self):
        """CLI 契约：静态模式退出 0 且 mode=static；真源写坏时退出 1。"""
        with tempfile.TemporaryDirectory() as tmp:
            good = Path(tmp) / "good.json"
            good.write_text(json.dumps(minimal_data(), ensure_ascii=False), encoding="utf-8")
            out = subprocess.run(
                [sys.executable, str(CHECKER), "--classification", str(good), "--json"],
                capture_output=True,
                text=True,
            )
            self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
            payload = json.loads(out.stdout)
            self.assertEqual(payload["mode"], "static")
            self.assertEqual(payload["problems"], [])

            bad_data = minimal_data()
            bad_data["items"][0]["layer"] = "LX"
            bad = Path(tmp) / "bad.json"
            bad.write_text(json.dumps(bad_data, ensure_ascii=False), encoding="utf-8")
            out = subprocess.run(
                [sys.executable, str(CHECKER), "--classification", str(bad), "--json"],
                capture_output=True,
                text=True,
            )
            self.assertEqual(out.returncode, 1, "真源写坏必须让门禁变红")
            self.assertTrue(json.loads(out.stdout)["problems"])


if __name__ == "__main__":
    unittest.main()
