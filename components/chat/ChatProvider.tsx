"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { ChatEvent, ChatMessage, ChatRef, HotelCard, HotelSearchInfo, OfferCard } from "@/lib/chat/protocol";
import { MAX_USER_MESSAGE } from "@/lib/chat/protocol";
import type { Offer } from "@/lib/types";

// One conversation for the whole site: the floating widget and the full-screen
// planner (/plan) both read and write it. The browser keeps the conversation
// (sessionStorage); the server is stateless.

export type Item =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "offers"; cards: OfferCard[]; total: number; searchUrl: string; mode: string }
  | { kind: "hotels"; cards: HotelCard[]; info: HotelSearchInfo }
  | { kind: "checkout"; ref: string; url: string; offer: Offer; partner: boolean }
  | { kind: "error"; text: string };

export interface TripPins {
  flight?: { ref: string; offer: Offer; travellers: number };
  hotel?: HotelCard & { checkin: string; checkout: string };
}

export interface Saved {
  items: Item[];
  history: ChatMessage[];
  refs: Record<string, ChatRef>;
  trip: TripPins;
}

const STORE = "trip27:chat:v2";
const EMPTY: Saved = { items: [], history: [], refs: {}, trip: {} };

function load(): Saved {
  try {
    const raw = sessionStorage.getItem(STORE);
    if (raw) return { ...EMPTY, ...JSON.parse(raw) };
  } catch {}
  return EMPTY;
}

interface ChatApi {
  enabled: boolean;
  state: Saved;
  streaming: string;
  status: string | null;
  busy: boolean;
  booking: string | null;
  widgetOpen: boolean;
  setWidgetOpen: (v: boolean) => void;
  send: (text: string) => void;
  reset: () => void;
  book: (ref: string, offer?: Offer) => void;
  pinFlight: (ref: string, offer: Offer, travellers: number) => void;
  pinHotel: (h: HotelCard, info: HotelSearchInfo) => void;
  unpin: (what: "flight" | "hotel") => void;
}

const Ctx = createContext<ChatApi | null>(null);

export function useChat() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useChat outside ChatProvider");
  return c;
}

const OPEN_EVENT = "trip27:open-chat";

/** Opens the chat from anywhere on the site, optionally sending a first message. */
export function openChat(prompt?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { prompt } }));
}

export default function ChatProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<Saved>(EMPTY);
  const [streaming, setStreaming] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState<string | null>(null);
  const [widgetOpen, setWidgetOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(false);

  useEffect(() => {
    fetch(api("/api/chat"), { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setEnabled(!!j.enabled))
      .catch(() => setEnabled(false));
    setState(load());
  }, []);

  const save = useCallback((next: Saved) => {
    stateRef.current = next;
    setState(next);
    try {
      sessionStorage.setItem(STORE, JSON.stringify(next));
    } catch {}
  }, []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim().slice(0, MAX_USER_MESSAGE);
      if (!message || busyRef.current) return;
      busyRef.current = true;
      const start = stateRef.current;
      let items: Item[] = [...start.items, { kind: "user", text: message }];
      let refs = { ...start.refs };
      save({ ...start, items });
      setBusy(true);
      setStreaming("");
      setStatus(null);

      let text_ = "";
      // Text before a tool call is its own message, so cards land in the right place.
      const flushText = () => {
        if (text_.trim()) items = [...items, { kind: "assistant", text: text_.trim() }];
        text_ = "";
        setStreaming("");
      };
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const res = await fetch(api("/api/chat"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ history: start.history, message, refs }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || "Sorry, something went wrong. Please try again.");
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let done: ChatMessage[] | null = null;
        for (;;) {
          const { value, done: end } = await reader.read();
          if (end) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const e = JSON.parse(line) as ChatEvent;
            if (e.type === "text") {
              text_ += e.delta;
              setStreaming(text_);
              setStatus(null);
            } else if (e.type === "status") {
              flushText();
              setStatus(e.text);
              save({ ...stateRef.current, items });
            } else if (e.type === "offers") {
              refs = { ...refs, ...e.refs };
              items = [...items, { kind: "offers", cards: e.cards, total: e.total, searchUrl: e.searchUrl, mode: e.mode }];
              setStatus(null);
              save({ ...stateRef.current, items, refs });
            } else if (e.type === "hotels") {
              items = [...items, { kind: "hotels", cards: e.cards, info: e.info }];
              setStatus(null);
              save({ ...stateRef.current, items });
            } else if (e.type === "checkout") {
              items = [...items, { kind: "checkout", ref: e.ref, url: e.url, offer: e.offer, partner: e.partner }];
              setStatus(null);
              save({ ...stateRef.current, items });
            } else if (e.type === "refs") {
              refs = { ...refs, ...e.refs };
            } else if (e.type === "done") {
              done = e.messages;
            } else if (e.type === "error") {
              throw new Error(e.message);
            }
          }
        }
        flushText();
        if (!done) throw new Error("The connection dropped. Please try again.");
        save({ ...stateRef.current, items, refs, history: [...start.history, { role: "user", content: message }, ...done] });
      } catch (e) {
        flushText();
        // A failed turn isn't added to the history, so the next message starts clean.
        if (!ctrl.signal.aborted) items = [...items, { kind: "error", text: (e as Error).message }];
        save({ ...stateRef.current, items, refs });
      } finally {
        busyRef.current = false;
        setBusy(false);
        setStatus(null);
        setStreaming("");
        abort.current = null;
      }
    },
    [save]
  );

  useEffect(() => {
    const onOpen = (e: Event) => {
      setWidgetOpen(true);
      const prompt = (e as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (prompt) send(prompt);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [send]);

  const book = useCallback(
    (ref: string, offer?: Offer) => {
      const r = stateRef.current.refs[ref];
      if (!r) return;
      setBooking(ref);
      try {
        if (offer && offer.id === r.id) sessionStorage.setItem("trip27:offer:" + r.id, JSON.stringify(offer));
      } catch {}
      setWidgetOpen(false);
      router.push(`/flights/checkout/${encodeURIComponent(r.id)}?${r.qs}`);
      setTimeout(() => setBooking(null), 1500);
    },
    [router]
  );

  const reset = useCallback(() => {
    abort.current?.abort();
    save(EMPTY);
  }, [save]);

  const pinFlight = useCallback(
    (ref: string, offer: Offer, travellers: number) => save({ ...stateRef.current, trip: { ...stateRef.current.trip, flight: { ref, offer, travellers } } }),
    [save]
  );
  const pinHotel = useCallback(
    (h: HotelCard, info: HotelSearchInfo) =>
      save({ ...stateRef.current, trip: { ...stateRef.current.trip, hotel: { ...h, checkin: info.checkin, checkout: info.checkout } } }),
    [save]
  );
  const unpin = useCallback(
    (what: "flight" | "hotel") => {
      const trip = { ...stateRef.current.trip };
      delete trip[what];
      save({ ...stateRef.current, trip });
    },
    [save]
  );

  return (
    <Ctx.Provider value={{ enabled, state, streaming, status, busy, booking, widgetOpen, setWidgetOpen, send, reset, book, pinFlight, pinHotel, unpin }}>
      {children}
    </Ctx.Provider>
  );
}
