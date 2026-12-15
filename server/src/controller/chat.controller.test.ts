import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { Request, Response } from "express";

const mockPrisma = {
  document: { findMany: mock(async () => [{ id: "doc-1" }]) },
  message: { createMany: mock(async () => ({ count: 2 })) },
  chat: {
    create: mock(async () => ({ id: "chat-1", title: "New Chat" })),
    findUnique: mock(async () => null as unknown),
    findMany: mock(async () => []),
  },
  chatDocument: {
    upsert: mock(async () => ({
      id: "cd-1",
      chatId: "chat-1",
      documentId: "doc-1",
    })),
    findMany: mock(async () => []),
  },
};

mock.module("../config/prisma", () => ({
  prisma: mockPrisma,
}));

const search = mock(async () => ({ matches: [
  { id: "doc-1_0", score: 0.87, metadata: { source: "sample.txt", documentId: "doc-1", text: "passage" } },
] }));
mock.module("../lib/search-vectors", () => ({ indexQuery: search }));

mock.module("../services/ai/embeddings", () => ({
  createEmbeddings: mock(async () => [0.1, 0.2, 0.3]),
}));

const model = mock(async () => ({ answer: "mocked reply", inference: { model: "test" } }));
mock.module("../services/ai/ollama", () => ({
  answerQuestion: model,
}));

const { sendMessage, createChat, getChatMessages, attachDocumentToChat } =
  await import("./chat.controller");

// Helper to create a minimal fake Express Response
function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe("chat.controller", () => {
  beforeEach(() => {
    model.mockClear();
    mockPrisma.chat.create.mockClear();
    mockPrisma.chat.findUnique.mockClear();
    mockPrisma.chatDocument.upsert.mockClear();
  });

  test("createChat defaults title to 'New Chat' and returns 201", async () => {
    const req = { body: {} } as Request;
    const res = createMockRes();

    await createChat(req, res);

    expect(mockPrisma.chat.create).toHaveBeenCalledWith({
      data: { title: "New Chat" },
    });
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({
      success: true,
      chat: { id: "chat-1", title: "New Chat" },
    });
  });

  test("getChatMessages returns 404 when chat does not exist", async () => {
    mockPrisma.chat.findUnique.mockResolvedValueOnce(null);
    const req = { params: { chatId: "missing-id" } } as unknown as Request;
    const res = createMockRes();

    await getChatMessages(req, res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({
      success: false,
      message: "Chat not found",
    });
  });

  test("attachDocumentToChat returns 400 if documentId is missing", async () => {
    const req = {
      params: { chatId: "chat-1" },
      body: {},
    } as unknown as Request;
    const res = createMockRes();

    await attachDocumentToChat(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: "chatId and documentId are required",
    });
    expect(mockPrisma.chatDocument.upsert).not.toHaveBeenCalled();
  });

  test.each([0, 11, 1.5, "5", null])("rejects invalid topK %p", async topK => {
    const res = createMockRes();
    await sendMessage({ body: { message: "question", topK } } as Request, res);
    expect(res.statusCode).toBe(400);
    expect(model).not.toHaveBeenCalled();
  });

  test("saves exactly the inspection returned to the client", async () => {
    const res = createMockRes();
    await sendMessage({ body: { message: "question", topK: 3 } } as Request, res);
    expect(search).toHaveBeenLastCalledWith([0.1, 0.2, 0.3], ["doc-1"], 3, undefined);
    const { inspection } = res.body as { inspection: unknown };
    expect(inspection).toMatchObject({
      topK: 3, inference: { model: "test" }, timeToAnswerMs: expect.any(Number),
      sources: [{ rank: 1, score: 0.87, chunkId: "doc-1_0", documentId: "doc-1", fileName: "sample.txt", text: "passage" }],
      stagesMs: { ollama: expect.any(Number) },
    });
    expect(mockPrisma.chat.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ messages: { create: [
        { role: "USER", content: "question" },
        { role: "ASSISTANT", content: "mocked reply", inspection },
      ] } }),
    });
  });

  test("rejects blank messages before retrieval", async () => {
    const res = createMockRes();
    await sendMessage({ body: { message: "  " } } as Request, res);
    expect(res.statusCode).toBe(400);
    expect(model).not.toHaveBeenCalled();
  });

  test("does not query unrelated documents when a chat has no ready documents", async () => {
    mockPrisma.chat.findUnique.mockResolvedValueOnce({ messages: [] });
    mockPrisma.document.findMany.mockResolvedValueOnce([]);
    const res = createMockRes();
    await sendMessage({ body: { message: "question", chatId: "c" } } as Request, res);
    expect(res.statusCode).toBe(409);
    expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
      where: { status: "DONE", chatDocuments: { some: { chatId: "c" } } },
      select: { id: true },
    });
    expect(model).not.toHaveBeenCalled();
  });

  test("loads latest ten messages and restores chronological order", async () => {
    mockPrisma.chat.findUnique.mockResolvedValueOnce({ messages: [
      { role: "ASSISTANT", content: "answer" }, { role: "USER", content: "first" },
    ] });
    const res = createMockRes();
    await sendMessage({ params: { chatId: "c" }, body: { message: "next" } } as unknown as Request, res);
    expect(res.statusCode).toBe(201);
    expect(mockPrisma.chat.findUnique).toHaveBeenCalledWith({
      where: { id: "c" },
      select: { messages: { take: 10, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { role: true, content: true } } },
    });
    expect(model).toHaveBeenCalledWith("next", [
      { role: "user", content: "first" }, { role: "assistant", content: "answer" },
    ], "passage");
  });

  test("new library chats retain their ready sources", async () => {
    const res = createMockRes();
    await sendMessage({ body: { message: "question" } } as Request, res);
    expect(res.statusCode).toBe(201);
    expect(mockPrisma.chat.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ chatDocuments: { create: [{ documentId: "doc-1" }] } }),
    });
  });

  test("reports query timings without logging question, passages or answer", async () => {
    const log = spyOn(console, "info").mockImplementation(() => {});
    try {
      await sendMessage({ body: { message: "private question" } } as Request, createMockRes());
      expect(log).toHaveBeenCalledWith("[RAG] Query", {
        status: 201,
        totalMs: expect.any(Number),
        stagesMs: expect.objectContaining({
          history: expect.any(Number),
          documents: expect.any(Number),
          embedding: expect.any(Number),
          pinecone: expect.any(Number),
          ollama: expect.any(Number),
          save: expect.any(Number),
        }),
      });
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/private question|passage|mocked reply/);
    } finally {
      log.mockRestore();
    }
  });
});
