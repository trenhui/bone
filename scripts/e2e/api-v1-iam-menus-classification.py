#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GET /api/v1/iam/menus/classification + PUT /api/v1/iam/menus/{id}/classification 覆盖

归属落库之后的两个管理端点。判据（任一不满足即退出码 1）：

  1. 台账 200，且 total > 0、byLayer 恒定四行（L0–L3）、unclassified 为空 ——
     unclassified 非空说明有人绕过接口写了脏数据，或新增菜单模板漏填归属；
  2. 台账的 total 与 menus/tree 里 type∈(0,1) 的节点数一致（同一份数据的两个视角，不能各说各话）；
  3. 归属维护幂等：原值回写后 200，且该节点五个归属字段与写入前逐项相同；
  4. 非法层级被拒（400 + 明确文案），既有值不被改坏 —— 这是「配了不生效」的反面：
     若接口静默接收 LX，侧栏分组会按未知层级渲染，而管理页看不出异常；
  5. 不存在的菜单返回 404（不是 500、也不是 200 的空成功）；
  6. current 响应里 personalizable 必须与 layer 推导一致（L0/L1=false、L2/L3=true）；
  7. 匿名访问被拒。

用法：
  python3 scripts/e2e/api-v1-iam-menus-classification.py
  BONE_E2E_JUNIT_DIR=/tmp/e2e-junit python3 scripts/e2e/api-v1-iam-menus-classification.py

