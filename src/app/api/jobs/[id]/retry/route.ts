import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { jobs } from "@/db/schema";
import { isUuid } from "@/lib/server/jobs";
import { kickQueue } from "@/lib/server/queue";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const updated = isUuid(id)
    ? await db
        .update(jobs)
        .set({ status: "queued", progress: 0, error: null })
        .where(and(eq(jobs.id, id), eq(jobs.status, "failed")))
        .returning({ id: jobs.id })
    : [];
  if (updated.length === 0) return Response.json({ error: "This video can't be retried." }, { status: 409 });
  kickQueue();
  return Response.json({ ok: true });
}
