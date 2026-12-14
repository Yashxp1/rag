import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { extractAudio } from "../lib/extractAudio";
import { transcribe } from "../lib/transcribe";
import { parseDocument } from "../services/parsers/parseDocument";
import { registerWorker } from "./ingest";

registerWorker("uploads", async (buffer, temp, type) => {
  if (!type.startsWith("audio/")) return parseDocument(buffer, type);
  // Standard mono 16 kHz PCM WAV can go straight to whisper.cpp.
  if (buffer.length >= 44 && buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 16) === "WAVEfmt " && buffer.readUInt16LE(20) === 1 &&
      buffer.readUInt16LE(22) === 1 && buffer.readUInt32LE(24) === 16000 &&
      buffer.readUInt16LE(34) === 16) {
    const wav = join(temp, "input.wav");
    await writeFile(wav, buffer);
    return transcribe(wav);
  }
  const input = join(temp, "input");
  const output = join(temp, "audio.wav");
  await writeFile(input, buffer);
  await extractAudio(input, output);
  return transcribe(output);
});
