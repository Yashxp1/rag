import { index } from "./pinecone";

export const indexQuery = async (
  vectors: number[],
  documentIds: string[],
  topK = 5,
  namespace?: string,
) => {
  if (documentIds.length === 0) {
    return { matches: [] };
  }

  const filter = { documentId: { $in: documentIds } };

  const target = namespace ? index.namespace(namespace) : index;
  const queryResponse = await target.query({
    vector: vectors,
    topK,
    includeValues: false,
    includeMetadata: true,
    filter,
  });

  return queryResponse;
};
