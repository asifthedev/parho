import { BookOpen } from "lucide-react";

// Shown while the app or a screen loads. Also rendered by the server, so the first paint is never blank.
export default function LoadingScreen({ label = "Opening Parho…" }: { label?: string }) {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-5 bg-background" role="status" aria-live="polite">
      <span className="loading-book flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-[0_12px_30px_-12px_rgba(69,53,184,0.6)]">
        <BookOpen className="size-7" />
      </span>
      <span className="loading-bar h-1 w-40 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span className="block h-full w-1/3 rounded-full bg-primary" />
      </span>
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
    </div>
  );
}
