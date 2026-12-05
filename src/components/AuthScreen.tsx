"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { track, trackScreen } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import ContactDeveloper from "./ContactDeveloper";
import Logo from "./Logo";

// Better Auth sends people back here with ?error=CODE when sign-in fails on the server.
function errorFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("error");
}

export default function AuthScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    const code = errorFromUrl();
    return code && code !== "REGISTRATION_CLOSED" ? "Couldn't sign in with Google. Please try again." : null;
  });
  const [closed, setClosed] = useState(() => errorFromUrl() === "REGISTRATION_CLOSED");
  const [contact, setContact] = useState<string>();
  // Sign-in methods the server offers; Google until /api/status answers.
  const [methods, setMethods] = useState<{ google: boolean; email: boolean }>({ google: true, email: false });

  useEffect(() => {
    trackScreen(closed ? "signups_closed" : "sign_in");
  }, [closed]);

  useEffect(() => {
    // Remove ?error from the address bar so a reload starts clean.
    if (errorFromUrl()) window.history.replaceState(null, "", window.location.pathname);
    fetch("/api/status")
      .then((r) => r.json())
      .then((s: { signupOpen?: boolean; contact?: string; auth?: { google: boolean; email: boolean } }) => {
        setContact(s.contact || undefined);
        if (s.auth) setMethods(s.auth);
        if (s.signupOpen === false) setClosed(true);
      })
      .catch(() => {});
  }, []);

  async function signIn() {
    track("login_start", { method: "google" });
    setBusy(true);
    setError(null);
    // Redirects to Google, then back to the library (or back here with ?error=… if sign-up is closed).
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/", errorCallbackURL: "/" });
    if (error) {
      setError(error.message ?? "Couldn't sign in with Google. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1200px] items-center gap-4 px-6 py-3.5">
          <Logo />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-14">
        <Card className="w-full max-w-[400px] gap-6 rounded-3xl p-8">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold tracking-[0.08em] text-brand-ink uppercase">English books, in your language</span>
            <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">Sign in to Parho</h1>
            <p className="text-sm text-muted-foreground">Your books and translations are saved to your account, on every device.</p>
          </div>

          {closed && (
            <div role="alert" className="fade-in flex flex-col gap-2 rounded-2xl bg-amber-50 p-4 text-[13.5px] leading-relaxed text-amber-950 ring-1 ring-amber-200">
              <p className="font-semibold">New sign-ups are paused</p>
              <p>
                We&apos;re getting a lot of traffic right now and are running low on resources, so we can&apos;t register new
                users at the moment. If you already have an account, you can still sign in.
              </p>
              <ContactDeveloper contact={contact} />
            </div>
          )}

          {methods.google && (
            <Button size="lg" variant="outline" className="h-12 gap-3 font-semibold" onClick={signIn} disabled={busy}>
              <GoogleIcon />
              {busy ? "Opening Google…" : "Continue with Google"}
            </Button>
          )}
          {methods.email && <EmailSignIn onError={setError} />}
          {!methods.google && !methods.email && (
            <p className="text-sm text-muted-foreground">No sign-in method is set up on this server. See docs/configuration.md.</p>
          )}
          {error && <p className="text-sm font-semibold text-destructive">{error}</p>}
        </Card>
      </main>
    </div>
  );
}

// Email + password, for self-hosted copies without Google sign-in (AUTH_EMAIL_PASSWORD=true).
function EmailSignIn({ onError }: { onError: (message: string | null) => void }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    onError(null);
    track("login_start", { method: mode === "up" ? "email_sign_up" : "email" });
    const { error } =
      mode === "up"
        ? await authClient.signUp.email({ email, password, name: String(form.get("name") ?? "").trim() || email.split("@")[0] })
        : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (error) onError(error.message ?? "Couldn't sign in. Check your email and password.");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {mode === "up" && <Input name="name" autoComplete="name" placeholder="Your name" className="h-11" />}
      <Input name="email" type="email" required autoComplete="email" placeholder="Email" className="h-11" />
      <Input
        name="password"
        type="password"
        required
        minLength={8}
        autoComplete={mode === "up" ? "new-password" : "current-password"}
        placeholder="Password (8+ characters)"
        className="h-11"
      />
      <Button type="submit" size="lg" className="h-11 font-semibold" disabled={busy}>
        {busy ? "Please wait…" : mode === "up" ? "Create account" : "Sign in"}
      </Button>
      <button type="button" className="text-sm font-semibold text-brand-ink" onClick={() => setMode(mode === "up" ? "in" : "up")}>
        {mode === "up" ? "Have an account? Sign in" : "New here? Create an account"}
      </button>
    </form>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
