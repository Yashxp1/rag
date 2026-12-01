import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { Request, Response } from "express";

const mockPrisma = {
  chat: {
    create: mock(async () => ({ id: "chat-1", title: "New Chat" })),
    findUnique: mock(async () => null as unknown),
    findMany: mock(async () => []),
  },
  chatDocument: {
    create: mock(async () => ({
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

mock.module("../lib/search-vectors", () => ({
  indexQuery: mock(async () => ({ matches: [] })),
}));

mock.module("../services/ai/embeddings", () => ({
  createEmbeddings: mock(async () => [0.1, 0.2, 0.3]),
}));

mock.module("../services/ai/ollama", () => ({
  ollamaModel: mock(async () => "mocked reply"),
}));

const { createChat, getChatMessages, attachDocumentToChat } =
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
    mockPrisma.chat.create.mockClear();
    mockPrisma.chat.findUnique.mockClear();
    mockPrisma.chatDocument.create.mockClear();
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
    expect(mockPrisma.chatDocument.create).not.toHaveBeenCalled();
  });
});
