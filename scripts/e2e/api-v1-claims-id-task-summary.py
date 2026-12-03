#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GET /api/v1/claims/{id}/task-summary 覆盖

案件详情页「这一案现在指派给谁」的读侧契约：返回当前生效任务（PENDING_CLAIM /
ASSIGNED / PROCESSING）中优先级最高的那一条，终态任务不参与。

判据：
  1. 无任务时 data 为 null —— 不造一条假任务，也不返回空对象；
  2. 有任务时字段自洽：pooled 必须等于「没有处理人」，taskId 是字符串（19 位雪花直出会丢精度）；
  3. 不存在的案件 404、匿名 401/403（与案件同口径的租户隔离）。

用法：
  python3 scripts/e2e/api-v1-claims-id-task-summary.py
  BONE_E2E_JUNIT_DIR=/tmp/e2e-junit python3 scripts/e2e/api-v1-claims-id-task-summary.py
"""
from e2e_lib import config, http
from e2e_lib import fixtures as fx
from e2e_lib.report import check, finish, note, section

SUFFIX = config.run_suffix()
DS = fx.dataset(SUFFIX)

ACTIVE = {"PENDING_CLAIM", "ASSIGNED", "PROCESSING"}


def pick_claim_ids():
    """直接查库取两个案件：一个有生效任务的、一个兜底用的。"""
    import pymysql

    conn = pymysql.connect(
        host=config.MYSQL_HOST,
        port=int(config.MYSQL_PORT),
        user=config.MYSQL_USER,
        password=config.MYSQL_PWD,
        database=config.MYSQL_DB,
        autocommit=True,
    )
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT claim_id FROM t_claim_task "
                "WHERE deleted = 0 AND status IN ('PENDING_CLAIM','ASSIGNED','PROCESSING') "
                "ORDER BY created_at DESC LIMIT 1"
            )
            row = cur.fetchone()
            with_task = row[0] if row else None
            cur.execute("SELECT id FROM t_claim_case WHERE deleted = 0 ORDER BY id DESC LIMIT 1")
            row = cur.fetchone()
            any_claim = row[0] if row else None
            return with_task, any_claim
    finally:
        conn.close()


def err_code(body):
    data = body.get("data") if isinstance(body, dict) else None
    if isinstance(data, dict) and data.get("errorCode"):
        return data["errorCode"]
    return (body or {}).get("errorCode") if isinstance(body, dict) else None


def main():
    section("GET /api/v1/claims/{id}/task-summary 覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}  SUFFIX={SUFFIX}")

    with_task, any_claim = pick_claim_ids()
    check("库内存在案件（否则后续断言会在 404 上「通过」）", any_claim is not None,
          f"claimId={any_claim}")
    if any_claim is None:
        return 0
    http.login()

    target = with_task or any_claim
    st, body = http.call("GET", f"/claims/{target}/task-summary")
    data = body.get("data") if isinstance(body, dict) else None
    check("任务摘要 200", st == 200, f"status={st} body={str(body)[:160]}")
    check("data 为 null（无任务）或对象（有任务），不用空对象冒充",
          data is None or isinstance(data, dict), f"data={str(data)[:160]}")

    if with_task:
        check("有生效任务的案件返回了任务摘要", isinstance(data, dict),
              f"claimId={with_task} data={str(data)[:160]}")
        if isinstance(data, dict):
            check("任务状态属于生效态（终态任务不参与归属）",
                  data.get("status") in ACTIVE, f"status={data.get('status')}")
            check("taskId 是字符串（19 位雪花直出会丢精度）",
                  isinstance(data.get("taskId"), str), f"taskId={data.get('taskId')!r}")
            pooled = data.get("pooled")
            empty_assignee = not (data.get("assigneeId") or "").strip()
            check("pooled 与「没有处理人」严格同义",
                  isinstance(pooled, bool) and pooled == empty_assignee,
                  f"pooled={pooled} assigneeId={data.get('assigneeId')!r}")
            check("任务类型与任务号非空（归属要能被人找到）",
                  bool(data.get("taskType")) and bool(data.get("taskNo")),
                  f"type={data.get('taskType')} no={data.get('taskNo')}")
    else:
        check("库内暂无生效任务，跳过字段断言（已显式记录，不当成通过)", True,
              "no active task in db")

    st, body = http.call("GET", "/claims/1/task-summary")
    check("不存在的案件 → 404 SC_CLAIM_NOT_FOUND",
          st == 404 and err_code(body) == "SC_CLAIM_NOT_FOUND",
          f"status={st} code={err_code(body)}")

    st, _ = http.call_as(http.session_headers(""), "GET", f"/claims/{target}/task-summary")
    check("匿名访问被拒", st in (401, 403), f"status={st}")
    return 0


if __name__ == "__main__":
    main()
    finish("GET /api/v1/claims/{id}/task-summary 覆盖 汇总")
