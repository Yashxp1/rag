import { promisify } from "node:util";
import { execFile } from "node:child_process";

export async function transcribe(filePath: string) {
  const { WHISPER_PATH, WHISPER_MODEL_PATH } = process.env;
  if (!WHISPER_PATH || !WHISPER_MODEL_PATH) {
    throw new Error("Set WHISPER_PATH and WHISPER_MODEL_PATH for audio transcription");
  }
  const { stdout } = await promisify(execFile)(WHISPER_PATH, [
    "-m", WHISPER_MODEL_PATH, "-f", filePath, "-nt", "-np",
  ], {
    timeout: 1_800_000,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
    env: process.platform === "win32"
      ? { ...process.env, PATH: `${process.env.PATH};C:\\msys64\\ucrt64\\bin` }
      : process.env,
  });
  return stdout.trim();
}
