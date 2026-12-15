import type { Inspection } from "../types";
import { CopyButton } from "./Shared";

function duration(ms: number) {
  return ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(2) + " s";
}

export function Inspector({ data }: { data: Inspection }) {
  const { inference, sources, stagesMs } = data;
  return (
    <details className="inspection">
      <summary>
        Inspect retrieval &middot; {sources.length} {sources.length === 1 ? "passage" : "passages"} &middot; {duration(data.timeToAnswerMs)}
      </summary>
      <div className="inspectionHeading">
        <strong>Top K {data.topK} &middot; {inference.model}</strong>
        <CopyButton value={JSON.stringify(data, null, 2)} label="Copy inspection as JSON" />
      </div>
      <p>{data.embeddingModel} &middot; {inference.contextWindow.toLocaleString()} context tokens &middot; Thinking {inference.thinking ? "on" : "off"}</p>
      <dl>
        <div><dt>Embedding</dt><dd>{duration(stagesMs.embedding)}</dd></div>
        <div><dt>Pinecone</dt><dd>{duration(stagesMs.pinecone)}</dd></div>
        <div><dt>Ollama</dt><dd>{duration(stagesMs.ollama)}</dd></div>
      </dl>
      <p>Ollama took {duration(inference.loadMs)} to load, {duration(inference.promptMs)} to read {inference.promptTokens} tokens and {duration(inference.generationMs)} to generate {inference.generatedTokens} tokens.</p>
      <p>Passages sent with the question, ranked by similarity. Scores measure relevance to the query, not answer accuracy.</p>
      {sources.map(source => (
        <section key={source.chunkId}>
          <div className="inspectionHeading">
            <strong>#{source.rank} &middot; {source.fileName ?? "Unknown source"}</strong>
            <span>Score {source.score?.toFixed(4) ?? "unavailable"}</span>
          </div>
          <small>Chunk {source.chunkId}</small>
          <blockquote>{source.text}</blockquote>
        </section>
      ))}
    </details>
  );
}
