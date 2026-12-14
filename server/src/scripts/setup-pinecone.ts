import { Pinecone } from "@pinecone-database/pinecone";
import { embeddingDimensions, indexName } from "../config/vectors";

const pc = new Pinecone();
const { indexes } = await pc.listIndexes();
if (!indexes?.some((index) => index.name === indexName)) {
  console.log("Creating Pinecone index", indexName);
  await pc.createIndex({
    name: indexName,
    vectorType: "dense",
    dimension: embeddingDimensions,
    metric: "cosine",
    spec: { serverless: { cloud: "aws", region: "us-east-1" } },
    waitUntilReady: true,
    timeout: 120_000,
  });
}

const info = await pc.describeIndex(indexName);
if (
  info.vectorType !== "dense" ||
  info.dimension !== embeddingDimensions ||
  info.metric !== "cosine" ||
  info.embed
) {
  throw new Error(
    "Incompatible index. Set PINECONE_INDEX_NAME to a new name and rerun setup.",
  );
}
if (!info.status.ready)
  throw new Error("Index is still provisioning. Retry setup shortly.");
const stats = await pc.index(indexName).describeIndexStats();
console.log(
  indexName,
  info.status.state,
  info.vectorType,
  info.dimension,
  info.metric,
  "serverless" in info.spec ? info.spec.serverless.region : "",
  "records:",
  stats.totalRecordCount,
);
