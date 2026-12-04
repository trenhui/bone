"""表征测试：锁定 check-migration-init-coverage.py（G39）的判据。

这个门禁守的是本仓最容易「静默不等价」的一处：`bone-init.sql`（新环境唯一入口）与
`scripts/migration/*.sql`（存量环境增量）必须指向同一结构。落一条迁移建表却没并进全量，
新环境就缺表，而缺表通常不报错——0072 头部的实证是「代码已上线、DDL 没跟上」，
`ClaimCaseTrackRecorder` 打 ERROR 后吞异常，审计流水全丢、页面照常 200。

所以每个用例都是「构造该缺陷 ⇒ 必须退 1」，另外两条是反向保护：
  · 基线允许存在（存量缺口需要单独评审），但**只可收缩**——已不需要的豁免必须删掉；
  · init 为空必须判红（空集合恒过是门禁最常见的假绿）。

运行：``python3 scripts/tests/test_check_migration_init_coverage.py -v``
"""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

_SCRIPTS = Path(__file__).resolve().parent.parent
_SPEC = importlib.util.spec_from_file_location(
    "check_migration_init_coverage", _SCRIPTS / "check-migration-init-coverage.py")
gate = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(gate)


class InitCoverageGateTest(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="init-cov-"))
        self.mig = self.root / "migration"
        self.mig.mkdir()
        self.init = self.root / "bone-init.sql"
        self.manifest = self.mig / "migration-manifest.json"
        self.baseline = self.mig / "init-coverage-baseline.json"

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def write_init(self, *tables: str) -> None:
        self.init.write_text("".join(f"CREATE TABLE {t} (\n  id BIGINT\n);\n" for t in tables), encoding="utf-8")

    def write_migration(self, name: str, *tables: str) -> None:
        (self.mig / name).write_text(
            "".join(f"CREATE TABLE IF NOT EXISTS `{t}` (\n  id BIGINT\n);\n" for t in tables), encoding="utf-8")

    def write_manifest(self, files) -> None:
        entries = [{"order": i + 1, "file": f, "kind": "ddl", "summary": "建表用于覆盖率测试"} for i, f in enumerate(files)]
        self.manifest.write_text(json.dumps({"entries": entries}, ensure_ascii=False), encoding="utf-8")

    def write_baseline(self, rows) -> None:
        self.baseline.write_text(json.dumps({"tables": rows}, ensure_ascii=False), encoding="utf-8")

    def write_baseline_doc(self, doc) -> None:
        self.baseline.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")

    def run_gate(self) -> int:
        # --no-live：本文件只验静态判据，不依赖本机是否有库（有库时活库判据会引入噪音）。
        argv = ["check-migration-init-coverage.py", "--init", str(self.init),
                "--migration-dir", str(self.mig), "--manifest", str(self.manifest),
                "--baseline", str(self.baseline), "--no-live"]
        buf = io.StringIO()
        old = sys.argv
        try:
            sys.argv = argv
            with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
                return gate.main()
        finally:
            sys.argv = old

    # ---- 用例 ----
    def test_全覆盖应通过(self):
        self.write_init("t_a", "t_b")
        self.write_migration("0001_x.sql", "t_a", "t_b")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline([])
        self.assertEqual(self.run_gate(), 0)

    def test_ADD_COLUMN_IF_NOT_EXISTS不得把IF当成列名(self):
        """0176/0177/0179/0180 同款：幂等加列不能被解析成 `表.if` 假缺口。

        2026-12-04：旧 ADD_COL_RX 会把 `ADD COLUMN IF NOT EXISTS \`c\`` 解析成列 `if`，
        产生 `t_a.if` 假缺口。修法：正则显式吃掉 IF NOT EXISTS 前缀，取真实列名。
        """
        ddl = "ALTER TABLE t_a ADD COLUMN IF NOT EXISTS `c1` VARCHAR(16) DEFAULT NULL;"
        self.assertEqual(gate.ADD_COL_RX.findall(ddl), ["c1"])
        self.assertNotIn("if", [c.lower() for c in gate.ADD_COL_RX.findall(ddl)])

    def test_建表未并入全量应判红(self):
        """核心判据：新环境灌 init 缺表，且不会报错，只能靠门禁发现。"""
        self.write_init("t_a")
        self.write_migration("0001_x.sql", "t_a", "t_missing")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline([])
        self.assertEqual(self.run_gate(), 1)

    def test_基线登记后放行(self):
        self.write_init("t_a")
        self.write_migration("0001_x.sql", "t_a", "t_known_gap")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline([{"table": "t_known_gap", "from": "0001_x.sql",
                              "reason": "存量缺口，并入全量属 L3 变更，待单独评审"}])
        self.assertEqual(self.run_gate(), 0)

    def test_基线只可收缩(self):
        """表已并入 init 后必须从基线删除，否则基线变成永久白名单。"""
        self.write_init("t_a", "t_known_gap")
        self.write_migration("0001_x.sql", "t_a", "t_known_gap")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline([{"table": "t_known_gap", "from": "0001_x.sql",
                              "reason": "存量缺口，并入全量属 L3 变更，待单独评审"}])
        self.assertEqual(self.run_gate(), 1)

    def test_备份表不算结构(self):
        """脚本里的 bak_/tmp_ 是执行前的临时拷贝，不该要求并进全量。"""
        self.write_init("t_a")
        self.write_migration("0001_x.sql", "t_a", "bak_t_a_0001", "tmp_t_a_0001")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline([])
        self.assertEqual(self.run_gate(), 0)

    def test_init为空必须判红(self):
        self.init.write_text("-- 空\n", encoding="utf-8")
        self.write_migration("0001_x.sql", "t_a")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline([])
        self.assertEqual(self.run_gate(), 1, "空集合恒过是门禁最常见的假绿，必须判红")

    # ---- 终态解析：建了又被删的表不是欠账 ----
    def test_建后又删的表不算缺口(self):
        """t_claim_case_item 的实证：0047 建、0058 DROP（早期原型，现行名为 t_claim_item）。
        只看 CREATE 的判据会把它报成缺口，而它终态不存在才是正确的。误报比漏报更伤门禁信誉。"""
        self.write_init("t_a")
        (self.mig / "0001_x.sql").write_text(
            "CREATE TABLE IF NOT EXISTS `t_a` (`id` INT);\n"
            "CREATE TABLE IF NOT EXISTS `t_old` (`id` INT);\n", encoding="utf-8")
        (self.mig / "0002_y.sql").write_text(
            "DROP TABLE IF EXISTS `t_old`;\n", encoding="utf-8")
        self.write_manifest(["0001_x.sql", "0002_y.sql"])
        self.write_baseline([])
        self.assertEqual(self.run_gate(), 0, "终态已不存在的表不是缺口，判红即为误报")

    def test_删了又建的仍算存活(self):
        """同文件内先 DROP 再 CREATE（重建表）必须按文本顺序处理，否则会误判为已删。"""
        self.write_init("t_a")
        (self.mig / "0001_x.sql").write_text(
            "DROP TABLE IF EXISTS `t_rebuilt`;\n"
            "CREATE TABLE IF NOT EXISTS `t_rebuilt` (`id` INT);\n", encoding="utf-8")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline([])
        self.assertEqual(self.run_gate(), 1, "重建后的表终态仍存活，缺它必须报缺口")

    # ---- blocked：明确决定不并入的表 ----
    def test_blocked登记后放行(self):
        self.write_init("t_a")
        self.write_migration("0001_x.sql", "t_a", "t_pending_l3")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline_doc({"tables": [], "blocked": [
            {"table": "t_pending_l3", "from": "0001_x.sql",
             "reason": "L3 待架构师审批，尚未落地",
             "evidence": "任何环境均无此表；代码全库 grep 零命中"}]})
        self.assertEqual(self.run_gate(), 0)

    def test_blocked表已并入init必须判红(self):
        """「不并入」的决定与事实相反时必须暴露——否则这条会掩盖下一次真缺口。"""
        self.write_init("t_a", "t_pending_l3")
        self.write_migration("0001_x.sql", "t_a", "t_pending_l3")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline_doc({"tables": [], "blocked": [
            {"table": "t_pending_l3", "from": "0001_x.sql",
             "reason": "L3 待架构师审批，尚未落地",
             "evidence": "任何环境均无此表；代码全库 grep 零命中"}]})
        self.assertEqual(self.run_gate(), 1)

    def test_blocked缺证据必须判红(self):
        """只有理由没有证据 = 一句无法核实的断言，blocked 就会变成「不想做」的挡箭牌。"""
        self.write_init("t_a")
        self.write_migration("0001_x.sql", "t_a", "t_pending_l3")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline_doc({"tables": [], "blocked": [
            {"table": "t_pending_l3", "from": "0001_x.sql", "reason": "暂时不并入"}]})
        self.assertEqual(self.run_gate(), 1)

    def test_同一表不得同时在tables与blocked(self):
        self.write_init("t_a")
        self.write_migration("0001_x.sql", "t_a", "t_dup")
        self.write_manifest(["0001_x.sql"])
        self.write_baseline_doc({"tables": [
            {"table": "t_dup", "from": "0001_x.sql", "reason": "待并入的存量缺口，等评审"}],
            "blocked": [
            {"table": "t_dup", "from": "0001_x.sql", "reason": "L3 待架构师审批，尚未落地",
             "evidence": "任何环境均无此表；代码全库 grep 零命中"}]})
        self.assertEqual(self.run_gate(), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
