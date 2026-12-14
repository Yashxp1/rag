import { Pinecone } from "@pinecone-database/pinecone";

import { indexName } from "../config/vectors";

export const index = new Pinecone().index(indexName);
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
