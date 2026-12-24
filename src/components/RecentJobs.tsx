"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { JobDto } from "@/lib/options";
import { readRecent } from "@/lib/recent";

function summary(job: JobDto) {
  if (job.status === "failed") return "Didn't finish";
  if (job.status === "queued") return "Waiting to start";
  if (job.status !== "done") return `In progress, ${job.progress}%`;
  return `${job.clips.length} ${job.clips.length === 1 ? "clip" : "clips"}, ${job.width}×${job.height}`;
}

export function RecentJobs() {
  const [jobs, setJobs] = useState<JobDto[]>([]);

  useEffect(() => {
    const ids = readRecent();
    if (ids.length === 0) return;
    let active = true;
    fetch(`/api/jobs?ids=${ids.join(",")}`)
      .then((response) => response.json())
      .then((data: { jobs?: JobDto[] }) => {
        if (active) setJobs(data.jobs ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (jobs.length === 0) return null;

  return (
    <section className="mt-16">
      <h2 className="text-2xl font-bold">Your videos</h2>
      <ul className="mt-5 grid gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
        {jobs.map((job) => (
          <li key={job.id} className="min-w-0">
            <Link href={`/jobs/${job.id}`} className="group block rounded-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://i.ytimg.com/vi/${job.videoId}/mqdefault.jpg`}
                alt=""
                loading="lazy"
                className="aspect-video w-full rounded-lg bg-mat-raised object-cover"
              />
              <p className="mt-3 line-clamp-2 font-semibold group-hover:underline">{job.title ?? "YouTube video"}</p>
              <p className="mt-1 text-sm tabular-nums text-muted">{summary(job)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
