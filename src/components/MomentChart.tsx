import { formatTime, type ClipDto } from "@/lib/options";

type Props = {
  curve: number[];
  videoDuration: number;
  clips: ClipDto[];
  source: "replays" | "audio" | null;
};

/** The video's interest curve, with one lane per clip length showing where each clip was cut. */
export function MomentChart({ curve, videoDuration, clips, source }: Props) {
  const points = curve.map((value, i) => `${(i / Math.max(1, curve.length - 1)) * 1000},${100 - value * 96}`);
  const lanes = [...new Set(clips.map((clip) => clip.duration))];

  return (
    <section className="rounded-2xl bg-mat-deep p-5 sm:p-6">
      <h2 className="text-lg font-bold">Where the clips came from</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        {source === "replays"
          ? "Based on which parts viewers replay most on YouTube, plus peaks in the sound."
          : "YouTube has no replay data for this video, so moments were picked from peaks in the sound."}
      </p>
      <div className="ml-10 mt-5">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="block h-28 w-full" role="img" aria-label="Interest level across the video">
          <polygon points={`0,100 ${points.join(" ")} 1000,100`} className="fill-line" />
        </svg>
      </div>
      <div className="mt-2 grid gap-1.5">
        {lanes.map((duration) => (
          <div key={duration} className="flex items-center">
            <span className="w-10 shrink-0 text-xs tabular-nums text-muted">{duration} s</span>
            <div className="relative h-6 flex-1 rounded bg-mat">
              {clips
                .filter((clip) => clip.duration === duration)
                .map((clip) => (
                  <a
                    key={clip.id}
                    href={`#clip-${clip.id}`}
                    aria-label={`Go to ${duration} second clip ${clip.rank}, starting at ${formatTime(clip.start)}`}
                    className="absolute inset-y-0 min-w-1.5 rounded bg-tape hover:bg-chalk"
                    style={{ left: `${(clip.start / videoDuration) * 100}%`, width: `${(duration / videoDuration) * 100}%` }}
                  />
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className="ml-10 mt-2 flex justify-between text-xs tabular-nums text-muted">
        <span>0:00</span>
        <span>{formatTime(videoDuration)}</span>
      </div>
    </section>
  );
}
