import type { Agent, AgentMessage } from "@earendil-works/pi-agent-core";
import { Router } from "express";
import { normalizeTripSeed } from "../agent/context.js";
import type { ConversationMessage, Itinerary } from "../domain/types.js";
import type { AuthService } from "../services/auth/auth.service.js";
import type {
  ChatWriteCoordinator,
  TitleService,
} from "../services/conversations/title.service.js";
import { runTurn } from "../services/itinerary/itinerary.service.js";
import { stripItineraryFence } from "../services/itinerary/itinerary.service.js";
import type { ItineraryService } from "../services/itinerary/itinerary.service.js";
import type { ConversationStore } from "../storage/conversation.store.js";
import type { EncryptedStore } from "../storage/index.js";
import { getCurrentUser, requireAuth } from "./auth.middleware.js";
import { badRequest, notFound, validationError } from "./errors.js";

export interface RouteDeps {
  createAgent: (opts: {
    continuationItinerary?: Itinerary | null;
    tripSeed?: import("../agent/context.js").TripSeed | null;
    history?: ConversationMessage[];
  }) => Agent;
  itineraryService: ItineraryService;
  store: EncryptedStore;
  authService: AuthService;
  conversationStore: ConversationStore;
  titleService: TitleService;
  chatWriteCoordinator: ChatWriteCoordinator;
}

/** 进程内活跃会话：持有 Pi Agent 用于连续流转发，重启后由持久化历史重建。 */
interface SessionState {
  userId: string;
  agent: Agent;
  itineraryId: string | null;
}

function messageText(message: AgentMessage): string {
  if (typeof message.content === "string") return message.content;
  if (Array.isArray(message.content)) {
    return message.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");
  }
  return "";
}

/** 把 Pi SessionMessage 投影为脱敏的 { role, text, ts }（不暴露原始结构）。 */
function projectMessages(messages: AgentMessage[]): ConversationMessage[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      text: stripItineraryFence(messageText(m)),
      ts: new Date(m.timestamp).toISOString(),
    }));
}

