import { embeddingDimensions, embeddingModel } from "../../config/vectors";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export const createEmbeddings = async (text: string) => {
  const result = await ai.models.embedContent({
    model: embeddingModel,
    contents: { role: "user", parts: [{ text }] },
    config: {
      outputDimensionality: embeddingDimensions,
    },
  });

  const values = result.embeddings?.[0]?.values;
  if (!values || values.length === 0) {
    throw new Error("Embedding generation returned no values");
  }

  return values;
};
