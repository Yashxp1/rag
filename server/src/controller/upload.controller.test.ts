import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { Request, Response } from "express";

import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readUpload, saveUpload } from "../config/storage";

const mockUploadQueueAdd = mock(async () => ({}));
const mockExtractFramesQueueAdd = mock(async () => ({}));

const mockPrisma = {
  document: {
    updateMany: mock(async () => ({ count: 1 })),
    create: mock(async () => ({
      id: "doc-1",
      filetype: "application/pdf",
      name: "123-test.pdf",
      storagePath: "uploads/test-file.pdf",
      status: "QUEUED",
      chatDocuments: [{ chatId: "chat-new" }],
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
  const previousDir = process.env.UPLOAD_DIR;
  let directory: string;
  afterEach(async () => {
    if (previousDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousDir;
    await rm(directory, { recursive: true, force: true });
  });

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "rag-test-"));
    process.env.UPLOAD_DIR = directory;
    mockUploadQueueAdd.mockClear();
    mockExtractFramesQueueAdd.mockClear();
    mockPrisma.document.create.mockClear();
    mockPrisma.chat.findUnique.mockClear();
    mockPrisma.chat.create.mockClear();
    mockPrisma.chatDocument.create.mockClear();
  });

  test("rejects traversal and never overwrites an existing upload", async () => {
    await expect(readUpload("../outside")).rejects.toThrow("Invalid upload filename");
    await expect(readUpload("..\\outside")).rejects.toThrow("Invalid upload filename");
    await saveUpload(Buffer.from("original"), "file.txt");
    await expect(saveUpload(Buffer.from("replacement"), "file.txt")).rejects.toThrow();
    expect((await readUpload("file.txt")).toString()).toBe("original");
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
    expect(await readdir(directory)).toEqual([]);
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
    const [key] = await readdir(directory);
    expect(key).toMatch(/^[a-f0-9-]+\.pdf$/);
    expect(await readUpload(key!)).toEqual(Buffer.from("pdf-bytes"));
    expect(mockUploadQueueAdd).toHaveBeenCalledWith(
      "process-document", expect.objectContaining({ storagePath: key }), expect.anything(),
    );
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

  const request = {
    file: { originalname: "notes.md", mimetype: "application/octet-stream", buffer: Buffer.from("test") },
  };

  test("rejects a missing target before storing anything", async () => {
    const res = createMockRes();
    await uploadFile({ ...request, body: { chatId: "missing" } } as unknown as Request, res);
    expect(res.statusCode).toBe(404);
    expect(await readdir(directory)).toEqual([]);
  });

  test("removes the uploaded object when the database write fails", async () => {
    mockPrisma.document.create.mockRejectedValueOnce(new Error("database unavailable"));
    const res = createMockRes();
    await uploadFile(request as unknown as Request, res);
    expect(res.statusCode).toBe(502);
    expect(await readdir(directory)).toEqual([]);
    expect(mockUploadQueueAdd).not.toHaveBeenCalled();
  });

  test("marks the document failed when queue submission fails", async () => {
    mockUploadQueueAdd.mockRejectedValueOnce(new Error("queue unavailable"));
    const res = createMockRes();
    await uploadFile(request as unknown as Request, res);
    expect(res.statusCode).toBe(502);
    expect(mockPrisma.document.updateMany).toHaveBeenCalledWith({
      where: { id: "doc-1", status: "QUEUED" }, data: { status: "FAILED" },
    });
  });
});
