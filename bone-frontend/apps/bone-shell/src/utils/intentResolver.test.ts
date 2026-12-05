import { describe, it, expect } from 'vitest';
import { resolveIntent } from './intentResolver';
import type { ShellMenuItem } from '../shellContext';
import type { AppManifestEntry } from '../services/appManifestApi';

const apps: AppManifestEntry[] = [
  {
    appId: 'claim',
    name: '智能理赔',
    entry: '//localhost:3013',
    routeBase: '/sclaim/claim',
    router: 'browser',
    intents: [
      { object: 'Claim', action: 'display', params: { claimId: '^[A-Za-z0-9_-]{1,64}$' } },
      { object: 'Claim', action: 'list' },
    ],
  },
];

const menu: ShellMenuItem[] = [
  {
    key: '1',
    label: '理赔运营',
    icon: null,
    children: [
      {
        key: '2',
        label: '案件 360',
        icon: null,
        path: '/sclaim/claim',
        hash: '/case',
        intentObject: 'Claim',
        intentAction: 'display',
      },
      {
        key: '3',
        label: '灵活查询',
        icon: null,
        path: '/sclaim/claim',
        hash: '/case-query',
        intentObject: 'Claim',
        intentAction: 'list',
      },
    ],
  },
];

describe('intentResolver（P2 C2）', () => {
  it('命中语义映射并拼出 target，带 correlationId', () => {
    const r = resolveIntent(menu, apps, {
      object: 'Claim',
      action: 'display',
      params: { claimId: 'ABC-123' },
      correlationId: 'trace-1',
    });
    expect(r?.target).toBe('/sclaim/claim#/case?claimId=ABC-123&correlationId=trace-1');
    expect(r?.menuKey).toBe('2');
  });

  it('参数不符合正则白名单时 fail-closed', () => {
    const r = resolveIntent(menu, apps, {
      object: 'Claim',
      action: 'display',
      params: { claimId: '../etc/passwd' },
    });
    expect(r).toBeNull();
  });

  it('无参数白名单的 intent 拒绝额外参数', () => {
    const r = resolveIntent(menu, apps, {
      object: 'Claim',
      action: 'list',
      params: { q: 'x' },
    });
    expect(r).toBeNull();
  });

  it('manifest 未声明的意图 fail-closed', () => {
    const r = resolveIntent(menu, apps, { object: 'Secret', action: 'display' });
    expect(r).toBeNull();
  });

  it('菜单树里没有对应叶子时 fail-closed（不可达的意图不生成裸 URL）', () => {
    const r = resolveIntent([], apps, { object: 'Claim', action: 'display', params: { claimId: 'A' } });
    expect(r).toBeNull();
  });

  it('只读账号视角：菜单未下发该叶子即拒绝（可见性唯一真源）', () => {
    const restricted: ShellMenuItem[] = [
      { key: '9', label: '其它', icon: null, path: '/iam', hash: '/users' },
    ];
    const r = resolveIntent(restricted, apps, {
      object: 'Claim',
      action: 'display',
      params: { claimId: 'A' },
    });
    expect(r).toBeNull();
  });
});
