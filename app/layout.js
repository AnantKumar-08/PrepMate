import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata = {
  title: {
    default: "PrepTrack — Plan Smarter. Study Better. Achieve More.",
    template: "%s · PrepTrack",
  },
  description:
    "PrepTrack turns exam syllabuses and study goals into a realistic daily plan, then tracks practice, revision and progress.",
  applicationName: "PrepTrack",
};

export const viewport = {
  themeColor: "#06080b",
  colorScheme: "dark",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:border focus:border-accent/50 focus:bg-panel focus:px-4 focus:py-2 focus:text-sm focus:text-ink"
        >
          Skip to content
        </a>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
