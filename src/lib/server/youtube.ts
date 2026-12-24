import { readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatTime } from "../options";
import { JobError, run } from "./process";
import { ffmpegPath, ytDlpPath } from "./storage";

const MAX_VIDEO_SECONDS = 4 * 60 * 60;

export type HeatPoint = { start_time: number; end_time: number; value: number };

export type VideoInfo = {
  title: string;
  channel: string | null;
  duration: number;
  heatmap: HeatPoint[];
};

function explain(error: unknown): Error {
  const text = error instanceof Error ? error.message : String(error);
  console.error("[clips] yt-dlp failed:", text);
  // Warnings can mention unrelated hiccups, so judge by the error lines when there are any.
  const reason = text.split("\n").filter((line) => line.startsWith("ERROR")).join("\n") || text;
  const rules: [RegExp, string][] = [
    [/not a bot|HTTP Error 429|too many requests/i, "YouTube is asking this server to prove it isn't a bot. Try again later, or add your YouTube cookies as the YOUTUBE_COOKIES secret."],
    [/private video/i, "This video is private. Only public or unlisted videos can be clipped."],
    [/confirm your age|age.restricted/i, "This video is age-restricted, so it can't be downloaded."],
    [/members.only|join this channel/i, "This video is for channel members only, so it can't be downloaded."],
    [/not available in your country|geo.?restrict/i, "This video isn't available in the server's region."],
    [/drm/i, "This video is copy-protected, so it can't be downloaded."],
    [/unavailable|removed|does not exist|terminated/i, "This video isn't available on YouTube. Check the link and try again."],
  ];
  for (const [pattern, message] of rules) {
    if (pattern.test(reason)) return new JobError(message);
  }
  return new JobError("YouTube didn't let us download this video. Try again, or try a different video.");
}

/**
 * YouTube often asks cloud servers to prove they aren't bots. Setting YOUTUBE_COOKIES to the contents of a
 * Netscape-format cookies.txt signs the downloader in. The file sits in the job folder and is removed with it.
 */
async function baseArgs(dir: string) {
  const args = ["--ignore-config", "--no-playlist", "--js-runtimes", `node:${process.execPath}`];
  const cookies = process.env.YOUTUBE_COOKIES?.trim();
  if (cookies) {
    const file = path.join(/*turbopackIgnore: true*/ dir, "cookies.txt");
    await writeFile(file, `${cookies}\n`, { mode: 0o600 });
    args.push("--cookies", file);
  }
  return args;
}

export async function fetchInfo(videoId: string, dir: string, signal: AbortSignal): Promise<VideoInfo> {
  const ytDlp = await ytDlpPath();
  let raw: string;
  try {
    raw = await run(ytDlp, [...(await baseArgs(dir)), "-J", `https://www.youtube.com/watch?v=${videoId}`], {
      signal,
      timeoutMs: 120_000,
    });
  } catch (error) {
    throw explain(error);
  }
  const info = JSON.parse(raw) as {
    title?: string;
    channel?: string;
    uploader?: string;
    duration?: number;
    live_status?: string;
    heatmap?: HeatPoint[] | null;
  };
  if (info.live_status === "is_live" || info.live_status === "is_upcoming") {
    throw new JobError("This is a live stream. Come back once it has ended and the recording is up.");
  }
  if (!info.duration) throw new JobError("YouTube didn't report a length for this video, so it can't be clipped.");
  if (info.duration > MAX_VIDEO_SECONDS) {
    throw new JobError(`This video is ${formatTime(info.duration)} long. The limit is 4 hours.`);
  }
  await writeFile(path.join(/*turbopackIgnore: true*/ dir, "info.json"), raw);
  return {
    title: info.title ?? "Untitled video",
    channel: info.channel ?? info.uploader ?? null,
    duration: info.duration,
    heatmap: info.heatmap ?? [],
  };
}

/** Downloads the full video and returns its path. Progress is 0 to 1. */
export async function downloadVideo(
  videoId: string,
  dir: string,
  duration: number,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
): Promise<string> {
  const ytDlp = await ytDlpPath();
  // "res" is the shorter side, so vertical Shorts are handled as well as landscape videos.
  const resolution = duration > 60 * 60 ? 720 : 1080;
  const args = [
    ...(await baseArgs(dir)),
    "--ffmpeg-location", ffmpegPath(),
    "-f", "bv*+ba/b",
    "-S", `res:${resolution},vcodec:h264,acodec:aac`,
    "--merge-output-format", "mkv",
    "--force-overwrites",
    "-N", "4",
    "--newline",
    "--progress",
    "--progress-template", "download:PROGRESS %(info.format_id)s %(progress._percent_str)s",
    "-o", path.join(/*turbopackIgnore: true*/ dir, "source.%(ext)s"),
  ];
  const options = () => {
    const formats: string[] = [];
    return {
      signal,
      timeoutMs: 45 * 60_000,
      onLine: (line: string) => {
        const match = /^PROGRESS (\S+)\s+([\d.]+)%/.exec(line.trim());
        if (!match) return;
        if (!formats.includes(match[1])) formats.push(match[1]);
        const fraction = Number(match[2]) / 100;
        // Video downloads first and is by far the larger file; audio follows.
        onProgress(formats.length === 1 ? fraction * 0.9 : 0.9 + fraction * 0.1);
      },
    };
  };

  try {
    await run(ytDlp, [...args, "--load-info-json", path.join(/*turbopackIgnore: true*/ dir, "info.json")], options());
  } catch (error) {
    if (signal.aborted) throw error;
    // Saved media links can expire; retry once with a fresh lookup.
    try {
      await run(ytDlp, [...args, `https://www.youtube.com/watch?v=${videoId}`], options());
    } catch (retryError) {
      throw explain(retryError);
    }
  }

  const files = (await readdir(dir)).filter((name) => /^source\.(mkv|mp4|webm)$/.test(name));
  for (const name of files) {
    const file = path.join(/*turbopackIgnore: true*/ dir, name);
    if ((await stat(file)).size > 0) return file;
  }
  throw new JobError("The download finished without a usable video file. Try again.");
}
