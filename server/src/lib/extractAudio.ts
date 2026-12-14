import { promisify } from "node:util";
import { execFile } from "node:child_process";

export async function extractAudio(input: string, output: string) {
  await promisify(execFile)(process.env.FFMPEG_PATH || "ffmpeg", [
    "-nostdin", "-loglevel", "error", "-protocol_whitelist", "file,pipe",
    "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", output,
  ], { timeout: 300_000, windowsHide: true });
}
