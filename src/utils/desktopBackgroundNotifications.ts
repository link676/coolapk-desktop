import { invoke, isTauri } from '@tauri-apps/api/core';
import { watch } from 'vue';
import type { AppSettings } from '../types/settings';

/**
 * 桌面端后台通知调度（Windows / macOS / Linux）。
 *
 * 前端自己的通知轮询定时器在窗口隐藏到托盘后会被 WebView 节流/暂停，
 * 因此由 Rust 侧维持一个不依赖 WebView 的闹钟，在窗口不可见时发出
 * `desktop-background-poll` 事件。这里只负责按设置开启/关闭并同步间隔；
 * 真正的计数校正、去重和系统通知由 TopBar 里已有的 fetchNotificationCount 完成。
 *
 * Android 走原生后台任务（androidBackgroundNotifications），移动端浏览器不启用。
 */
export function isDesktopBackgroundNotificationsSupported(): boolean {
  if (typeof navigator === 'undefined' || !isTauri()) return false;
  const agent = navigator.userAgent.toLowerCase();
  // Android 有独立原生实现；iOS 不支持隐藏窗口后台轮询。
  if (/android|iphone|ipad|ipod/.test(agent)) return false;
  return true;
}

export function setupDesktopBackgroundNotifications(
  settings: () => AppSettings,
  uid: () => string,
): () => void {
  if (!isDesktopBackgroundNotificationsSupported()) return () => undefined;

  let queue = Promise.resolve();
  let revision = 0;

  const synchronize = () => {
    const current = ++revision;
    queue = queue
      .then(async () => {
        if (current !== revision) return;
        const value = settings();
        const enabled = Boolean(value.desktopNotifications && uid());
        await invoke('configure_desktop_background_polling', {
          config: {
            enabled,
            intervalMinutes: value.notificationPollInterval,
          },
        });
      })
      .catch((error) => {
        console.warn('桌面后台通知轮询配置失败:', error);
      });
  };

  const stop = watch(
    () => {
      const value = settings();
      return [uid(), value.desktopNotifications, value.notificationPollInterval];
    },
    synchronize,
    { immediate: true },
  );

  return () => {
    revision++;
    stop();
    void invoke('configure_desktop_background_polling', {
      config: { enabled: false, intervalMinutes: 1 },
    }).catch(() => undefined);
  };
}
