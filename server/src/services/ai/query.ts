import { indexQuery } from "../../lib/search-vectors";
import { embeddingModel } from "../../config/vectors";
import { createEmbeddings } from "./embeddings";
import { answerQuestion, type ChatHistoryMessage } from "./ollama";

export async function runQuery(
  message: string,
  history: ChatHistoryMessage[],
  documentIds: string[],
  topK: number,
  startStage: (name: string) => void,
  namespace?: string,
) {
  startStage("embedding");
  const embedding = await createEmbeddings(message);
  startStage("pinecone");
  const result = await indexQuery(embedding, documentIds, topK, namespace);
  const sources = result.matches.flatMap(({ id, metadata, score }, index) => {
    const text = metadata?.text;
    if (!metadata || typeof text !== "string" || !text.trim()) return [];
    return [{
      rank: index + 1,
      chunkId: id,
      documentId: typeof metadata.documentId === "string" ? metadata.documentId : null,
      fileName: typeof metadata.source === "string" ? metadata.source : null,
      score: score ?? null,
      text,
    }];
  });
  if (!sources.length) return null;
  startStage("ollama");
  const context = sources.map(source => source.text).join("\n\n");
  const { answer, inference } = await answerQuestion(message, history, context);
  if (!answer) throw new Error("Empty model response");
  return { answer, sources, inference, embeddingModel };
}
