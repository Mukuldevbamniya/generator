import { eq } from "drizzle-orm";
import { db } from "@/db";
import { jobs } from "@/db/schema";
import { isFinished } from "@/lib/options";
import { getJob, isUuid } from "@/lib/server/jobs";
import { cancelJob, kickQueue } from "@/lib/server/queue";
import { removeJobFiles } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const job = await getJob((await params).id);
  if (!job) return Response.json({ error: "These clips no longer exist." }, { status: 404 });
  // Picks work back up if the server restarted mid-job.
  if (!isFinished(job.status)) kickQueue();
  return Response.json({ job });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "These clips no longer exist." }, { status: 404 });
  await db.delete(jobs).where(eq(jobs.id, id));
  cancelJob(id);
  await removeJobFiles(id);
  return new Response(null, { status: 204 });
}
