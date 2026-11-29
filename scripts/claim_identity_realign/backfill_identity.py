#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TPA 存量回填：把假名化 hash 换成真实证件号（存储真实、展示由后端加星）。

数据源：outputs/tpa-claim-crawl/signRecord_members.json（TPA 只读抓取产物，非合成数据）。
旧口径：sha256("pk_tpa:" + cert_no)；新口径：cert_no 明文（列宽 CHAR(64) 足够）。
回填范围：t_claim_case / t_claim_report / t_quota_account / t_quota_change_log 的
insured_id_hash、t_claim_stakeholder 的 person_id_hash（并补空 name_masked）、
t_claim_policy 的 insured_snapshot JSON 数组内元素。

安全约束：
  · 默认 dry-run，只打印命中行；--apply 才写。
  · 只更新值精确等于旧 hash 的行，幂等可重跑；不执行任何 DDL。
  · 生产库执行须走数据变更审批 + 低峰窗口 + 备份；脚本本身不主动连生产库。
  · 无法由 TPA 产物反推的存量 hash（如 seed 的 INS-HASH-*）会单独统计，不猜测、不强改。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime
from pathlib import Path

try:
    import pymysql
except ImportError:
    sys.exit("需要 pymysql：pip3 install pymysql")

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE = ROOT / "outputs" / "tpa-claim-crawl" / "signRecord_members.json"
DEFAULT_ENV = ROOT / ".env"

TABLES = (
    "t_claim_case",
    "t_claim_report",
    "t_quota_account",
    "t_quota_change_log",
)


def load_env(path: Path) -> dict:
    out = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            out[key.strip()] = value.strip()
    return out


def load_pairs(path: Path) -> dict[str, str]:
    """从抓取产物取「旧 hash → (证件号, 姓名)」映射；同一证件号只保留一次。"""
    raw = json.loads(path.read_text(encoding="utf-8"))
    batches = raw.values() if isinstance(raw, dict) else raw
    pairs: dict[str, tuple[str, str]] = {}
    for batch in batches:
        for item in (batch or {}).get("members", []) or []:
            cert = str(item.get("outInsureIdentityNo") or "").strip()[:64]
            name = str(item.get("outInsureName") or "").strip()[:128]
            if len(cert) < 15:
                continue
            old = hashlib.sha256(("pk_tpa:" + cert).encode()).hexdigest()
            pairs.setdefault(old, (cert, name))
    return pairs


def load_stakeholder_pairs(cur) -> dict[str, tuple[str, str]]:
    """第二证据源：从 INSURED 干系人行取「赔案旧 hash → 真实证件号」。

    仅用于 TPA 产物无法反推的历史案（如 4 月导入的 64-hex hash）。可信度实证：
    活库 28 条已是证件号格式的赔案，insured_id_hash 与其 INSURED 干系人
    person_id_hash 全等（28/28），且无一案有多条 INSURED 行。故该映射不是猜测。
    """
    cur.execute(
        "SELECT c.insured_id_hash, s.person_id_hash, s.name_masked "
        "FROM t_claim_case c JOIN t_claim_stakeholder s "
        "  ON s.claim_id = c.id AND s.role = 'INSURED' AND s.deleted = 0 "
        "WHERE c.tenant_id = 0 AND c.insured_id_hash IS NOT NULL "
        "  AND c.insured_id_hash <> '' "
        "  AND c.insured_id_hash NOT REGEXP '^[0-9]{17}[0-9Xx]$' "
        "  AND s.person_id_hash REGEXP '^[0-9]{17}[0-9Xx]$'"
    )
    pairs: dict[str, tuple[str, str]] = {}
    for old, cert, name in cur.fetchall():
        cert = str(cert or "").strip()[:64]
        if len(cert) >= 15:
            pairs.setdefault(str(old), (cert, str(name or "").strip()[:128]))
    return pairs


def connect(env: dict):
    return pymysql.connect(
        host=env["BONE_DB_HOST"],
        port=int(env["BONE_DB_PORT"]),
        user=env["BONE_DB_USERNAME"],
        password=env["BONE_DB_PASSWORD"],
        database=env["BONE_DB_NAME"],
        charset="utf8mb4",
        autocommit=False,
    )


