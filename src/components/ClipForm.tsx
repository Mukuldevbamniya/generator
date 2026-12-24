"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  DURATIONS,
  FRAME_PRESETS,
  MAX_CLIPS_PER_DURATION,
  MAX_FRAME,
  MIN_FRAME,
  isValidFrameSide,
  parseVideoId,
  type Fit,
} from "@/lib/options";
import { addRecent } from "@/lib/recent";
import { FramePreview } from "./FramePreview";

const FITS: { id: Fit; label: string; note: string }[] = [
  { id: "crop", label: "Fill the frame", note: "Crops the sides" },
  { id: "blur", label: "Show everything", note: "Blurs the empty space" },
];

export function ClipForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [durations, setDurations] = useState<number[]>([15, 30]);
  const [clipsPerDuration, setClipsPerDuration] = useState(2);
  const [frame, setFrame] = useState<string>("9:16");
  const [customWidth, setCustomWidth] = useState("1080");
  const [customHeight, setCustomHeight] = useState("1440");
  const [fit, setFit] = useState<Fit>("crop");
  const [cropX, setCropX] = useState(0.5);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const preset = FRAME_PRESETS.find((option) => option.id === frame);
  const width = preset?.width ?? Number(customWidth);
  const height = preset?.height ?? Number(customHeight);
  const frameValid = isValidFrameSide(width) && isValidFrameSide(height);
  const videoId = parseVideoId(url);
  const total = durations.length * clipsPerDuration;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!videoId) {
      setError("Paste a YouTube video link first. It should look like youtube.com/watch?v=… or youtu.be/…");
      return;
    }
    if (durations.length === 0) {
      setError("Choose at least one clip length.");
      return;
    }
    if (!frameValid) {
      setError(`Frame width and height must be between ${MIN_FRAME} and ${MAX_FRAME} pixels.`);
      return;
    }
    setError(null);
    setSending(true);
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, durations, clipsPerDuration, width, height, fit, cropX }),
      });
      const result = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error);
      addRecent(result.id);
      router.push(`/jobs/${result.id}`);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message && !(cause instanceof TypeError)
          ? cause.message
          : "Couldn't reach the server. Check your connection and try again.",
      );
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-12">
      <div className="grid min-w-0 content-start gap-9">
        <div>
          <label htmlFor="url" className="text-lg font-bold">
            YouTube link
          </label>
          <input
            id="url"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              setError(null);
            }}
            aria-invalid={url.trim() !== "" && !videoId}
            aria-describedby="url-note"
            placeholder="https://www.youtube.com/watch?v=…"
            className="mt-3 h-14 w-full rounded-xl bg-chalk px-4 text-lg text-ink placeholder:text-ink/60"
          />
          <p id="url-note" className={`mt-2 text-sm ${url.trim() && !videoId ? "text-alert" : "text-muted"}`}>
            {url.trim() && !videoId
              ? "That doesn't look like a YouTube video link."
              : "Public videos and Shorts up to 4 hours long. Use videos you own or have permission to reuse."}
          </p>
        </div>

        <Group title="Clip lengths" note="Choose one or more.">
          <div className="grid gap-2">
            {DURATIONS.map((duration) => {
              const checked = durations.includes(duration);
              return (
                <label key={duration} className="flex h-12 items-center rounded-lg has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-tape">
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() =>
                      setDurations((current) =>
                        checked ? current.filter((d) => d !== duration) : [...current, duration].sort((a, b) => a - b),
                      )
                    }
                  />
                  <span
                    className={`flex h-full items-center justify-between rounded-lg px-3 font-semibold tabular-nums transition-colors sm:px-4 ${
                      checked ? "bg-tape text-ink" : "bg-mat-raised text-chalk hover:bg-line"
                    }`}
                    style={{ width: `${(duration / 60) * 100}%` }}
                  >
                    <span className="whitespace-nowrap">{duration} s</span>
                    <Tick shown={checked} />
                  </span>
                </label>
              );
            })}
          </div>
        </Group>

        <Group title="Clips per length" note="Each one is a different moment, best first.">
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: MAX_CLIPS_PER_DURATION }, (_, i) => i + 1).map((count) => (
              <Choice key={count} name="count" checked={clipsPerDuration === count} onSelect={() => setClipsPerDuration(count)}>
                <span className="grid min-w-6 place-items-center font-semibold tabular-nums">{count}</span>
              </Choice>
            ))}
          </div>
        </Group>

        <Group title="Frame size">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FRAME_PRESETS.map((option) => (
              <Choice key={option.id} name="frame" checked={frame === option.id} onSelect={() => setFrame(option.id)}>
                <span className="block font-semibold tabular-nums">{option.id}</span>
                <span className="block text-sm">{option.use}</span>
              </Choice>
            ))}
            <Choice name="frame" checked={frame === "custom"} onSelect={() => setFrame("custom")}>
              <span className="block font-semibold">Custom</span>
              <span className="block text-sm">Your own pixels</span>
            </Choice>
          </div>
          {frame === "custom" ? (
            <div className="mt-4">
              <div className="flex items-end gap-3">
                <PixelInput label="Width" value={customWidth} onChange={setCustomWidth} />
                <span className="pb-3 text-muted">×</span>
                <PixelInput label="Height" value={customHeight} onChange={setCustomHeight} />
              </div>
              <p className={`mt-2 text-sm ${frameValid ? "text-muted" : "text-alert"}`}>
                Whole pixels from {MIN_FRAME} to {MAX_FRAME}.
              </p>
            </div>
          ) : null}
        </Group>

        <Group title="Fit">
          <div className="grid grid-cols-2 gap-2">
            {FITS.map((option) => (
              <Choice key={option.id} name="fit" checked={fit === option.id} onSelect={() => setFit(option.id)}>
                <span className="block font-semibold">{option.label}</span>
                <span className="block text-sm">{option.note}</span>
              </Choice>
            ))}
          </div>
        </Group>
      </div>

      <div className="min-w-0">
        <div className="grid gap-5 lg:sticky lg:top-6">
          <FramePreview
            videoId={videoId}
            width={frameValid ? width : 1080}
            height={frameValid ? height : 1920}
            fit={fit}
            cropX={cropX}
            onCropX={setCropX}
          />
          <div>
            <button
              type="submit"
              disabled={sending}
              className="h-14 w-full rounded-xl bg-tape px-6 text-lg font-bold text-ink transition-colors hover:bg-tape-deep disabled:opacity-70"
            >
              {sending ? "Starting…" : total > 0 ? `Make ${total} ${total === 1 ? "clip" : "clips"}` : "Make clips"}
            </button>
            <p role="alert" className="mt-3 text-sm text-alert empty:hidden">
              {error}
            </p>
          </div>
        </div>
      </div>
    </form>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-lg font-bold">{title}</legend>
      {note ? <p className="mt-1 text-sm text-muted">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}

function Choice(props: { name: string; checked: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <label
      className={`block min-h-12 rounded-lg px-4 py-3 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-tape ${
        props.checked ? "bg-tape text-ink" : "bg-mat-raised hover:bg-line"
      }`}
    >
      <input type="radio" name={props.name} checked={props.checked} onChange={props.onSelect} className="sr-only" />
      {props.children}
    </label>
  );
}

function PixelInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 4))}
        className="mt-1 block h-12 w-28 rounded-lg bg-chalk px-3 text-base tabular-nums text-ink"
      />
    </label>
  );
}

function Tick({ shown }: { shown: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className={`size-4 shrink-0 ${shown ? "" : "invisible"}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="m3 8.5 3.2 3.2L13 5" />
    </svg>
  );
}
