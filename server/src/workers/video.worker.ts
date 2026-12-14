import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { extractAudio } from "../lib/extractAudio";
import { extractFrames } from "../lib/extractFrames";
import { transcribe } from "../lib/transcribe";
import { ollamaModel } from "../services/ai/ollama";
import { registerWorker } from "./ingest";

registerWorker("extract-frames", async (buffer, temp) => {
  const video = join(temp, "input");
  const audio = join(temp, "audio.wav");
  await writeFile(video, buffer);
  const sections: string[] = [];
  try {
    await extractAudio(video, audio);
    const transcript = await transcribe(audio);
    if (transcript) sections.push("Transcript\n" + transcript);
  } catch (error) {
    console.warn("Video audio unavailable", error);
  }
  try {
    await extractFrames(video, join(temp, "frame_%04d.jpg"));
    const frames = (await readdir(temp)).filter(f => f.endsWith(".jpg")).sort();
    for (let i = 0; i < frames.length; i += 4) {
      const paths = frames.slice(i, i + 4).map(f => join(temp, f));
      const summary = await ollamaModel("Describe these frames in sequence, including visible text.", [], "", paths);
      if (summary.trim()) sections.push("Visual description\n" + summary);
    }
  } catch (error) {
    console.warn("Video frames unavailable", error);
  }
  return sections.join("\n\n");
});
