import { describe, test, mock, expect, beforeEach } from "bun:test";
import { existsSync } from "node:fs";

import { processUpload, type Extract } from "./processUpload";

const update = mock(async (_id: string, _status: string) => ({}));
const store = mock(async (_batch: unknown[]) => {});
const split = mock(async () => ["text"]);
const job = { data: { documentId: "doc", storagePath: "file", fileName: "test.txt", filetype: "text/plain" } };
const processJob = (extract: Extract) => processUpload(job.data, extract, {
  updateStatus: update,
  readUpload: async () => Buffer.alloc(1),
  createEmbeddings: async () => [1],
  storeEmbeddings: store,
  textSplitting: split,
});
const statuses = () => update.mock.calls.map(([, status]) => status);

describe("ingestion worker", () => {
  beforeEach(() => {
    update.mockClear();
    store.mockClear();
  });

  test("empty extraction fails the job and removes the temporary folder", async () => {
    let directory = "";
    const extract: Extract = async (_, temp) => {
      directory = temp;
      return " ";
    };
    await expect(processJob(extract)).rejects.toThrow("No usable text");
    expect(statuses()).toEqual(["PROCESSING", "FAILED"]);
    expect(directory).toBeTruthy();
    expect(existsSync(directory)).toBe(false);
    expect(store).not.toHaveBeenCalled();
  });

  test("vector storage failures propagate to the queue", async () => {
    store.mockRejectedValueOnce(new Error("index offline"));
    await expect(processJob(async () => "hello")).rejects.toThrow("index offline");
    expect(statuses()).toEqual(["PROCESSING", "FAILED"]);
  });

  test("flushes a final partial batch before completing", async () => {
    split.mockResolvedValueOnce(Array.from({ length: 103 }, () => "chunk"));
    await processJob(async () => "hello");
    expect(store.mock.calls.map(([batch]) => batch.length)).toEqual([100, 3]);
    expect(store.mock.calls[1]?.[0][2]).toMatchObject({ id: "doc_102", metadata: { documentId: "doc" } });
    expect(statuses()).toEqual(["PROCESSING", "DONE"]);
  });
});
