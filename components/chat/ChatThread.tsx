"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/format";
import { MAX_USER_MESSAGE } from "@/lib/chat/protocol";
import { useChat, type Item } from "./ChatProvider";
import ChatOfferCard from "./ChatOfferCard";
import ChatHotelCard from "./ChatHotelCard";

type Variant = "widget" | "page";

/** The conversation: messages, flight and hotel cards, and the live "working" line. */
export function ChatThread({ variant }: { variant: Variant }) {
  const { state, streaming, status, busy } = useChat();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state.items.length, streaming, status]);

  return (
    <div className={variant === "page" ? "space-y-6" : "space-y-4"} aria-live="polite">
      {state.items.map((it, i) => (
        <Fragment key={i}>
          <ItemView it={it} variant={variant} />
        </Fragment>
      ))}
      {streaming && <AssistantText text={streaming} />}
      {busy && !streaming && <Working text={status || "Thinking…"} />}
      <div ref={end} />
    </div>
  );
}

function ItemView({ it, variant }: { it: Item; variant: Variant }) {
  const { book, booking, state, pinFlight, pinHotel } = useChat();
  const wide = variant === "page";
  if (it.kind === "user")
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-3xl rounded-br-lg bg-ink text-white px-4 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap break-words shadow-sm">{it.text}</div>
      </div>
    );
  if (it.kind === "assistant") return <AssistantText text={it.text} />;
  if (it.kind === "error")
    return <div role="alert" className="rounded-2xl border border-accent-400 bg-accent-500/10 px-4 py-2.5 text-sm font-medium text-accent-600">{it.text}</div>;
  if (it.kind === "checkout")
    return (
      <div className="ml-10 rounded-2xl border-2 border-brand-200 bg-white p-4 max-w-md shadow-[0_10px_30px_-15px_rgba(36,18,96,0.35)]">
        <p className="text-[11px] font-bold uppercase tracking-wide text-brand-600">Ready to book</p>
        <p className="text-[14px] font-bold mt-1">{it.offer.owner.name} · {it.offer.fareBrand}</p>
        <p className="text-sm text-muted">
          {it.offer.slices.map((s) => `${s.origin.code} → ${s.destination.code}`).join(" · ")} · <b className="text-ink">{formatMoney(it.offer.total)}</b>
        </p>
        <button type="button" onClick={() => book(it.ref, it.offer)} disabled={!!booking} className="btn-primary w-full mt-3 !rounded-2xl">
          {booking === it.ref ? "Opening checkout…" : "Continue to secure checkout"}
        </button>
        <p className="text-[11px] text-muted mt-2">
          {it.partner ? "Payment is taken on our partner's secure page, in USD." : "You'll add traveller details, seats and bags, then pay by card."} Nothing is booked until you pay.
        </p>
      </div>
    );
  if (it.kind === "hotels") {
    const pinnedId = state.trip.hotel?.id;
    const nights = it.cards[0]?.nights || 1;
    return (
      <section className={wide ? "ml-10" : ""}>
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          <span className="text-[12px] font-bold text-ink">🏨 Stays in {it.info.city}</span>
          <span className="text-[11px] text-muted">
            {prettyRange(it.info.checkin, it.info.checkout)} · {nights} night{nights > 1 ? "s" : ""} · {it.info.adults} adult{it.info.adults > 1 ? "s" : ""}
          </span>
        </div>
        <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 mb-2.5">
          Demo · prices from {it.info.source} on {pretty(it.info.takenOn)} for {prettyRange("2026-12-20", "2026-12-21")}{it.info.snapshotDates ? "" : " (a guide for your dates)"}. You book on Almosafer.
        </p>
        <div className={`flex overflow-x-auto snap-x pb-2 -mr-4 pr-4 ${wide ? "gap-3" : "gap-2.5"}`}>
          {it.cards.map((h) => (
            <ChatHotelCard key={h.id} hotel={h} compact={!wide} pinned={pinnedId === h.id} onPin={() => pinHotel(h, it.info)} />
          ))}
        </div>
        <a href={it.info.bookUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-2 text-[13px] font-semibold text-brand-600 hover:underline">
          See all {it.info.city} stays with live prices on Almosafer ↗
        </a>
      </section>
    );
  }
  // flights
  const pinnedRef = state.trip.flight?.ref;
  return (
    <section className={wide ? "ml-10" : ""}>
      <p className="text-[12px] font-bold text-ink mb-2">✈️ Flights</p>
      {it.mode === "demo" && <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 mb-2.5">Demo mode: sample flights, not real fares.</p>}
      {it.mode === "test" && <p className="text-[11px] font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-xl px-3 py-1.5 mb-2.5">Test mode: sandbox fares, bookings aren&apos;t ticketed.</p>}
      <div className={wide ? "flex gap-3 overflow-x-auto snap-x pb-2 -mr-4 pr-4 items-start" : "grid gap-2.5"}>
        {it.cards.map((c) => (
          <ChatOfferCard
            key={c.ref}
            card={c}
            wide={wide}
            busy={booking}
            pinned={pinnedRef === c.ref}
            onPin={() => pinFlight(c.ref, c.offer, c.travellers)}
            onBook={(ref) => book(ref, ref === c.ref ? c.offer : undefined)}
          />
        ))}
      </div>
      {it.total > it.cards.length && (
        <Link href={it.searchUrl} className="inline-block mt-2 text-[13px] font-semibold text-brand-600 hover:underline">
          See all {it.total} flights with filters →
        </Link>
      )}
    </section>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pretty = (ymd: string) => `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
const prettyRange = (a: string, b: string) => `${pretty(a)} – ${pretty(b)}`;

function AssistantText({ text }: { text: string }) {
  return (
    <div className="flex gap-3 items-start">
      <Avatar />
      <div className="min-w-0 flex-1 pt-1 text-[14.5px] leading-relaxed text-ink">
        <Rich text={text} />
      </div>
    </div>
  );
}

export function Avatar({ size = 28 }: { size?: number }) {
  return (
    <span
      className="shrink-0 grid place-items-center rounded-full text-white bg-[conic-gradient(from_200deg,#ff6a33,#ff7ac4,#7b5cff,#3a8bff,#ff6a33)] shadow-[0_4px_14px_-4px_rgba(108,68,245,0.6)]"
      style={{ width: size, height: size }}
    >
      <SparkIcon className="w-[55%] h-[55%]" />
    </span>
  );
}

function Working({ text }: { text: string }) {
  return (
    <div className="flex gap-3 items-center">
      <span className="animate-pulse"><Avatar /></span>
      <span className="shimmer-text text-[13.5px] font-semibold">{text}</span>
    </div>
  );
}

/** Minimal formatting for the assistant: paragraphs, bullet lists and **bold**. */
function Rich({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2.5 break-words">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-•*]\s+/.test(l)))
          return (
            <ul key={i} className="list-disc pl-5 space-y-1 marker:text-brand-400">
              {lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-•*]\s+/, ""))}</li>)}
            </ul>
          );
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

// **bold**, *italic*, [text](https://…) and bare https:// links. Only http(s) links are made clickable.
const INLINE = /(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]|\*[^*\s][^*\n]*?\*)/g;

function inline(s: string) {
  return s.split(INLINE).map((part, i) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <b key={i}>{part.slice(2, -2)}</b>;
    const md = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (md) return <ExtLink key={i} href={md[2]}>{md[1]}</ExtLink>;
    if (/^https?:\/\//.test(part)) return <ExtLink key={i} href={part}>{part.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</ExtLink>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <i key={i}>{part.slice(1, -1)}</i>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand-600 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-500 break-words">
      {children}
    </a>
  );
}

/** The message box: grows with the text, Enter sends, Shift+Enter adds a line. */
export function Composer({ variant, placeholder, autoFocus }: { variant: Variant; placeholder?: string; autoFocus?: boolean }) {
  const { send, busy } = useChat();
  const [draft, setDraft] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) setTimeout(() => ref.current?.focus(), 60);
  }, [autoFocus]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [draft]);
  const submit = () => {
    if (!draft.trim() || busy) return;
    send(draft);
    setDraft("");
  };
  const big = variant === "page";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={`relative flex items-end gap-2 bg-white border border-line transition focus-within:border-brand-300 focus-within:shadow-[0_0_0_4px_rgba(108,68,245,0.12),0_20px_50px_-20px_rgba(36,18,96,0.35)] ${
        big ? "rounded-[28px] p-2.5 pl-5 shadow-[0_20px_50px_-24px_rgba(36,18,96,0.35)]" : "rounded-3xl p-1.5 pl-4 shadow-sm"
      }`}
    >
      <textarea
        ref={ref}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        rows={1}
        maxLength={MAX_USER_MESSAGE}
        placeholder={busy ? "Working on it…" : placeholder || "Where to? e.g. Dubai to Jeddah 20 Dec, 2 adults, hotel on the Corniche"}
        aria-label="Message"
        className={`flex-1 resize-none bg-transparent outline-none placeholder:text-muted/70 ${big ? "text-[16px] py-2.5" : "text-[14.5px] py-2"}`}
      />
      <button
        type="submit"
        disabled={busy || !draft.trim()}
        aria-label="Send"
        className={`shrink-0 grid place-items-center rounded-full text-white bg-gradient-to-br from-accent-500 to-[#ff3d7f] shadow-[0_8px_20px_-8px_rgba(255,106,51,0.8)] transition hover:scale-105 disabled:opacity-40 disabled:hover:scale-100 ${big ? "w-12 h-12" : "w-10 h-10"}`}
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
      </button>
    </form>
  );
}

export function SparkIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2.5c.4 3.9 1.9 6.6 4.4 8.1 1.4.8 3.1 1.2 5.1 1.4-3.9.4-6.6 1.9-8.1 4.4-.8 1.4-1.2 3.1-1.4 5.1-.4-3.9-1.9-6.6-4.4-8.1C6.2 12.6 4.5 12.2 2.5 12c3.9-.4 6.6-1.9 8.1-4.4.8-1.4 1.2-3.1 1.4-5.1Z" />
    </svg>
  );
}
