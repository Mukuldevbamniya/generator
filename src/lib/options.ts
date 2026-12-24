export const DURATIONS = [15, 30, 45, 60] as const;
export const MAX_CLIPS_PER_DURATION = 5;
export const MIN_FRAME = 240;
export const MAX_FRAME = 1920;
export const KEEP_DAYS = 7;

export const FRAME_PRESETS = [
  { id: "9:16", width: 1080, height: 1920, use: "Reels, Shorts, TikTok" },
  { id: "4:5", width: 1080, height: 1350, use: "Instagram feed" },
  { id: "1:1", width: 1080, height: 1080, use: "Square post" },
  { id: "16:9", width: 1920, height: 1080, use: "YouTube, X" },
] as const;

export type Fit = "crop" | "blur";

export type JobStatus =
  | "queued"
  | "fetching"
  | "downloading"
  | "analyzing"
  | "rendering"
  | "done"
  | "failed";

export type JobOptions = {
  videoId: string;
  durations: number[];
  clipsPerDuration: number;
  width: number;
  height: number;
  fit: Fit;
  cropX: number;
};

export type ClipDto = {
  id: string;
  duration: number;
  rank: number;
  start: number;
  score: number;
  replayRatio: number | null;
  filename: string;
  size: number;
};

export type JobDto = {
  id: string;
  videoId: string;
  title: string | null;
  channel: string | null;
  videoDuration: number | null;
  status: JobStatus;
  progress: number;
  error: string | null;
  notice: string | null;
  durations: number[];
  clipsPerDuration: number;
  width: number;
  height: number;
  fit: Fit;
  curve: number[] | null;
  signalSource: "replays" | "audio" | null;
  createdAt: string;
  clips: ClipDto[];
};

export function isFinished(status: JobStatus) {
  return status === "done" || status === "failed";
}

/** Pulls the 11-character video id out of any common YouTube link, or returns null. */
export function parseVideoId(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const [, first, second] = url.pathname.split("/");
    if (first === "watch") id = url.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(first)) id = second ?? null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function isValidFrameSide(value: number) {
  return Number.isInteger(value) && value >= MIN_FRAME && value <= MAX_FRAME;
}

type ParseResult = { ok: true; value: JobOptions } | { ok: false; error: string };

export function parseJobOptions(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "The request was empty." };
  }
  const data = body as Record<string, unknown>;

  const videoId = typeof data.url === "string" ? parseVideoId(data.url) : null;
  if (!videoId) {
    return { ok: false, error: "That isn't a YouTube video link. Copy it from the address bar or the Share button." };
  }

  const requested = Array.isArray(data.durations) ? data.durations : [];
  const durations = DURATIONS.filter((d) => requested.includes(d));
  if (durations.length === 0) {
    return { ok: false, error: "Choose at least one clip length." };
  }

  const clipsPerDuration = Number(data.clipsPerDuration);
  if (!Number.isInteger(clipsPerDuration) || clipsPerDuration < 1 || clipsPerDuration > MAX_CLIPS_PER_DURATION) {
    return { ok: false, error: `Clips per length must be between 1 and ${MAX_CLIPS_PER_DURATION}.` };
  }

  const width = Number(data.width);
  const height = Number(data.height);
  if (!isValidFrameSide(width) || !isValidFrameSide(height)) {
    return { ok: false, error: `Frame width and height must be between ${MIN_FRAME} and ${MAX_FRAME} pixels.` };
  }

  const cropX = Number(data.cropX ?? 0.5);
  return {
    ok: true,
    value: {
      videoId,
      durations,
      clipsPerDuration,
      // H.264 needs even dimensions.
      width: width - (width % 2),
      height: height - (height % 2),
      fit: data.fit === "blur" ? "blur" : "crop",
      cropX: Number.isFinite(cropX) ? Math.min(1, Math.max(0, cropX)) : 0.5,
    },
  };
}

export function formatTime(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
