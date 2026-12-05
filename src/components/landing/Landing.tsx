"use client";

import { ArrowRight, BookOpen, Building2, Check, Clock, Languages, MessageCircle, Mic, Search, Sparkles } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { track, trackScreen } from "@/lib/analytics";
import { BILLING_ENABLED } from "@/lib/plan-flags";
import { ENTERPRISE, PLANS, type Plan, planLink } from "@/lib/plans";
import { ChatMock, LanguageMock, SavedMock, ScanMock, TranslateMock, VoiceMock, WordMock } from "./Mockups";

// The public home page. "Start free" and "Sign in" open the Google sign-in screen.

const head = "font-medium tracking-[-0.045em] text-[#1A1A1A]";
const eyebrow = "text-[12.5px] font-semibold tracking-[0.08em] text-[#6C5CE7] uppercase";
const muted = "text-[#5F5F5B]";

export default function Landing({ onStart }: { onStart: (where: string) => void }) {
  useEffect(() => trackScreen("home"), []);

  return (
    <div className="min-h-screen bg-[#F6F6F4] text-[#1A1A1A]">
      <Nav onStart={onStart} />
      <Hero onStart={onStart} />
      <Problems />
      <Features />
      <Steps />
      {BILLING_ENABLED && <Pricing onStart={onStart} />}
      <Faq />
      <FinalCta onStart={onStart} />
      <Footer />
    </div>
  );
}

// ---------- building blocks ----------

