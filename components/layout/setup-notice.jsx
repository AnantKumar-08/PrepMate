import { ShieldCheck } from "lucide-react";

/**
 * Shown when the Supabase environment values are missing. Keeps the app
 * usable (no crash) while the user finishes setup.
 */
export default function SetupNotice() {
  return (
    <div className="rounded-xl border border-line bg-panel/70 p-6 sm:p-8">
      <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
      </span>
      <h1 className="text-xl font-semibold tracking-tight text-ink">Connect Supabase to continue</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        Authentication and saved data need a Supabase project. Add these values to{" "}
        <code className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-xs text-ink">
          .env.local
        </code>{" "}
        in the project root, run the SQL migrations, then restart the server.
      </p>
      <pre className="mt-4 overflow-x-auto rounded-lg border border-line bg-canvas/80 p-4 font-mono text-xs leading-relaxed text-ink-muted">
        {`NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable or anon key>`}
      </pre>
      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        Use the public publishable key (or the legacy anon key). Never use the service-role key
        in a NEXT_PUBLIC_ variable. Full steps are in SETUP.md.
      </p>
    </div>
  );
}
