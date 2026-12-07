"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useChat } from "./ChatProvider";
import { Avatar, ChatThread, Composer } from "./ChatThread";
import TripPanel from "./TripPanel";

// Full-screen trip planner (/plan): one conversation for flights and stays, with
// the pinned trip on the right. Same conversation as the floating widget.

const PROMPTS = [
  "Weekend in Jeddah from Dubai, 20–21 Dec, 2 adults, sea-view hotel",
  "Cheapest non-stop to Jeddah on 20 Dec and a budget hotel near Al Balad",
  "Family of 4 to Istanbul over New Year, morning flights",
  "Business class Dubai to London early January, back a week later",
];

const IDEAS = [
  { city: "Jeddah", note: "Corniche, Al Balad, Red Sea", tag: "Flights + stays", g: "from-[#ff9a6b] via-[#ff6a88] to-[#7b5cff]", prompt: "Plan a weekend in Jeddah from Dubai, 20 to 21 December, 2 adults. Show flights and a well-rated hotel on the Corniche." },
  { city: "Tbilisi", note: "Old town, wine, mountains", tag: "Flights", g: "from-[#3dd6c6] via-[#3a8bff] to-[#5a2fe0]", prompt: "Cheapest long weekend in Tbilisi from Dubai next month" },
  { city: "Baku", note: "Flame Towers, the boulevard", tag: "Flights", g: "from-[#ffd36e] via-[#ff8a5b] to-[#ec5420]", prompt: "Dubai to Baku for 4 nights in January, 2 adults" },
  { city: "Istanbul", note: "Bosphorus, bazaars, food", tag: "Flights", g: "from-[#7b5cff] via-[#a768ff] to-[#ff7ac4]", prompt: "Sharjah to Istanbul over New Year, 2 adults and 2 kids" },
];

export default function Planner() {
  const { enabled, state, reset, send, busy } = useChat();
  const [sheet, setSheet] = useState(false);
  const empty = state.items.length === 0 && !busy;
  const pinned = (state.trip.flight ? 1 : 0) + (state.trip.hotel ? 1 : 0);

  useEffect(() => {
    document.body.classList.add("planner-page");
    return () => document.body.classList.remove("planner-page");
  }, []);

  return (
    <div className="relative min-h-[calc(100dvh-64px)] overflow-hidden">
      <Aurora />

      {empty ? (
        <section className="relative mx-auto max-w-3xl px-4 pt-14 sm:pt-20 pb-16">
          <div className="flex justify-center"><Avatar size={52} /></div>
          <h1 className="mt-5 text-center text-[38px] sm:text-[54px] font-extrabold tracking-tight leading-[1.05]">
            Where to <span className="bg-gradient-to-r from-accent-500 via-[#ff3d7f] to-brand-500 bg-clip-text text-transparent">next?</span>
          </h1>
          <p className="mt-3 text-center text-[16px] text-muted max-w-xl mx-auto">
            Tell me where, when and who&apos;s coming. I&apos;ll find the flights and a place to stay, and you book in a tap.
          </p>
          <div className="mt-8">
            <Composer variant="page" autoFocus />
          </div>
          {!enabled && <p className="mt-3 text-center text-[13px] text-accent-600 font-semibold">The assistant is switched off right now. Turn it on in admin.</p>}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {PROMPTS.map((p) => (
              <button key={p} type="button" onClick={() => send(p)} className="rounded-full bg-white/80 backdrop-blur border border-line px-3.5 py-2 text-[13px] font-medium hover:border-brand-300 hover:bg-white transition">
                {p}
              </button>
            ))}
          </div>

          <p className="mt-14 mb-3 text-[12px] font-bold uppercase tracking-[0.14em] text-muted text-center">Need ideas?</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {IDEAS.map((d) => (
              <button
                key={d.city}
                type="button"
                onClick={() => send(d.prompt)}
                className={`group relative h-40 rounded-3xl overflow-hidden bg-gradient-to-br ${d.g} text-left p-4 text-white shadow-[0_20px_40px_-24px_rgba(36,18,96,0.6)] hover:-translate-y-0.5 transition`}
              >
                <span className="absolute top-3 left-3 rounded-full bg-white/90 text-ink text-[10.5px] font-bold px-2 py-0.5">{d.tag}</span>
                <span className="absolute bottom-4 left-4 right-4">
                  <span className="block text-[20px] font-extrabold leading-tight">{d.city}</span>
                  <span className="block text-[12px] text-white/85">{d.note}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className="relative mx-auto max-w-7xl px-4 grid lg:grid-cols-[minmax(0,1fr)_360px] gap-8">
          <div className="min-w-0 flex flex-col min-h-[calc(100dvh-64px)]">
            <div className="flex items-center justify-between pt-5 pb-3">
              <p className="text-[13px] font-semibold text-muted">Trip planner</p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setSheet(true)} className="lg:hidden chip !py-1 !text-[12px] font-bold">
                  Your trip{pinned ? ` · ${pinned}` : ""}
                </button>
                <button type="button" onClick={reset} className="chip !py-1 !text-[12px] font-bold hover:border-brand-300">
                  ＋ New trip
                </button>
              </div>
            </div>
            <div className="flex-1 max-w-3xl w-full pb-6">
              <ChatThread variant="page" />
            </div>
            <div className="sticky bottom-0 pb-4 pt-6 max-w-3xl w-full bg-gradient-to-t from-surface via-surface/90 to-transparent">
              <Composer variant="page" placeholder="Ask a follow-up, e.g. something cheaper, closer to the sea, a later flight…" />
              <p className="text-[11px] text-muted text-center mt-2">AI can make mistakes. Check details before paying. Never share card or passport numbers here.</p>
            </div>
          </div>
          <div className="hidden lg:block pt-5">
            <div className="sticky top-[84px]"><TripPanel /></div>
          </div>
        </div>
      )}

      {sheet && (
        <div className="lg:hidden fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-end" onClick={() => setSheet(false)}>
          <div className="w-full max-h-[85dvh] overflow-y-auto p-3" onClick={(e) => e.stopPropagation()}>
            <TripPanel />
            <button type="button" onClick={() => setSheet(false)} className="btn-ghost w-full mt-2 !rounded-2xl">Back to chat</button>
          </div>
        </div>
      )}

      {empty && (
        <p className="relative text-center text-[12px] text-muted pb-8">
          Prefer the classic search? <Link href="/" className="font-semibold text-brand-600 hover:underline">Search flights</Link>
        </p>
      )}
    </div>
  );
}

function Aurora() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-0">
      <div className="absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-[#ffb59a] opacity-40 blur-[110px]" />
      <div className="absolute -top-20 right-[-120px] w-[560px] h-[560px] rounded-full bg-[#b9a6ff] opacity-45 blur-[120px]" />
      <div className="absolute top-[45%] left-[30%] w-[480px] h-[480px] rounded-full bg-[#ffc7e3] opacity-30 blur-[120px]" />
    </div>
  );
}