function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1200px] px-6 ${className}`}>{children}</div>;
}

function PrimaryButton({ children, onClick, href }: { children: ReactNode; onClick?: () => void; href?: string }) {
  const cls =
    "group inline-flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] bg-[#6C5CE7] px-6 text-[15.5px] font-semibold text-white transition hover:bg-[#5B4BD6] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6C5CE7]";
  const inner = (
    <>
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-[3px]" />
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

function GhostButton({ children, onClick, href }: { children: ReactNode; onClick?: () => void; href?: string }) {
  const cls =
    "inline-flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-[#6C5CE7] bg-white px-6 text-[15.5px] font-semibold text-[#4535B8] transition hover:bg-[#F1EEFD] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6C5CE7]";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-[10px] bg-[#6C5CE7] text-white">
        <BookOpen className="size-4" strokeWidth={2.2} />
      </span>
      <span className="text-[19px] font-semibold tracking-[-0.04em]">Parho</span>
    </span>
  );
}

// ---------- sections ----------

function Nav({ onStart }: { onStart: (where: string) => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#ECEAE5] bg-[#F6F6F4]/90 backdrop-blur">
      <Container className="flex h-16 items-center gap-6">
        <Logo />
        <nav className="ml-6 hidden gap-6 text-[14.5px] font-medium text-[#5F5F5B] md:flex">
          <a href="#features" className="hover:text-[#1A1A1A]">
            Features
          </a>
          {BILLING_ENABLED && (
            <a href="#pricing" className="hover:text-[#1A1A1A]">
              Pricing
            </a>
          )}
          <a href="#faq" className="hover:text-[#1A1A1A]">
            FAQ
          </a>
        </nav>
        <span className="flex-1" />
        <button type="button" onClick={() => onStart("nav_sign_in")} className="text-[14.5px] font-semibold text-[#1A1A1A] hover:text-[#4535B8]">
          Sign in
        </button>
        <button
          type="button"
          onClick={() => onStart("nav_start")}
          className="hidden h-10 items-center rounded-xl bg-[#1A1A1A] px-4 text-[14px] font-semibold text-white hover:opacity-90 sm:inline-flex"
        >
          Start free
        </button>
      </Container>
    </header>
  );
}

function Hero({ onStart }: { onStart: (where: string) => void }) {
  return (
    <section className="pt-20 pb-24 sm:pt-28">
      <Container className="flex flex-col items-center text-center">
        <span className="flex items-center gap-2 rounded-full border border-[#ECEAE5] bg-white px-3 py-1.5 text-[13px] font-medium text-[#5F5F5B]">
          <span className="size-1.5 rounded-full bg-[#6C5CE7]" /> English books, in your language
        </span>
        <h1 className={`${head} mt-7 max-w-[15ch] text-[46px] leading-[1.02] sm:text-[72px]`}>Finish the English books you start.</h1>
        <p className={`${muted} mt-6 max-w-[54ch] text-[17px] leading-[1.6] sm:text-[18.5px]`}>
          Open any English PDF. Read the page you are on in Roman Urdu, Urdu, Hindi or six more languages. Click a word you don’t know, ask about a paragraph, or just talk it through.
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <PrimaryButton onClick={() => onStart("hero_start")}>Start reading free</PrimaryButton>
          <GhostButton onClick={() => document.getElementById("features")?.scrollIntoView({ behavior: "smooth" })}>See how it works</GhostButton>
        </div>
        <p className="mt-4 text-[13px] text-[#8A8A86]">{BILLING_ENABLED ? "10 free pages a month · No card, no keys" : "Free and open source"}</p>

        <div className="mt-16 w-full max-w-[1040px] overflow-hidden rounded-[24px] border border-[#ECEAE5] bg-[#0B0918] shadow-[0_40px_80px_-40px_rgba(30,20,60,0.35)]">
          <video
            className="aspect-video w-full"
            src="/video/parho-intro.mp4"
            poster="/video/parho-intro.jpg"
            controls
            playsInline
            preload="metadata"
            onPlay={() => track("home_video_play")}
          />
        </div>
      </Container>
    </section>
  );
}

const PROBLEMS = [
  {
    icon: Search,
    title: "A new tab for every word",
    text: "You stop, copy the word, open ChatGPT, read the answer, come back and find your line again. Thirty times a chapter.",
  },
  {
    icon: BookOpen,
    title: "Terms a dictionary can’t explain",
    text: "“Leverage”, “Grand Slam Offer”, “compounding”. The meaning depends on the book, so a dictionary gives you the wrong one.",
  },
  {
    icon: Languages,
    title: "You think in your own language",
    text: "You understand the idea faster in Urdu or Hindi, but the book only comes in English.",
  },
  {
    icon: MessageCircle,
    title: "Some days you just want to talk",
    text: "Typing questions feels like work. You want to ask out loud and hear a short, clear answer.",
  },
];

function Problems() {
  return (
    <section className="border-y border-[#ECEAE5] bg-white py-24 sm:py-28">
      <Container>
        <p className={eyebrow}>The problem</p>
        <h2 className={`${head} mt-3 max-w-[20ch] text-[34px] leading-[1.08] sm:text-[48px]`}>You bought the book. The English stopped you.</h2>
        <div className="mt-14 grid gap-px overflow-hidden rounded-[20px] border border-[#ECEAE5] bg-[#ECEAE5] sm:grid-cols-2">
          {PROBLEMS.map((p) => (
            <div key={p.title} className="flex flex-col gap-3 bg-white p-7 sm:p-9">
              <span className="flex size-10 items-center justify-center rounded-xl bg-[#F1EEFD] text-[#4535B8]">
                <p.icon className="size-[18px]" />
              </span>
              <h3 className={`${head} text-[21px] tracking-[-0.035em]`}>{p.title}</h3>
              <p className={`${muted} max-w-[46ch] text-[15.5px] leading-[1.6]`}>{p.text}</p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

const FEATURES: { eyebrow: string; title: string; text: string; points: string[]; mock: ReactNode }[] = [
  {
    eyebrow: "Translate",
    title: "Read the page you’re on, in your language.",
    text: "Parho translates one page at a time, so you start reading in seconds, not after the whole book. A second AI checks every page and fixes stiff or wrong lines.",
    points: ["Everyday words, not heavy bookish language", "Paragraph numbers that match the book", "Hard words of the page in a small glossary"],
    mock: <TranslateMock />,
  },
  {
    eyebrow: "Click a word",
    title: "Stuck on a word? Click it.",
    text: "Select any word or line on the English page and get its meaning right there. The meaning fits this page, not a random dictionary entry.",
    points: ["Translate, Explain or Ask AI in one click", "Works on phrases and whole paragraphs", "No new tab, no copy and paste"],
    mock: <WordMock />,
  },
  {
    eyebrow: "Ask AI",
    title: "Ask anything about the page.",
    text: "Ask for a summary, an example from daily life, or what the author really means. Answers are short and come from the page you are reading.",
    points: ["Knows the page and your earlier questions", "Asks for examples from everyday life", "Answers in the language you picked"],
    mock: <ChatMock />,
  },
  {
    eyebrow: "Talk",
    title: "Too tired to type? Just talk.",
    text: "Press the mic and ask out loud. A calm voice answers in Urdu, Hindi, English or five more languages, in two short sentences. Interrupt any time.",
    points: ["Starts by explaining what you selected", "Short answers, no long lectures", "The call is saved as text on its page"],
    mock: <VoiceMock />,
  },
  {
    eyebrow: "Saved",
    title: "Every word you look up stays on its page.",
    text: "Your translations and explanations are saved by page. Open them later, jump back to the exact spot, or revise before an exam.",
    points: ["Filter by Translate or Explain", "“Show on page” highlights the line", "Synced to your account on every device"],
    mock: <SavedMock />,
  },
  {
    eyebrow: "Your language",
    title: "Nine languages for reading, eight for voice.",
    text: "Roman Urdu, Urdu, Hindi, Arabic, Turkish, Indonesian, Spanish, French and Simple English. Pick one for the page and another for the voice if you like.",
    points: ["Urdu and Arabic read right to left", "Switch any time from the reader", "Voice can follow the page language"],
    mock: <LanguageMock />,
  },
  {
    eyebrow: "Scanned books",
    title: "Old scanned PDF? Still works.",
    text: "When a page is a photo, draw a box around the lines you need. Parho reads the image and explains or translates it.",
    points: ["Select any area of the page", "Whole scanned pages translate too", "No separate OCR app"],
    mock: <ScanMock />,
  },
];

function Features() {
  return (
    <section id="features" className="scroll-mt-16 py-24 sm:py-32">
      <Container>
        <p className={eyebrow}>The solution</p>
        <h2 className={`${head} mt-3 max-w-[18ch] text-[34px] leading-[1.08] sm:text-[48px]`}>Everything you need, on the page you’re reading.</h2>
        <div className="mt-20 flex flex-col gap-28 sm:gap-36">
          {FEATURES.map((f, i) => (
            <div key={f.eyebrow} className="grid items-center gap-10 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
              <div className={i % 2 ? "lg:order-2" : ""}>
                <p className={eyebrow}>{f.eyebrow}</p>
                <h3 className={`${head} mt-3 text-[30px] leading-[1.1] sm:text-[38px]`}>{f.title}</h3>
                <p className={`${muted} mt-5 max-w-[46ch] text-[16.5px] leading-[1.65]`}>{f.text}</p>
                <ul className="mt-7 flex flex-col gap-3">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-center gap-3 text-[15px] font-medium">
                      <span className="flex size-5 flex-none items-center justify-center rounded-full bg-[#F1EEFD] text-[#4535B8]">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={`min-w-0 ${i % 2 ? "lg:order-1" : ""}`}>{f.mock}</div>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

function Steps() {
  const steps = [
    ["Upload your PDF", "Any English book or notes. It stays in your private library."],
    ["Pick your language", "Roman Urdu, Urdu, Hindi and six more."],
    ["Read, click, ask, talk", "Translate the page you’re on and get help on any word."],
  ];
  return (
    <section className="border-y border-[#ECEAE5] bg-white py-24">
      <Container>
        <p className={eyebrow}>How it works</p>
        <h2 className={`${head} mt-3 text-[34px] leading-[1.08] sm:text-[44px]`}>Start in under a minute.</h2>
        <ol className="mt-12 grid gap-8 sm:grid-cols-3">
          {steps.map(([t, d], i) => (
            <li key={t} className="flex flex-col gap-3">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#6C5CE7] text-[14px] font-semibold text-white">{i + 1}</span>
              <span className={`${head} text-[21px] tracking-[-0.035em]`}>{t}</span>
              <span className={`${muted} text-[15.5px] leading-[1.6]`}>{d}</span>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

// Paid plans are set up by hand until online payments are live, so their button opens WhatsApp.
const planHref = (p: Plan) => planLink(p) ?? undefined;

function Pricing({ onStart }: { onStart: (where: string) => void }) {
  return (
    <section id="pricing" className="scroll-mt-16 py-24 sm:py-32">
      <Container>
        <div className="flex flex-col items-center text-center">
          <p className={eyebrow}>Pricing</p>
          <h2 className={`${head} mt-3 text-[34px] leading-[1.08] sm:text-[48px]`}>Pay for the reading you do.</h2>
          <p className={`${muted} mt-4 max-w-[52ch] text-[16.5px] leading-[1.6]`}>
            Start with 10 free pages and 2 minutes of Talk. Upgrade when you read more.
          </p>
        </div>
        <div className="mt-14 grid gap-5 lg:grid-cols-3">
          {PLANS.map((p) => (
            <div
              key={p.id}
              className={`flex flex-col rounded-[20px] border bg-white p-7 ${p.highlight ? "border-[#6C5CE7] shadow-[0_30px_60px_-35px_rgba(76,60,200,0.35)]" : "border-[#ECEAE5]"}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[17px] font-semibold tracking-[-0.03em]">{p.name}</span>
                {p.highlight && <span className="rounded-full bg-[#F1EEFD] px-2.5 py-1 text-[12px] font-semibold text-[#4535B8]">Most popular</span>}
              </div>
              <p className="mt-5 flex items-baseline gap-1.5">
                <span className={`${head} text-[48px] leading-none`}>${p.price}</span>
                <span className="text-[14.5px] text-[#8A8A86]">{p.price ? "/ month" : "forever"}</span>
              </p>
              <p className={`${muted} mt-3 min-h-[48px] text-[14.5px] leading-[1.55]`}>{p.tagline}</p>
              <ul className="mt-6 flex flex-1 flex-col gap-3 border-t border-[#ECEAE5] pt-6">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-[14.5px]">
                    <Check className="mt-0.5 size-4 flex-none text-[#6C5CE7]" strokeWidth={2.5} />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-col">
                {p.price === 0 ? (
                  <GhostButton onClick={() => onStart(`plan_${p.id}`)}>{p.cta}</GhostButton>
                ) : p.highlight ? (
                  <PrimaryButton href={planHref(p)}>{p.cta}</PrimaryButton>
                ) : (
                  <GhostButton href={planHref(p)}>{p.cta}</GhostButton>
                )}
              </div>
            </div>
          ))}
        </div>

        {ENTERPRISE.href && (
        <div className="mt-5 flex flex-col gap-5 rounded-[20px] border border-[#ECEAE5] bg-white p-7 sm:flex-row sm:items-center">
          <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-[#F1EEFD] text-[#4535B8]">
            <Building2 className="size-5" />
          </span>
          <div className="flex-1">
            <p className="text-[17px] font-semibold tracking-[-0.03em]">Enterprise · {ENTERPRISE.title}</p>
            <p className={`${muted} mt-1 max-w-[70ch] text-[14.5px] leading-[1.55]`}>{ENTERPRISE.text}</p>
          </div>
          <a
            href={ENTERPRISE.href}
            target="_blank"
            rel="noreferrer"
            onClick={() => track("enterprise_contact")}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] bg-[#1A1A1A] px-5 text-[15px] font-semibold text-white hover:opacity-90"
          >
            {ENTERPRISE.cta} <ArrowRight className="size-4" />
          </a>
        </div>
        )}
        <p className="mt-5 flex items-center justify-center gap-1.5 text-[13px] text-[#8A8A86]">
          <Clock className="size-3.5" /> Paid plans are set up for you on WhatsApp while online payments are on the way.
        </p>
      </Container>
    </section>
  );
}