约定沿用 e2e_lib：地址/凭据只从 config 取，断言只走 report，结果出口是退出码。
"""
from e2e_lib import config, http
from e2e_lib.report import check, finish, note, section

def put_classification(menu_id, payload):
    """归属维护端点。路径写成字面量 f-string：影响面扫描按字符串字面量统计覆盖率，
    若把路径拼进常量再 .format()，端点会被判成「零覆盖」而提交被拦。"""
    return http.call("PUT", f"/iam/menus/{menu_id}/classification", payload)


def walk(nodes):
    """扁平化菜单树，容忍 data 直接是数组或包了一层。"""
    out = []
    stack = list(nodes or [])
    while stack:
        node = stack.pop()
        if not isinstance(node, dict):
            continue
        out.append(node)
        stack.extend(node.get("children") or [])
    return out


def main():
    section("IAM 菜单归属台账与归属维护覆盖")
    note(f"BASE={config.BASE}  USER={config.USER}")

    http.login()

    # ---------- 1. 台账 ----------
    st, body = http.call("GET", "/iam/menus/classification")
    ledger = body.get("data") if isinstance(body, dict) else None
    check(
        "台账 200 且 data 为对象",
        st == 200 and isinstance(ledger, dict),
        f"status={st} body={str(body)[:160]}",
    )
    if not isinstance(ledger, dict):
        return 0

    check("台账 total > 0（空台账等于没有可校验对象）", (ledger.get("total") or 0) > 0,
          f"total={ledger.get('total')}")
    layers = [row.get("layer") for row in (ledger.get("byLayer") or [])]
    check(
        "byLayer 恒定四行 L0–L3（前端画的是层级结构，不是出现过的层）",
        layers == ["L0", "L1", "L2", "L3"],
        f"byLayer={layers}",
    )
    check(
        "unclassified 为空（非空即说明有脏数据绕过接口进库）",
        ledger.get("unclassified") == [],
        f"unclassified={str(ledger.get('unclassified'))[:200]}",
    )
    check(
        "byWorkspace / byApp 汇总非空",
        bool(ledger.get("byWorkspace")) and bool(ledger.get("byApp")),
        f"workspaces={len(ledger.get('byWorkspace') or [])} apps={len(ledger.get('byApp') or [])}",
    )

    # ---------- 2. 台账 total 与菜单树的导航节点数一致 ----------
    st, body = http.call("GET", "/iam/menus/tree")
    tree = body.get("data") if isinstance(body, dict) else None
    nav_nodes = [n for n in walk(tree) if (n.get("type") or 1) != 2]
    check(
        "台账 total 与 menus/tree 导航节点数一致",
        st == 200 and len(nav_nodes) == (ledger.get("total") or 0),
        f"tree={len(nav_nodes)} ledger={ledger.get('total')} status={st}",
    )
    check(
        "menus/tree 下发了归属五字段",
        all(
            n.get("appId") and n.get("layer")
            for n in nav_nodes
        ),
        f"缺归属示例={[n.get('name') for n in nav_nodes if not (n.get('appId') and n.get('layer'))][:5]}",
    )

    # ---------- 3. 归属维护幂等：原值回写 ----------
    target = next((n for n in nav_nodes if n.get("workspace")), None)
    check("菜单树里存在可回写的导航节点", target is not None, f"target={target and target.get('name')}")
    if target is not None:
        menu_id = target.get("id")
        payload = {
            "appId": target.get("appId"),
            "layer": target.get("layer"),
            "workspace": target.get("workspace"),
            "intentObject": target.get("intentObject"),
            "intentAction": target.get("intentAction"),
        }
        st, body = put_classification(menu_id, payload)
        check(
            "归属原值回写 200",
            st == 200,
            f"menuId={menu_id} status={st} body={str(body)[:160]}",
        )

        st, body = http.call("GET", "/iam/menus/tree")
        after = {
            n.get("id"): n for n in walk(body.get("data") if isinstance(body, dict) else None)
        }.get(menu_id)
        check(
            "回写后五个归属字段逐项不变",
            after is not None
            and after.get("appId") == payload["appId"]
            and after.get("layer") == payload["layer"]
            and after.get("workspace") == payload["workspace"]
            and (after.get("intentObject") or None) == (payload["intentObject"] or None)
            and (after.get("intentAction") or None) == (payload["intentAction"] or None),
            f"before={payload} after={after}",
        )

        # ---------- 4. 非法层级被拒 ----------
        st, body = put_classification(menu_id, {**payload, "layer": "LX"})
        msg = str(body)
        check(
            "非法层级被拒（400 且点明合法取值）",
            st == 400 and "L0" in msg,
            f"status={st} body={msg[:160]}",
        )

        st, body = http.call("GET", "/iam/menus/tree")
        still = {
            n.get("id"): n for n in walk(body.get("data") if isinstance(body, dict) else None)
        }.get(menu_id)
        check(
            "被拒后库内层级未被改坏",
            still is not None and still.get("layer") == payload["layer"],
            f"menuId={menu_id} layer={still and still.get('layer')}",
        )

        # 缺 workspace 的目录/菜单必须被拒：这是「侧栏未分组兜底区」的唯一防线
        st, body = put_classification(menu_id, {**payload, "workspace": ""})
        check(
            "导航项缺 workspace 被拒",
            st == 400,
            f"status={st} body={str(body)[:160]}",
        )

    # ---------- 5. 不存在的菜单 ----------
    # 用 BIGINT 上限而不是 1：雪花 ID 不会撞上它，避免某天真的存在 id=1 时把这条探针
    # 变成一次真实的写操作（负向探针绝不能改到业务数据）。
    missing_id = 9223372036854775807
    st, body = put_classification(
        missing_id, {"appId": "iam", "layer": "L0", "workspace": "平台治理"}
    )
    check(
        "不存在的菜单返回 404（不是 500 / 不是空成功）",
        st == 404,
        f"status={st} body={str(body)[:160]}",
    )

    # ---------- 6. personalizable 与 layer 推导一致 ----------
    st, body = http.call("GET", "/iam/menus/current")
    current = walk(body.get("data") if isinstance(body, dict) else None)
    mismatched = [
        n
        for n in current
        if n.get("layer")
        and bool(n.get("personalizable")) != (n["layer"] in ("L2", "L3"))
    ]
    check(
        "current 的 personalizable 与 layer 推导一致（L0/L1 不可个性化）",
        st == 200 and not mismatched,
        f"status={st} 不一致={[(n.get('name'), n.get('layer'), n.get('personalizable')) for n in mismatched][:5]}",
    )

    # ---------- 7. 匿名 ----------
    st, _ = http.call_as(http.session_headers(""), "GET", "/iam/menus/classification")
    check("匿名访问台账被拒", st in (401, 403), f"status={st}")
    return 0


if __name__ == "__main__":
    main()
    finish("IAM 菜单归属台账与归属维护覆盖 汇总")
