"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { KEEP_DAYS, formatTime, isFinished, type ClipDto, type JobDto, type JobStatus } from "@/lib/options";
import { removeRecent } from "@/lib/recent";
import { MomentChart } from "./MomentChart";

const STEPS: { status: JobStatus; label: string }[] = [
  { status: "fetching", label: "Look up the video" },
  { status: "downloading", label: "Download it" },
  { status: "analyzing", label: "Find the best moments" },
  { status: "rendering", label: "Cut the clips" },
];

const primary =
  "inline-flex h-12 items-center justify-center rounded-xl bg-tape px-5 font-bold text-ink transition-colors hover:bg-tape-deep";
const secondary =
  "inline-flex h-12 items-center justify-center rounded-xl bg-mat-raised px-5 font-semibold transition-colors hover:bg-line disabled:opacity-60";

export function JobView({ initial }: { initial: JobDto }) {
  const router = useRouter();
  const [job, setJob] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const finished = isFinished(job.status);

  useEffect(() => {
    if (finished) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetch(`/api/jobs/${initial.id}`, { cache: "no-store" });
        if (!active) return;
        if (response.status === 404) {
          router.refresh();
          return;
        }
        if (!response.ok) throw new Error("poll failed");
        const data = (await response.json()) as { job: JobDto };
        if (!active) return;
        setOffline(false);
        setJob(data.job);
      } catch {
        if (active) setOffline(true);
      }
      if (active) timer = setTimeout(poll, 1500);
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [finished, initial.id, router]);

  async function retry() {
    setBusy(true);
    setActionError(null);
    try {
      const response = await fetch(`/api/jobs/${job.id}/retry`, { method: "POST" });
      if (!response.ok) throw new Error("retry failed");
      setJob({ ...job, status: "queued", progress: 0, error: null, clips: [] });
    } catch {
      setActionError("Couldn't restart this video. Try again in a moment.");
    }
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    setActionError(null);
    try {
      const response = await fetch(`/api/jobs/${job.id}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) throw new Error("delete failed");
      removeRecent(job.id);
      router.push("/");
    } catch {
      setActionError("Couldn't delete these clips. Try again in a moment.");
      setBusy(false);
    }
  }

  const deleteLabel = finished ? "Delete" : "Cancel";

  return (
    <main className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
      <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="max-w-3xl text-[clamp(1.6rem,3.6vw,2.5rem)] font-extrabold leading-tight tracking-tight text-balance wrap-anywhere">
            {job.title ?? "Your YouTube video"}
          </h1>
          <p className="mt-2 tabular-nums text-muted">
            {[job.channel, job.videoDuration ? formatTime(job.videoDuration) : null, `${job.width}×${job.height} frame`]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          {job.status === "done" ? (
            <a href={`/api/jobs/${job.id}/zip`} className={primary}>
              Download all as ZIP
            </a>
          ) : null}
          {job.status === "failed" ? (
            <button type="button" onClick={retry} disabled={busy} className={primary}>
              Try again
            </button>
          ) : null}
          {finished ? (
            <Link href="/" className={secondary}>
              New video
            </Link>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => (confirming ? remove() : setConfirming(true))}
            onBlur={() => setConfirming(false)}
            className={secondary}
          >
            {confirming ? `Confirm ${deleteLabel.toLowerCase()}` : deleteLabel}
          </button>
        </div>
      </div>
      <p role="alert" className="mt-3 text-sm text-alert empty:hidden">
        {actionError}
      </p>

      <div className="mt-8">
        {job.status === "failed" ? (
          <section role="alert" className="max-w-2xl rounded-2xl bg-mat-deep p-6">
            <h2 className="text-lg font-bold text-alert">The clips weren&apos;t made</h2>
            <p className="mt-2">{job.error}</p>
          </section>
        ) : job.status === "done" ? (
          <Results job={job} />
        ) : (
          <Progress job={job} offline={offline} />
        )}
      </div>
    </main>
  );
}

function Progress({ job, offline }: { job: JobDto; offline: boolean }) {
  const current = STEPS.findIndex((step) => step.status === job.status);
  const status = job.status === "queued" ? "Waiting to start" : STEPS[current].label;

  return (
    <section className="grid gap-8 rounded-2xl bg-mat-deep p-5 sm:p-8 md:grid-cols-[280px_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`https://i.ytimg.com/vi/${job.videoId}/mqdefault.jpg`}
        alt=""
        className="aspect-video w-full rounded-lg bg-mat-raised object-cover"
      />
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-lg font-bold" aria-live="polite">
            {status}
          </p>
          <p className="tabular-nums text-muted">{job.progress}%</p>
        </div>
        <div
          role="progressbar"
          aria-label="Progress"
          aria-valuenow={job.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-3 h-3 overflow-hidden rounded bg-mat"
        >
          <div className="h-full bg-tape transition-[width] duration-700" style={{ width: `${job.progress}%` }} />
        </div>
        <ol className="mt-6 grid gap-2">
          {STEPS.map((step, i) => (
            <li
              key={step.status}
              aria-current={i === current ? "step" : undefined}
              className={i === current ? "font-semibold" : "text-muted"}
            >
              {step.label}
              {i < current ? ", done" : ""}
              {step.status === "rendering" && i === current && job.clips.length > 0
                ? `, ${job.clips.length} finished`
                : ""}
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-muted">
          {offline
            ? "Lost the connection to the server. Reconnecting…"
            : "You can close this page. The clips will be listed on the home page in this browser."}
        </p>
      </div>
    </section>
  );
}

function Results({ job }: { job: JobDto }) {
  const [filter, setFilter] = useState<number | null>(null);
  const lengths = [...new Set(job.clips.map((clip) => clip.duration))];
  const shown = filter === null ? job.clips : job.clips.filter((clip) => clip.duration === filter);
  const wide = job.width > job.height;

  return (
    <div className="grid gap-10">
      {job.notice ? <p className="max-w-2xl text-tape">{job.notice}</p> : null}
      {job.curve && job.videoDuration ? (
        <MomentChart curve={job.curve} videoDuration={job.videoDuration} clips={shown} source={job.signalSource} />
      ) : null}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-2xl font-bold">
            {job.clips.length} {job.clips.length === 1 ? "clip" : "clips"}
          </h2>
          {lengths.length > 1 ? (
            <div role="group" aria-label="Filter by length" className="flex flex-wrap gap-2">
              {[null, ...lengths].map((length) => (
                <button
                  key={length ?? "all"}
                  type="button"
                  aria-pressed={filter === length}
                  onClick={() => setFilter(length)}
                  className={`h-11 rounded-lg px-4 font-semibold tabular-nums transition-colors ${
                    filter === length ? "bg-tape text-ink" : "bg-mat-raised hover:bg-line"
                  }`}
                >
                  {length === null ? "All" : `${length} s`}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <ul className={`mt-6 grid gap-x-6 gap-y-10 ${wide ? "md:grid-cols-2" : "grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4"}`}>
          {shown.map((clip) => (
            <ClipCard key={clip.id} clip={clip} job={job} />
          ))}
        </ul>
        <p className="mt-10 text-sm text-muted">
          Clips are kept for {KEEP_DAYS} days. The score compares each clip with the strongest moment in this video.
        </p>
      </section>
    </div>
  );
}

function ClipCard({ clip, job }: { clip: ClipDto; job: JobDto }) {
  return (
    <li id={`clip-${clip.id}`} className="min-w-0 scroll-mt-6">
      <video
        controls
        playsInline
        preload="none"
        poster={`/api/clips/${clip.id}?poster`}
        src={`/api/clips/${clip.id}`}
        aria-label={`${clip.duration} second clip starting at ${formatTime(clip.start)}`}
        className="w-full rounded-lg bg-mat-deep"
        style={{ aspectRatio: `${job.width} / ${job.height}` }}
      />
      <div className="mt-3 flex items-baseline justify-between gap-3 tabular-nums">
        <h3 className="font-bold">
          {clip.duration} s, pick {clip.rank}
        </h3>
        <p className="text-sm">Score {clip.score}</p>
      </div>
      <p className="mt-1 text-sm tabular-nums text-muted">
        <a
          href={`https://www.youtube.com/watch?v=${job.videoId}&t=${Math.floor(clip.start)}s`}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2 hover:text-chalk"
        >
          {formatTime(clip.start)} to {formatTime(clip.start + clip.duration)}
        </a>
        {clip.replayRatio && clip.replayRatio > 1 ? `, replayed ${clip.replayRatio}× the average` : ""}
      </p>
      <a href={`/api/clips/${clip.id}?download`} className={`${secondary} mt-3 w-full`}>
        Download {(clip.size / 1_000_000).toFixed(1)} MB
      </a>
    </li>
  );
}