// The plan questions only matter when plans are on (see BILLING_ENABLED).
const FAQ: [string, string, boolean?][] = [
  ["Do I need an API key?", "No. Parho covers translation and Talk on every plan, including Free. Just sign in and upload a PDF.", true],
  ["Which books work?", "Any English PDF: business books, novels, course notes. Scanned books work too, page by page or by selecting an area."],
  ["Is my library private?", "Yes. Your books, translations and questions are tied to your account. Keys are encrypted and never shown again."],
  ["What happens when my free pages run out?", "Your pages and saved words stay. To translate more this month, pick Reader or Scholar; the free pages come back on the 1st of next month.", true],
  ["Can I change the language later?", "Any time, from Settings or right above the translation. A page is translated again in the new language."],
  ["Is Parho open source?", "Yes. The code is on GitHub under the MIT license, and you can run your own copy with Docker."],
].filter(([, , billing]) => !billing || BILLING_ENABLED) as [string, string, boolean?][];

function Faq() {
  return (
    <section id="faq" className="scroll-mt-16 border-t border-[#ECEAE5] bg-white py-24">
      <Container className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
        <div>
          <p className={eyebrow}>FAQ</p>
          <h2 className={`${head} mt-3 text-[34px] leading-[1.08] sm:text-[44px]`}>Questions, answered.</h2>
        </div>
        <div className="flex flex-col">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b border-[#ECEAE5] py-5 first:pt-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-medium tracking-[-0.025em]">
                {q}
                <span className="text-[22px] font-light text-[#8A8A86] transition group-open:rotate-45">+</span>
              </summary>
              <p className={`${muted} mt-3 max-w-[60ch] text-[15.5px] leading-[1.6]`}>{a}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}

function FinalCta({ onStart }: { onStart: (where: string) => void }) {
  return (
    <section className="py-24">
      <Container>
        <div className="flex flex-col items-start gap-8 rounded-[24px] bg-[#1F1A3D] p-10 sm:p-14 lg:flex-row lg:items-center">
          <div className="flex-1">
            <h2 className="text-[34px] leading-[1.08] font-medium tracking-[-0.045em] text-white sm:text-[46px]">Your next book, finished.</h2>
            <p className="mt-4 max-w-[48ch] text-[16.5px] leading-[1.6] text-[#C9C3EE]">Upload one PDF and read the first page in your language in under a minute.</p>
            <div className="mt-6 flex flex-wrap gap-4 text-[14px] text-[#C9C3EE]">
              {[
                [Sparkles, "9 languages"],
                [Mic, "Talk in 8"],
                [Check, "Free to start"],
              ].map(([I, t]) => {
                const Icon = I as typeof Check;
                return (
                  <span key={t as string} className="flex items-center gap-1.5">
                    <Icon className="size-4" /> {t as string}
                  </span>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStart("final_cta")}
            className="group inline-flex min-h-[56px] items-center gap-2 rounded-[14px] bg-white px-7 text-[16px] font-semibold text-[#1F1A3D] transition hover:opacity-95 active:scale-[0.98]"
          >
            Start reading free <ArrowRight className="size-4 transition-transform group-hover:translate-x-[3px]" />
          </button>
        </div>
      </Container>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-[#ECEAE5] py-10">
      <Container className="flex flex-col items-start justify-between gap-4 text-[13.5px] text-[#8A8A86] sm:flex-row sm:items-center">
        <Logo />
        <span>Finish the books you start.</span>
        {ENTERPRISE.href && (
          <a href={ENTERPRISE.href} target="_blank" rel="noreferrer" className="font-medium text-[#5F5F5B] hover:text-[#1A1A1A]">
            Contact us
          </a>
        )}
      </Container>
    </footer>
  );
}
