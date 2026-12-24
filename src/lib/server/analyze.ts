import { JobError, run } from "./process";
import { ffmpegPath } from "./storage";
import type { HeatPoint } from "./youtube";

const SAMPLE_RATE = 8000;
const BLOCKS_PER_SECOND = 10;
const BLOCK = SAMPLE_RATE / BLOCKS_PER_SECOND;
const CURVE_POINTS = 200;
/** Breathing room between two clips of the same length, so snapping never makes them overlap. */
const GAP_SECONDS = 2;

export type Moment = {
  duration: number;
  rank: number;
  start: number;
  score: number;
  replayRatio: number | null;
};

const mean = (values: ArrayLike<number>) => {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return values.length ? sum / values.length : 0;
};

/** Loudness (RMS) of every 100 ms of the soundtrack. Empty when the video has no audio. */
export async function readLoudness(source: string, signal: AbortSignal): Promise<number[]> {
  const levels: number[] = [];
  let carry: Buffer = Buffer.alloc(0);
  let sum = 0;
  let count = 0;
  try {
    await run(
      ffmpegPath(),
      ["-v", "error", "-i", source, "-map", "0:a:0", "-ac", "1", "-ar", String(SAMPLE_RATE), "-f", "s16le", "pipe:1"],
      {
        signal,
        timeoutMs: 20 * 60_000,
        onData: (chunk) => {
          const data = carry.length ? Buffer.concat([carry, chunk]) : chunk;
          const usable = data.length - (data.length % 2);
          for (let i = 0; i < usable; i += 2) {
            const sample = data.readInt16LE(i) / 32768;
            sum += sample * sample;
            if (++count === BLOCK) {
              levels.push(Math.sqrt(sum / BLOCK));
              sum = 0;
              count = 0;
            }
          }
          carry = data.subarray(usable);
        },
      },
    );
  } catch (error) {
    if (signal.aborted) throw error;
    if (/matches no streams/i.test(String(error))) return [];
    throw error;
  }
  return levels;
}

/** Per-second audio interest: how loud it is, plus how sharply it rose above the last few seconds. */
function audioSignal(loudness: number[], seconds: number): number[] {
  const db = Array.from({ length: seconds }, (_, s) => {
    const level = mean(loudness.slice(s * BLOCKS_PER_SECOND, (s + 1) * BLOCKS_PER_SECOND));
    return 20 * Math.log10(Math.max(level, 1e-4));
  });
  const sorted = [...db].sort((a, b) => a - b);
  const low = sorted[Math.floor(seconds * 0.1)];
  const high = sorted[Math.min(seconds - 1, Math.floor(seconds * 0.98))];
  const span = Math.max(high - low, 1);
  const energy = db.map((value) => Math.min(1, Math.max(0, (value - low) / span)));
  return energy.map((value, s) => {
    const before = energy.slice(Math.max(0, s - 8), s);
    const rise = before.length ? Math.max(0, value - mean(before)) : 0;
    return 0.7 * value + 0.3 * rise;
  });
}

/** Per-second replay interest from YouTube's "most replayed" graph. */
function replaySignal(heatmap: HeatPoint[], seconds: number): number[] {
  const points = heatmap.map((point) => ({ ...point }));
  // Nearly everyone plays the first moments, which inflates them. Hold them to the level that follows.
  const settled = points[Math.min(3, points.length - 1)].value;
  for (let i = 0; i < Math.min(3, points.length); i++) {
    points[i].value = Math.min(points[i].value, settled);
  }
  let index = 0;
  return Array.from({ length: seconds }, (_, s) => {
    while (index < points.length - 1 && points[index].end_time <= s + 0.5) index++;
    return points[index].value;
  });
}

function resample(signal: number[]): number[] {
  const count = Math.min(CURVE_POINTS, signal.length);
  const values = Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * signal.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * signal.length) / count));
    return mean(signal.slice(from, to));
  });
  const top = Math.max(...values, 1e-6);
  return values.map((value) => Math.round((value / top) * 1000) / 1000);
}

/** Moves a start time to the quietest instant nearby, so clips begin in a pause rather than mid-word. */
function snapToPause(start: number, latest: number, loudness: number[]): number {
  let best = start;
  let bestLevel = Infinity;
  for (let offset = -10; offset <= 10; offset++) {
    const candidate = start + offset / BLOCKS_PER_SECOND;
    if (candidate < 0 || candidate > latest) continue;
    const block = Math.round(candidate * BLOCKS_PER_SECOND);
    const nearby = loudness.slice(Math.max(0, block - 1), block + 2);
    if (nearby.length === 0) continue;
    const level = mean(nearby) + Math.abs(offset) * 1e-5;
    if (level < bestLevel) {
      bestLevel = level;
      best = candidate;
    }
  }
  return Math.round(best * 10) / 10;
}

export function findMoments(input: {
  heatmap: HeatPoint[];
  loudness: number[];
  videoDuration: number;
  durations: number[];
  clipsPerDuration: number;
}): { moments: Moment[]; curve: number[]; source: "replays" | "audio" } {
  const { heatmap, loudness, videoDuration, durations, clipsPerDuration } = input;
  const seconds = Math.max(1, Math.floor(videoDuration));
  const hasReplays = heatmap.length > 0;
  if (!hasReplays && loudness.length === 0) {
    throw new JobError("This video has no sound and no replay data, so there's nothing to rank its moments by.");
  }

  const audio = loudness.length ? audioSignal(loudness, seconds) : null;
  const replays = hasReplays ? replaySignal(heatmap, seconds) : null;
  const signal = Array.from({ length: seconds }, (_, s) => {
    if (replays && audio) return 0.75 * replays[s] + 0.25 * audio[s];
    return replays ? replays[s] : audio![s];
  });

  const sums = [0];
  for (const value of signal) sums.push(sums[sums.length - 1] + value);
  const peak = Math.max(...resamplePeaks(signal), 1e-6);
  const replayAverage = replays ? mean(replays) : 0;

  const moments: Moment[] = [];
  for (const duration of durations) {
    const windows = Array.from({ length: seconds - duration + 1 }, (_, start) => ({
      start,
      value: (sums[start + duration] - sums[start]) / duration,
    })).sort((a, b) => b.value - a.value);

    const chosen: number[] = [];
    for (const { start, value } of windows) {
      if (chosen.length === clipsPerDuration) break;
      if (chosen.some((other) => Math.abs(other - start) < duration + GAP_SECONDS)) continue;
      chosen.push(start);
      moments.push({
        duration,
        rank: chosen.length,
        start: snapToPause(start, videoDuration - duration, loudness),
        score: Math.min(100, Math.round((value / peak) * 100)),
        replayRatio:
          replays && replayAverage > 0
            ? Math.round((mean(replays.slice(start, start + duration)) / replayAverage) * 10) / 10
            : null,
      });
    }
  }
  return { moments, curve: resample(signal), source: hasReplays ? "replays" : "audio" };
}

/** Five-second averages, so one loud second doesn't set the scale every clip is scored against. */
function resamplePeaks(signal: number[]): number[] {
  return Array.from({ length: Math.ceil(signal.length / 5) }, (_, i) => mean(signal.slice(i * 5, i * 5 + 5)));
}
