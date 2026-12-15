import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { prisma } from "../../config/prisma";


export function splitChunks(text: string) {
  return new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
  }).splitText(text);
}

export const textSplitting = async (text: string, documentId: string) => {
  try {
    if (!text || !text.trim()) {
      console.warn(`[Chunking] Empty or whitespace text provided for document ${documentId}`);
      return [];
    }

    const chunks = await splitChunks(text);

    if (!chunks || chunks.length === 0) {
      console.warn(`[Chunking] Splitter returned 0 chunks for document ${documentId}`);
      return [];
    }

    const chunkData = chunks.map((chunk, index) => ({
      content: chunk,
      chunkIndex: index,
      page: null,
      documentId: documentId,
    }));

    // A stalled job can be delivered again. Replace its previous chunks atomically.
    await prisma.$transaction([
      prisma.chunk.deleteMany({ where: { documentId } }),
      prisma.chunk.createMany({ data: chunkData }),
    ]);

    return chunks;
  } catch (error) {
    console.error(`[Chunking Error] Failed for document ${documentId}:`, error);
    return [];
  }
};