def count_rows(cur, table: str, old: str) -> int:
    cur.execute(f"SELECT COUNT(*) FROM {table} WHERE insured_id_hash = %s", (old,))
    return int(cur.fetchone()[0])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--apply", action="store_true", help="真正写库；缺省仅 dry-run")
    ap.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help="TPA 抓取产物 JSON")
    ap.add_argument("--env", type=Path, default=DEFAULT_ENV, help="数据库连接 .env")
    ap.add_argument(
        "--from-stakeholder",
        action="store_true",
        help="补充第二证据源：INSURED 干系人已存真实证件号的历史案（TPA 反推不到时启用）",
    )
    args = ap.parse_args()

    if not args.source.exists():
        sys.exit(f"抓取产物不存在：{args.source}")
    pairs = load_pairs(args.source)
    print(f"源产物={args.source} 可回填身份={len(pairs)}")

    conn = connect(load_env(args.env))
    updated: dict[str, int] = {name: 0 for name in TABLES}
    updated["t_claim_stakeholder"] = 0
    updated["t_claim_policy"] = 0
    try:
        with conn.cursor() as cur:
            if args.from_stakeholder:
                extra = load_stakeholder_pairs(cur)
                added = sum(1 for old in extra if old not in pairs)
                pairs.update(extra)
                print(f"INSURED 干系人补充={len(extra)}（新增 {added}；与 TPA 口径冲突时以此为准）")
            for old, (cert, name) in pairs.items():
                hits = {table: count_rows(cur, table, old) for table in TABLES}
                cur.execute(
                    "SELECT COUNT(*) FROM t_claim_stakeholder WHERE person_id_hash = %s", (old,)
                )
                hits["t_claim_stakeholder"] = int(cur.fetchone()[0])
                cur.execute(
                    "SELECT id, insured_snapshot FROM t_claim_policy WHERE insured_snapshot LIKE %s",
                    (f"%{old}%",),
                )
                policies = cur.fetchall()
                hits["t_claim_policy"] = len(policies)
                if not any(hits.values()):
                    continue
                print(f"{old[:12]}… -> {cert[:6]}****{cert[-4:]} 命中={hits}")

                if not args.apply:
                    continue

                for table in TABLES:
                    if hits[table]:
                        cur.execute(
                            f"UPDATE {table} SET insured_id_hash = %s WHERE insured_id_hash = %s",
                            (cert, old),
                        )
                        updated[table] += cur.rowcount
                if hits["t_claim_stakeholder"]:
                    cur.execute(
                        "UPDATE t_claim_stakeholder "
                        "SET person_id_hash = %s, "
                        "name_masked = CASE WHEN name_masked IS NULL OR name_masked = '' "
                        "THEN %s ELSE name_masked END "
                        "WHERE person_id_hash = %s",
                        (cert, name, old),
                    )
                    updated["t_claim_stakeholder"] += cur.rowcount
                for policy_id, snapshot in policies:
                    values = json.loads(snapshot) if snapshot else []
                    changed = [cert if v == old else v for v in values]
                    if changed != values:
                        cur.execute(
                            "UPDATE t_claim_policy SET insured_snapshot = %s WHERE id = %s",
                            (json.dumps(changed, ensure_ascii=False), policy_id),
                        )
                        updated["t_claim_policy"] += cur.rowcount

            # 无法反推的存量：只统计、不动数据，避免把 seed/其它渠道 hash 猜成证件号。
            cur.execute(
                "SELECT COUNT(*) FROM t_claim_case "
                "WHERE insured_id_hash NOT REGEXP '^[0-9]{17}[0-9X]$'"
            )
            unresolved = int(cur.fetchone()[0])

        if args.apply:
            conn.commit()
        else:
            conn.rollback()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    print(f"模式={'APPLY' if args.apply else 'DRY-RUN'} 回填={updated}")
    print(f"仍非证件号格式的赔案数={unresolved}（不猜测、不强改）")
    print(f"完成时间={datetime.now().isoformat(timespec='seconds')}")


if __name__ == "__main__":
    main()
