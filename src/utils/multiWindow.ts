import { isTauri } from '@tauri-apps/api/core';
import { CoolapkTauriAPI } from '../api/coolapk';
import { showToast } from './toast';

/**
 * 是否支持桌面多窗口（仅桌面 Tauri；Android / iOS / 浏览器不支持）。
 */
export function isMultiWindowSupported(): boolean {
  if (typeof navigator === 'undefined' || !isTauri()) return false;
  const agent = navigator.userAgent.toLowerCase();
  return !/android|iphone|ipad|ipod/.test(agent);
}

/**
 * 在独立窗口打开页面。
 * 页面路由使用 hash 模式，新窗口加载应用根地址后即可定位到目标页面；
 * 账号、设置与收藏等由共享 Store 恢复。
 */
export async function openInNewWindow(route: string, title: string): Promise<string | null> {
  if (!isMultiWindowSupported()) {
    showToast('当前平台不支持多窗口', 'info');
    return null;
  }
  try {
    return await CoolapkTauriAPI.openTabWindow(route || '/', title);
  } catch (error) {
    console.warn('在新窗口打开失败:', error);
    showToast(`在新窗口打开失败：${String(error)}`, 'error');
    return null;
  }
}

/**
 * 聚焦一个已存在的标签窗口；窗口不存在时返回 false，调用方可据此改为新建。
 */
export async function focusWindow(label: string): Promise<boolean> {
  if (!isMultiWindowSupported()) return false;
  try {
    return await CoolapkTauriAPI.focusTabWindow(label);
  } catch {
    return false;
  }
}
