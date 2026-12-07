"use client";
import { formatMoney, hhmm, prettyDate } from "@/lib/format";
import AirlineLogo from "../flight/AirlineLogo";
import { useChat } from "./ChatProvider";

// "Your trip": the flight and stay the customer pinned from the chat, with an
// estimated total and the two places they book (trip27 checkout, Almosafer).

export default function TripPanel() {
  const { state, book, booking, unpin, send, busy } = useChat();
  const { flight, hotel } = state.trip;
  const nights = hotel?.nights || 0;
  const flightAed = flight && flight.offer.total.currency === "AED" ? flight.offer.total.amount : 0;
  const hotelAed = hotel ? hotel.total : 0;
  const total = Math.round(flightAed + hotelAed);
  const dest = flight?.offer.slices[0]?.destination.city || (hotel ? "Jeddah" : "");

  return (
    <aside className="rounded-[28px] bg-white/80 backdrop-blur border border-white shadow-[0_30px_80px_-40px_rgba(36,18,96,0.45)] overflow-hidden">
      <div className="relative px-5 pt-5 pb-4 bg-[radial-gradient(120%_120%_at_0%_0%,#ffe1d4_0%,#efe9ff_45%,#ffffff_100%)]">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-600">Your trip</p>
        <p className="text-[22px] font-extrabold leading-tight mt-0.5">{dest ? `${dest} getaway` : "Start planning"}</p>
        <p className="text-[12.5px] text-muted mt-1">
          {flight || hotel ? "Pinned from your chat. Book each part when you're ready." : "Tap “Add to trip” on a flight and a stay to build your trip here."}
        </p>
      </div>

      <div className="p-4 space-y-3">
        <Slot title="Flight" icon="✈️" empty="No flight yet" onFind={() => send("Find me flights from Dubai to Jeddah on 20 Dec, back 21 Dec, 2 adults")} disabled={busy}>
          {flight && (
            <div className="flex gap-3">
              <AirlineLogo carrier={flight.offer.owner} size={34} />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold truncate">{flight.offer.owner.name}</p>
                {flight.offer.slices.map((s, i) => (
                  <p key={i} className="text-[12px] text-muted">
                    {prettyDate(s.departingAt)} · {s.origin.code} {hhmm(s.departingAt)} → {s.destination.code} {hhmm(s.arrivingAt)}
                  </p>
                ))}
                <p className="text-[13px] font-extrabold text-brand-800 mt-1">{formatMoney(flight.offer.total)}</p>
              </div>
              <Remove onClick={() => unpin("flight")} />
            </div>
          )}
        </Slot>

        <Slot title="Stay" icon="🏨" empty="No stay yet" onFind={() => send("Show me well-rated hotels in Jeddah near the Corniche for 20–21 Dec, 2 adults")} disabled={busy}>
          {hotel && (
            <div className="flex gap-3">
              <span className="w-[34px] h-[34px] rounded-xl bg-gradient-to-br from-accent-400 to-brand-500 grid place-items-center text-white text-sm font-bold shrink-0">
                {hotel.name.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold leading-snug">{hotel.name}</p>
                <p className="text-[12px] text-muted">
                  {hotel.area} · {hotel.score.toFixed(1)}/10 · {nights} night{nights > 1 ? "s" : ""}
                </p>
                <p className="text-[13px] font-extrabold text-brand-800 mt-1">AED {hotel.total.toLocaleString("en-AE")}</p>
              </div>
              <Remove onClick={() => unpin("hotel")} />
            </div>
          )}
        </Slot>

        {(flight || hotel) && (
          <div className="rounded-2xl bg-ink text-white p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-[12px] text-white/70">Estimated trip total</span>
              <span className="text-[22px] font-extrabold">AED {total.toLocaleString("en-AE")}</span>
            </div>
            <p className="text-[11px] text-white/60 mt-0.5">
              {flight && flight.offer.total.currency !== "AED" ? "Flight priced in another currency is not included. " : ""}
              {hotel ? "Stay price is a demo snapshot; Almosafer confirms the live price." : ""}
            </p>
            <div className="grid gap-2 mt-3">
              {flight && (
                <button type="button" onClick={() => book(flight.ref, flight.offer)} disabled={!!booking} className="btn-primary !rounded-2xl !py-2.5 w-full">
                  {booking === flight.ref ? "Opening checkout…" : "Book flight on trip27"}
                </button>
              )}
              {hotel && (
                <a href={hotel.bookUrl} target="_blank" rel="noopener noreferrer" className="btn !rounded-2xl !py-2.5 w-full bg-white text-ink hover:bg-white/90">
                  Book stay on Almosafer ↗
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function Slot({
  title,
  icon,
  empty,
  onFind,
  disabled,
  children,
}: {
  title: string;
  icon: string;
  empty: string;
  onFind: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-white p-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted mb-2">
        {icon} {title}
      </p>
      {children || (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-muted">{empty}</span>
          <button type="button" onClick={onFind} disabled={disabled} className="text-[12px] font-bold text-brand-600 hover:underline disabled:opacity-50">
            Find one →
          </button>
        </div>
      )}
    </div>
  );
}

function Remove({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Remove" className="self-start w-7 h-7 grid place-items-center rounded-full text-muted hover:bg-surface hover:text-ink">
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}
