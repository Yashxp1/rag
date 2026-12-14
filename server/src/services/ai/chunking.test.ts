import { beforeEach, describe, expect, mock, test } from "bun:test";

type CreateManyArgs = {
  data: Array<{
    content: string;
    chunkIndex: number;
    page: null;
    documentId: string;
  }>;
};

const mockCreateMany = mock(async (_args: CreateManyArgs) => ({ count: 0 }));

const mockDeleteMany = mock(async () => ({ count: 0 }));

mock.module("../../config/prisma", () => ({
  prisma: {
    $transaction: (operations: Promise<unknown>[]) => Promise.all(operations),
    chunk: {
      deleteMany: mockDeleteMany,
      createMany: mockCreateMany,
    },
  },
}));

const { textSplitting } = await import("./chunking");

describe("textSplitting", () => {
  beforeEach(() => {
    mockCreateMany.mockClear();
    mockDeleteMany.mockClear();
  });

  test("returns empty array and skips DB write for empty or whitespace text", async () => {
    expect(await textSplitting("", "doc-1")).toEqual([]);
    expect(await textSplitting("   \n\t  ", "doc-1")).toEqual([]);
    expect(mockCreateMany).not.toHaveBeenCalled();
  });

  test("splits long text into chunks and saves them via Prisma", async () => {
    const longText = "A".repeat(2500);

    const chunks = await textSplitting(longText, "doc-123");

    expect(chunks.length).toBeGreaterThan(1);
    expect(mockDeleteMany).toHaveBeenCalledWith({ where: { documentId: "doc-123" } });
    expect(mockCreateMany).toHaveBeenCalledTimes(1);

    const callArg = mockCreateMany.mock.calls[0]?.[0] as CreateManyArgs;
    expect(callArg.data[0]).toEqual({
      content: chunks[0]!,
      chunkIndex: 0,
      page: null,
      documentId: "doc-123",
    });
  });

  test("returns empty array if Prisma throws an error", async () => {
    mockCreateMany.mockRejectedValueOnce(new Error("DB connection failed"));

    const result = await textSplitting("Some valid text", "doc-123");
    expect(result).toEqual([]);
  });
});
