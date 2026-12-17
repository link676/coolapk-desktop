import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  openTabWindow: vi.fn().mockResolvedValue('tab-1'),
  focusTabWindow: vi.fn().mockResolvedValue(true),
  showToast: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }));
vi.mock('../../api/coolapk', () => ({ CoolapkTauriAPI: mocks }));
vi.mock('../toast', () => ({ showToast: mocks.showToast }));
import {
  isMultiWindowSupported,
  openInNewWindow,
  focusWindow,
} from '../multiWindow';

beforeEach(() => {
  mocks.openTabWindow.mockResolvedValue('tab-1');
  mocks.focusTabWindow.mockResolvedValue(true);
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('桌面多窗口', () => {
  it('桌面 Tauri 可用，移动端不可用', () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT' });
    expect(isMultiWindowSupported()).toBe(true);
    vi.stubGlobal('navigator', { userAgent: 'Android' });
    expect(isMultiWindowSupported()).toBe(false);
  });

  it('在新窗口打开传递路由与标题', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT' });
    const label = await openInNewWindow('/feed/123', '动态 123');
    expect(label).toBe('tab-1');
    expect(mocks.openTabWindow).toHaveBeenCalledWith('/feed/123', '动态 123');
  });

  it('非 Tauri 环境下不调用原生命令', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Android' });
    const label = await openInNewWindow('/', '首页');
    expect(label).toBeNull();
    expect(mocks.openTabWindow).not.toHaveBeenCalled();
  });

  it('聚焦窗口透传 label', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT' });
    const ok = await focusWindow('tab-2');
    expect(ok).toBe(true);
    expect(mocks.focusTabWindow).toHaveBeenCalledWith('tab-2');
  });
});
