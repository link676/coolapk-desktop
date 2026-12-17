import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ listDueScheduledDrafts: vi.fn() }));
vi.mock('../publishDrafts', () => ({ listDueScheduledDrafts: mocks.listDueScheduledDrafts }));
import { ScheduledPublishScheduler } from '../scheduledPublish';

const draft = (id: string) => ({ id, title: id, updatedAt: 1, scheduledAt: 1, state: { text: 'x' } } as any);

describe('定时发布调度器', () => {
  beforeEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

  it('登录后启动时立即检查到期草稿并串行处理', async () => {
    mocks.listDueScheduledDrafts.mockResolvedValue([draft('a'), draft('b')]);
    const order: string[] = [];
    const handler = vi.fn(async (item: any) => { order.push(item.id); await Promise.resolve(); return true; });
    const scheduler = new ScheduledPublishScheduler(() => '100', handler);
    scheduler.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.listDueScheduledDrafts).toHaveBeenCalledWith('100');
    expect(order).toEqual(['a', 'b']);
    scheduler.stop();
  });

  it('未登录时不检查', async () => {
    const handler = vi.fn(async () => true);
    const scheduler = new ScheduledPublishScheduler(() => '', handler);
    scheduler.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.listDueScheduledDrafts).not.toHaveBeenCalled();
    scheduler.stop();
  });

  it('处理失败时保留该草稿以便下一轮重试', async () => {
    mocks.listDueScheduledDrafts.mockResolvedValue([draft('a')]);
    const handler = vi.fn(async () => false);
    const scheduler = new ScheduledPublishScheduler(() => '100', handler);
    scheduler.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(handler).toHaveBeenCalledTimes(1);
    // stop 后再次 start 会清空 inFlight，同一草稿可被再次处理
    scheduler.stop();
    const again = new ScheduledPublishScheduler(() => '100', handler);
    again.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(handler).toHaveBeenCalledTimes(2);
    again.stop();
  });
});
