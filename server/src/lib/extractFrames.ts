import { promisify } from "node:util";
import { execFile } from "node:child_process";

export async function extractFrames(input: string, output: string) {
  await promisify(execFile)(process.env.FFMPEG_PATH || "ffmpeg", [
    "-nostdin", "-loglevel", "error", "-protocol_whitelist", "file,pipe",
    "-i", input, "-vf", "fps=1/50:round=up,scale=768:-1", "-frames:v", "24",
    "-q:v", "5", output,
  ], { timeout: 300_000, windowsHide: true });
}
