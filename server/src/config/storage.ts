import { mkdir, open, readFile, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";

const serverRoot = resolve(import.meta.dirname, "../..");

function uploadDirectory() {
  return resolve(serverRoot, process.env.UPLOAD_DIR || "uploads");
}

function uploadPath(key: string) {
  // Jobs and database rows contain a filename, never a filesystem path.
  if (!key || /[/\\:\0]/.test(key) || key === "." || key === "..") {
    throw new Error("Invalid upload filename");
  }
  return join(uploadDirectory(), key);
}

export async function saveUpload(bytes: Buffer, key: string) {
  const path = uploadPath(key);
  await mkdir(uploadDirectory(), { recursive: true, mode: 0o700 });
  const file = await open(path, "wx", 0o600);
  try {
    try {
      await file.writeFile(bytes);
    } finally {
      await file.close();
    }
  } catch (error) {
    await unlink(path).catch(console.error);
    throw error;
  }
  return key;
}

export async function readUpload(key: string) {
  return readFile(uploadPath(key));
}

export async function removeUpload(key: string) {
  return unlink(uploadPath(key));
}
