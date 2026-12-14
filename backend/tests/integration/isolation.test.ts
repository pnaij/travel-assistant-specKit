import { fauxAssistantMessage } from "@earendil-works/pi-ai/providers/faux";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { makeItinerary } from "../helpers.js";
import { buildAuthedWorld, createUser, login } from "./auth-world.js";

const ALICE_ITIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BOB_ITIN_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("集成（US2）：会话与行程按用户隔离", () => {
  it("双用户交叉访问被拒、列表仅含本人、跨登录历史仍可读", async () => {
    const world = await buildAuthedWorld();
    const alice = await createUser(world.app, world.admin.token, "alice", "alice-password-123");
    const bob = await createUser(world.app, world.admin.token, "bob", "bob-password-123");

    await world.store.save(makeItinerary({ id: ALICE_ITIN_ID, userId: alice.user.id }));
    await world.store.save(makeItinerary({ id: BOB_ITIN_ID, userId: bob.user.id }));

    // 行程列表仅含本人。
    const aliceItins = await request(world.app)
      .get("/api/itineraries")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceItins.status).toBe(200);
    expect(aliceItins.body.itineraries.map((i: { id: string }) => i.id)).toEqual([ALICE_ITIN_ID]);
    // 列表摘要含非敏感 days，且不泄露 destination（宪法 IV）。
    expect(aliceItins.body.itineraries[0].days).toBe(2);
    expect(aliceItins.body.itineraries[0]).not.toHaveProperty("destination");

    const bobItins = await request(world.app)
      .get("/api/itineraries")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobItins.body.itineraries.map((i: { id: string }) => i.id)).toEqual([BOB_ITIN_ID]);

    // 越权访问/删除他人行程 → 统一 404（不泄露资源存在性）。
    await request(world.app)
      .get(`/api/itineraries/${ALICE_ITIN_ID}`)
      .set("Authorization", `Bearer ${bob.token}`)
      .expect(404);
    await request(world.app)
      .delete(`/api/itineraries/${ALICE_ITIN_ID}`)
      .set("Authorization", `Bearer ${bob.token}`)
      .expect(404);

    // alice 建会话并发一条消息（历史加密落盘）。
    world.faux.setResponses([fauxAssistantMessage("好的，已记录", { stopReason: "stop" })]);
    const created = await request(world.app)
      .post("/api/conversations")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({})
      .expect(201);
    const conversationId = (created.body as { conversationId: string }).conversationId;
    await request(world.app)
      .post(`/api/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ text: "去北京玩 3 天" })
      .expect(200);

    // 会话列表仅含本人。
    const aliceConvs = await request(world.app)
      .get("/api/conversations")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceConvs.body.conversations).toHaveLength(1);

    const bobConvs = await request(world.app)
      .get("/api/conversations")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobConvs.body.conversations).toHaveLength(0);

    // 越权读他人会话消息 → 404。
    await request(world.app)
      .get(`/api/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${bob.token}`)
      .expect(404);

    // alice 登出再登录，历史仍可读（跨登录持久化）。
    await request(world.app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${alice.token}`)
      .expect(204);
    const relogin = await login(world.app, "alice", "alice-password-123");
    const messages = await request(world.app)
      .get(`/api/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${relogin.token}`)
      .expect(200);

    expect(messages.body.messages.map((m: { role: string }) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(messages.body.messages[0].text).toBe("去北京玩 3 天");
  });
});
