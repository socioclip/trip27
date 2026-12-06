"use client";
import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useChat } from "./ChatProvider";
import { Avatar, ChatThread, Composer, SparkIcon } from "./ChatThread";

// "Ask trip27": the floating chat on every page. Same conversation as the
// full-screen planner at /plan.

export { openChat } from "./ChatProvider";

const HIDDEN = [/^\/admin/, /^\/flights\/checkout\//, /^\/payment\//, /^\/login/, /^\/plan/];

const SUGGESTIONS = [
  "Weekend in Jeddah, 20–21 Dec, flights + a sea-view hotel",
  "Cheapest weekend in Tbilisi from Dubai next month",
  "Family of 4 from Sharjah to Istanbul over New Year",
];

export default function ChatWidget() {
  const pathname = usePathname();
  const { enabled, state, busy, reset, send, widgetOpen: open, setWidgetOpen: setOpen } = useChat();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!enabled || HIDDEN.some((re) => re.test(pathname || ""))) return null;
  const pinned = (state.trip.flight ? 1 : 0) + (state.trip.hotel ? 1 : 0);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="no-print group fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 rounded-full pl-2 pr-5 py-2 font-bold text-white bg-ink shadow-[0_16px_40px_-12px_rgba(36,18,96,0.7)] hover:-translate-y-0.5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          aria-haspopup="dialog"
        >
          <Avatar size={36} />
          <span className="text-left leading-tight">
            <span className="block text-[14px]">Plan with AI</span>
            <span className="block text-[11px] font-medium text-white/60">Flights + stays in one chat</span>
          </span>
          {pinned > 0 && <span className="ml-1 rounded-full bg-accent-500 text-[11px] px-1.5 py-0.5">{pinned}</span>}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="trip27 trip assistant"
          className="no-print fixed z-50 inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[430px] sm:h-[min(720px,calc(100dvh-40px))] flex flex-col sm:rounded-[28px] overflow-hidden bg-[linear-gradient(180deg,#fff4ee_0%,#f4f0ff_30%,#f7f8fc_60%)] sm:border sm:border-white shadow-[0_40px_100px_-30px_rgba(36,18,96,0.55)]"
        >
          <header className="px-4 pt-4 pb-3 flex items-center gap-3 shrink-0">
            <Avatar size={36} />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold leading-tight">trip27 AI</p>
              <p className="text-[12px] text-muted">Flights and stays, planned in one chat</p>
            </div>
            <Link
              href="/plan"
              onClick={() => setOpen(false)}
              className="hidden sm:inline-flex items-center gap-1 text-[12px] font-bold text-brand-700 rounded-full bg-white border border-line px-2.5 py-1 hover:border-brand-300"
              title="Open the full-screen planner"
            >
              ⤢ Full screen
            </Link>
            {state.items.length > 0 && (
              <button type="button" onClick={reset} className="text-[12px] font-bold text-muted hover:text-ink px-2 py-1 rounded-full hover:bg-white" title="Start a new chat">
                New
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="w-8 h-8 grid place-items-center rounded-full hover:bg-white">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 pb-4">
            {state.items.length === 0 && !busy ? (
              <div className="pt-6">
                <p className="text-[26px] font-extrabold leading-tight tracking-tight">
                  Hi! Where are you <span className="bg-gradient-to-r from-accent-500 to-brand-500 bg-clip-text text-transparent">dreaming of?</span>
                </p>
                <p className="text-[14px] text-muted mt-2">
                  Say where, roughly when and who&apos;s coming. I&apos;ll compare flights and stays, and you book in a tap.
                </p>
                <div className="grid gap-2 mt-5">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" onClick={() => send(s)} className="flex items-center gap-2 text-left text-[13.5px] rounded-2xl bg-white border border-line px-3.5 py-3 hover:border-brand-300 hover:shadow-sm transition">
                      <SparkIcon className="w-4 h-4 text-brand-500 shrink-0" /> {s}
                    </button>
                  ))}
                </div>
                <Link href="/plan" onClick={() => setOpen(false)} className="sm:hidden mt-4 inline-block text-[13px] font-bold text-brand-600">
                  Open the full-screen planner →
                </Link>
              </div>
            ) : (
              <div className="pt-1">
                <ChatThread variant="widget" />
                {pinned > 0 && (
                  <Link href="/plan" onClick={() => setOpen(false)} className="mt-4 flex items-center justify-between rounded-2xl bg-ink text-white px-4 py-3 text-[13px] font-bold">
                    <span>🧳 Your trip has {pinned} item{pinned > 1 ? "s" : ""}</span>
                    <span>View trip →</span>
                  </Link>
                )}
              </div>
            )}
          </div>

          <div className="shrink-0 px-3 pb-3 pt-1">
            <Composer variant="widget" autoFocus />
            <p className="text-[10.5px] text-muted mt-1.5 text-center">AI can make mistakes. Never share card or passport numbers here.</p>
          </div>
        </div>
      )}
    </>
  );
}
