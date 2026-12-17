import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  saveImage: vi.fn(),
  setWallpaper: vi.fn(),
  showToast: vi.fn(),
  downloadPath: '' as string,
  getOriginalImageUrl: vi.fn((url: string) => url.replace('/thumb/', '/original/')),
}));
vi.mock('../../api/coolapk', () => ({ CoolapkTauriAPI: { saveImage: mocks.saveImage, setWallpaper: mocks.setWallpaper } }));
vi.mock('../toast', () => ({ showToast: mocks.showToast }));
vi.mock('../image', () => ({ getOriginalImageUrl: mocks.getOriginalImageUrl }));
vi.mock('../../stores/settings', () => ({ useSettingsStore: () => ({ settings: { get downloadPath() { return mocks.downloadPath; } } }) }));
import { batchDownloadPictures, downloadAndSetWallpaper } from '../pictureActions';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.downloadPath = '';
  mocks.saveImage.mockImplementation(async (url: string) => `/downloads/${url.split('/').pop()}`);
  mocks.setWallpaper.mockResolvedValue(undefined);
});

describe('酷图批量操作', () => {
  it('批量下载取原图、去重并回报进度', async () => {
    const progress: Array<{ done: number; failed: number }> = [];
    const result = await batchDownloadPictures(
      ['https://x/thumb/a.jpg', 'https://x/thumb/a.jpg', 'https://x/thumb/b.jpg'],
      (p) => progress.push({ done: p.done, failed: p.failed }),
    );
    expect(mocks.saveImage).toHaveBeenCalledTimes(2);
    expect(mocks.saveImage).toHaveBeenCalledWith('https://x/original/a.jpg', undefined);
    expect(result.succeeded).toHaveLength(2);
    expect(progress.at(-1)).toEqual({ done: 2, failed: 0 });
  });

  it('单张失败不影响其余下载', async () => {
    mocks.saveImage.mockImplementation(async (url: string) => {
      if (url.includes('b.jpg')) throw new Error('网络错误');
      return `/downloads/${url.split('/').pop()}`;
    });
    const result = await batchDownloadPictures(['https://x/thumb/a.jpg', 'https://x/thumb/b.jpg']);
    expect(result.succeeded).toHaveLength(1);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].error).toContain('网络错误');
  });

  it('设为壁纸先保存原图再调用系统命令', async () => {
    const ok = await downloadAndSetWallpaper('https://x/thumb/a.jpg');
    expect(ok).toBe(true);
    expect(mocks.saveImage).toHaveBeenCalledWith('https://x/original/a.jpg', undefined);
    expect(mocks.setWallpaper).toHaveBeenCalledWith('/downloads/a.jpg');
  });

  it('设置壁纸失败时返回 false', async () => {
    mocks.setWallpaper.mockRejectedValue(new Error('不支持的桌面环境'));
    const ok = await downloadAndSetWallpaper('https://x/thumb/a.jpg');
    expect(ok).toBe(false);
  });
});
