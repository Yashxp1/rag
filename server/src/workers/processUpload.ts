import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IEmbedding } from "../lib/pinecone";

export interface Upload {
  documentId: string;
  storagePath: string;
  fileName: string;
  filetype: string;
}

type Status = "PROCESSING" | "FAILED" | "DONE";
export type Extract = (
  buffer: Buffer,
  temp: string,
  type: string,
) => Promise<string>;

interface Services {
  updateStatus: (id: string, status: Status) => Promise<unknown>;
  readUpload: (path: string) => Promise<Buffer>;
  textSplitting: (text: string, id: string) => Promise<string[]>;
  createEmbeddings: (text: string) => Promise<number[]>;
  storeEmbeddings: (batch: IEmbedding[]) => Promise<void>;
}

export async function processUpload(
  data: Upload,
  extract: Extract,
  services: Services,
) {
  const {
    updateStatus,
    readUpload,
    textSplitting,
    createEmbeddings,
    storeEmbeddings,
  } = services;
  const { documentId, storagePath, fileName, filetype } = data;
  let temp: string | undefined;
  try {
    await updateStatus(documentId, "PROCESSING");
    const buffer = await readUpload(storagePath);
    temp = await mkdtemp(join(tmpdir(), "rag-"));
    const text = await extract(buffer, temp, filetype);
    if (!text.trim()) throw new Error("No usable text extracted");

    const chunks = await textSplitting(text, documentId);
    if (!chunks.length) throw new Error("No chunks saved");
    let batch: IEmbedding[] = [];
    for (let i = 0; i < chunks.length; i += 5) {
      const records = await Promise.all(
        chunks.slice(i, i + 5).map(async (chunk, offset) => ({
          id: `${documentId}_${i + offset}`,
          values: await createEmbeddings(chunk),
          metadata: { text: chunk, source: fileName, documentId },
        })),
      );
      batch.push(...records);
      if (batch.length >= 100 || i + records.length === chunks.length) {
        await storeEmbeddings(batch);
        batch = [];
      }
    }
    await updateStatus(documentId, "DONE");
  } catch (error) {
    await updateStatus(documentId, "FAILED").catch(console.error);
    throw error;
  } finally {
    if (temp)
      await rm(temp, { recursive: true, force: true }).catch(console.error);
  }
}
