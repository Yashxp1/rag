import { Worker } from "bullmq";
import { processUpload, type Upload, type Extract } from "./processUpload";
import { prisma } from "../config/prisma";
import { redis } from "../config/redis";
import { readUpload } from "../config/storage";
import { storeEmbeddings } from "../lib/pinecone";
import { textSplitting } from "../services/ai/chunking";
import { createEmbeddings } from "../services/ai/embeddings";

export function registerWorker(queue: string, extract: Extract) {
  const worker = new Worker<Upload>(queue, ({ data }) => processUpload(data, extract, {
    updateStatus: (id, status) => prisma.document.update({ where: { id }, data: { status } }),
    readUpload,
    textSplitting,
    createEmbeddings,
    storeEmbeddings,
  }), { connection: redis });
  worker.on("error", error => console.error(queue, error));
  worker.on("failed", (job, error) => console.error(queue, job?.id, error.message));
  return worker;
}