export function createRouter(deps: RouteDeps): Router {
  const sessions = new Map<string, SessionState>();
  const router = Router();
  const requireUser = requireAuth(deps.authService);

  router.post("/conversations", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const body = (req.body ?? {}) as Record<string, unknown>;
      let itineraryId: string | null = null;
      let continuation: Itinerary | null = null;

      if (typeof body.itineraryId === "string" && body.itineraryId) {
        const loaded = await deps.store.load(body.itineraryId);
        // 越权访问他人行程统一 404，不泄露资源存在性。
        if (!loaded || loaded.userId !== user.id) return next(notFound("行程不存在。"));
        itineraryId = loaded.id;
        continuation = loaded;
      }

      const conversation = await deps.conversationStore.create({ userId: user.id, itineraryId });
      const agent = deps.createAgent({
        continuationItinerary: continuation,
        tripSeed: normalizeTripSeed(body),
      });
      sessions.set(conversation.id, { userId: user.id, agent, itineraryId });
      res.status(201).json({ conversationId: conversation.id });
    } catch (err) {
      next(err);
    }
  });

  router.get("/conversations", requireUser, async (_req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const summaries = await deps.conversationStore.listByUser(user.id);
      const conversations = summaries.map((summary) => deps.titleService.projectSummary(summary));
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  });

  router.post("/conversations/:id/title", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const result = await deps.titleService.requestTitle(user.id, req.params.id as string);
      res.status(result.status).json({ summary: result.summary });
    } catch (err) {
      if (err instanceof Error && err.name === "TitleNotFoundError") {
        return next(notFound(err.message));
      }
      next(err);
    }
  });

  router.put("/conversations/:id/title", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.title !== "string") {
        return next(validationError("title 不能为空。"));
      }
      const summary = await deps.titleService.putTitle(
        user.id,
        req.params.id as string,
        body.title,
      );
      res.json({ summary });
    } catch (err) {
      if (err instanceof Error && err.name === "TitleNotFoundError") {
        return next(notFound(err.message));
      }
      if (err instanceof Error && err.name === "TitleValidationError") {
        return next(validationError(err.message));
      }
      next(err);
    }
  });

  router.post("/conversations/:id/messages", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const text = (req.body as { text?: unknown } | undefined)?.text;
      if (typeof text !== "string" || !text.trim()) {
        return next(badRequest("text 不能为空。"));
      }

      const conversation = await deps.conversationStore.get(req.params.id as string);
      if (!conversation || conversation.userId !== user.id) return next(notFound("会话不存在。"));

      let session = sessions.get(conversation.id);
      if (!session || session.userId !== user.id) {
        const existing = conversation.itineraryId
          ? await deps.store.load(conversation.itineraryId)
          : null;
        session = {
          userId: user.id,
          agent: deps.createAgent({
            continuationItinerary: existing,
            history: conversation.messages,
          }),
          itineraryId: conversation.itineraryId,
        };
        sessions.set(conversation.id, session);
      }

      // 每轮都重载最新行程，保证「调整」复用同一 id/createdAt。
      const existing = session.itineraryId ? await deps.store.load(session.itineraryId) : null;

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();

      let ended = false;
      const writeEvent = (event: string, data: unknown) => {
        if (ended || res.writableEnded) return;
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      };
      const finish = () => {
        if (!ended) {
          ended = true;
          res.end();
        }
      };

      // 连接断开（用户打断/关闭页面）时停止本轮 Agent，避免后台空转（FR-011）。
      const controller = new AbortController();
      let aborted = false;
      const abortTurn = () => {
        if (aborted || ended) return;
        aborted = true;
        controller.abort();
        session.agent.abort();
      };
      req.once("aborted", abortTurn);
      res.once("close", abortTurn);

      const resultItinerary: { itinerary: Itinerary | null } = { itinerary: null };

      const settleChatWrite = deps.chatWriteCoordinator.begin(conversation.id);
      try {
        await runTurn({
          agent: session.agent,
          store: deps.store,
          userText: text.trim(),
          userId: user.id,
          existingItinerary: existing,
          signal: controller.signal,
          emit: (event) => {
            switch (event.type) {
              case "token":
                writeEvent("token", { delta: event.delta });
                break;
              case "itinerary":
                resultItinerary.itinerary = event.itinerary;
                writeEvent("itinerary", { itinerary: event.itinerary });
                break;
              case "error":
                writeEvent("error", { message: event.message });
                break;
              case "done":
                writeEvent("done", { itineraryId: event.itineraryId });
                break;
            }
          },
        });

        // 已中止的轮次不落盘：不追加不完整的助手文本，前端保留已生成部分即可。
        if (!aborted) {
          if (resultItinerary.itinerary) session.itineraryId = resultItinerary.itinerary.id;

          // 使用原子 update 合并消息与行程，避免覆盖并发生成的标题字段。
          const nextMessages = projectMessages(session.agent.state.messages);
          await deps.conversationStore.update(conversation.id, (current) => {
            if (current.userId !== user.id) return null;
            return {
              ...current,
              messages: nextMessages,
              itineraryId: session.itineraryId,
              updatedAt: new Date().toISOString(),
            };
          });
        }

        finish();
      } finally {
        // 无论成功/打断/异常，都释放等待标题任务的聊天写盘屏障。
        settleChatWrite();
      }
    } catch (err) {
      next(err);
    }
  });

  router.get("/conversations/:id/messages", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const conversation = await deps.conversationStore.get(req.params.id as string);
      if (!conversation || conversation.userId !== user.id) return next(notFound("会话不存在。"));
      res.json({ messages: conversation.messages });
    } catch (err) {
      next(err);
    }
  });

  router.get("/itineraries", requireUser, async (_req, res, next) => {
    try {
      const user = getCurrentUser(res);
      res.json({ itineraries: await deps.itineraryService.list(user.id) });
    } catch (err) {
      next(err);
    }
  });

  router.get("/itineraries/:id/export", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const itinerary = await deps.itineraryService.get(user.id, req.params.id as string);
      if (!itinerary) return next(notFound("行程不存在。"));
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename="itinerary-${itinerary.id}.json"`);
      res.json(itinerary);
    } catch (err) {
      next(err);
    }
  });

  router.get("/itineraries/:id", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const itinerary = await deps.itineraryService.get(user.id, req.params.id as string);
      if (!itinerary) return next(notFound("行程不存在。"));
      res.json({ itinerary });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/itineraries/:id", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const removed = await deps.itineraryService.remove(user.id, req.params.id as string);
      if (!removed) return next(notFound("行程不存在。"));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
