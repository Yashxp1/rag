import { describe, expect, mock, test } from "bun:test";

const mockParseOffice = mock(async () => ({
  toText: () => "mocked office content",
}));

mock.module("officeparser", () => ({
  parseOffice: mockParseOffice,
}));

const { parseDocument } = await import("./parseDocument");

describe("parseDocument", () => {
  test("decodes plain text and markdown buffers as UTF-8", async () => {
    const buffer = Buffer.from("Hello RAG world!", "utf-8");

    expect(await parseDocument(buffer, "txt")).toBe("Hello RAG world!");
    expect(await parseDocument(buffer, "MD")).toBe("Hello RAG world!");
    expect(await parseDocument(buffer, "text/plain")).toBe("Hello RAG world!");
    expect(await parseDocument(buffer, "text/markdown")).toBe(
      "Hello RAG world!",
    );
  });

  test("maps PDF and DOCX MIME types before calling parseOffice", async () => {
    const buffer = Buffer.from("fake-binary");

    const pdfResult = await parseDocument(buffer, "application/pdf");
    expect(pdfResult).toBe("mocked office content");
    expect(mockParseOffice).toHaveBeenCalledWith(buffer, {
      fileType: "pdf",
      extractAttachments: true,
      ocr: true,
    });

    await parseDocument(
      buffer,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(mockParseOffice).toHaveBeenCalledWith(buffer, {
      fileType: "docx",
      extractAttachments: true,
      ocr: true,
    });
  });
});
