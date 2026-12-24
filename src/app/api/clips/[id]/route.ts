import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clips } from "@/db/schema";
import { isUuid } from "@/lib/server/jobs";
import { clipPath, posterPath } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

/** Serves a clip (with range support so players can seek), its poster (?poster) or a download (?download). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [clip] = isUuid(id) ? await db.select().from(clips).where(eq(clips.id, id)) : [];
  if (!clip) return new Response("Clip not found", { status: 404 });

  const query = new URL(request.url).searchParams;
  const poster = query.has("poster");
  const file = poster ? posterPath(clip.jobId, id) : clipPath(clip.jobId, id);
  const info = await stat(file).catch(() => null);
  if (!info) return new Response("Clip not found", { status: 404 });

  const headers = new Headers({
    "Content-Type": poster ? "image/jpeg" : "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=86400",
  });
  if (query.has("download")) headers.set("Content-Disposition", `attachment; filename="${clip.filename}"`);

  let start = 0;
  let end = info.size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, info.size - Number(range[2]));
    }
    if (start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
    }
    status = 206;
    headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, { status, headers });
}
