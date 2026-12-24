import { notFound } from "next/navigation";
import { JobView } from "@/components/JobView";
import { getJob } from "@/lib/server/jobs";

export const dynamic = "force-dynamic";

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const job = await getJob((await params).id);
  if (!job) notFound();
  return <JobView initial={job} />;
}
