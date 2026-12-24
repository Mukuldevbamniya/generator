import { ClipForm } from "@/components/ClipForm";
import { RecentJobs } from "@/components/RecentJobs";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
      <h1 className="mt-4 max-w-3xl text-[clamp(2rem,5vw,3.5rem)] font-extrabold leading-[1.05] tracking-tight text-balance [font-stretch:110%] sm:mt-8">
        Cut a YouTube video down to its best moments
      </h1>
      <p className="mt-4 max-w-xl text-lg text-muted">
        Clipmat finds the parts people replay most and cuts them into reels at the length and frame size you choose.
      </p>
      <ClipForm />
      <RecentJobs />
    </main>
  );
}
