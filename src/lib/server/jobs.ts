import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clips, jobs, type ClipRow, type JobRow } from "@/db/schema";
import type { Fit, JobDto, JobStatus } from "../options";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

function toDto(job: JobRow, rows: ClipRow[]): JobDto {
  return {
    ...job,
    status: job.status as JobStatus,
    fit: job.fit as Fit,
    signalSource: job.signalSource as JobDto["signalSource"],
    createdAt: job.createdAt.toISOString(),
    clips: rows.map(({ id, duration, rank, start, score, replayRatio, filename, size }) => ({
      id,
      duration,
      rank,
      start,
      score,
      replayRatio,
      filename,
      size,
    })),
  };
}

export async function getJob(id: string): Promise<JobDto | null> {
  if (!isUuid(id)) return null;
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  if (!job) return null;
  const rows = await db.select().from(clips).where(eq(clips.jobId, id)).orderBy(asc(clips.duration), asc(clips.rank));
  return toDto(job, rows);
}

export async function getJobs(ids: string[]): Promise<JobDto[]> {
  const valid = ids.filter(isUuid).slice(0, 30);
  if (valid.length === 0) return [];
  const [jobRows, clipRows] = await Promise.all([
    db.select().from(jobs).where(inArray(jobs.id, valid)).orderBy(desc(jobs.createdAt)),
    db.select().from(clips).where(inArray(clips.jobId, valid)).orderBy(asc(clips.duration), asc(clips.rank)),
  ]);
  return jobRows.map((job) => toDto(job, clipRows.filter((clip) => clip.jobId === job.id)));
}
