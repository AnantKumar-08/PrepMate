import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  FileText,
  ListChecks,
  ShieldCheck,
} from "lucide-react";
import Brand from "@/components/brand";
import { buttonClass } from "@/components/ui/button";

const STEPS = [
  {
    icon: FileText,
    title: "Upload your syllabus",
    text: "Add a syllabus PDF for your exam or course. PrepTrack reads the text and proposes the structure.",
  },
  {
    icon: ListChecks,
    title: "Review and choose topics",
    text: "Check the extracted subjects, chapters and topics. Keep only what you plan to study.",
  },
  {
    icon: CalendarDays,
    title: "Approve a daily plan",
    text: "Get day-wise sessions built from your study hours, study days and deadline. Edit it before saving.",
  },
  {
    icon: BarChart3,
    title: "Track practice and revision",
    text: "Record mock tests, focus time and revisions. See what is strong and what needs work.",
  },
];

export default function LandingPage() {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-canvas">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="bg-grid absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />
        <div className="absolute -top-40 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-accent/[0.08] blur-3xl" />
        <div className="absolute bottom-0 right-0 h-80 w-80 rounded-full bg-azure/[0.05] blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 sm:px-6">
        <header className="flex h-16 items-center justify-between gap-4">
          <Brand />
          <nav aria-label="Account" className="flex items-center gap-2">
            <Link href="/auth/login" className={buttonClass({ variant: "ghost", size: "sm" })}>
              Sign in
            </Link>
            <Link href="/auth/signup" className={buttonClass({ size: "sm" })}>
              Get started
            </Link>
          </nav>
        </header>

        <main id="main-content" className="flex flex-1 flex-col justify-center py-16 sm:py-24">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/[0.06] px-3 py-1 text-xs font-medium text-accent">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              AI-powered study planning
            </p>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Plan smarter. Study better.{" "}
              <span className="text-gradient">Achieve more.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
              PrepTrack turns exam syllabuses and large study goals into a realistic day-wise plan.
              Choose your topics, approve the plan, then track daily tasks, mock tests, revision
              and focus time in one place.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/auth/signup" className={buttonClass({ size: "lg" })}>
                Create your account
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/auth/login"
                className={buttonClass({ variant: "secondary", size: "lg" })}
              >
                Sign in
              </Link>
            </div>
            <p className="mt-4 text-xs text-ink-faint">
              No card needed. Your data stays in your own account.
            </p>
          </div>

          <section aria-labelledby="how-it-works" className="mt-20">
            <h2
              id="how-it-works"
              className="text-xs font-medium uppercase tracking-[0.16em] text-ink-faint"
            >
              How PrepTrack works
            </h2>
            <ol className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li
                    key={step.title}
                    className="group relative rounded-xl border border-line bg-panel/60 p-5 transition-colors hover:border-line-strong"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-panel-2 text-accent">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="font-mono text-xs text-ink-faint">
                        0{index + 1}
                      </span>
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-ink">{step.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{step.text}</p>
                  </li>
                );
              })}
            </ol>
          </section>
        </main>

        <footer className="border-t border-line py-6 text-xs text-ink-faint">
          PrepTrack — a study planner for students preparing for exams and courses.
        </footer>
      </div>
    </div>
  );
}
