import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { clips, jobs, type JobRow } from "@/db/schema";
import { KEEP_DAYS, formatTime, type JobStatus } from "../options";
import { findMoments, readLoudness } from "./analyze";
import { JobError } from "./process";
import { renderClip } from "./render";
import { clipPath, jobDir, posterPath, removeJobFiles } from "./storage";
import { downloadVideo, fetchInfo } from "./youtube";

type QueueState = {
  running: boolean;
  dirty: boolean;
  recovered: boolean;
  active: { jobId: string; controller: AbortController } | null;
};

// Route handlers can be bundled separately, so the queue lives on globalThis to stay a single instance.
const globalForQueue = globalThis as typeof globalThis & { __clipQueue?: QueueState };
const queue = (globalForQueue.__clipQueue ??= { running: false, dirty: false, recovered: false, active: null });

const ACTIVE: JobStatus[] = ["fetching", "downloading", "analyzing", "rendering"];

/** Starts the worker if it is idle. Jobs run one at a time because encoding uses every core. */
export function kickQueue() {
  queue.dirty = true;
  if (queue.running) return;
  queue.running = true;
  void work()
    .catch((error) => console.error("[clips] queue stopped", error))
    .finally(() => {
      queue.running = false;
    });
}

export function cancelJob(jobId: string) {
  if (queue.active?.jobId === jobId) queue.active.controller.abort();
}

async function work() {
  if (!queue.recovered) {
    // Anything still marked active was interrupted by a restart, so start it over.
    await db.update(jobs).set({ status: "queued", progress: 0 }).where(inArray(jobs.status, ACTIVE));
    queue.recovered = true;
  }
  while (queue.dirty) {
    queue.dirty = false;
    for (;;) {
      const [job] = await db.select().from(jobs).where(eq(jobs.status, "queued")).orderBy(asc(jobs.createdAt)).limit(1);
      if (!job) break;
      await removeExpired().catch((error) => console.error("[clips] cleanup failed", error));
      await processJob(job);
    }
  }
}

async function removeExpired() {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
  const expired = await db
    .delete(jobs)
    .where(and(lt(jobs.createdAt, cutoff), inArray(jobs.status, ["done", "failed"])))
    .returning({ id: jobs.id });
  for (const { id } of expired) await removeJobFiles(id);
}

async function processJob(job: JobRow) {
  const controller = new AbortController();
  const { signal } = controller;
  queue.active = { jobId: job.id, controller };
  const dir = jobDir(job.id);

  const update = async (values: Partial<JobRow>) => {
    const rows = await db.update(jobs).set(values).where(eq(jobs.id, job.id)).returning({ id: jobs.id });
    // The job was deleted while it was starting up, so there is nothing left to work for.
    if (rows.length === 0) controller.abort();
  };

  try {
    await removeJobFiles(job.id);
    await mkdir(dir, { recursive: true });
    await db.delete(clips).where(eq(clips.jobId, job.id));

    await update({ status: "fetching", progress: 2, error: null, notice: null });
    const info = await fetchInfo(job.videoId, dir, signal);
    await update({ title: info.title, channel: info.channel, videoDuration: info.duration });

    const usable = job.durations.filter((d) => d <= info.duration);
    const skipped = job.durations.filter((d) => d > info.duration);
    if (usable.length === 0) {
      throw new JobError(
        info.duration < 15
          ? `This video is only ${Math.floor(info.duration)} seconds long. It needs to be at least 15 seconds.`
          : `This video is only ${formatTime(info.duration)} long. Choose a shorter clip length.`,
      );
    }

    await update({ status: "downloading", progress: 8 });
    let shown = 8;
    const source = await downloadVideo(job.videoId, dir, info.duration, signal, (fraction) => {
      const next = 8 + Math.floor(fraction * 37);
      if (next >= shown + 2) {
        shown = next;
        update({ progress: next }).catch(() => {});
      }
    });

    await update({ status: "analyzing", progress: 48 });
    const loudness = await readLoudness(source, signal);
    const { moments, curve, source: signalSource } = findMoments({
      heatmap: info.heatmap,
      loudness,
      videoDuration: info.duration,
      durations: usable,
      clipsPerDuration: job.clipsPerDuration,
    });

    const notices: string[] = [];
    if (skipped.length) {
      notices.push(`Skipped ${skipped.join(" and ")} second clips because the video is only ${formatTime(info.duration)} long.`);
    }
    if (moments.length < usable.length * job.clipsPerDuration) {
      notices.push("The video is too short to fit every clip you asked for without overlaps, so there are fewer.");
    }
    await update({ status: "rendering", progress: 55, curve, signalSource, notice: notices.join(" ") || null });

    const name =
      info.title
        .normalize("NFKD")
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/[\s_-]+/g, "-")
        .toLowerCase()
        .slice(0, 50)
        .replace(/^-|-$/g, "") || job.videoId;

    const waiting = [...moments];
    let completed = 0;
    const renderNext = async (): Promise<void> => {
      const moment = waiting.shift();
      if (!moment) return;
      const id = randomUUID();
      const output = clipPath(job.id, id);
      await renderClip({
        source,
        output,
        poster: posterPath(job.id, id),
        start: moment.start,
        duration: moment.duration,
        width: job.width,
        height: job.height,
        fit: job.fit,
        cropX: job.cropX,
        signal,
      });
      await db.insert(clips).values({
        id,
        jobId: job.id,
        ...moment,
        filename: `${name}-${moment.duration}s-${moment.rank}.mp4`,
        size: (await stat(output)).size,
      });
      completed++;
      await update({ progress: 55 + Math.round((completed / moments.length) * 44) });
      return renderNext();
    };
    // Two at a time keeps every core busy, since part of each encode is single-threaded.
    const workers = await Promise.allSettled([renderNext(), renderNext()].map((worker) =>
      worker.catch((error) => {
        waiting.length = 0;
        throw error;
      }),
    ));
    const failure = workers.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
    signal.throwIfAborted();
    await update({ status: "done", progress: 100 });
  } catch (error) {
    if (signal.aborted) {
      await removeJobFiles(job.id);
      return;
    }
    console.error(`[clips] job ${job.id} failed`, error);
    await update({
      status: "failed",
      error: error instanceof JobError ? error.message : "Something went wrong while making the clips. Try again.",
    });
  } finally {
    queue.active = null;
    // The full download is large and no longer needed once clips are cut.
    const leftovers = await readdir(dir).catch(() => [] as string[]);
    for (const file of leftovers) {
      if (/^(source|info|cookies)\./.test(file)) await rm(path.join(/*turbopackIgnore: true*/ dir, file), { force: true });
    }
  }
}
