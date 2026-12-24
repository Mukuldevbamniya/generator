import { chmod, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";
import { JobError } from "./process";

const root = process.env.CLIP_DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), ".clips");

export const jobDir = (jobId: string) => path.join(/*turbopackIgnore: true*/ root, "jobs", jobId);
export const clipPath = (jobId: string, clipId: string) => path.join(/*turbopackIgnore: true*/ jobDir(jobId), `${clipId}.mp4`);
export const posterPath = (jobId: string, clipId: string) => path.join(/*turbopackIgnore: true*/ jobDir(jobId), `${clipId}.jpg`);

export async function removeJobFiles(jobId: string) {
  await rm(jobDir(jobId), { recursive: true, force: true });
}

export function ffmpegPath(): string {
  if (!ffmpegStatic) throw new JobError("Video cutting isn't available on this server's platform.");
  return ffmpegStatic;
}

const YTDLP_BUILDS: Record<string, string> = {
  "linux-x64": "yt-dlp_linux",
  "linux-arm64": "yt-dlp_linux_aarch64",
  "darwin-x64": "yt-dlp_macos",
  "darwin-arm64": "yt-dlp_macos",
  "win32-x64": "yt-dlp.exe",
  "win32-arm64": "yt-dlp.exe",
};
const YTDLP_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Returns the yt-dlp binary, downloading the latest release when it is missing or a few days old.
 * YouTube changes often enough that a pinned copy stops working.
 */
export async function ytDlpPath(): Promise<string> {
  const executableName = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  const target = path.join(/*turbopackIgnore: true*/ root, "bin", executableName);
  const existing = await stat(target).catch(() => null);
  if (existing && Date.now() - existing.mtimeMs < YTDLP_MAX_AGE_MS) return target;

  const build = YTDLP_BUILDS[`${process.platform}-${process.arch}`];
  if (!build) throw new JobError("Downloading from YouTube isn't supported on this server's platform.");

  try {
    const response = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${build}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`yt-dlp download returned ${response.status}`);
    await mkdir(path.dirname(target), { recursive: true });
    const partial = `${target}.partial`;
    await writeFile(partial, Buffer.from(await response.arrayBuffer()));
    await chmod(partial, 0o755);
    await rename(partial, target);
  } catch (error) {
    if (existing) return target;
    console.error("[clips] could not install yt-dlp", error);
    throw new JobError("The YouTube downloader couldn't be set up. Check the server's connection and try again.");
  }
  return target;
}
