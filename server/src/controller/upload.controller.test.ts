import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { Request, Response } from "express";

const mockUploadToBucket = mock(async () => ({ path: "uploads/test-file.pdf" }));
const mockUploadQueueAdd = mock(async () => ({}));
const mockExtractFramesQueueAdd = mock(async () => ({}));

const mockPrisma = {
  document: {
    create: mock(async () => ({
      id: "doc-1",
      filetype: "application/pdf",
      name: "123-test.pdf",
      storagePath: "uploads/test-file.pdf",
      status: "QUEUED",
    })),
  },
  chat: {
    findUnique: mock(async () => null as unknown),
    create: mock(async () => ({ id: "chat-new", title: "test.pdf" })),
  },
  chatDocument: {
    create: mock(async () => ({
      id: "cd-1",
      chatId: "chat-new",
      documentId: "doc-1",
    })),
  },
};

mock.module("../config/supabase", () => ({
  uploadToBucket: mockUploadToBucket,
}));

mock.module("../config/prisma", () => ({
  prisma: mockPrisma,
}));

mock.module("../queues/queues", () => ({
  uploadQueue: { add: mockUploadQueueAdd },
  extractFramesQueue: { add: mockExtractFramesQueueAdd },
}));

const { uploadFile } = await import("./upload.controller");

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

describe("upload.controller", () => {
  beforeEach(() => {
    mockUploadToBucket.mockClear();
    mockUploadQueueAdd.mockClear();
    mockExtractFramesQueueAdd.mockClear();
    mockPrisma.document.create.mockClear();
    mockPrisma.chat.findUnique.mockClear();
    mockPrisma.chat.create.mockClear();
    mockPrisma.chatDocument.create.mockClear();
  });

  test("returns 400 when no file is provided", async () => {
    const req = { body: {}, query: {} } as unknown as Request;
    const res = createMockRes();

    await uploadFile(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: "Please provide a file to upload",
    });
    expect(mockUploadToBucket).not.toHaveBeenCalled();
  });

  test("queues non-video documents to uploadQueue and returns 202", async () => {
    const req = {
      file: {
        originalname: "notes.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.from("pdf-bytes"),
      },
      body: {},
      query: {},
    } as unknown as Request;
    const res = createMockRes();

    await uploadFile(req, res);

    expect(res.statusCode).toBe(202);
    expect(res.body).toEqual({
      success: true,
      message: "File uploaded. Processing started.",
      documentId: "doc-1",
      chatId: "chat-new",
    });
    expect(mockUploadQueueAdd).toHaveBeenCalledTimes(1);
    expect(mockExtractFramesQueueAdd).not.toHaveBeenCalled();
  });

  test("queues video files to extractFramesQueue and returns 202", async () => {
    const req = {
      file: {
        originalname: "clip.mp4",
        mimetype: "video/mp4",
        buffer: Buffer.from("video-bytes"),
      },
      body: {},
      query: {},
    } as unknown as Request;
    const res = createMockRes();

    await uploadFile(req, res);

    expect(res.statusCode).toBe(202);
    expect(mockExtractFramesQueueAdd).toHaveBeenCalledTimes(1);
    expect(mockUploadQueueAdd).not.toHaveBeenCalled();
  });
});
