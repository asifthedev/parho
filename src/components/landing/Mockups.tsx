// Static mockups of Parho's screens for the home page. They copy the real reader's look
// (warm ground, white panels, hairlines, one violet accent, Literata for book text).

import { BookOpen, Check, ChevronDown, Copy, Crop, FileText, Languages, MessageCircle, Mic, MoreHorizontal, SendHorizontal, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";

// ---------- shared bits ----------

export function Window({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[20px] border border-[#ECEAE5] bg-white shadow-[0_30px_60px_-35px_rgba(30,20,60,0.25)] ${className}`}>
      <div className="flex h-9 items-center gap-1.5 border-b border-[#ECEAE5] bg-[#F7F6F3] px-4">
        <span className="size-2.5 rounded-full bg-[#E2E0DA]" />
        <span className="size-2.5 rounded-full bg-[#E2E0DA]" />
        <span className="size-2.5 rounded-full bg-[#E2E0DA]" />
        <span className="ml-3 truncate text-[11.5px] text-[#8A8A86]">parho-kappa.vercel.app</span>
      </div>
      {children}
    </div>
  );
}

function BookPage({ children }: { children: ReactNode }) {
  return (
    <div className="hidden h-full bg-[#EDECE8] p-4 sm:block sm:p-5">
      <div className="h-full rounded-md bg-white px-5 py-5 font-serif text-[13.5px] leading-[1.75] text-[#1A1A1A] shadow-[0_1px_0_#E2E0DA]">{children}</div>
    </div>
  );
}

function Lines({ n = 4 }: { n?: number }) {
  return (
    <div className="mt-3 flex flex-col gap-2">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="h-2 rounded-full bg-[#ECEAE5]" style={{ width: `${92 - ((i * 13) % 30)}%` }} />
      ))}
    </div>
  );
}

function PanelTabs({ active }: { active: "Page" | "Selections" | "Ask AI" }) {
  return (
    <div className="flex gap-1 border-b border-[#ECEAE5] px-3 pt-3">
      {(["Page", "Selections", "Ask AI"] as const).map((t) => (
        <span
          key={t}
          className={`rounded-t-lg px-3 pb-2 text-[12.5px] font-medium ${t === active ? "border-b-2 border-[#6C5CE7] text-[#1A1A1A]" : "text-[#8A8A86]"}`}
        >
          {t}
        </span>
      ))}
    </div>
  );
}

function LogoTile({ size = "size-7" }: { size?: string }) {
  return (
    <span className={`flex ${size} flex-none items-center justify-center rounded-lg bg-[#6C5CE7] text-white`}>
      <BookOpen className="size-3.5" strokeWidth={2.2} />
    </span>
  );
}

// ---------- 1. Translate the page you're on ----------

