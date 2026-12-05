import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  PINS_KEY,
  RECENT_LIMIT,
  pushRecent,
  readRefs,
  reconcile,
  togglePin,
  writeRefs,
  type NavRef,
} from './navPreferences';
import type { NavLeaf } from './menuItems';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

const leaf = (key: string, personalizable = true): NavLeaf => ({
  key,
  label: `页面 ${key}`,
  path: `/app/${key}`,
  icon: null,
  personalizable,
});

const ref = (key: string): NavRef => ({ key, path: `/app/${key}`, label: `页面 ${key}` });

describe('readRefs / writeRefs', () => {
  it('round-trips refs and ignores malformed entries', () => {
    store.set(PINS_KEY, JSON.stringify([ref('a'), { key: 'bad' }, null]));
    expect(readRefs(PINS_KEY).map((r) => r.key)).toEqual(['a']);
    writeRefs(PINS_KEY, [ref('b')]);
    expect(readRefs(PINS_KEY).map((r) => r.key)).toEqual(['b']);
  });

  it('degrades to empty on corrupt JSON / quota errors', () => {
    store.set(PINS_KEY, '{not json');
    expect(readRefs(PINS_KEY)).toEqual([]);
  });
});

describe('reconcile', () => {
  it('drops ghost refs and non-personalizable leaves', () => {
    const leaves = [leaf('a'), leaf('b', false)];
    const refs = [ref('a'), ref('b'), ref('ghost')];
    expect(reconcile(refs, leaves).map((l) => l.key)).toEqual(['a']);
  });

  it('falls back to path+hash when key changed', () => {
    const leaves = [leaf('new-key')];
    // 旧 key 失效，但 path/hash 仍是稳定锚点（后端主键跨环境会变）
    const stale: NavRef = { key: 'old-key', path: '/app/new-key', label: '页面 new-key' };
    expect(reconcile([stale], leaves).map((l) => l.key)).toEqual(['new-key']);
  });
});

describe('togglePin / pushRecent', () => {
  it('toggles a pin on then off without duplicates', () => {
    const leaves = [leaf('a'), leaf('b')];
    const on = togglePin([], leaf('a'), leaves);
    expect(on.map((r) => r.key)).toEqual(['a']);
    const off = togglePin(on, leaf('a'), leaves);
    expect(off).toEqual([]);
  });

  it('keeps recent ordered, de-duplicated and capped', () => {
    let refs: NavRef[] = [];
    for (let i = 0; i < RECENT_LIMIT + 2; i++) refs = pushRecent(refs, leaf(`p${i}`));
    expect(refs).toHaveLength(RECENT_LIMIT);
    expect(refs[0].key).toBe(`p${RECENT_LIMIT + 1}`);
    refs = pushRecent(refs, leaf(`p${RECENT_LIMIT}`));
    expect(refs.filter((r) => r.key === `p${RECENT_LIMIT}`)).toHaveLength(1);
    expect(refs[0].key).toBe(`p${RECENT_LIMIT}`);
  });
});
