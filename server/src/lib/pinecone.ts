import { Pinecone } from "@pinecone-database/pinecone";

export const pc = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY as string,
});
const index = pc.index(process.env.PINECONE_INDEX_NAME || "rag-app");
export interface IEmbedding {
  id: string;
  values: number[];
  metadata: {
    text?: string;
    pageNo?: number;
    source?: string;
    documentId: string;
  };
}

export const storeEmbeddings = async (
  embeddings: IEmbedding[],
): Promise<void> => {
  if (!embeddings.length) throw new Error("No embeddings to store");
  await index.upsert({ records: embeddings.map(({ id, values, metadata }) => ({
    id, values, metadata: { ...metadata },
  })) });
};
