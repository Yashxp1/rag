import { readdir, readFile, mkdir, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { index, type IEmbedding } from "../lib/pinecone";
import { parseDocument } from "../services/parsers/parseDocument";
import { splitChunks } from "../services/ai/chunking";
import { createEmbeddings } from "../services/ai/embeddings";
import { runQuery } from "../services/ai/query";
import type { ChatHistoryMessage } from "../services/ai/ollama";

const root = join(import.meta.dir, "../../evaluation");
type Case = {
  id: number;
  question: string;
  expected: string;
  evidence: string[];
  history?: ChatHistoryMessage[];
};
const cases: Case[] = JSON.parse(await readFile(join(root, "questions.json"), "utf8"));
const topK = Number(process.argv[2] ?? 5);
const selected = cases.filter(c => !process.argv[3] || c.id === Number(process.argv[3]));
if (!selected.length || !Number.isInteger(topK) || topK < 1 || topK > 10) {
  throw new Error(`Usage: bun run evaluate [topK 1-10] [question ID 1-${cases.length}]`);
}

const namespace = "eval-" + crypto.randomUUID();
const target = index.namespace(namespace);
const pdfDir = join(root, "pdfs");
const files = (await readdir(pdfDir)).filter(f => f.endsWith(".pdf")).sort();
if (!files.length) throw new Error("No evaluation PDFs found");
const records: IEmbedding[] = [];
for (const source of files) {
  const text = await parseDocument(await readFile(join(pdfDir, source)), "pdf");
  const chunks = await splitChunks(text);
  if (!chunks.length) throw new Error("No text extracted from " + source);
  for (const [i, text] of chunks.entries()) {
    records.push({
      id: source + "_" + i,
      metadata: { documentId: source, source, text },
      values: await createEmbeddings(text),
    });
  }
}
const report = join(root, "runs", Date.now() + "-k" + topK + ".jsonl");
await mkdir(join(root, "runs"), { recursive: true });
console.log("Report", report);
try {
  await target.upsert({ records });
  // Wait for all evaluation chunks to be searchable before measuring retrieval.
  for (let attempt = 0; ; attempt++) {
    const probe = await target.query({ vector: records[0]!.values, topK: records.length });
    if (probe.matches.length === records.length) break;
    if (attempt >= 30) throw new Error("Evaluation index did not become ready");
    await Bun.sleep(1000);
  }
  for (const item of selected) {
    const start = performance.now();
    const stagesMs: Record<string, number> = {};
    let previous = start;
    let stage = "";
    function mark(next: string) {
      const now = performance.now();
      if (stage) stagesMs[stage] = Math.round(now - previous);
      stage = next;
      previous = now;
    }
    const result = await runQuery(item.question, item.history ?? [], files, topK, mark, namespace);
    mark("done");
    const missing = item.evidence.filter(quote => !result?.sources.some(s => s.text.replace(/\s+/g, " ").includes(quote)));
    const row = { ...item, topK, result, missing, stagesMs, timeToAnswerMs: Math.round(previous - start) };
    await appendFile(report, JSON.stringify(row) + "\n");
    console.log(item.id, item.question, result?.answer ?? "No passages", { missing });
  }
} finally {
  await target.deleteMany({ ids: records.map(r => r.id) });
}
