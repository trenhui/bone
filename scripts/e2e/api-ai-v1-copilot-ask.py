#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""POST /api/ai/v1/copilot/ask 覆盖

「问 AI」抽屉的真实回答端点：前端只送 goal/domain/traceId，系统提示词、
_model_ 与温度一律在服务端；调用经 LLM 网关治理链（配额 / 注入检测 / PII
出站脱敏 / 证据留痕）。本用例断言真实回答结构与可审计元信息，并用空目标、
超长目标、缺租户三项负向对照防止「断言恒真」的假绿。

注意路由前缀：本端点挂在网关 `/api/ai/**`（不是 `/api/v1/**`），
故由 `config.BASE` 去掉 `/api/v1` 得网关根，再拼 `/api/ai/v1/copilot/ask`；
脚本内不出现 host:port 与口令（README §2.1，gitleaks 友好）。

用法：
  python3 scripts/e2e/api-ai-v1-copilot-ask.py
  BONE_E2E_JUNIT_DIR=/tmp/e2e-junit python3 scripts/e2e/api-ai-v1-copilot-ask.py
"""
from e2e_lib import config, http
from e2e_lib.report import check, finish, note, section

# 网关根：config.BASE 默认 http://127.0.0.1:8888/api/v1 ⇒ 去掉尾段 /api/v1
GW_ROOT = config.BASE.rsplit("/api/v1", 1)[0]
ASK_PATH = "/api/ai/v1/copilot/ask"


def ask(session, goal, trace_id=None, tenant=None, with_tenant=True):
    """发一次 ask 请求，返回 (status, body)。"""
    hdr = session.headers()
    if with_tenant and tenant is not None:
        hdr["X-Tenant-Id"] = tenant
    elif not with_tenant:
        hdr.pop("X-Tenant-Id", None)
    return http.raw_call(
        GW_ROOT,
        "POST",
        ASK_PATH,
        {"goal": goal, "domain": "通用", "traceId": trace_id},
        hdr,
        timeout=90,
    )[:2]


def main():
    section("POST /api/ai/v1/copilot/ask 覆盖")
    note(f"GW_ROOT={GW_ROOT} PATH={ASK_PATH} USER={config.USER}")
    session = http.default()  # 登录失败直接退出（假红比漏报更糟）

    # ---- 正向：真实模型回答 + 可审计元信息 ----
    trace = f"e2e-copilot-{config.run_suffix()}"
    st, body = ask(session, "用一句话说明你能做什么", trace_id=trace, tenant=config.TENANT)
    data = body.get("data") if isinstance(body, dict) else None
    check(
        "Copilot 端点 200 且 success=true",
        st == 200 and isinstance(body, dict) and body.get("success") is True,
        f"status={st} body={str(body)[:200]}",
    )
    if isinstance(data, dict):
        check(
            "真实回答非空（不是演示占位文案）",
            isinstance(data.get("answer"), str) and len(data["answer"].strip()) > 0,
            f"answer={str(data.get('answer'))[:160]}",
        )
        check(
            "模型标识来自服务端配置",
            isinstance(data.get("model"), str) and len(data["model"]) > 0,
            f"model={data.get('model')}",
        )
        check(
            "traceId 原样回传（贯穿前端阶段与证据链）",
            data.get("traceId") == trace,
            f"expect={trace} actual={data.get('traceId')}",
        )
        check(
            "provider requestId 不伪造（可为 null，但不能是占位串）",
            data.get("requestId") is None
            or (isinstance(data.get("requestId"), str) and len(data["requestId"]) > 8),
            f"requestId={data.get('requestId')}",
        )
        check(
            "业务域回显与请求一致",
            data.get("domain") == "通用",
            f"domain={data.get('domain')}",
        )
    else:
        for name in ("真实回答", "模型标识", "traceId", "requestId", "业务域"):
            check(f"{name}（data 缺失时判红）", False, f"status={st} body={str(body)[:200]}")

    # ---- 负向对照：空目标（服务端校验，不触模型）----
    st, body = ask(session, "   ", trace_id=trace + "-empty", tenant=config.TENANT)
    check(
        "空目标被拒（不是 200）",
        st != 200,
        f"status={st} body={str(body)[:200]}",
    )

    # ---- 负向对照：超长目标（>2000 字符）----
    st, body = ask(session, "目" * 2001, trace_id=trace + "-long", tenant=config.TENANT)
    check(
        "超长目标被拒（不是 200）",
        st != 200,
        f"status={st} body={str(body)[:200]}",
    )

    # ---- 租户上下文由网关统一盖章：前端不显式带租户头也应成功 ----
    # 这条是正向契约而非负向：网关注入 X-Tenant-Id 是唯一真源，服务端据此取租户。
    st, body = ask(session, "你好", trace_id=trace + "-gw-tenant", with_tenant=False)
    check(
        "网关注入租户头（前端不传仍成功）",
        st == 200 and (body.get("data") or {}).get("traceId") == trace + "-gw-tenant",
        f"status={st} body={str(body)[:200]}",
    )
    return 0


if __name__ == "__main__":
    main()
    finish("POST /api/ai/v1/copilot/ask 覆盖 汇总")
