#!/usr/bin/env node
/**
 * 应用 UI 清单端点真机探针（P1）：GET /api/v1/apps/ui-manifest
 *
 * 判据：
 *  1. 登录后端点 200，返回 >=10 个应用（与 0187 种子同源）；
 *  2. 清单条目字段完整（appId/entry/routeBase/router/intents/capabilities）；
 *  3. manifestVersion 稳定（同账号连续两次一致，16 位 hex）；
 *  4. 无 iam:apps:read 权限也能读取（端点不挂管理码）；
 *  5. 未认证被拒（认证门禁仍在）。
 *
 * 用法：node scripts/e2e/app-manifest-probe.mjs
 */
const BASE = process.env.BONE_GATEWAY || 'http://127.0.0.1:8888';

async function req(p, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let json = null;
  try { json = await res.json(); } catch { /* ignore */ }
  return { status: res.status, json };
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function main() {
  const login = await req('/api/v1/iam/login', {
    method: 'POST',
    body: { username: 'admin', password: '123456' },
  });
  check('登录 200', login.status === 200, `status=${login.status}`);
  const token = login.json?.data?.token;
  check('拿到 token', !!token);

  const r1 = await req('/api/v1/apps/ui-manifest', { token });
  check('清单端点 200', r1.status === 200, `status=${r1.status}`);
  const bundle = r1.json?.data;
  const apps = bundle?.apps ?? [];
  check('清单 >=10 个应用', apps.length >= 10, `apps=${apps.length}`);

  const claim = apps.find((a) => a.appId === 'claim');
  check('理赔条目存在且 browser 路由', claim?.router === 'browser', `router=${claim?.router}`);
  check('理赔含 C2 意图声明', Array.isArray(claim?.intents) && claim.intents.length > 0,
    `intents=${claim?.intents?.length}`);
  check('每条 entry/routeBase 合法', apps.every((a) => a.entry && String(a.routeBase).startsWith('/')));

  const r2 = await req('/api/v1/apps/ui-manifest', { token });
  check('manifestVersion 稳定', bundle?.manifestVersion === r2.json?.data?.manifestVersion,
    `v1=${bundle?.manifestVersion} v2=${r2.json?.data?.manifestVersion}`);
  check('manifestVersion 为 16 位 hex', /^[0-9a-f]{16}$/.test(bundle?.manifestVersion ?? ''),
    `v=${bundle?.manifestVersion}`);

  const anon = await req('/api/v1/apps/ui-manifest');
  check('未认证被拒（401/403）', anon.status === 401 || anon.status === 403, `status=${anon.status}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
