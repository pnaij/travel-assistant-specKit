import { fauxAssistantMessage } from "@earendil-works/pi-ai/providers/faux";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { ConversationMessage } from "../../src/domain/types.js";
import type { TitleGenerator } from "../../src/services/conversations/pi-title-generator.js";
import { buildAuthedWorld, createUser } from "./auth-world.js";

function fakeTitleGenerator(responses: Array<string | Error>): {
  generator: TitleGenerator;
  calls: ConversationMessage[][];
} {
  const calls: ConversationMessage[][] = [];
  return {
    calls,
    generator: {
      async generateTitle({ messages }) {
        calls.push(messages);
        const next = responses.shift();
        if (next instanceof Error) throw next;
        return next ?? "标题生成失败。";
      },
    },
  };
}

async function createConversationWithMessage(
  app: Parameters<typeof request>[0],
  token: string,
  text = "去北京玩三天",
) {
  const created = await request(app)
    .post("/api/conversations")
    .set("Authorization", `Bearer ${token}`)
    .send({})
    .expect(201);
  const id = (created.body as { conversationId: string }).conversationId;
  await request(app)
    .post(`/api/conversations/${id}/messages`)
    .set("Authorization", `Bearer ${token}`)
    .send({ text })
    .expect(200);
  return id;
}

describe("会话标题 HTTP 合约", () => {
  it("空会话 POST 返回 200/pending，不调用生成器", async () => {
    const fake = fakeTitleGenerator([]);
    const world = await buildAuthedWorld({ titleGenerator: fake.generator });
    const created = await request(world.app)
      .post("/api/conversations")
      .set("Authorization", `Bearer ${world.admin.token}`)
      .send({})
      .expect(201);
    const id = (created.body as { conversationId: string }).conversationId;

    const res = await request(world.app)
      .post(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .expect(200);
    expect(res.body.summary).toMatchObject({ id, title: null, titleStatus: "pending" });
    expect(fake.calls).toHaveLength(0);
  });

  it("有内容 POST 返回 202，后台完成并通过列表读取 auto/ready", async () => {
    const fake = fakeTitleGenerator(["北京三日游"]);
    const world = await buildAuthedWorld({ titleGenerator: fake.generator });
    world.faux.setResponses([fauxAssistantMessage("好的", { stopReason: "stop" })]);
    const id = await createConversationWithMessage(world.app, world.admin.token);

    const res = await request(world.app)
      .post(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .expect(202);
    expect(res.body.summary).toMatchObject({ id, titleStatus: "generating" });

    await expect
      .poll(
        async () => {
          const list = await request(world.app)
            .get("/api/conversations")
            .set("Authorization", `Bearer ${world.admin.token}`);
          return list.body.conversations[0];
        },
        { interval: 1, timeout: 2_000 },
      )
      .toMatchObject({ id, title: "北京三日游", titleSource: "auto", titleStatus: "ready" });
    expect(fake.calls).toHaveLength(1);
  });

  it("生成中合并投影为 generating，且重复 POST 不重复调用模型", async () => {
    let release: (title: string) => void = () => {};
    const pending = new Promise<string>((resolve) => {
      release = resolve;
    });
    const fake = fakeTitleGenerator([]);
    fake.generator.generateTitle = () => pending;
    const world = await buildAuthedWorld({ titleGenerator: fake.generator });
    world.faux.setResponses([fauxAssistantMessage("好的", { stopReason: "stop" })]);
    const id = await createConversationWithMessage(world.app, world.admin.token);

    await request(world.app)
      .post(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .expect(202);
    await request(world.app)
      .post(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .expect(202);

    const list = await request(world.app)
      .get("/api/conversations")
      .set("Authorization", `Bearer ${world.admin.token}`);
    expect(list.body.conversations[0]).toMatchObject({ id, titleStatus: "generating" });

    release("最终标题");
  });

  it("PUT 保存人工标题，非法长度与空值 400，非本人 404", async () => {
    const fake = fakeTitleGenerator([]);
    const world = await buildAuthedWorld({ titleGenerator: fake.generator });
    const id = await createConversationWithMessage(world.app, world.admin.token);
    const alice = await createUser(world.app, world.admin.token, "alice", "alice-password-123");

    const put = await request(world.app)
      .put(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .send({ title: "  我的云南行程  " })
      .expect(200);
    expect(put.body.summary).toMatchObject({
      title: "我的云南行程",
      titleSource: "manual",
      titleStatus: "ready",
    });

    await request(world.app)
      .put(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .send({ title: "" })
      .expect(400);

    await request(world.app)
      .put(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ title: "越权改名" })
      .expect(404);

    await request(world.app)
      .post(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${alice.token}`)
      .expect(404);
  });

  it("标题与消息使用原子合并，后写入的聊天消息不覆盖标题", async () => {
    const fake = fakeTitleGenerator(["手动前自动标题"]);
    const world = await buildAuthedWorld({ titleGenerator: fake.generator });
    world.faux.setResponses([
      fauxAssistantMessage("第一轮回复", { stopReason: "stop" }),
      fauxAssistantMessage("第二轮回复", { stopReason: "stop" }),
    ]);
    const id = await createConversationWithMessage(world.app, world.admin.token, "第一轮");

    await request(world.app)
      .post(`/api/conversations/${id}/title`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .expect(202);
    await expect
      .poll(
        async () => {
          const messages = await request(world.app)
            .get(`/api/conversations/${id}/messages`)
            .set("Authorization", `Bearer ${world.admin.token}`);
          return messages.status;
        },
        { interval: 1, timeout: 2_000 },
      )
      .toBe(200);

    await request(world.app)
      .post(`/api/conversations/${id}/messages`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .send({ text: "第二轮消息" })
      .expect(200);

    const messages = await request(world.app)
      .get(`/api/conversations/${id}/messages`)
      .set("Authorization", `Bearer ${world.admin.token}`);
    expect(messages.body.messages).toHaveLength(4);

    const list = await request(world.app)
      .get("/api/conversations")
      .set("Authorization", `Bearer ${world.admin.token}`);
    expect(list.body.conversations[0]).toMatchObject({
      id,
      title: "手动前自动标题",
      titleStatus: "ready",
    });
  });
});
