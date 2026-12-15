import type { ConversationMessage, TitleSource } from "../../domain/types.js";
import type { ConversationStore, ConversationSummary } from "../../storage/conversation.store.js";
import type { TitleGenerator } from "./pi-title-generator.js";

/** 标题任务在 30 秒总时限后放弃；模型层自身另配 8s/2 次重试/1s 退避上限。 */
export const TITLE_TASK_TOTAL_MS = 30_000;

/** 人工标题 1–60 个 Unicode 码点。 */
export const TITLE_MANUAL_MAX_CODE_POINTS = 60;

export class TitleNotFoundError extends Error {
  constructor() {
    super("会话不存在。");
    this.name = "TitleNotFoundError";
  }
}

export class TitleValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TitleValidationError";
  }
}

export interface TitleRequestResult {
  summary: ConversationSummary;
  status: 200 | 202;
}

export interface TitleService {
  requestTitle(userId: string, conversationId: string): Promise<TitleRequestResult>;
  putTitle(userId: string, conversationId: string, title: string): Promise<ConversationSummary>;
  /** 把持久 pending/failed 与进程内进行中任务合并为 generating。 */
  projectSummary(summary: ConversationSummary): ConversationSummary;
}

export interface ChatWriteCoordinator {
  /** 标记一个会话即将发生或正在发生聊天落盘；返回完成后解除等待。 */
  begin(conversationId: string): () => void;
  wait(conversationId: string): Promise<void>;
}

export function createChatWriteCoordinator(): ChatWriteCoordinator {
  const pending = new Map<string, Promise<void>>();

  return {
    begin(conversationId) {
      let release = () => {};
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      pending.set(conversationId, promise);
      return () => {
        pending.delete(conversationId);
        release();
      };
    },
    async wait(conversationId) {
      await (pending.get(conversationId) ?? Promise.resolve());
    },
  };
}

function toSummary(conversation: {
  id: string;
  itineraryId: string | null;
  createdAt: string;
  updatedAt: string;
  title: string | null;
  titleSource: TitleSource | null;
  titleStatus: "pending" | "ready" | "failed";
}): ConversationSummary {
  return {
    id: conversation.id,
    itineraryId: conversation.itineraryId,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    title: conversation.title,
    titleSource: conversation.titleSource,
    titleStatus: conversation.titleStatus,
  };
}

function countCodePoints(value: string): number {
  return Array.from(value).length;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export function createTitleService(opts: {
  conversationStore: ConversationStore;
  titleGenerator: TitleGenerator;
  waitForChatWrite: (conversationId: string) => Promise<void>;
  /** 测试可注入；默认 30 秒。 */
  taskTimeoutMs?: number;
}): TitleService {
  const {
    conversationStore,
    titleGenerator,
    waitForChatWrite,
    taskTimeoutMs = TITLE_TASK_TOTAL_MS,
  } = opts;
  const inFlight = new Map<string, Promise<unknown>>();
  const taskControllers = new Map<string, AbortController>();

  async function loadOwned(userId: string, conversationId: string) {
    const conversation = await conversationStore.get(conversationId);
    if (!conversation || conversation.userId !== userId) throw new TitleNotFoundError();
    return conversation;
  }

  function projectSummary(summary: ConversationSummary): ConversationSummary {
    if (summary.titleStatus !== "ready" && inFlight.has(summary.id)) {
      return { ...summary, titleStatus: "generating" };
    }
    return summary;
  }

  function startTask(userId: string, conversationId: string): void {
    if (inFlight.has(conversationId)) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), taskTimeoutMs);
    const task = (async () => {
      try {
        // 若有聊天轮次仍在写盘，先等它收敛，再基于已保存内容取快照。
        await waitForChatWrite(conversationId);

        const current = await loadOwned(userId, conversationId);
        const snapshot: ConversationMessage[] = current.messages.map((message) => ({ ...message }));
        if (snapshot.length === 0) return;

        const title = await titleGenerator.generateTitle({
          messages: snapshot,
          signal: controller.signal,
        });

        await conversationStore.update(conversationId, (latest) => {
          if (latest.userId !== userId) return null;
          // 人工命名或已经完成的标题始终优先，后台旧任务不得覆盖。
          if (
            latest.titleSource === "manual" ||
            (latest.title !== null && latest.titleStatus === "ready")
          ) {
            return null;
          }
          return {
            ...latest,
            title,
            titleSource: "auto",
            titleStatus: "ready",
            updatedAt: new Date().toISOString(),
          };
        });
      } catch (err) {
        // 空会话保持 pending；有消息但生成失败才转 failed。错误正文不入日志。
        await conversationStore.update(conversationId, (latest) => {
          if (latest.userId !== userId) return null;
          if (
            latest.titleSource === "manual" ||
            (latest.title !== null && latest.titleStatus === "ready")
          ) {
            return null;
          }
          if (latest.messages.length === 0) return null;
          return {
            ...latest,
            title: null,
            titleSource: null,
            titleStatus: "failed",
            updatedAt: new Date().toISOString(),
          };
        });

        if (!controller.signal.aborted && !isAbortError(err)) {
          // 失败可重试，但不要输出模型原始错误或标题正文。
          throw err;
        }
      } finally {
        clearTimeout(timer);
        taskControllers.delete(conversationId);
        inFlight.delete(conversationId);
      }
    })();

    inFlight.set(conversationId, task);
    taskControllers.set(conversationId, controller);
    // 后台任务自行吞掉失败；状态通过 conversation store 的 failed 字段体现。
    void task.catch(() => {});
  }

  return {
    async requestTitle(userId, conversationId) {
      const conversation = await loadOwned(userId, conversationId);
      const summary = projectSummary(toSummary(conversation));

      if (conversation.messages.length === 0) {
        return { summary, status: 200 };
      }

      if (
        conversation.titleSource === "manual" ||
        (conversation.title !== null && conversation.titleStatus === "ready")
      ) {
        return { summary, status: 200 };
      }

      if (inFlight.has(conversationId)) {
        return { summary: { ...summary, titleStatus: "generating" }, status: 202 };
      }

      startTask(userId, conversationId);
      return {
        summary: { ...summary, titleStatus: "generating" },
        status: 202,
      };
    },

    async putTitle(userId, conversationId, rawTitle) {
      const title = rawTitle.trim();
      const length = countCodePoints(title);
      if (length < 1 || length > TITLE_MANUAL_MAX_CODE_POINTS) {
        throw new TitleValidationError(
          `会话标题需在 1–${TITLE_MANUAL_MAX_CODE_POINTS} 个 Unicode 字符之间。`,
        );
      }

      await loadOwned(userId, conversationId);
      const updated = await conversationStore.update(conversationId, (current) => {
        if (current.userId !== userId) return null;
        return {
          ...current,
          title,
          titleSource: "manual",
          titleStatus: "ready",
          updatedAt: new Date().toISOString(),
        };
      });
      if (!updated) throw new TitleNotFoundError();
      return projectSummary(toSummary(updated));
    },

    projectSummary,
  };
}