export function TranslateMock() {
  return (
    <Window>
      <div className="grid h-[380px] grid-cols-1 sm:grid-cols-[1.1fr_1fr]">
        <BookPage>
          <p className="text-[11px] font-sans font-medium tracking-[0.08em] text-[#8A8A86] uppercase">Chapter 3</p>
          <p className="mt-2">
            Every business starts with an offer: what you give people in exchange for their money. Get the offer right, and everything else becomes easier.
          </p>
          <Lines n={6} />
        </BookPage>
        <div className="flex flex-col sm:border-l sm:border-[#ECEAE5]">
          <PanelTabs active="Page" />
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[17px] font-semibold tracking-[-0.03em]">Page 12</span>
              <span className="flex items-center gap-1 rounded-lg border border-[#ECEAE5] px-2 py-1 text-[11.5px] font-medium text-[#5F5F5B]">
                Roman Urdu <ChevronDown className="size-3" />
              </span>
            </div>
            <div className="text-[13px] leading-[1.7]">
              <span className="text-[10.5px] font-semibold text-[#8A8A86]">¶1</span>
              <p>
                Har business ek <strong className="font-bold">offer</strong> se shuru hota hai: aap paison ke badle log ko kya dete hain. Offer theek ho, to baaki sab aasaan ho jaata hai.
              </p>
            </div>
            <div className="text-[13px] leading-[1.7]">
              <span className="text-[10.5px] font-semibold text-[#8A8A86]">¶2</span>
              <p>Yeh chapter batata hai ke chhote budget se bhi bharose ke saath achhe results kaise milte hain.</p>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#ECEAE5] bg-[#ECEAE5]">
              {[
                ["exchange", "badle mein"],
                ["reliably", "bharose ke saath"],
              ].map(([w, m]) => (
                <div key={w} className="bg-white px-3 py-2">
                  <p className="font-serif text-[11.5px] text-[#8A8A86] italic">{w}</p>
                  <p className="text-[12.5px] font-semibold">{m}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Window>
  );
}

// ---------- 2. Click a word ----------

export function WordMock() {
  return (
    <Window>
      <div className="relative h-[380px]">
        <BookPage>
          <p className="mt-12">
            This chapter shows how to build offers that{" "}
            <span className="rounded-[4px] bg-[#F1EEFD] px-0.5 outline-2 outline-[#6C5CE7]">reliably</span> turn small budgets into strong results, using price, value and a clear name.
          </p>
          <Lines n={5} />
        </BookPage>
        <div className="absolute top-[46px] left-3 flex sm:left-[30%] items-center gap-0.5 rounded-xl bg-[#1F1D2B] p-1 text-[12px] font-medium text-white shadow-lg">
          {[
            [Languages, "Translate"],
            [Sparkles, "Explain"],
            [MessageCircle, "Ask AI"],
          ].map(([Icon, label], i) => {
            const I = Icon as typeof Languages;
            return (
              <span key={i} className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 ${i === 0 ? "bg-white/15" : ""}`}>
                <I className="size-3.5" /> {label as string}
              </span>
            );
          })}
          <span className="px-2 py-1.5">
            <Copy className="size-3.5" />
          </span>
        </div>
        <div className="absolute right-5 bottom-5 w-[250px] rounded-2xl border border-[#ECEAE5] bg-white p-4 shadow-[0_30px_60px_-35px_rgba(30,20,60,0.35)]">
          <span className="flex w-fit items-center gap-1 rounded-full bg-[#F1EEFD] px-2 py-0.5 text-[11px] font-semibold text-[#4535B8]">
            <Languages className="size-3" /> Translate · Page 12
          </span>
          <p className="mt-2 font-serif text-[12.5px] text-[#8A8A86] italic">reliably</p>
          <p className="text-[19px] font-semibold tracking-[-0.03em]">bharose ke saath</p>
        </div>
      </div>
    </Window>
  );
}

// ---------- 3. Ask AI about the page ----------

export function ChatMock() {
  return (
    <Window>
      <div className="flex h-[380px] flex-col">
        <PanelTabs active="Ask AI" />
        <div className="flex flex-1 flex-col gap-3 p-4">
          <span className="flex w-fit items-center gap-1.5 rounded-full border border-[#ECEAE5] px-2.5 py-1 text-[11.5px] font-medium">
            <FileText className="size-3" /> Answers use page 12
          </span>
          <p className="ml-auto max-w-[75%] rounded-2xl bg-[#F1EEFD] px-3.5 py-2 text-[13px]">Is page ka khulasa batao</p>
          <div className="flex gap-2.5">
            <LogoTile />
            <p className="text-[13px] leading-[1.65]">
              Is page ka main point: <strong>achhi offer</strong> hi business ki buniyad hai. Price, value, guarantee aur saaf naam mil kar aisi offer banate hain jise log mana na kar sakein.
            </p>
          </div>
          <p className="ml-auto max-w-[75%] rounded-2xl bg-[#F1EEFD] px-3.5 py-2 text-[13px]">Koi example do</p>
          <div className="flex gap-2.5">
            <LogoTile />
            <p className="text-[13px] leading-[1.65]">Jaise ek chai wala kahe: “Pasand na aaye to paise wapas.” Yeh guarantee log ka darr khatam karti hai.</p>
          </div>
        </div>
        <div className="m-3 flex items-center gap-2 rounded-xl border border-[#E2E0DA] px-3 py-2.5 text-[12.5px] text-[#8A8A86]">
          <span className="flex-1">Is page ke baare mein poochein…</span>
          <Mic className="size-4" />
          <span className="flex size-7 items-center justify-center rounded-lg bg-[#6C5CE7] text-white">
            <SendHorizontal className="size-3.5" />
          </span>
        </div>
      </div>
    </Window>
  );
}

// ---------- 4. Talk ----------

const BARS = [8, 18, 30, 22, 36, 26, 14, 28, 20, 10];

export function VoiceMock() {
  return (
    <Window>
      <div className="flex h-[380px] flex-col">
        <PanelTabs active="Ask AI" />
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="ml-auto max-w-[75%] rounded-2xl bg-[#F1EEFD] px-3.5 py-2">
            <span className="flex items-center gap-1 text-[11px] font-semibold text-[#4535B8]">
              <Mic className="size-3" /> Voice
            </span>
            <p className="text-[13px]">Leverage ka matlab kya hota hai?</p>
          </div>
          <div className="flex gap-2.5">
            <LogoTile />
            <p className="text-[13px] leading-[1.65]">
              Leverage ka matlab hai: thodi si cheez se zyada kaam lena. Jaise ek achhi offer, kam paison mein zyada customer le aati hai.
            </p>
          </div>
        </div>
        <div className="m-3 flex items-center gap-3 rounded-2xl bg-[#F1EEFD] p-3">
          <span className="flex size-11 flex-none items-end justify-center gap-[3px] rounded-full bg-[#6C5CE7] pb-3">
            {BARS.slice(0, 5).map((h, i) => (
              <span key={i} className="landing-bar w-[3px] rounded-full bg-white" style={{ height: h / 2.4, animationDelay: `${i * 0.12}s` }} />
            ))}
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-[13.5px] font-semibold">Bol rahi hoon…</span>
            <span className="text-[11.5px] text-[#5F5F5B]">Beech mein bol kar rok sakte hain</span>
          </span>
          <span className="rounded-lg bg-[#1A1A1A] px-3 py-1.5 text-[12px] font-semibold text-white">End</span>
        </div>
      </div>
    </Window>
  );
}

// ---------- 5. Saved on its page ----------

export function SavedMock() {
  const rows = [
    { kind: "Translate", word: "reliably", text: "bharose ke saath" },
    { kind: "Explain", word: "Grand Slam Offer", text: "Itni achhi offer ke log mana hi na kar sakein." },
    { kind: "Translate", word: "leverage", text: "kam se zyada kaam lena" },
  ];
  return (
    <Window>
      <div className="flex h-[380px] flex-col">
        <PanelTabs active="Selections" />
        <div className="flex gap-1.5 px-4 pt-3">
          {["All 12", "Translate 8", "Explain 4"].map((f, i) => (
            <span key={f} className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium ${i === 0 ? "bg-[#1A1A1A] text-white" : "border border-[#ECEAE5] text-[#5F5F5B]"}`}>
              {f}
            </span>
          ))}
        </div>
        <p className="px-4 pt-3 text-[11px] font-semibold tracking-[0.08em] text-[#8A8A86] uppercase">Page 12</p>
        <div className="flex flex-col gap-2 p-4 pt-2">
          {rows.map((r) => (
            <div key={r.word} className="rounded-xl border border-[#ECEAE5] p-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-[#F1EEFD] px-2 py-0.5 text-[10.5px] font-semibold text-[#4535B8]">{r.kind}</span>
                <MoreHorizontal className="size-3.5 text-[#8A8A86]" />
              </div>
              <p className="mt-1.5 font-serif text-[12px] text-[#8A8A86] italic">{r.word}</p>
              <p className="text-[13px] font-semibold">{r.text}</p>
              {r.kind === "Explain" && <p className="mt-1.5 text-[11.5px] font-semibold text-[#4535B8]">Show on page →</p>}
            </div>
          ))}
        </div>
      </div>
    </Window>
  );
}

// ---------- 6. Your language ----------

export function LanguageMock() {
  const langs = [
    { name: "Roman Urdu", line: "Offer theek ho, to baaki sab aasaan." },
    { name: "Urdu · اردو", line: "آفر ٹھیک ہو تو باقی سب آسان ہے۔", rtl: true },
    { name: "Hindi · हिन्दी", line: "ऑफ़र सही हो, तो बाकी सब आसान है।" },
    { name: "Arabic · العربية", line: "إذا كان العرض صحيحًا، يصبح كل شيء أسهل.", rtl: true },
  ];
  return (
    <Window>
      <div className="flex h-[380px] flex-col gap-2.5 p-5">
        <p className="font-serif text-[13.5px] text-[#5F5F5B] italic">“Get the offer right, and everything else becomes easier.”</p>
        {langs.map((l, i) => (
          <div key={l.name} className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 ${i === 0 ? "border-[#6C5CE7] bg-[#F1EEFD]" : "border-[#ECEAE5]"}`}>
            <span className="w-[112px] flex-none text-[11.5px] font-semibold text-[#5F5F5B]">{l.name}</span>
            <span dir={l.rtl ? "rtl" : "ltr"} className="flex-1 text-[13.5px] font-medium">
              {l.line}
            </span>
            {i === 0 && <Check className="size-4 text-[#6C5CE7]" />}
          </div>
        ))}
        <p className="mt-auto text-[12px] text-[#8A8A86]">+ Turkish, Indonesian, Spanish, French and Simple English</p>
      </div>
    </Window>
  );
}

// ---------- 7. Scanned pages ----------

export function ScanMock() {
  return (
    <Window>
      <div className="relative h-[380px]">
        <div className="h-full bg-[#EDECE8] p-5">
          <div className="h-full rounded-md bg-[#FBF8F0] px-5 py-5 font-serif text-[13px] leading-[1.8] text-[#3A3833] [filter:contrast(0.95)]">
            <p className="text-[#55524A]">The secret is not to work harder, but to find the lever that moves the most weight with the least effort.</p>
            <Lines n={7} />
          </div>
        </div>
        <div className="absolute top-[34px] left-[7%] h-[62px] w-[80%] rounded-md border-2 border-dashed border-[#6C5CE7] bg-[#6C5CE7]/5" />
        <span className="absolute top-[102px] left-[7%] z-10 flex items-center gap-1 rounded-full bg-[#6C5CE7] px-2.5 py-1 text-[11px] font-semibold text-white">
          <Crop className="size-3" /> Select area
        </span>
        <div className="absolute right-5 bottom-5 w-[260px] rounded-2xl border border-[#ECEAE5] bg-white p-4 shadow-[0_30px_60px_-35px_rgba(30,20,60,0.35)]">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-[#F1EEFD] px-2 py-0.5 text-[11px] font-semibold text-[#4535B8]">Explain · scanned page</span>
            <X className="size-3.5 text-[#8A8A86]" />
          </div>
          <p className="mt-2 text-[13px] leading-[1.6]">Zyada mehnat nahi, sahi jagah zor lagao. Woh cheez dhoondo jo kam koshish mein sab se zyada farq dale.</p>
        </div>
      </div>
    </Window>
  );
}
