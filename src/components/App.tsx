"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { identify, track, trackScreen } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { migrateLegacy, syncLibrary } from "@/lib/cloud";
import { openUserDb } from "@/lib/db";
import AuthScreen from "./AuthScreen";
import Landing from "./landing/Landing";
import Library from "./Library";
import LoadingScreen from "./LoadingScreen";
import type { KeyStatus, SettingsSection } from "./Settings";
import { USER_KEYS_ENABLED } from "@/lib/plan-flags";

// Heavy screens load only when needed: Reader brings PDF.js and the voice SDK.
const loadReader = () => import("./Reader");
const Reader = dynamic(loadReader, { ssr: false, loading: () => <LoadingScreen label="Opening your book…" /> });
const Settings = dynamic(() => import("./Settings"), { ssr: false, loading: () => <LoadingScreen label="Loading settings…" /> });
const Admin = dynamic(() => import("./Admin"), { ssr: false, loading: () => <LoadingScreen label="Loading dashboard…" /> });

type Me = { isAdmin: boolean; keys: KeyStatus };

// The last answer from /api/me, so a returning reader sees the library instantly while it refreshes.
function cachedMe(userId: string): Me | null {
  try {
    return JSON.parse(localStorage.getItem(`parho:me:${userId}`) ?? "null") as Me | null;
  } catch {
    return null;
  }
}

function storeMe(userId: string, me: Me) {
  try {
    localStorage.setItem(`parho:me:${userId}`, JSON.stringify(me));
  } catch {}
}

export default function App() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) return <LoadingScreen />;
  if (!session) return <SignedOut />;
  // Keyed by user, so signing in as someone else starts clean.
  return (
    <SignedIn
      key={session.user.id}
      userId={session.user.id}
      email={session.user.email}
      name={session.user.name}
      createdAt={new Date(session.user.createdAt).getTime()}
    />
  );
}

// Visitors see the home page; "Start free" or "Sign in" opens Google sign-in.
// A failed sign-in comes back with ?error=…, which only the sign-in screen explains.
function SignedOut() {
  const [auth, setAuth] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("error"));
  if (auth) return <AuthScreen />;
  return (
    <Landing
      onStart={(where) => {
        track("home_cta", { about: where });
        setAuth(true);
        window.scrollTo(0, 0);
      }}
    />
  );
}

// The open book, and optionally the page to open it on.
type OpenBook = { id: string; page?: number };

function SignedIn({ userId, email, name, createdAt }: { userId: string; email: string; name: string; createdAt: number }) {
  // Open this account's browser cache before anything reads it.
  useState(() => openUserDb(userId));
  const [open, setOpen] = useState<OpenBook | null>(null);
  const [sync, setSync] = useState<{ label?: string; error?: string }>({ label: "Syncing your library…" });
  // null = still loading. Without a Gemini key the app opens on Settings.
  const [me, setMe] = useState<Me | null>(() => cachedMe(userId));
  const [settingsOpen, setSettingsOpen] = useState<SettingsSection | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  // Stable, because Reader reloads the book when it changes.
  const closeBook = useCallback(() => setOpen(null), []);
  const openBook = useCallback((id: string, page?: number) => {
    track("book_open", { from_translated_list: !!page });
    setOpen({ id, page });
  }, []);

  // Analytics: one "login" per browser session, and "sign_up" for an account made in the last 10 minutes.
  useEffect(() => {
    identify(userId);
    try {
      const signedUpKey = `parho:ga-signup:${userId}`;
      if (Date.now() - createdAt < 10 * 60_000 && !localStorage.getItem(signedUpKey)) {
        localStorage.setItem(signedUpKey, "1");
        track("sign_up", { method: "google" });
      }
      if (!sessionStorage.getItem("parho:ga-login")) {
        sessionStorage.setItem("parho:ga-login", "1");
        track("login", { method: "google" });
      }
    } catch {}
  }, [userId, createdAt]);
  const signOut = useCallback(() => {
    try {
      localStorage.removeItem(`parho:me:${userId}`);
    } catch {}
    authClient.signOut();
  }, [userId]);

  const updateMe = useCallback(
    (next: Me) => {
      setMe(next);
      storeMe(userId, next);
    },
    [userId],
  );

  useEffect(() => {
    // One request for admin status and saved keys.
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((m: Me) => {
        updateMe({ isAdmin: !!m.isAdmin, keys: m.keys });
        identify(userId, { is_admin: !!m.isAdmin, has_voice_key: !!m.keys.elevenLabs });
      })
      .catch(() => setMe((m) => m ?? { isAdmin: false, keys: { gemini: null, elevenLabs: null, agentId: null } }));
  }, [updateMe, userId]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        await migrateLegacy((label) => live && setSync({ label }));
        await syncLibrary();
        if (live) setSync({});
      } catch (err) {
        if (live) setSync({ error: err instanceof Error ? err.message : "Sync failed." });
      }
    })();
    // Fetch the reader's code while the reader looks at the library, so opening a book is instant.
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    idle(() => void loadReader());
    return () => {
      live = false;
    };
  }, []);

  // Each screen counts as a page in Analytics.
  // Only when readers bring their own keys does a missing Gemini key block the app.
  const needsKey = USER_KEYS_ENABLED && !!me && !me.keys.gemini;
  const screen = !me ? null : needsKey ? "setup_keys" : settingsOpen ? "settings" : me.isAdmin && adminOpen ? "admin" : open ? "reader" : "library";
  useEffect(() => {
    if (screen) trackScreen(screen);
  }, [screen]);

  if (!me) return <LoadingScreen />;
  if (needsKey || settingsOpen) {
    return (
      <Settings
        required={needsKey}
        focus={settingsOpen ?? undefined}
        onSignOut={signOut}
        onDone={(keys) => {
          updateMe({ ...me, keys });
          setSettingsOpen(null);
        }}
      />
    );
  }
  if (me.isAdmin && adminOpen) {
    return (
      <Admin
        onBack={() => {
          setAdminOpen(false);
          // Public books may have changed.
          syncLibrary().catch(() => {});
        }}
      />
    );
  }
  if (open) return <Reader key={`${open.id}:${open.page ?? ""}`} bookId={open.id} startPage={open.page} onClose={closeBook} />;
  return (
    <Library
      onOpen={openBook}
      name={name}
      email={email}
      sync={sync}
      onAdmin={me.isAdmin ? () => setAdminOpen(true) : undefined}
      onSettings={(section) => setSettingsOpen(section ?? "keys")}
      onSignOut={signOut}
    />
  );
}
