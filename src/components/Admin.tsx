"use client";

import { ArrowLeft, Globe, Lock } from "lucide-react";
import { formatBytes } from "@/lib/limits";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Logo from "./Logo";

type AdminBook = {
  id: string;
  title: string;
  numPages: number;
  size: number;
  uploaded: boolean;
  public: boolean;
  addedAt: number;
  owner: { email: string; name: string };
};

type AdminUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  createdAt: number;
  lastSeen: number | null;
  books: number;
  storage: number;
  pages: number;
  plan: "free" | "reader" | "scholar";
  monthPages: number;
  keys: { gemini: string | null; elevenLabs: string | null; agentId: string | null };
};

const date = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export default function Admin({ onBack }: { onBack: () => void }) {
  const [books, setBooks] = useState<AdminBook[] | null>(null);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [storage, setStorage] = useState<{ used: number; closeSignups: number; hardCap: number; signupOpen: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const load = async (url: string) => {
      const res = await fetch(url);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
      return json;
    };
    Promise.all([load("/api/admin/books"), load("/api/admin/users")])
      .then(([b, u]) => {
        setBooks(b.books);
        setUsers(u.users);
        setStorage(u.storage);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load the dashboard."));
  }, []);

  async function togglePublic(book: AdminBook) {
    setBusy(book.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/books/${book.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ public: !book.public }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Couldn't change the book.");
      setBooks((list) => list?.map((b) => (b.id === book.id ? { ...b, public: json.public } : b)) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change the book.");
    } finally {
      setBusy(null);
    }
  }

  const q = query.trim().toLowerCase();
  const shownBooks = books?.filter((b) => !q || b.title.toLowerCase().includes(q) || b.owner.email.toLowerCase().includes(q));
  const shownUsers = users?.filter((u) => !q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q));
  const publicCount = books?.filter((b) => b.public).length ?? 0;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1200px] items-center gap-4 px-6 py-3.5">
          <Logo />
          <Badge variant="outline" className="font-semibold">
            Admin
          </Badge>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pt-10 pb-20 sm:px-6">
        <button type="button" onClick={onBack} className="flex w-fit items-center gap-1.5 text-sm font-semibold text-brand-ink">
          <ArrowLeft className="size-4" />
          Back to library
        </button>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-[30px] leading-tight font-bold tracking-[-0.02em]">Admin dashboard</h1>
            <p className="text-[15px] text-muted-foreground">
              {users?.length ?? "…"} users · {books?.length ?? "…"} books · {publicCount} public
            </p>
            {storage && (
              <p className="text-[14px] text-muted-foreground">
                Storage: <strong className="text-foreground">{formatBytes(storage.used)}</strong> used · new sign-ups close at{" "}
                {formatBytes(storage.closeSignups)} · uploads stop at {formatBytes(storage.hardCap)} ·{" "}
                {storage.signupOpen ? (
                  <span className="font-semibold text-emerald-700">sign-ups open</span>
                ) : (
                  <span className="font-semibold text-destructive">sign-ups closed</span>
                )}
              </p>
            )}
          </div>
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title or email" className="h-10 w-full sm:w-72" />
        </div>

        {error && <p className="text-sm font-semibold text-destructive">{error}</p>}

        <Tabs defaultValue="books" className="gap-4">
          <TabsList>
            <TabsTrigger value="books">Books</TabsTrigger>
            <TabsTrigger value="users">Users</TabsTrigger>
          </TabsList>

          <TabsContent value="books" className="flex flex-col gap-3">
            <p className="text-[13px] text-muted-foreground">
              A public book shows up for every signed-in user under &ldquo;Public books&rdquo;. Each reader translates it with their own Gemini key.
            </p>
            {shownBooks?.length === 0 && <Card className="p-6 text-muted-foreground">No books.</Card>}
            {shownBooks?.map((b) => (
              <Card key={b.id} className="flex-row flex-wrap items-center gap-4 p-4">
                <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                  <span className="truncate font-bold">{b.title}</span>
                  <span className="truncate text-[13px] text-muted-foreground">
                    {b.owner.name} · {b.owner.email} · {b.numPages || "?"} pages · {mb(b.size)} · added {date(b.addedAt)}
                  </span>
                </div>
                {!b.uploaded && <Badge variant="secondary">Not uploaded</Badge>}
                {b.public ? (
                  <Badge className="gap-1 font-semibold">
                    <Globe className="size-3" /> Public
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="gap-1 font-semibold">
                    <Lock className="size-3" /> Private
                  </Badge>
                )}
                <Button
                  variant={b.public ? "outline" : "default"}
                  className="h-9 min-w-32 font-semibold"
                  onClick={() => togglePublic(b)}
                  disabled={busy === b.id || (!b.public && !b.uploaded)}
                >
                  {busy === b.id ? "Saving…" : b.public ? "Make private" : "Make public"}
                </Button>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="users" className="flex flex-col gap-3">
            <p className="text-[13px] text-muted-foreground">
              API keys show only their last 4 characters. Full keys stay encrypted.
            </p>
            {shownUsers?.map((u) => (
              <Card key={u.id} className="flex-row flex-wrap items-center gap-4 p-4">
                {u.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Google profile photo
                  <img src={u.image} alt="" className="size-10 rounded-full" referrerPolicy="no-referrer" />
                ) : (
                  <span className="flex size-10 items-center justify-center rounded-full bg-brand-soft font-bold text-brand-ink">
                    {u.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-0.5">
                  <span className="truncate font-bold">{u.name}</span>
                  <span className="truncate text-[13px] text-muted-foreground">{u.email}</span>
                  <span className="text-[12.5px] text-muted-foreground">
                    Joined {date(u.createdAt)} · last seen {date(u.lastSeen)} · {u.books} books ({formatBytes(u.storage)}) ·{" "}
                    {u.pages} pages translated · {u.monthPages} this month
                  </span>
                </div>
                <label className="flex items-center gap-2 text-[13px] font-semibold">
                  Plan
                  <select
                    value={u.plan}
                    disabled={busy === u.id}
                    onChange={async (e) => {
                      const plan = e.target.value as AdminUser["plan"];
                      setBusy(u.id);
                      setError(null);
                      const res = await fetch("/api/admin/users", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId: u.id, plan }),
                      });
                      if (res.ok) setUsers((all) => all?.map((x) => (x.id === u.id ? { ...x, plan } : x)) ?? null);
                      else setError("Couldn't change the plan.");
                      setBusy(null);
                    }}
                    className="h-9 rounded-lg border bg-card px-2 text-[13px] font-medium"
                  >
                    <option value="free">Free</option>
                    <option value="reader">Reader · $12</option>
                    <option value="scholar">Scholar · $29</option>
                  </select>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <KeyBadge label="Gemini" value={u.keys.gemini} />
                  <KeyBadge label="ElevenLabs" value={u.keys.elevenLabs} />
                  {u.keys.agentId && (
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {u.keys.agentId}
                    </Badge>
                  )}
                </div>
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function KeyBadge({ label, value }: { label: string; value: string | null }) {
  return (
    <Badge variant={value ? "default" : "secondary"} className="font-semibold">
      {label}: {value ?? "not set"}
    </Badge>
  );
}
