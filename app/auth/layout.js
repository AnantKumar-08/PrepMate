import { ListChecks, ShieldCheck, Sparkles } from "lucide-react";
import Brand from "@/components/brand";

const POINTS = [
  {
    icon: Sparkles,
    title: "Syllabus to checklist",
    text: "Upload an exam syllabus and review the subjects, chapters and topics in it.",
  },
  {
    icon: ListChecks,
    title: "A plan that fits your time",
    text: "Daily tasks built around your study hours, study days and deadline.",
  },
  {
    icon: ShieldCheck,
    title: "Your data stays yours",
    text: "Private account, private files, and row-level security in the database.",
  },
];

export const metadata = {
  title: "Account",
};

export default function AuthLayout({ children }) {
  return (
    <div className="relative min-h-dvh bg-canvas">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="bg-grid absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />
        <div className="absolute -top-32 right-1/4 h-96 w-96 rounded-full bg-accent/[0.07] blur-3xl" />
        <div className="absolute bottom-0 left-0 h-80 w-80 rounded-full bg-azure/[0.06] blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-dvh w-full max-w-6xl flex-col lg:flex-row">
        <aside className="hidden flex-col justify-between px-10 py-12 lg:flex lg:w-[46%] xl:px-14">
          <Brand />
          <div className="max-w-md">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">
              Plan Smarter. Study Better. Achieve More.
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.14] tracking-tight text-ink">
              Exam preparation, turned into a clear daily plan.
            </h1>
            <ul className="mt-9 space-y-5">
              {POINTS.map((point) => {
                const Icon = point.icon;
                return (
                  <li key={point.title} className="flex gap-3.5">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-panel text-accent">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-ink">{point.title}</span>
                      <span className="mt-0.5 block text-sm leading-relaxed text-ink-muted">
                        {point.text}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="text-xs text-ink-faint">
            Your syllabus files are stored privately. AI features are optional.
          </p>
        </aside>

        <main id="main-content" className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-8 lg:hidden">
              <Brand />
            </div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
