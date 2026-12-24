"use client";

import { useRef, useState, type PointerEvent } from "react";
import type { Fit } from "@/lib/options";

type Props = {
  videoId: string | null;
  width: number;
  height: number;
  fit: Fit;
  cropX: number;
  onCropX: (value: number) => void;
};

const SOURCE_RATIO = 16 / 9;
const STAGE_HEIGHT = 400;

export function FramePreview({ videoId, width, height, fit, cropX, onCropX }: Props) {
  const drag = useRef<{ x: number; start: number } | null>(null);
  const [lowResFor, setLowResFor] = useState<string | null>(null);
  const ratio = width / height;
  const canPan = fit === "crop" && ratio < SOURCE_RATIO - 0.01;

  const thumbnail = videoId
    ? `https://i.ytimg.com/vi/${videoId}/${lowResFor === videoId ? "mqdefault" : "maxresdefault"}.jpg`
    : null;

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const overflow = box.height * SOURCE_RATIO - box.width;
    if (overflow <= 0) return;
    const next = drag.current.start - (event.clientX - drag.current.x) / overflow;
    onCropX(Math.min(1, Math.max(0, next)));
  }

  const image = (className: string, x = 0.5) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={thumbnail!}
      alt=""
      draggable={false}
      onLoad={(event) => {
        // YouTube answers with a 120px placeholder when there is no large thumbnail.
        if (event.currentTarget.naturalWidth <= 120) setLowResFor(videoId);
      }}
      onError={() => setLowResFor(videoId)}
      className={`absolute inset-0 size-full select-none ${className}`}
      style={{ objectPosition: `${x * 100}% 50%` }}
    />
  );

  return (
    <section aria-label="Frame preview" className="rounded-2xl bg-mat-deep p-5 sm:p-6">
      <div className="grid place-items-center" style={{ minHeight: STAGE_HEIGHT + 28 }}>
        <div className="w-full" style={{ maxWidth: STAGE_HEIGHT * ratio }}>
          <Measure>{width} px</Measure>
          <div className="relative">
            <div
              className={`relative w-full overflow-hidden bg-mat-raised ${canPan && thumbnail ? "cursor-grab touch-pan-y active:cursor-grabbing" : ""}`}
              style={{ aspectRatio: `${width} / ${height}` }}
              onPointerDown={(event) => {
                if (!canPan || !thumbnail) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX, start: cropX };
              }}
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              {thumbnail ? (
                fit === "blur" ? (
                  <>
                    {image("scale-110 object-cover blur-lg brightness-90")}
                    {image("object-contain")}
                  </>
                ) : (
                  image("object-cover", cropX)
                )
              ) : (
                <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted">
                  Paste a link to see it in this frame
                </p>
              )}
            </div>
          </div>
          <p className="mt-2 text-center text-xs tabular-nums text-muted">{height} px tall</p>
        </div>
      </div>

      {canPan ? (
        <label className="mt-4 block text-sm font-medium">
          Crop position
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(cropX * 100)}
            onChange={(event) => onCropX(Number(event.target.value) / 100)}
            aria-valuetext={`${Math.round(cropX * 100)}% from the left`}
            className="mt-2 block h-6 w-full"
          />
          <span className="flex justify-between text-xs font-normal text-muted">
            <span>Left</span>
            <span>Right</span>
          </span>
        </label>
      ) : null}
    </section>
  );
}

/** A dimension line, the way a drawing marks a measured edge. */
function Measure({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 flex h-4 items-center gap-2 text-xs tabular-nums text-muted">
      <span className="h-3 w-px bg-line" />
      <span className="-ml-2 h-px flex-1 bg-line" />
      <span className="whitespace-nowrap">{children}</span>
      <span className="-mr-2 h-px flex-1 bg-line" />
      <span className="h-3 w-px bg-line" />
    </div>
  );
}
