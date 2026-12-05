"use client";

import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CloudCheck,
  FileText,
  Languages,
  LoaderCircle,
  LogOut,
  MoreVertical,
  Pencil,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { MAX_PDF_BYTES, type Usage, checkPdf, deleteBook, getUsage, pullBook, renameBook, uploadBook } from "@/lib/cloud";
import { errorKind, secondsSince, track } from "@/lib/analytics";
import { db, hashFile } from "@/lib/db";
import { formatBytes, usedShare } from "@/lib/limits";
import { playError, playSuccess, playTap } from "@/lib/sounds";
import type { Book } from "@/lib/types";
import { cn } from "@/lib/utils";
import Logo from "./Logo";
import type { SettingsSection } from "./Settings";
import UsagePanel from "./UsagePanel";

type LibraryProps = {
  // page: open on that page with its translation showing.
  onOpen: (id: string, page?: number) => void;
  name: string;
  email: string;
  sync: { label?: string; error?: string };
  // Only set for admins.
  onAdmin?: () => void;
  onSettings: (section?: SettingsSection) => void;
  onSignOut: () => void;
};

const pct = (b: Book) => (b.numPages ? Math.min(100, Math.round((b.lastPage / b.numPages) * 100)) : 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function Library({ onOpen, name, email, sync, onAdmin, onSettings, onSignOut }: LibraryProps) {
  const books = useLiveQuery(() => db.books.orderBy("openedAt").reverse().toArray(), []);
  const mine = books?.filter((b) => !b.shared);
  const shared = books?.filter((b) => b.shared);
  const current = mine?.[0];
  // null = idle; otherwise what the upload is doing and how far it is (0..1).
  const [progress, setProgress] = useState<{ label: string; value: number } | null>(null);
  const busy = progress !== null;
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const refreshUsage = useCallback(() => {
    getUsage().then(setUsage).catch(() => {});
  }, []);
  useEffect(refreshUsage, [refreshUsage]);

  async function addFile(file: File | undefined) {
    if (!file || busy) return;
    setError(null);
    const problem = await checkPdf(file);
    const sizeMb = Math.round(file.size / 104_857.6) / 10;
    if (problem) {
      track("upload_rejected", { reason: /large|space|left|storage/i.test(problem) ? "too_large" : "invalid_file", size_mb: sizeMb });
      playError();
      setError(problem);
      return;
    }
    setProgress({ label: "Reading your PDF…", value: 0.02 });
    const started = performance.now();
    track("upload_start", { size_mb: sizeMb });
    let id: string | null = null;
    let isNew = false;
    try {
      id = await hashFile(file);
      const existing = await db.books.get(id);
      isNew = !existing || !!existing.shared;
      // Instant answer when a new book clearly won't fit; the server checks again either way.
      if (isNew && usage && usage.storage.used + file.size > usage.storage.limit) {
        const left = Math.max(0, usage.storage.limit - usage.storage.used);
        isNew = false; // nothing was stored, nothing to clean up
        throw new Error(
          `This book needs ${formatBytes(file.size)}, but you have ${formatBytes(left)} of your ${formatBytes(usage.storage.limit)} left. Delete an old book to make room.`,
        );
      }
      const title = file.name.replace(/\.pdf$/i, "").trim().slice(0, 300) || "Untitled book";
      const book: Book & { file: Blob } = existing
        ? { ...existing, file, shared: false, openedAt: Date.now() }
        : { id, title, numPages: 0, lastPage: 1, addedAt: Date.now(), openedAt: Date.now(), file };
      await db.books.put(book);
      // Save it to the account before opening, so it's on every device.
      setProgress({ label: "Uploading your book…", value: 0.05 });
      await uploadBook(book, (f) => setProgress({ label: f < 1 ? "Uploading your book…" : "Checking the upload…", value: 0.05 + f * 0.9 }));
      playSuccess();
      track("book_upload", { size_mb: sizeMb, seconds: secondsSince(started), new_book: isNew });
      onOpen(id);
    } catch (err) {
      // Don't leave a book that never reached the cloud in the library or the account; it would retry forever
      // and keep holding storage.
      if (id && isNew) await deleteBook(id).catch(() => db.books.delete(id!));
      const msg = err instanceof Error ? err.message : "";
      track("upload_failed", {
        reason: /left of your|Delete an old book/i.test(msg) ? "user_storage_full" : /traffic/i.test(msg) ? "app_storage_full" : errorKind(err),
        size_mb: sizeMb,
      });
      playError();
      setError(err instanceof Error ? err.message : "Couldn't save the file. Please try again.");
      refreshUsage();
    } finally {
      setProgress(null);
    }
  }

  async function removeBook(id: string) {
    await deleteBook(id);
    track("book_delete");
    playTap();
    refreshUsage();
  }

  const chooseFile = () => fileInput.current?.click();

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1200px] items-center gap-4 px-4 py-3 sm:px-6">
          <Logo />
          <span className="flex-1" />
          <UserMenu name={name} email={email} onSettings={onSettings} onAdmin={onAdmin} onSignOut={onSignOut} />
        </div>
      </header>

      {/* One hidden file input for every "choose a PDF" button on the page. */}
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        disabled={busy}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          addFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <main className="mx-auto flex max-w-[1200px] flex-col gap-12 px-4 pt-8 pb-20 sm:px-6 sm:pt-10">
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          {current ? (
            <ContinueCard book={current} sync={sync} onOpen={onOpen} />
          ) : books && !sync.label ? (
            <WelcomeCard />
          ) : (
            <Card className="min-h-72 rounded-3xl p-8">
              <Skeleton className="h-full w-full rounded-2xl" />
            </Card>
          )}
          <AddBookCard
            progress={progress}
            error={error}
            usage={usage}
            onFile={addFile}
            onChoose={chooseFile}
            warnings={<UsagePanel usage={usage} onSettings={() => onSettings("keys")} showBar={false} />}
          />
        </section>

        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-[28px] font-bold tracking-[-0.02em]">My books</h2>
            {mine && (
              <span className="flex h-7 min-w-7 items-center justify-center rounded-full border bg-card px-2 text-[13px] font-semibold tabular-nums">
                {mine.length}
              </span>
            )}
            <span className="flex-1" />
            <SyncStatus sync={sync} />
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-5">
            {/* First sync on a new device: show where books will appear instead of an empty page. */}
            {(!books || (mine?.length === 0 && sync.label)) && [0, 1].map((i) => <BookSkeleton key={i} />)}
            {mine?.map((b, i) => <BookCard key={b.id} book={b} index={i} onOpen={onOpen} onDelete={removeBook} />)}
            <button
              type="button"
              onClick={chooseFile}
              disabled={busy}
              className="flex min-h-36 items-center justify-center gap-2.5 rounded-3xl border-[1.5px] border-dashed border-[#CFCBE9] text-[16px] font-semibold text-brand-ink transition-colors hover:bg-brand-soft/60 disabled:opacity-60"
            >
              <Plus className="size-5" />
              {mine?.length ? "Add another book" : "Add your first book"}
            </button>
          </div>
        </section>

        {shared && shared.length > 0 && (
          <section className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[28px] font-bold tracking-[-0.02em]">Public books</h2>
              <span className="text-[13px] text-muted-foreground">Shared with everyone on Parho</span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-5">
              {shared.map((b, i) => <BookCard key={b.id} book={b} index={i} onOpen={onOpen} />)}
            </div>
          </section>
        )}

        <HowItWorks />
      </main>
    </div>
  );
}

