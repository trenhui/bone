#!/usr/bin/env bash
# scripts/e2e/run.sh —— 统一入口（让任意 agent / CI 无需记住各脚本名即可跑 e2e）
#
# 分层设计（按「要不要起服务」分层，是整个 e2e 目录的使用骨架）：
#
#   离线层（不需要任何服务，秒级）：lint → selftest
#   环境层（确认栈可用，2 秒）：     preflight
#   业务层（需要完整栈，分钟级）：   py-core / py-sweep / py-chain / node
#
# 用法：
#   ./run.sh list                 # 列出全部分组与成员（agent 先跑这个了解有什么）
#   ./run.sh new <kind> <name>    # 生成新用例骨架（kind：py-sweep / py-chain / ui-probe）
#   ./run.sh new --help           # 看骨架说明与选择指引（等价 scaffold.py list）
#   ./run.sh lint                 # 语法门禁（py_compile + node --check，零依赖）
#   ./run.sh selftest             # 共享层离线自证（fixtures/chain_runner/ui.cjs/JUnit）
#   ./run.sh preflight [--ui|--deep|--all]   # 环境快检（端口 + 可选登录探活）
#   ./run.sh py-core              # 全链路三样板（two-scenario / app-to-data / ui-schema-samples）
#   ./run.sh py-sweep             # 扫描类（api-sweep / real-id-sweep / write-sweep / write_coverage）
#   ./run.sh py-chain             # 链路类（chains / multichannel / channel-buyer / integration-flow）
#   ./run.sh py-domain            # 域能力验收（预留列机制B / system-app / 主数据租户隔离；不进 all）
#   ./run.sh py                   # 全部 Python（core + sweep + chain，共 11 个）
#   ./run.sh node                 # ui/probe-*.mjs 核心 UI 探针
#   ./run.sh node-api             # Node API 全链（claim-full-chain-e2e.mjs，仅需网关）
#   ./run.sh all                  # lint + selftest + py（默认；CI 口径）
#   ./run.sh <脚本相对路径或裸名>  # 跑指定脚本，如 ./run.sh two-scenario-full-chain-e2e.py
#
# 环境变量：
#   BONE_E2E_SKIP_PREFLIGHT=1     # 跳过快检（明知栈已备好 / 快速重跑时用）
#   BONE_E2E_JUNIT_DIR=/dir/      # 各脚本把断言写成 <dir>/<套件名>.xml（每套件一个文件，互不覆盖）；
#                                   设了它，收尾会自动播报一张汇总卡（junit_report.py）
#   PYTHON=/path/to/python3       # 指定解释器
#
# 退出码：任一子项失败即非零（供 CI / 编排使用）。
set -uo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PY="${PYTHON:-python3}"
NODE_BIN="$(command -v node || ls /Users/renhui.trh/.workbuddy/binaries/node/versions/*/bin/node 2>/dev/null | head -1)"

# 业务层分组：只在这里声明一次，list / 执行 / 文档共用同一份真相
PY_CORE=(two-scenario-full-chain-e2e.py app-to-data-full-chain-e2e.py ui-schema-samples-e2e.py)
PY_SWEEP=(api-sweep.py real-id-sweep.py write-sweep.py write_coverage.py synap-claim-ai-config-governance-e2e.py claim-tenant-analytics-e2e.py claim-mrm-governance-e2e.py api-v1-claims-id-related-cases.py api-v1-claims-claimid-evidences-evidenceid-diff.py api-v1-claims-claimid-evidences-evidenceid-invoice-binding.py api-v1-claims-claimid-evidences-batch-delete.py api-v1-claims-claimid-evidences-batch-push.py api-v1-claims-claimid-evidences-batch-ocr.py api-v1-iam-menus-classification.py api-ai-v1-copilot-ask.py)
PY_CHAIN=(chains.py multichannel.py channel-buyer-broadcast.py integration-flow-exec-chain.py)
# Node API 全链（走网关、无需前端）；与 UI 探针分组分开，API 环境也能独立跑。
# 顺序即依赖：workbench-feedback 复用 full-chain 落地的案件数据（CLAIM_ID），必须排在其后。
NODE_API=(claim-full-chain-e2e.mjs synap-claim-workbench-feedback-e2e.mjs)
# 域能力验收：三个仍在 scripts/ 根的「唯一能力」脚本（预留列机制B / system-app 联调 / 主数据租户隔离）。
# 单独成组、**不进 all**，原因是拓扑要求不同：reserved-column 直连 :9001（不走网关），
# system-app 需要 bone-system 在跑；把它们塞进 CI 口径的 all 会让「栈只起了网关」的环境整组假红。
PY_DOMAIN=(../verify-reserved-column-e2e.py ../verify-system-app-integration.py ../verify_masterdata_tenant_isolation.py)

