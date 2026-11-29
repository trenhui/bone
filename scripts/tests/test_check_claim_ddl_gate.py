#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""check-claim-ddl-gate.py（HC-009 理赔域 DDL 门禁）的 R3 配套单测。

覆盖静态判据的三个纯函数 + 真源正向钉子：
  * is_claim_table：前缀边界（t_claim* 命中，元数据/轻量表不命中，避免全库假红）
  * indexed_columns：索引列解析（逗号分隔 / 反引号 / 多列），证明"列在任何索引里"的判据
  * check_indexes：缺表 / 缺索引判红，齐备不红（负向探针证明门禁能变红，不是恒绿）
  * parse_source：真源 bone-init.sql 当前不产生静态违规（正向钉子）

活库对账（--live）需真实 MySQL，属 E2E 范畴，本单测不覆盖。
"""
import importlib.util
import os
import unittest

SCRIPT = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "check-claim-ddl-gate.py",
)
_spec = importlib.util.spec_from_file_location("check_claim_ddl_gate", SCRIPT)
mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mod)


class ClaimDdlGateTest(unittest.TestCase):
    def test_claim_table_prefix_boundary(self):
        for name in ("t_claim_case", "t_adj_liability", "t_quota_account", "settle_order", "claim_idempotency_record"):
            self.assertTrue(mod.is_claim_table(name), name)
        for name in ("mdm_entity", "iam_account", "t_file_meta", "bpm_process"):
            self.assertFalse(mod.is_claim_table(name), name)

    def test_indexed_columns_parses_multi_column_keys(self):
        body = """
        KEY `idx_tenant_coverage` (`tenant_id`,`coverage_id`),
        KEY idx_single (claim_no),
        """
        cols = mod.indexed_columns(body)
        self.assertIn("tenant_id", cols)
        self.assertIn("coverage_id", cols)
        self.assertIn("claim_no", cols)

    def test_check_indexes_red_on_missing_table_and_missing_column(self):
        # 取清单首条作为探针对象，构造两种违规态，证明判据能变红（防恒绿）。
        table, column, _why = mod.REQUIRED_INDEXES[0]
        self.assertTrue(mod.check_indexes({}), "空真源应判红（缺表）")
        missing_col = mod.check_indexes(
            {table: "CREATE TABLE `x` (\n  KEY idx_other (`other_col`)\n)\n"}
        )
        self.assertTrue(
            any(v.startswith(f"{table}.{column}:") for v in missing_col), missing_col
        )
        # 反例：把该列放进索引后不再报该条（列在任意索引位即算覆盖）。
        # 只断言目标表那条消失——其他 REQUIRED_INDEXES 条目因夹具缺表仍会判红。
        ok = mod.check_indexes({table: f"CREATE TABLE `x` (\n  KEY idx (`tenant_id`,`{column}`)\n)\n"})
        self.assertFalse(
            any(v.startswith(f"{table}.{column}:") for v in ok),
            [v for v in ok if v.startswith(f"{table}.{column}:")],
        )

    def test_real_source_has_no_static_violations(self):
        # 正向钉子：真源随批量改动演进，静态违规必须为 0（与 main --check 同判据）。
        # 已登记的存量豁免（只可收缩）不阻断，与脚本主流程口径一致。
        _tables, raw = mod.parse_source()
        violations = [v for v in raw if not any(key in v for key in mod.BASELINE_EXCLUSIONS)]
        self.assertEqual(violations, [], "bone-init.sql 理赔域存在静态 DDL 违规")


if __name__ == "__main__":
    unittest.main()
