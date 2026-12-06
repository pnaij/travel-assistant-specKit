import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { Agent, AgentMessage } from "@earendil-works/pi-agent-core";
import type { Itinerary } from "../domain/types.js";
import type { EncryptedStore } from "../storage/index.js";
import { runTurn } from "../services/itinerary/itinerary.service.js";
import { stripItineraryFence } from "../services/itinerary/itinerary.service.js";
import type { ItineraryService } from "../services/itinerary/itinerary.service.js";
import { badRequest, notFound } from "./errors.js";
import { normalizeTripSeed } from "../agent/context.js";

export interface RouteDeps {
  createAgent: (opts: { continuationItinerary?: Itinerary | null; tripSeed?: import("../agent/context.js").TripSeed | null }) => Agent;
  itineraryService: ItineraryService;
  store: EncryptedStore;
}

interface ConversationState {
  id: string;
  agent: Agent;
  itineraryId?: string;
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
function projectMessages(messages: AgentMessage[]) {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      text: stripItineraryFence(messageText(m)),
      ts: new Date(m.timestamp).toISOString(),
    }));
}

export function createRouter(deps: RouteDeps): Router {
  const conversations = new Map<string, ConversationState>();
  const router = Router();

  router.post("/conversations", async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const id = randomUUID();
      let itineraryId: string | undefined;
      let continuation: Itinerary | null = null;

      if (typeof body.itineraryId === "string" && body.itineraryId) {
        const loaded = await deps.store.load(body.itineraryId);
        if (!loaded) return next(notFound("行程不存在。"));
        itineraryId = loaded.id;
        continuation = loaded;
      }

      const agent = deps.createAgent({ continuationItinerary: continuation, tripSeed: normalizeTripSeed(body) });
      conversations.set(id, { id, agent, itineraryId });
      res.status(201).json({ conversationId: id });
    } catch (err) {
      next(err);
    }
  });

  router.post("/conversations/:id/messages", async (req, res, next) => {
    try {
      const conv = conversations.get(req.params.id);
      if (!conv) return next(notFound("会话不存在。"));

      const text = (req.body as { text?: unknown } | undefined)?.text;
      if (typeof text !== "string" || !text.trim()) {
        return next(badRequest("text 不能为空。"));
      }

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();

      let ended = false;
      const writeEvent = (event: string, data: unknown) => {
        if (ended) return;
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      };
      const finish = () => {
        if (!ended) {
          ended = true;
          res.end();
        }
      };

      const existing = conv.itineraryId ? await deps.store.load(conv.itineraryId) : null;
      const resultItinerary: { itinerary: Itinerary | null } = { itinerary: null };

      await runTurn({
        agent: conv.agent,
        store: deps.store,
        userText: text.trim(),
        existingItinerary: existing,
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

      if (resultItinerary.itinerary) conv.itineraryId = resultItinerary.itinerary.id;
      finish();
    } catch (err) {
      next(err);
    }
  });

  router.get("/conversations/:id/messages", (req, res, next) => {
    const conv = conversations.get(req.params.id);
    if (!conv) return next(notFound("会话不存在。"));
    res.json({ messages: projectMessages(conv.agent.state.messages) });
  });

  router.get("/itineraries", async (_req, res, next) => {
    try {
      res.json({ itineraries: await deps.itineraryService.list() });
    } catch (err) {
      next(err);
    }
  });

  router.get("/itineraries/:id/export", async (req, res, next) => {
    try {
      const itinerary = await deps.itineraryService.get(req.params.id);
      if (!itinerary) return next(notFound("行程不存在。"));
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename="itinerary-${itinerary.id}.json"`);
      res.json(itinerary);
    } catch (err) {
      next(err);
    }
  });

  router.get("/itineraries/:id", async (req, res, next) => {
    try {
      const itinerary = await deps.itineraryService.get(req.params.id);
      if (!itinerary) return next(notFound("行程不存在。"));
      res.json({ itinerary });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/itineraries/:id", async (req, res, next) => {
    try {
      const removed = await deps.itineraryService.remove(req.params.id);
      if (!removed) return next(notFound("行程不存在。"));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}