usage() {
  # 取文件头注释块（到第一行非注释实现为止），去掉 '#' 前缀；按行号切会随编辑错位
  sed -n '1,/^set /p' "$0" | grep '^#' | sed 's/^# \{0,1\}//'
}

# 环境快检：业务层分组默认先过它，避免「栈没起 → 11 个脚本各等 40s 超时」
preflight() {
  [ "${BONE_E2E_SKIP_PREFLIGHT:-0}" = "1" ] && {
    echo ">> 跳过 preflight（BONE_E2E_SKIP_PREFLIGHT=1）"
    return 0
  }
  "$PY" "$DIR/preflight.py" "$@"
}

run_py_group() {
  local group_name="$1"; shift
  local files=("$@")
  local failed=0
  for f in "${files[@]}"; do
    echo ">> [$group_name] $(basename "$f")"
    "$PY" "$DIR/$f" || { failed=1; echo "!! 失败: $f"; }
  done
  return "$failed"
}

# JUnit 汇总卡：只在显式设了 BONE_E2E_JUNIT_DIR 时播报。
# 汇总器**不制造失败**（退出码恒 0），失败由各用例自己的退出码表达 —— 所以它永远
# 放在最后当「收尾播报」，不改变 run.sh 的聚合退出码语义。
report_card() {
  [ -n "${BONE_E2E_JUNIT_DIR:-}" ] || return 0
  echo
  "$PY" "$DIR/junit_report.py" --dir "$BONE_E2E_JUNIT_DIR" || true
}

run_selftest() {
  "$PY" "$DIR/selftest.py" || return 1
  [ -n "$NODE_BIN" ] || { echo "node 未找到，跳过 Node 侧自证"; return 0; }
  "$NODE_BIN" "$DIR/selftest.cjs"
}

MODE="${1:-all}"

