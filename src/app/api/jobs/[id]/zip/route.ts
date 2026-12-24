import { Readable } from "node:stream";
import archiver from "archiver";
import { getJob } from "@/lib/server/jobs";
import { clipPath } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const job = await getJob((await params).id);
  if (!job || job.status !== "done" || job.clips.length === 0) {
    return Response.json({ error: "There are no finished clips to download." }, { status: 404 });
  }

  // MP4 is already compressed, so store files as they are.
  const archive = archiver("zip", { store: true });
  archive.on("error", (error) => {
    console.error("[clips] zip failed", error);
    archive.destroy(error);
  });
  for (const clip of job.clips) {
    archive.file(clipPath(job.id, clip.id), { name: `${clip.duration}s/${clip.filename}` });
  }
  void archive.finalize().catch(() => {});

  const base = job.clips[0].filename.replace(/-\d+s-\d+\.mp4$/, "");
  return new Response(Readable.toWeb(archive) as ReadableStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${base}-clips.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
