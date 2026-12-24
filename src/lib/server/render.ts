import { run } from "./process";
import { ffmpegPath } from "./storage";

type RenderInput = {
  source: string;
  output: string;
  poster: string;
  start: number;
  duration: number;
  width: number;
  height: number;
  fit: string;
  cropX: number;
  signal: AbortSignal;
};

function frameFilter({ width: w, height: h, fit, cropX }: RenderInput) {
  if (fit === "blur") {
    // Blur a small copy and scale it up: same look, far less work than blurring at full size.
    const sw = Math.max(2, Math.round(w / 8) * 2);
    const sh = Math.max(2, Math.round(h / 8) * 2);
    return [
      "[0:v:0]split=2[a][b]",
      `[a]scale=${sw}:${sh}:force_original_aspect_ratio=increase,crop=${sw}:${sh},gblur=sigma=10,eq=brightness=-0.08,scale=${w}:${h}[back]`,
      `[b]scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2[front]`,
      "[back][front]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30,format=yuv420p[v]",
    ].join(";");
  }
  // Crop before scaling so pixels outside the frame are never resized.
  return `[0:v:0]fps=30,crop='min(iw,ih*${w}/${h})':'min(ih,iw*${h}/${w})':(iw-ow)*${cropX.toFixed(4)}:(ih-oh)/2,scale=${w}:${h},setsar=1,format=yuv420p[v]`;
}

export async function renderClip(input: RenderInput) {
  const { source, output, poster, start, duration, signal } = input;
  await run(
    ffmpegPath(),
    [
      "-v", "error", "-y",
      "-ss", start.toFixed(2), "-t", String(duration), "-i", source,
      "-filter_complex", frameFilter(input),
      "-map", "[v]", "-map", "0:a:0?",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
      "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-ar", "48000",
      "-map_metadata", "-1", "-movflags", "+faststart",
      output,
    ],
    { signal, timeoutMs: 15 * 60_000 },
  );
  await run(
    ffmpegPath(),
    ["-v", "error", "-y", "-ss", "1", "-i", output, "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", "-q:v", "4", poster],
    { signal, timeoutMs: 60_000 },
  );
}