case "$MODE" in
  list)
    echo "离线层（无需服务，秒级）"
    echo "  datagen     ./run.sh datagen list | sales-claim --seed demo | fixture person --count 3"
    echo "              —— 企业级造数统一入口（勿再手写造数脚本；json/env/md 三种输出）"
    echo "  impact      ./run.sh impact [--staged|--rev R] [--strict]"
    echo "              —— Controller 端点 ↔ e2e 用例映射；--strict 零覆盖端点即判红"
    echo "  new         ./run.sh new <py-sweep|py-chain|ui-probe> <name> [--desc ...] [--register]"
    echo "              —— 新用例骨架（自带配置/fixtures/断言/清理四件套），生成即语法校验"
    echo "  lint        py_compile + node --check 全量语法门禁"
    echo "  selftest    共享层契约自证（selftest.py + selftest.cjs）"
    echo
    echo "环境层"
    echo "  preflight   端口快检（--ui 加前端 / --deep 加登录探活 / --all）"
    echo
    echo "业务层（需完整栈；默认先过 preflight）"
    echo "  py-core     ${PY_CORE[*]}"
    echo "  py-sweep    ${PY_SWEEP[*]}"
    echo "  py-chain    ${PY_CHAIN[*]}"
    echo "  py          上述三组全部"
    echo "  node        ui/probe-*.mjs 核心 UI 探针（需前端 :3000）"
    echo "  node-api    ${NODE_API[*]}（智能理赔 A1-A9 全链，仅需网关）"
    echo "  py-domain   域能力验收（预留列机制B / system-app / 主数据租户隔离；拓扑要求不同，不进 all）"
    echo
    echo "辅助（不进分组）"
    echo "  new <kind> <name> [--desc ..] [--register]  新用例骨架（见上；UI 探针自动进 node 分组）"
    echo "  junit_report.py [--dir D] [--md F] [--strict]  JUnit 目录 → 汇总卡（run.sh 收尾自动播报）"
    echo "  cleanup-residue.py --suffix <s> [--apply]   定点回收残留"
    echo "  channel_simulator.py                        渠道回调模拟器"
    echo "  n7-mutation-verify.sh                       变异验证（证明断言有牙）"
    ;;
  new)
    shift
    [ $# -gt 0 ] || { "$PY" "$DIR/scaffold.py" list; exit 0; }
    "$PY" "$DIR/scaffold.py" new "$@"
    ;;
  datagen)
    shift
    "$PY" "$DIR/datagen.py" "$@"
    ;;
  impact)
    shift
    "$PY" "$DIR/impact.py" "$@"
    ;;
  lint)     "$DIR/lint.sh" ;;
  selftest) run_selftest ;;
  preflight) shift; "$PY" "$DIR/preflight.py" "$@" ;;
  py-core)
    preflight || exit $?
    rc=0
    run_py_group py-core "${PY_CORE[@]}" || rc=1
    report_card
    exit "$rc"
    ;;
  py-sweep)
    preflight || exit $?
    rc=0
    run_py_group py-sweep "${PY_SWEEP[@]}" || rc=1
    report_card
    exit "$rc"
    ;;
  py-chain)
    preflight || exit $?
    rc=0
    run_py_group py-chain "${PY_CHAIN[@]}" || rc=1
    report_card
    exit "$rc"
    ;;
  py-domain)
    preflight || exit $?
    rc=0
    run_py_group py-domain "${PY_DOMAIN[@]}" || rc=1
    report_card
    exit "$rc"
    ;;
  py)
    preflight || exit $?
    rc=0
    run_py_group py-core  "${PY_CORE[@]}"  || rc=1
    run_py_group py-sweep "${PY_SWEEP[@]}" || rc=1
    run_py_group py-chain "${PY_CHAIN[@]}" || rc=1
    report_card
    exit "$rc"
    ;;
  node)
    [ -n "$NODE_BIN" ] || { echo "node 未找到"; exit 2; }
    preflight --ui || exit $?
    rc=0
    for f in "$DIR"/ui/probe-*.mjs; do
      echo ">> $(basename "$f")"
      "$NODE_BIN" "$f" || { rc=1; echo "!! 失败: $(basename "$f")"; }
    done
    report_card
    exit "$rc"
    ;;
  node-api)
    [ -n "$NODE_BIN" ] || { echo "node 未找到"; exit 2; }
    preflight || exit $?
    rc=0
    for f in "${NODE_API[@]}"; do
      echo ">> $f"
      "$NODE_BIN" "$DIR/$f" || { rc=1; echo "!! 失败: $f"; }
    done
    report_card
    exit "$rc"
    ;;
  all)
    # CI 口径：先离线层（快、无依赖），再业务层（慢、有依赖）
    "$DIR/lint.sh" || exit $?
    run_selftest || exit $?
    preflight || exit $?
    rc=0
    run_py_group py-core  "${PY_CORE[@]}"  || rc=1
    run_py_group py-sweep "${PY_SWEEP[@]}" || rc=1
    run_py_group py-chain "${PY_CHAIN[@]}" || rc=1
    report_card
    exit "$rc"
    ;;
  -h|--help|help) usage ;;
  *)
    target="$DIR/$MODE"
    [ -f "$target" ] || target="$MODE"
    [ -f "$target" ] || { echo "未知目标: $MODE （用 ./run.sh list 看全部分组）"; exit 2; }
    case "$target" in
      *.py)        "$PY" "$target" ;;
      *.mjs|*.cjs)
        [ -n "$NODE_BIN" ] || { echo "node 未找到"; exit 2; }
        "$NODE_BIN" "$target" ;;
      *.sh)        bash "$target" ;;
      *) echo "不支持的脚本类型: $target"; exit 2 ;;
    esac
    ;;
esac