// ---------- Header ----------

function UserMenu({
  name,
  email,
  onSettings,
  onAdmin,
  onSignOut,
}: {
  name: string;
  email: string;
  onSettings: (section?: SettingsSection) => void;
  onAdmin?: () => void;
  onSignOut: () => void;
}) {
  const first = (name || email).trim().split(/\s+/)[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex items-center gap-2.5 rounded-full border bg-card py-1 pr-3 pl-1 transition-colors hover:bg-muted/60 data-[popup-open]:bg-muted/60"
          />
        }
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-[14px] font-bold text-brand-ink">
          {first.charAt(0).toUpperCase()}
        </span>
        <span className="max-w-32 truncate text-[14.5px] font-semibold max-sm:hidden">{first}</span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-72">
        <div className="flex flex-col gap-0.5 px-3 pt-2 pb-2.5">
          <span className="truncate text-[15px] font-bold">{name || first}</span>
          <span className="truncate text-[13.5px] text-muted-foreground">{email}</span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onSettings("keys")}>
          <SlidersHorizontal />
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onSettings("voice")}>
          <Volume2 />
          Voice settings
        </DropdownMenuItem>
        {onAdmin && (
          <DropdownMenuItem onClick={onAdmin}>
            <ShieldCheck />
            Admin dashboard
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onSignOut}>
          <LogOut />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SyncStatus({ sync }: { sync: { label?: string; error?: string } }) {
  if (sync.error) {
    return (
      <span className="flex items-center gap-1.5 text-[13px] text-destructive">
        <TriangleAlert className="size-4" />
        Couldn&apos;t sync: {sync.error}
      </span>
    );
  }
  if (sync.label) {
    return (
      <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" />
        {sync.label}
      </span>
    );
  }
  return null;
}

// ---------- Continue reading ----------

// A stand-in for a page: a title bar and a few lines, like the cover sketches in the design.
function PagePreview({ size = "lg", label }: { size?: "lg" | "sm"; label?: string }) {
  const lg = size === "lg";
  return (
    <span
      aria-hidden="true"
      className={cn("flex flex-none rounded-2xl bg-[#EEECE6]", lg ? "h-[248px] w-[186px] p-4 max-sm:hidden" : "h-[106px] w-[80px] rounded-xl p-2")}
    >
      <span className={cn("flex flex-1 flex-col bg-white shadow-sm", lg ? "gap-2 rounded-lg p-4" : "gap-1 rounded-md p-2")}>
        <span className={cn("rounded-full bg-foreground", lg ? "h-2.5 w-3/4" : "h-1.5 w-3/4")} />
        <span className={cn("rounded-full bg-foreground", lg ? "mb-3 h-2.5 w-1/2" : "mb-1.5 h-1.5 w-1/2")} />
        {[100, 90, 95, 60].map((w, i) => (
          <span key={i} className={cn("rounded-full bg-[#E3E1DA]", lg ? "h-1.5" : "h-1")} style={{ width: `${w}%` }} />
        ))}
        <span className="flex-1" />
        {label && <span className="text-[11px] text-muted-foreground">{label}</span>}
      </span>
    </span>
  );
}

function ContinueCard({ book, sync, onOpen }: { book: Book; sync: { label?: string; error?: string }; onOpen: (id: string, page?: number) => void }) {
  const local = useLiveQuery(() => db.translations.where("bookId").equals(book.id).count(), [book.id]);
  const translated = Math.max(local ?? 0, book.translated ?? 0);
  const percent = pct(book);
  const [editing, setEditing] = useState(false);

  return (
    <Card className="pop-in flex-row gap-7 rounded-3xl p-6 shadow-[0_24px_60px_-40px_rgba(30,20,60,0.35)] ring-1 ring-border sm:p-8">
      <PagePreview label="Page 1 preview" />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <span className="text-[13px] font-semibold tracking-[0.1em] text-brand-ink uppercase">Continue reading</span>
        {editing ? (
          <RenameForm book={book} onDone={() => setEditing(false)} large />
        ) : (
          <div className="flex items-start gap-3">
            <h1 className="line-clamp-2 text-[32px] leading-tight font-bold tracking-[-0.03em] sm:text-[40px]">{book.title}</h1>
            {!book.shared && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                aria-label="Rename book"
                className="mt-2.5 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Pencil className="size-5" />
              </button>
            )}
          </div>
        )}
        <p className="text-[17px] text-muted-foreground">
          You&apos;re on page {book.lastPage}
          {book.numPages ? ` of ${book.numPages}` : ""}.
        </p>
        <div className="flex flex-wrap gap-2">
          <Chip tone="brand" icon={<Languages />}>
            {plural(translated, "page")} translated
          </Chip>
          {book.numPages > 0 && <Chip icon={<FileText />}>{plural(book.numPages, "page")}</Chip>}
          {!sync.error && !sync.label && <Chip icon={<CloudCheck />}>Saved to your account</Chip>}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[14px] text-muted-foreground">
            <span>Reading progress</span>
            <span className="font-semibold text-foreground tabular-nums">{percent}%</span>
          </div>
          <span className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percent} aria-label="Reading progress">
            <span className="block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.max(percent, 2)}%` }} />
          </span>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button
            size="lg"
            className="group h-12 px-6 text-[15px] font-semibold"
            onClick={() => {
              playTap();
              onOpen(book.id);
            }}
          >
            Continue on page {book.lastPage}
            <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
          </Button>
          <TranslatedPages book={book} onOpen={onOpen} />
        </div>
      </div>
    </Card>
  );
}

