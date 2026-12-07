"use client";
import type { HotelCard } from "@/lib/chat/protocol";

// Hotel card in the chat. Demo: prices are an Almosafer snapshot and the Book
// button opens Almosafer's results for the customer's dates.

const GRADIENTS = [
  "from-[#ff9a6b] via-[#ff6a88] to-[#7b5cff]",
  "from-[#3dd6c6] via-[#3a8bff] to-[#5a2fe0]",
  "from-[#ffd36e] via-[#ff8a5b] to-[#ec5420]",
  "from-[#7b5cff] via-[#a768ff] to-[#ff7ac4]",
  "from-[#2bc5a0] via-[#18a0c6] to-[#241260]",
  "from-[#ffb36b] via-[#f06a7c] to-[#3a1d93]",
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

const scoreLabel = (s: number) => (s >= 9.5 ? "Superb" : s >= 9 ? "Excellent" : s >= 8 ? "Very good" : s >= 7 ? "Good" : "Fair");
const aed = (n: number) => `AED ${n.toLocaleString("en-AE")}`;

export default function ChatHotelCard({
  hotel,
  pinned,
  onPin,
  compact,
}: {
  hotel: HotelCard;
  pinned: boolean;
  onPin: () => void;
  compact?: boolean;
}) {
  const g = GRADIENTS[hash(hotel.id) % GRADIENTS.length];
  const drop = hotel.was ? Math.round((1 - hotel.perNight / hotel.was) * 100) : 0;
  const sea = /Corniche|Obhur|Shati/.test(hotel.area);
  return (
    <article className={`group rounded-2xl bg-white border border-line overflow-hidden shadow-[0_6px_24px_-12px_rgba(36,18,96,0.25)] flex flex-col shrink-0 snap-start ${compact ? "w-[232px]" : "w-[260px]"}`}>
      <div className={`relative h-28 bg-gradient-to-br ${g} overflow-hidden`}>
        <Skyline sea={sea} />
        <span className="absolute top-2.5 left-2.5 rounded-full bg-white/90 backdrop-blur px-2 py-0.5 text-[11px] font-bold text-ink">{hotel.type}</span>
        {drop > 0 && <span className="absolute top-2.5 right-2.5 rounded-full bg-mint-500 text-white px-2 py-0.5 text-[11px] font-bold">−{drop}% today</span>}
        <span className="absolute bottom-2 left-2.5 text-white text-[12px] font-semibold drop-shadow">📍 {hotel.area}</span>
      </div>
      <div className="p-3 flex flex-col gap-2 flex-1">
        <p className="font-bold text-[14px] leading-snug line-clamp-2 min-h-[2.5em]">{hotel.name}</p>
        <div className="flex items-center gap-2 text-[12px]">
          <span className="rounded-md bg-brand-700 text-white font-bold px-1.5 py-0.5">{hotel.score.toFixed(1)}</span>
          <span className="font-semibold">{scoreLabel(hotel.score)}</span>
          <span className="text-muted">· {hotel.reviews.toLocaleString()} reviews</span>
        </div>
        <div className="flex items-end justify-between mt-auto pt-1">
          <div>
            {hotel.was && <span className="block text-[11px] text-muted line-through">{aed(hotel.was)}</span>}
            <span className="text-[17px] font-extrabold text-brand-800">{aed(hotel.perNight)}</span>
            <span className="text-[11px] text-muted"> /night</span>
          </div>
          {hotel.nights > 1 && <span className="text-[11px] text-muted text-right">{aed(hotel.total)}<br />{hotel.nights} nights</span>}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onPin}
            className={`rounded-xl px-2 py-2 text-[12px] font-bold border transition ${pinned ? "bg-brand-50 border-brand-300 text-brand-700" : "border-line hover:border-brand-300 hover:bg-brand-50"}`}
          >
            {pinned ? "✓ In trip" : "+ Add to trip"}
          </button>
          <a
            href={hotel.bookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl px-2 py-2 text-[12px] font-bold text-center bg-accent-500 text-white hover:bg-accent-600 transition"
          >
            Book ↗
          </a>
        </div>
      </div>
    </article>
  );
}

function Skyline({ sea }: { sea: boolean }) {
  return (
    <svg viewBox="0 0 260 112" preserveAspectRatio="none" className="absolute inset-0 w-full h-full opacity-35" aria-hidden>
      <circle cx="205" cy="34" r="16" fill="white" opacity="0.7" />
      <path d="M0 80h18V58h10v-8h8v30h14V40h12v40h10V62h16v18h12V30l8-6 8 6v50h14V54h12v26h18V46h10v34h16V60h14v20h20v32H0z" fill="white" />
      {sea && <path d="M0 96c20-6 40 6 65 0s45-6 65 0 45 6 65 0 45-6 65 0v16H0z" fill="white" opacity="0.8" />}
    </svg>
  );
}
