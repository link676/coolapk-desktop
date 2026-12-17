import { CoolapkTauriAPI } from '../api/coolapk';
import { useSettingsStore } from '../stores/settings';
import { getOriginalImageUrl } from './image';
import { showToast } from './toast';

export interface BatchDownloadProgress {
  total: number;
  done: number;
  failed: number;
}

export interface BatchDownloadResult {
  succeeded: string[];
  failed: Array<{ url: string; error: string }>;
  directory: string;
}

function downloadDir(): string | undefined {
  try {
    return useSettingsStore().settings.downloadPath || undefined;
  } catch {
    return undefined;
  }
}

/**
 * 批量下载图片原图到本地下载目录。逐张串行下载以复用缓存、避免触发服务端限频。
 * onProgress 在每张完成后调用。
 */
export async function batchDownloadPictures(
  urls: string[],
  onProgress?: (progress: BatchDownloadProgress) => void,
): Promise<BatchDownloadResult> {
  const unique = [...new Set(urls.map((url) => getOriginalImageUrl(url)).filter(Boolean))];
  const dir = downloadDir();
  const result: BatchDownloadResult = { succeeded: [], failed: [], directory: dir || '系统下载目录' };
  let done = 0;
  let failed = 0;
  onProgress?.({ total: unique.length, done: 0, failed: 0 });
  for (const url of unique) {
    try {
      const saved = await CoolapkTauriAPI.saveImage(url, dir);
      if (saved) result.succeeded.push(saved);
    } catch (error) {
      failed++;
      result.failed.push({ url, error: String(error) });
    }
    done++;
    onProgress?.({ total: unique.length, done, failed });
  }
  return result;
}

/**
 * 下载一张图片并设为桌面壁纸。返回是否成功；不支持的平台会通过错误提示告知。
 */
export async function downloadAndSetWallpaper(url: string): Promise<boolean> {
  try {
    const original = getOriginalImageUrl(url);
    const saved = await CoolapkTauriAPI.saveImage(original, downloadDir());
    if (!saved) throw new Error('图片保存失败');
    await CoolapkTauriAPI.setWallpaper(saved);
    showToast('已设为桌面壁纸', 'success');
    return true;
  } catch (error) {
    const message = String(error);
    showToast(message.includes('不支持') ? message : `设置壁纸失败：${message}`, 'error');
    return false;
  }
}
