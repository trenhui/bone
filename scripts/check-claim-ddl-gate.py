#!/usr/bin/env python3
"""HC-009 理赔域 DDL 门禁：结构硬规则 + 索引 access pattern + 活库漂移对账。

为什么单独做理赔域，而不是全库机械扫描（2026-11-28 实测口径）：
`bone-init.sql` 全库有 10 处 AUTO_INCREMENT，其中多数是显式注明「轻量团队资产，
无需雪花业务语义」的元数据/代码表，属有意取舍；全库禁自增会制造假红。理赔域
（t_claim* / t_adj* / t_quota* / settle_* / claim_*）是资金与赔付事实域，规范第 1 条
明确禁止 AUTO_INCREMENT，故门禁只覆盖该域，与轻量资产表互不影响。

检查项（静态，读 bone-init.sql 唯一真源）：
  1. 理赔域表不得含 AUTO_INCREMENT
  2. 时间列不得用 TIMESTAMP（统一 DATETIME(3)，避免 2038 与时区分叉）
  3. created_by / updated_by 必须为 BIGINT（VARCHAR 无法对齐 iam_account.id）
  4. 索引 access pattern 断言：下列 (表, 列) 必须被某个索引覆盖（不限最左位，
     因为理赔查询一律带 tenant_id 前缀）。
     这些不是「见 _id 就加索引」，而是 2026-11-28 EXPLAIN 实证的
     type=ALL / possible_keys=None 的查询路径（t_adj_liability.coverage_id 初查也
     落此列，复核发现真源已有 (tenant_id, coverage_id)，属探针缺租户条件的假红，
     故不列入）；新增条目必须附同样证据。

可选 --live（活库对账，需 BONE_DB_PASSWORD）：
  5. 活库 collation 一致性（真源库级口径 vs 活库各表）
  6. 真源声明的索引在活库是否存在（迁移漏执行检测）。
  7. 真源外理赔物理表——补现有 check-orphan-tables.py 的盲区：那条只抓
     「已软删实体残留表」，抓不到「实体 deleted=0 但表从不在真源」的 E2E 残留。

用法：
  python3 scripts/check-claim-ddl-gate.py              # 报告（不阻断）
  python3 scripts/check-claim-ddl-gate.py --check      # 违规即失败
  python3 scripts/check-claim-ddl-gate.py --check --live  # 加活库对账
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DDL = REPO / "bone-init.sql"

# 理赔域前缀；与审计范围 outputs/tpa-claim-crawl/claim_tables_ddl_20261128.json 对齐
CLAIM_PREFIXES = ("t_claim", "t_adj", "t_quota", "settle_", "claim_")

# (表, 列, 理由)；理由须写清 access pattern，避免后人无证据地删断言
# 存量豁免台账：只可收缩，不可新增。每项必须写明证据与退出条件。
# 与 HC-008 的 baseline.json 同口径——「已知欠账」不等于「合规」，但能避免门禁假红
# 掩盖真正的新违规。新增豁免等同于放宽门禁，须架构师审批。
BASELINE_EXCLUSIONS = {
    (
        "t_claim_coverage_override: 含 AUTO_INCREMENT（规范禁自增，应用 Snowflake）"
    ): (
        "CoverageOverrideApplicationService 以 of(null, ...) 建行，依赖自增回填 id；"
        "退出条件：应用改为显式 Snowflake ID + 双写过渡后移除本豁免并写新迁移"
    ),
}

REQUIRED_INDEXES = (
    ("settle_funding_event", "claim_id", "资金工作台按案件查资金流水"),
    ("claim_decision_trace", "claim_id", "案件 360 决策链回放"),
    ("t_quota_transaction", "claim_id", "额度流水与理赔案件对账"),
    ("t_claim_sign_track", "claim_id", "签收轨迹按案件检索"),
    ("t_claim_sign_batch_item", "created_case_id", "从案件反查签收明细"),
    ("t_claim_case", "plan_id", "按计划统计案件"),
    ("t_claim_report", "plan_id", "计划版本回溯"),
    ("t_adj_liability", "coverage_id", "险种→责任树展开"),
)

CREATE_TABLE = re.compile(
    r"CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+`?(\w+)`?\s*\((.*?)\n\)\s*ENGINE",
    re.S | re.I,
)
# 必须锚定行首：否则 `idempotency_key VARCHAR(64)` 中的 "key ... (64)" 会被
# 误当成索引定义，制造 t_claim_case.64 这类假红（2026-11-28 实测踩过）。
INDEX_DEF = re.compile(
    r"(?m)^\s*(?:PRIMARY\s+KEY|UNIQUE\s+KEY|KEY)\s+`?\w*`?\s*\(([^)]*)\)", re.I
)


def is_claim_table(name: str) -> bool:
    return name.lower().startswith(CLAIM_PREFIXES)


def parse_source() -> tuple[dict[str, str], list[str]]:
    sql = DDL.read_text(encoding="utf-8", errors="ignore")
    tables: dict[str, str] = {}
    violations: list[str] = []
    for name, body in CREATE_TABLE.findall(sql):
        if not is_claim_table(name):
            continue
        tables[name] = body

        if re.search(r"\bAUTO_INCREMENT\b", body, re.I):
            violations.append(f"{name}: 含 AUTO_INCREMENT（规范禁自增，应用 Snowflake）")

        for col, typ in re.findall(r"(?m)^\s*`?(\w+)`?\s+(TIMESTAMP)\b", body, re.I):
            violations.append(f"{name}.{col}: 使用 {typ}（统一 DATETIME(3)）")

        for actor in ("created_by", "updated_by"):
            m = re.search(r"(?m)^\s*`?" + actor + r"`?\s+(\w+)", body, re.I)
            if m and m.group(1).upper() != "BIGINT":
                violations.append(
                    f"{name}.{actor}: {m.group(1)} ≠ BIGINT（无法对齐 iam_account.id）"
                )
    return tables, violations


def indexed_columns(body: str) -> set[str]:
    """索引覆盖的列集合（不限最左位置）。

    理赔查询一律带 tenant_id（多租户强制过滤），故 (tenant_id, coverage_id)
    对「按险种展开责任树」是有效索引；若只认最左前缀会把 t_adj_liability
    误判为缺索引——那张表 2026-11-28 单列 EXPLAIN 的 type=ALL 是缺 tenant_id
    造成的探针假红，不是真实慢查询。真正的判据是「该列完全不在任何索引里」。
    """
    out: set[str] = set()
    for cols in INDEX_DEF.findall(body):
        for item in cols.split(","):
            m = re.match(r"\s*`?(\w+)`?", item)
            if m:
                out.add(m.group(1).lower())
    return out


def check_indexes(tables: dict[str, str]) -> list[str]:
    violations: list[str] = []
    for table, column, why in REQUIRED_INDEXES:
        body = tables.get(table)
        if body is None:
            # 由增量迁移创建且已登记 manifest 的表，真源收录滞后属已知欠账，
            # 报告但不阻断；本清单 8 张当前均已在真源中。
            violations.append(f"{table}.{column}: 真源无此表（无法断言索引）[{why}]")
            continue
        if column.lower() not in indexed_columns(body):
            violations.append(f"{table}.{column}: 缺索引（EXPLAIN type=ALL）[{why}]")
    return violations


def live_collation_violations() -> list[str]:
    import pymysql  # 延迟导入：静态检查不依赖该包

    conn = pymysql.connect(
        host=os.environ.get("MYSQL_HOST", "localhost"),
        port=int(os.environ.get("MYSQL_PORT", "3306")),
        user=os.environ.get("MYSQL_USERNAME", "root"),
        password=os.environ["BONE_DB_PASSWORD"],
        database=os.environ.get("MYSQL_DATABASE", "bone"),
        charset="utf8mb4",
    )
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA "
            "WHERE SCHEMA_NAME=DATABASE()"
        )
        row = cur.fetchone()
        db_collation = row[0] if row else "?"
        cur.execute(
            "SELECT table_name,table_collation FROM information_schema.tables "
            "WHERE table_schema=DATABASE() AND (table_name LIKE 't_claim%' OR table_name LIKE 't_adj%' "
            "OR table_name LIKE 't_quota%' OR table_name LIKE 'settle_%' OR table_name LIKE 'claim_%') "
            "ORDER BY table_name"
        )
        rows = cur.fetchall()
        dist: dict[str, int] = {}
        for _, collation in rows:
            dist[collation] = dist.get(collation, 0) + 1
        out: list[str] = []
        # 主流口径 = 出现次数最多的 collation；偏离者逐表列出
        majority = max(dist, key=dist.get) if dist else db_collation
        for table, collation in rows:
            if collation != majority:
                out.append(
                    f"{table}: 活库 collation={collation}，主流={majority}，库级真源={db_collation}"
                )
        if db_collation != majority:
            out.append(
                f"[库级] bone-init.sql 真源 {db_collation} ≠ 活库主流 {majority}（新环境重建将产生分歧）"
            )
        return out
    finally:
        conn.close()


def live_index_violations(tables: dict[str, str]) -> list[str]:
    import pymysql

    conn = pymysql.connect(
        host=os.environ.get("MYSQL_HOST", "localhost"),
        port=int(os.environ.get("MYSQL_PORT", "3306")),
        user=os.environ.get("MYSQL_USERNAME", "root"),
        password=os.environ["BONE_DB_PASSWORD"],
        database=os.environ.get("MYSQL_DATABASE", "bone"),
        charset="utf8mb4",
    )
    try:
        cur = conn.cursor()
        out: list[str] = []
        for name, body in tables.items():
            expected = indexed_columns(body)
            if not expected:
                continue
            # 与 indexed_columns 同口径：真源复合索引的每一列都算「有索引」，
            # 不能只取 seq_in_index=1，否则 (tenant_id, created_case_id) 会被
            # 误判成 created_case_id 缺失（2026-11-28 实测假红）。
            cur.execute(
                "SELECT column_name FROM information_schema.statistics "
                "WHERE table_schema=DATABASE() AND table_name=%s",
                (name,),
            )
            actual = {r[0].lower() for r in cur.fetchall()}
            for col in sorted(expected - actual):
                out.append(f"{name}.{col}: 真源有索引、活库缺失（迁移漏执行）")
        return out
    finally:
        conn.close()


def live_untracked_claim_tables() -> list[str]:
    """活库理赔域物理表 ∩ 不在 bone-init.sql 真源 ⇒ 不可在干净环境复现。

    这条正是现有 check-orphan-tables.py 的盲区：那条门禁判据是
    「物理表 ∩ 已软删实体」，而这些表对应的 meta_entity.deleted=0（从未软删），
    因此天然漏检；这里改以「DDL 唯一真源」为判据，两者互补。
    """
    import pymysql

    conn = pymysql.connect(
        host=os.environ.get("MYSQL_HOST", "localhost"),
        port=int(os.environ.get("MYSQL_PORT", "3306")),
        user=os.environ.get("MYSQL_USERNAME", "root"),
        password=os.environ["BONE_DB_PASSWORD"],
        database=os.environ.get("MYSQL_DATABASE", "bone"),
        charset="utf8mb4",
    )
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() "
            "AND (table_name LIKE 't_claim%' OR table_name LIKE 't_adj%' "
            "OR table_name LIKE 't_quota%' OR table_name LIKE 'settle_%' "
            "OR table_name LIKE 'claim_%') ORDER BY table_name"
        )
        live_names = {r[0] for r in cur.fetchall()}
        sql = DDL.read_text(encoding="utf-8", errors="ignore")
        source_names = {
            m[0] for m in CREATE_TABLE.findall(sql)
        }
        out: list[str] = []
        for name in sorted(live_names - source_names):
            cur.execute(
                "SELECT description,deleted FROM meta_entity WHERE table_name=%s LIMIT 1", (name,)
            )
            meta = cur.fetchone()
            detail = (
                f"meta_entity.description={meta[0]!r},deleted={meta[1]}"
                if meta
                else "无 meta_entity 绑定"
            )
            out.append(f"{name}: 不在 DDL 真源（{detail}）")
        return out
    finally:
        conn.close()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="发现违规即返回非 0")
    ap.add_argument("--live", action="store_true", help="追加活库 collation / 索引对账")
    args = ap.parse_args()

    if not DDL.exists():
        print(f"未找到 DDL 真源：{DDL}", file=sys.stderr)
        return 1

    tables, raw_violations = parse_source()
    raw_violations.extend(check_indexes(tables))
    violations = [v for v in raw_violations if v not in BASELINE_EXCLUSIONS]

    live_note = ""
    if args.live:
        try:
            violations.extend(live_collation_violations())
            violations.extend(live_index_violations(tables))
            violations.extend(live_untracked_claim_tables())
            live_note = " + 活库对账"
        except KeyError:
            print("--live 需要 BONE_DB_PASSWORD 环境变量", file=sys.stderr)
            return 2
        except Exception as exc:  # 连接失败不静默吞掉
            print(f"活库对账失败：{exc}", file=sys.stderr)
            return 2

    print(f"HC-009 理赔域 DDL 门禁（真源 {len(tables)} 张表{live_note}）")
    if not violations:
        print("OK: 无违规")
        return 0

    print(f"  发现 {len(violations)} 项：")
    for item in violations:
        print("    " + item)

    if not args.check:
        print("  报告模式（未加 --check）：不阻断。")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
