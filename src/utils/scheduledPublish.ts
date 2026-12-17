import { listDueScheduledDrafts, type FullPublishDraft } from './publishDrafts';

export type ScheduledPublishHandler = (draft: FullPublishDraft) => Promise<boolean>;

const CHECK_INTERVAL_MS = 15 * 1000;

/**
 * 定时发布调度器。
 *
 * 应用运行期间每 15 秒检查一次到期草稿；应用关闭期间不运行，但到期时间写在草稿里，
 * 下次启动后本调度器会把这段时间内到期的草稿依次交给 handler 自动发布。
 *
 * handler 返回 true 表示已处理成功（发布成功或明确放弃，草稿定时已清除）；
 * 返回 false 表示暂时失败（保留定时，下一轮重试，如用户正在编辑或风控需要介入）。
 */
export class ScheduledPublishScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private checking = false;
  /** 正在处理中的草稿，避免同一条被重复触发。 */
  private inFlight = new Set<string>();

  constructor(
    private readonly getUid: () => string,
    private readonly handle: ScheduledPublishHandler,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.check();
    this.timer = setInterval(() => { void this.check(); }, CHECK_INTERVAL_MS);
  }

  stop(): void {
    this.running = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.inFlight.clear();
  }

  private async check(): Promise<void> {
    if (!this.running || this.checking) return;
    const uid = this.getUid();
    if (!uid || uid === 'guest') return;
    this.checking = true;
    try {
      const due = await listDueScheduledDrafts(uid);
      for (const draft of due) {
        if (!this.running) return;
        if (this.inFlight.has(draft.id)) continue;
        this.inFlight.add(draft.id);
        // 串行 await：验证码/风控流程可能需要用户介入，避免多条并发抢占弹窗。
        try {
          const ok = await this.handle(draft);
          if (!ok) this.inFlight.delete(draft.id);
        } catch {
          this.inFlight.delete(draft.id);
        }
      }
    } catch {
      // 读取定时草稿失败时静默跳过，下一轮重试。
    } finally {
      this.checking = false;
    }
  }
}
