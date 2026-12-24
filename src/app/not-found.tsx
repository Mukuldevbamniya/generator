import Link from "next/link";
import { KEEP_DAYS } from "@/lib/options";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight">These clips aren&apos;t here</h1>
      <p className="mt-3 max-w-lg text-muted">
        They were deleted, or they&apos;re more than {KEEP_DAYS} days old. You can make them again from the same link.
      </p>
      <Link href="/" className="mt-6 inline-flex h-12 items-center rounded-xl bg-tape px-5 font-bold text-ink hover:bg-tape-deep">
        Make new clips
      </Link>
    </main>
  );
}
