import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive, nextTick } from 'vue';
const mocks = vi.hoisted(() => ({ invoke: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke, isTauri: () => true }));
import {
  isDesktopBackgroundNotificationsSupported,
  setupDesktopBackgroundNotifications,
} from '../desktopBackgroundNotifications';

const settle = async () => { await nextTick(); await new Promise(resolve => setTimeout(resolve, 0)); };
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('桌面端后台通知调度', () => {
  it('桌面 Tauri 环境可用，Android / iOS / 浏览器不可用', () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT' });
    expect(isDesktopBackgroundNotificationsSupported()).toBe(true);
    vi.stubGlobal('navigator', { userAgent: 'Android' });
    expect(isDesktopBackgroundNotificationsSupported()).toBe(false);
    vi.stubGlobal('navigator', { userAgent: 'iPhone' });
    expect(isDesktopBackgroundNotificationsSupported()).toBe(false);
  });

  it('登录且开启桌面通知时启用，退出后停止，不启动匿名轮询', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT' });
    const settings = reactive({ desktopNotifications: true, notificationPollInterval: 5 }) as any;
    const account = reactive({ uid: '123' });
    const stop = setupDesktopBackgroundNotifications(() => settings, () => account.uid);
    await settle();
    expect(mocks.invoke).toHaveBeenLastCalledWith('configure_desktop_background_polling', {
      config: { enabled: true, intervalMinutes: 5 },
    });
    account.uid = '';
    await settle();
    expect(mocks.invoke.mock.calls.at(-1)?.[1].config.enabled).toBe(false);
    stop();
  });

  it('关闭桌面通知开关后关闭后台闹钟', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT' });
    const settings = reactive({ desktopNotifications: false, notificationPollInterval: 1 }) as any;
    const stop = setupDesktopBackgroundNotifications(() => settings, () => '1');
    await settle();
    expect(mocks.invoke.mock.calls.at(-1)?.[1].config.enabled).toBe(false);
    stop();
  });
});
