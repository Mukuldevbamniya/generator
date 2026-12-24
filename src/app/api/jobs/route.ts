import { eq } from "drizzle-orm";
import { db } from "@/db";
import { jobs } from "@/db/schema";
import { parseJobOptions } from "@/lib/options";
import { getJobs } from "@/lib/server/jobs";
import { kickQueue } from "@/lib/server/queue";

export const dynamic = "force-dynamic";

const MAX_WAITING = 20;

export async function POST(request: Request) {
  const parsed = parseJobOptions(await request.json().catch(() => null));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  const waiting = await db.$count(jobs, eq(jobs.status, "queued"));
  if (waiting >= MAX_WAITING) {
    return Response.json({ error: "There are too many videos waiting right now. Try again shortly." }, { status: 429 });
  }

  const [job] = await db.insert(jobs).values(parsed.value).returning({ id: jobs.id });
  kickQueue();
  return Response.json({ id: job.id }, { status: 201 });
}

/** Looks up the jobs this browser has created. Ids are unguessable and stored on the client. */
export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.get("ids")?.split(",") ?? [];
  return Response.json({ jobs: await getJobs(ids) });
}
