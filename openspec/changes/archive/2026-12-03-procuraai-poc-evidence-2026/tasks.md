# Tasks

## 1. G10 品类分类纯规则骨架（TDD）

- [x] 1.1 RED：新增 `CategorySuggestionTest`，覆盖唯一命中建议态、多品类歧义回落、无命中/空白 fail-closed、双标识与证据引用、缺标识不出域 <!-- comet-task:5ad56ed2-0277-46f4-a76d-9c7ddbbc3eca -->
- [x] 1.2 GREEN：新增 `CategorySuggestion`（三态值对象）与 `CategoryClassificationRules`（纯规则判定），仅 domain 层 <!-- comet-task:b3b7686a-7726-400d-98a0-ae6ecbc647e5 -->
- [x] 1.3 验证骨架边界：无能力码枚举引用、无 evalset 条目、无 CI 判据变更；运行 ai-advisory 模块单测全绿 <!-- comet-task:49ef13e4-747c-4c00-a5db-e3aad1935572 -->

## 2. POC 证据矩阵与 fail-closed 登记

- [x] 2.1 新增 `docs/evidence/2026-12-03-procuraai-poc-evidence-matrix.md`：逐决策逐模块三态 + 机器证据（测试数、门禁、HTTP+MySQL 双证据） <!-- comet-task:7b12288d-24c3-4802-8edb-62d0998778d1 -->
- [x] 2.2 登记 fail-closed 负向探针证据（401/403/跨租户/供应商缺失），如实标注未验证项 <!-- comet-task:b0491fba-a6c4-4146-835c-d17304f108e9 -->
- [x] 2.3 新增 `docs/evidence/2026-12-03-procuraai-external-dependencies.md`：18 项最小输入清单（责任方/所需输入/卡点/落地路径） <!-- comet-task:05877fc8-0ddd-4e37-87b2-6ab73877932f -->

## 3. 工具链升级交付

- [x] 3.1 确认 3 个升级文件改动已就位（hook 路径修正 / config 注释 / guard instructions） <!-- comet-task:cd310b97-0d2d-46de-ad9d-2311c4eae816 -->
- [x] 3.2 复跑采购 reactor 全量测试 + procuraAI 主门禁，确认升级后基线不回退 <!-- comet-task:515a444a-aef2-44f6-8fa0-5c47ac5a6017 -->

## 4. 门禁与收尾

- [x] 4.1 OpenSpec validate 本 change 通过；A14 三方比对不转红 <!-- comet-task:3dd1fff8-f6aa-4e7f-b947-3979eaba2979 -->
- [x] 4.2 Verify：生成 Verify 报告，记录 tasks 完成度与证据链 <!-- comet-task:3a8f898a-0112-4e6b-b15c-f23dc08d2125 -->
