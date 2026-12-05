import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Form, Input } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BoneAppProvider, BONE_FORM_VALIDATE_MESSAGES } from './BoneAppProvider';

/**
 * 这组用例守的是「8 份 AppAntdProvider 收敛成一个」之后的两个回归点：
 *
 * 1. `form.validateMessages` 真的被接上了 —— 只断言常量存在是不够的，
 *    必须让 antd 表单渲染出中文提示才证明 ConfigProvider 生效
 *    （历史坑：antd 的 `locale/zh_CN` 里 Form 是空对象，只设 locale 提示仍是英文）。
 * 2. Shell 经事件总线广播的 `theme` 真的被消费 —— 收敛前只有 claim 自己订阅，
 *    其余应用换成共享 Provider 后如果这里漏处理，切暗色时 9 个应用不跟随。
 */

type Handler = (data: unknown) => void;

/** 最小事件总线替身：Shell 挂到 window 上的那个对象只需 on/off/emit 三个方法。 */
function installBusStub() {
  const handlers = new Map<string, Set<Handler>>();
  const bus = {
    on: (event: string, handler: Handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler);
    },
    off: (event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    },
    emit: (event: string, data: unknown) => {
      handlers.get(event)?.forEach((h) => h(data));
    },
  };
  (window as unknown as { __BONE_EVENT_BUS__?: typeof bus }).__BONE_EVENT_BUS__ = bus;
  return bus;
}

describe('BoneAppProvider', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-bone-theme');
    localStorage.clear();
  });

  afterEach(() => {
    delete (window as unknown as { __BONE_EVENT_BUS__?: unknown }).__BONE_EVENT_BUS__;
  });

  it('把中文校验文案接到 antd 表单上（不是只有常量存在）', async () => {
    const user = userEvent.setup();
    render(
      <BoneAppProvider>
        <Form>
          <Form.Item label="名称" name="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <button type="submit">提交</button>
        </Form>
      </BoneAppProvider>,
    );

    await user.click(screen.getByRole('button', { name: /提\s*交/ }));

    // 英文原文是 "'name' is required"；出现中文即证明 validateMessages 生效。
    await waitFor(() => {
      expect(screen.getByText(/为必填项/)).toBeInTheDocument();
    });
  });

  it('常量覆盖 rc-field-form 的常见类型（避免只修 required 这一条）', () => {
    for (const key of ['required', 'enum', 'whitespace', 'default'] as const) {
      expect(BONE_FORM_VALIDATE_MESSAGES[key]).toBeTruthy();
    }
    for (const key of ['email', 'url', 'integer', 'date'] as const) {
      expect(BONE_FORM_VALIDATE_MESSAGES.types[key]).toBeTruthy();
    }
    expect(BONE_FORM_VALIDATE_MESSAGES.date.format).toBeTruthy();
    expect(BONE_FORM_VALIDATE_MESSAGES.string.len).toBeTruthy();
    expect(BONE_FORM_VALIDATE_MESSAGES.array.len).toBeTruthy();
  });

  it('消费 Shell 广播的 theme（收敛后微应用仍跟随暗色）', async () => {
    const bus = installBusStub();
    render(
      <BoneAppProvider>
        <div>内容</div>
      </BoneAppProvider>,
    );

    act(() => bus.emit('bone:theme:change', { themeMode: 'dark' }));

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-bone-theme')).toBe('dark');
    });
    expect(document.body.classList.contains('dark')).toBe(true);
  });

  it('脏 theme 值 fail-closed：不把已解析的 light 降级成 system', async () => {
    const bus = installBusStub();
    localStorage.setItem('bone-theme', 'light');
    render(
      <BoneAppProvider>
        <div>内容</div>
      </BoneAppProvider>,
    );
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-bone-theme')).toBe('light');
    });

    act(() => bus.emit('bone:theme:change', { themeMode: 'chartreuse' }));

    // 停一拍再断言：脏值若被透传，toAntdTheme 会把 system 解析成 light 之外的路径或抛错。
    await new Promise((r) => setTimeout(r, 20));
    expect(document.documentElement.getAttribute('data-bone-theme')).toBe('light');
  });

  it('卸载时摘掉总线监听（不留悬挂订阅）', () => {
    const bus = installBusStub();
    const offSpy = vi.spyOn(bus, 'off');
    const { unmount } = render(
      <BoneAppProvider>
        <div>内容</div>
      </BoneAppProvider>,
    );
    unmount();
    expect(offSpy).toHaveBeenCalledWith('bone:theme:change', expect.any(Function));
  });
});