function WelcomeCard() {
  return (
    <Card className="pop-in justify-center gap-4 rounded-3xl p-8 ring-1 ring-border sm:p-10">
      <span className="text-[13px] font-semibold tracking-[0.1em] text-brand-ink uppercase">English books, in your language</span>
      <h1 className="text-[36px] leading-[1.1] font-bold tracking-[-0.03em] sm:text-[44px]">Understand the page you&apos;re reading.</h1>
      <p className="max-w-[46ch] text-[16px] leading-relaxed text-muted-foreground">
        Add a PDF. Only the page you&apos;re on gets translated, and it&apos;s saved, so it opens instantly next time.
      </p>
    </Card>
  );
}

// Lists the pages that already have a translation; picking one opens the book there with the translation showing.
function TranslatedPages({ book, onOpen }: { book: Book; onOpen: (id: string, page?: number) => void }) {
  const pages = useLiveQuery(
    async () => (await db.translations.where("bookId").equals(book.id).primaryKeys()).map(([, p]) => p).sort((a, b) => a - b),
    [book.id],
  );
  const [loading, setLoading] = useState(false);
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        // Pages translated on another device aren't here yet: fetch them once.
        if (open && (pages?.length ?? 0) < (book.translated ?? 0)) {
          setLoading(true);
          pullBook(book.id)
            .catch(() => {})
            .finally(() => setLoading(false));
        }
      }}
    >
      <DropdownMenuTrigger render={<Button variant="outline" size="lg" className="h-12 border-primary/70 bg-card px-6 text-[15px] font-semibold hover:bg-brand-soft/60" />}>
        Translated pages
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
        {loading && (
          <div className="flex items-center gap-2 px-3 py-2.5 text-[13.5px] text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Loading…
          </div>
        )}
        {!loading && !pages?.length && (
          <div className="px-3 py-2.5 text-[13.5px] text-muted-foreground">No pages translated yet. Open the book and press Translate page.</div>
        )}
        {pages?.map((p) => (
          <DropdownMenuItem key={p} onClick={() => onOpen(book.id, p)}>
            <Languages />
            Page {p}
            {p === book.lastPage && <span className="ml-auto text-[12px] text-muted-foreground">You&apos;re here</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Chip({ icon, tone, children }: { icon: React.ReactNode; tone?: "brand"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "flex h-9 items-center gap-2 rounded-full px-3.5 text-[14px] font-medium [&_svg]:size-4",
        tone === "brand" ? "bg-brand-soft text-brand-ink" : "border bg-card text-foreground/80",
      )}
    >
      {icon}
      {children}
    </span>
  );
}

function RenameForm({ book, onDone, large }: { book: Book; onDone: () => void; large?: boolean }) {
  const [value, setValue] = useState(book.title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (value.trim() === book.title) return onDone();
    setSaving(true);
    setError(null);
    try {
      await renameBook(book.id, value);
      track("book_rename");
      playTap();
      onDone();
    } catch (err) {
      playError();
      setError(err instanceof Error ? err.message : "Couldn't rename the book.");
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="flex items-center gap-2">
        <input
          autoFocus
          value={value}
          maxLength={300}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onDone()}
          aria-label="Book title"
          className={cn(
            "min-w-0 flex-1 rounded-xl border bg-card px-3 font-bold outline-none focus:border-primary focus:ring-3 focus:ring-primary/15",
            large ? "h-14 text-[28px] tracking-[-0.02em]" : "h-10 text-[15px]",
          )}
        />
        <Button type="submit" size="icon-lg" aria-label="Save title" disabled={saving}>
          {saving ? <LoaderCircle className="animate-spin" /> : <Check />}
        </Button>
        <Button type="button" variant="ghost" size="icon-lg" aria-label="Cancel" onClick={onDone} disabled={saving}>
          <X />
        </Button>
      </div>
      {error && <p className="text-[13px] font-semibold text-destructive">{error}</p>}
    </form>
  );
}

// ---------- Add a book ----------

function AddBookCard({
  progress,
  error,
  usage,
  onFile,
  onChoose,
  warnings,
}: {
  progress: { label: string; value: number } | null;
  error: string | null;
  usage: Usage | null;
  onFile: (file: File | undefined) => void;
  onChoose: () => void;
  warnings: React.ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  const left = usage ? Math.max(0, usage.storage.limit - usage.storage.used) : null;
  const maxFile = left === null ? null : Math.min(left, MAX_PDF_BYTES);
  const share = usage ? usedShare(usage.storage.used, usage.storage.limit) : 0;

  return (
    <Card className="gap-5 rounded-3xl p-6 ring-1 ring-border sm:p-7">
      <h2 className="text-[24px] font-bold tracking-[-0.02em]">Add a book</h2>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFile(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed px-5 py-7 text-center transition-colors",
          dragging ? "border-primary bg-brand-soft" : "border-[#CFCBE9] bg-brand-soft/30",
        )}
      >
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand-ink">
          {progress ? <LoaderCircle className="size-6 animate-spin" /> : <Upload className="size-6" />}
        </span>
        <span className="text-[17px] font-bold">{progress ? progress.label : "Drop a PDF here"}</span>
        {progress ? (
          <span className="flex w-full max-w-64 flex-col gap-1.5" role="progressbar" aria-valuenow={Math.round(progress.value * 100)}>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${progress.value * 100}%` }} />
            </span>
            <span className="text-[12.5px] font-semibold text-muted-foreground tabular-nums">{Math.round(progress.value * 100)}%</span>
          </span>
        ) : (
          <>
            <span className="text-[14.5px] text-muted-foreground">Scanned PDFs work too</span>
            <Button size="lg" className="mt-1 h-12 w-full text-[15px] font-semibold" onClick={onChoose}>
              Choose PDF
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="fade-in text-[13.5px] font-semibold text-destructive">
          {error}
        </p>
      )}
      {maxFile !== null && (
        <p className="text-[13.5px] text-muted-foreground">
          Max file size: <strong className="text-foreground">{formatBytes(maxFile)}</strong>
          {maxFile < MAX_PDF_BYTES ? " (the space left in your account)" : ""}
        </p>
      )}
      <div className="flex flex-col gap-2 border-t pt-4">
        <div className="flex justify-between text-[14px]">
          <span className="text-muted-foreground">Storage</span>
          {usage ? (
            <span>
              <strong>{formatBytes(usage.storage.used)}</strong> <span className="text-muted-foreground">of {formatBytes(usage.storage.limit)}</span>
            </span>
          ) : (
            <Skeleton className="h-4 w-24" />
          )}
        </div>
        <span className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(share * 100)}>
          <span
            className={cn("block h-full rounded-full transition-[width] duration-500", share >= 1 ? "bg-destructive" : share >= 0.8 ? "bg-amber-500" : "bg-primary")}
            style={{ width: `${Math.max(share * 100, 2)}%` }}
          />
        </span>
      </div>
      {warnings}
    </Card>
  );
}

// ---------- Book cards ----------

function BookSkeleton() {
  return (
    <Card className="flex-row gap-4 rounded-3xl p-5 ring-1 ring-border" aria-hidden="true">
      <Skeleton className="h-[106px] w-[80px] flex-none rounded-xl" />
      <div className="flex flex-1 flex-col gap-2.5 pt-1">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3.5 w-1/2" />
        <span className="flex-1" />
        <Skeleton className="h-1.5 w-full" />
      </div>
    </Card>
  );
}

type BookCardProps = {
  book: Book;
  index: number;
  onOpen: (id: string, page?: number) => void;
  // Only for the user's own books; public books from others can't be renamed or deleted.
  onDelete?: (id: string) => Promise<void>;
};

function BookCard({ book, index, onOpen, onDelete }: BookCardProps) {
  const local = useLiveQuery(() => db.translations.where("bookId").equals(book.id).count(), [book.id]);
  // Books not opened on this device yet have no local pages, so use the cloud's count too.
  const translated = Math.max(local ?? 0, book.translated ?? 0);
  const percent = pct(book);
  const [mode, setMode] = useState<"view" | "rename" | "delete">("view");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const open = () => {
    playTap();
    onOpen(book.id);
  };

  async function confirmDelete() {
    if (!onDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(book.id);
    } catch (err) {
      playError();
      setDeleteError(err instanceof Error ? err.message : "Couldn't delete the book.");
      setDeleting(false);
    }
  }

  return (
    <Card
      className="pop-in relative gap-0 rounded-3xl p-0 ring-1 ring-border transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-28px_rgba(30,20,60,0.4)]"
      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
    >
      {mode === "delete" && (
        <div
          role="alertdialog"
          aria-label={`Delete ${book.title}?`}
          className="fade-in absolute inset-0 z-20 flex flex-col justify-center gap-3 rounded-[inherit] bg-card/97 p-5 backdrop-blur"
        >
          <p className="text-[15px] font-bold">Delete &ldquo;{book.title}&rdquo;?</p>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            The PDF, its translations and chats are deleted from your account and every device. This frees{" "}
            {book.file ? formatBytes(book.file.size) : "its space"} of storage.
          </p>
          {deleteError && <p className="text-[13px] font-semibold text-destructive">{deleteError}</p>}
          <div className="flex gap-2">
            <Button variant="destructive" size="sm" className="font-semibold" onClick={confirmDelete} disabled={deleting}>
              {deleting ? <LoaderCircle className="animate-spin" /> : <Trash2 />}
              {deleting ? "Deleting…" : "Delete"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setMode("view")} disabled={deleting}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-stretch gap-4 p-5">
        <button type="button" onClick={open} aria-label={`Open ${book.title}`} className="rounded-xl">
          <PagePreview size="sm" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {mode === "rename" ? (
            <RenameForm book={book} onDone={() => setMode("view")} />
          ) : (
            <button type="button" onClick={open} className="line-clamp-2 pr-8 text-left text-[17px] font-bold tracking-[-0.01em] hover:underline">
              {book.title}
            </button>
          )}
          <span className="text-[14px] text-muted-foreground">
            Page {book.lastPage}
            {book.numPages ? ` of ${book.numPages}` : ""} · {percent}% read
          </span>
          <span className="text-[14px] text-muted-foreground">
            {plural(translated, "page")} translated
            {book.public && <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-[11.5px] font-semibold text-brand-ink">Public</span>}
          </span>
          <span className="flex-1" />
          <span aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(percent, 3)}%` }} />
          </span>
        </div>
      </div>

      <div className="absolute top-3 right-3">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={`More for ${book.title}`}
                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground data-[popup-open]:bg-muted"
              />
            }
          >
            <MoreVertical className="size-[18px]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-52">
            <DropdownMenuItem onClick={open}>
              <BookOpen />
              Open
            </DropdownMenuItem>
            {onDelete && (
              <>
                <DropdownMenuItem onClick={() => setMode("rename")}>
                  <Pencil />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setMode("delete")}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </Card>
  );
}

// ---------- How it works ----------

const STEPS = [
  { title: "Open a PDF", text: "Any English book. Scanned pages work too." },
  { title: "Translate the page you're on", text: "You get it in everyday Roman Urdu. No waiting for the whole book." },
  { title: "Come back anytime", text: "Translated pages are saved and open instantly." },
];

function HowItWorks() {
  return (
    <section className="rounded-3xl border bg-card p-6 sm:p-8">
      <h2 className="mb-6 text-[13px] font-semibold tracking-[0.1em] text-brand-ink uppercase">How Parho works</h2>
      <ol className="grid gap-6 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4">
            <span className="flex size-9 flex-none items-center justify-center rounded-full bg-brand-soft text-[14px] font-bold text-brand-ink">
              {i + 1}
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-[17px] font-semibold">{s.title}</span>
              <span className="text-[15px] leading-relaxed text-muted-foreground">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
