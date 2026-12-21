import "server-only";
import { airport } from "../airports";
import { round2, toDisplay } from "../money";
import { getFlags } from "../suppliers";
import { ProviderError, type Carrier, type Endpoint, type Offer, type OfferPassenger, type SearchParams, type Segment, type Slice } from "../types";
import type { FlightProvider } from "./types";

// ---------------------------------------------------------------------------
// Wego provider — live fares from Wego's public MCP server
// (https://agents.wego.com/mcp). Search only: Wego is a metasearch site, so a
// Wego fare can't be booked on trip27.
//
// How these fares are shown (see dedupeAgainstBookable in ./index.ts):
//  - the same flights also came back from a bookable supplier (Jinko/Duffel)
//    -> the Wego fare is dropped and the bookable fare shows as normal;
//  - otherwise -> the Wego fare shows with a "Book on Wego" link.
//
// Wego's MCP is stateless JSON-RPC over Streamable HTTP with no auth. Argument
// names are read from the tool's own inputSchema (tools/list), so a renamed
// field doesn't break the search; results are parsed defensively and a sample
// is logged when nothing can be read, to make field changes easy to spot.
// ---------------------------------------------------------------------------

export const WEGO_OFFER_PREFIX = "wego_";
export const isWegoId = (id: string) => id.startsWith(WEGO_OFFER_PREFIX);

const env = (k: string) => (process.env[k] || "").trim();
const MCP_URL = () => env("WEGO_MCP_URL") || "https://mcp.wego.com/public-app/v1/mcp";
const LOGO = (code: string) => `https://assets.duffel.com/img/airlines/for-light-background/full-color-logo/${code}.svg`;
const MAX_OFFERS = 80;
const MAX_POLLS = 6;
const POLL_MS = 1500;
const DEADLINE_MS = 25000;

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

// ---- MCP transport -----------------------------------------------------------

let rpcId = 0;

/** One JSON-RPC call. Accepts a JSON body or a server-sent-events body (result on a `data:` line). */
async function rpc(method: string, params: J, timeoutMs = 15000): Promise<J> {
  let res: Response;
  try {
    res = await fetch(MCP_URL(), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    console.error("[wego] request failed", method, (e as Error).message);
    throw new ProviderError("Wego didn't respond.", 502);
  }
  const text = await res.text();
  if (!res.ok) {
    console.error("[wego]", method, res.status, text.slice(0, 400));
    throw new ProviderError(res.status === 429 ? "Wego is rate-limiting searches." : "Wego had a problem.", 502);
  }
  const msg = parseBody(text);
  if (!msg) {
    console.error("[wego] unreadable response", method, text.slice(0, 400));
    throw new ProviderError("Wego sent an unexpected response.", 502);
  }
  if (msg.error) {
    console.error("[wego] rpc error", method, JSON.stringify(msg.error).slice(0, 400));
    throw new ProviderError("Wego rejected the search.", 502);
  }
  return msg.result;
}

function parseBody(text: string): J | null {
  const t = text.trim();
  if (t.startsWith("{")) {
    try {
      return JSON.parse(t);
    } catch {
      return null;
    }
  }
  // SSE: take the last `data:` payload that parses.
  let last: J | null = null;
  for (const line of t.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    try {
      last = JSON.parse(line.slice(5).trim());
    } catch {
      /* ignore */
    }
  }
  return last;
}

/** A tool result's payload: structuredContent, else the JSON in its text content. */
function payload(result: J): J {
  if (result?.structuredContent) return result.structuredContent;
  const texts: string[] = (result?.content || []).filter((c: J) => c?.type === "text").map((c: J) => c.text);
  for (const t of texts) {
    try {
      return JSON.parse(t);
    } catch {
      /* not JSON */
    }
  }
  return { text: texts.join("\n") };
}

async function callTool(name: string, args: J): Promise<J> {
  const result = await rpc("tools/call", { name, arguments: args });
  if (result?.isError) {
    const msg = (result.content || []).map((c: J) => c?.text).join(" ").slice(0, 300);
    const schema = g.__t27WegoTools?.tools[name];
    console.error("[wego] tool error", name, msg, "| args:", JSON.stringify(args), "| schema:", JSON.stringify(schema || {}).slice(0, 1500));
    throw new ProviderError("Wego couldn't run this search.", 502);
  }
  return payload(result);
}

// ---- tool schema (cached) ----------------------------------------------------

const g = globalThis as unknown as { __t27WegoTools?: { at: number; tools: Record<string, J> } };

async function toolSchema(name: string): Promise<Record<string, J>> {
  if (!g.__t27WegoTools || Date.now() - g.__t27WegoTools.at > 3600_000) {
    const r = await rpc("tools/list", {});
    const tools: Record<string, J> = {};
    for (const t of r?.tools || []) tools[t.name] = t.inputSchema || {};
    g.__t27WegoTools = { at: Date.now(), tools };
  }
  return g.__t27WegoTools.tools[name]?.properties || {};
}

/** First schema property whose name matches, else the fallback name. */
function pick(props: Record<string, J>, patterns: RegExp[], fallback: string) {
  const names = Object.keys(props);
  for (const re of patterns) {
    const hit = names.find((n) => re.test(n));
    if (hit) return hit;
  }
  return fallback;
}

const CABIN: Record<string, string> = { economy: "economy", premium_economy: "premium_economy", business: "business", first: "first" };

/** Maps a trip27 search onto flights_search's own argument names. */
function searchArgs(props: Record<string, J>, p: SearchParams) {
  const [out, back] = p.slices;
  const args: J = {};
  args[pick(props, [/^origin/i, /^from/i, /depart\w*(code|airport|city)/i], "origin")] = out.origin;
  args[pick(props, [/^destination/i, /^to$/i, /^to_/i, /arriv\w*(code|airport|city)/i], "destination")] = out.destination;
  args[pick(props, [/^depart\w*date/i, /^outbound\w*date/i, /^date$/i, /^start\w*date/i], "departure_date")] = out.date;
  if (back) args[pick(props, [/^return\w*date/i, /^inbound\w*date/i, /^end\w*date/i], "return_date")] = back.date;
  args[pick(props, [/^adult/i], "adults")] = p.adults;
  if (p.children) args[pick(props, [/^child/i], "children")] = p.children;
  if (p.infants) args[pick(props, [/^infant/i], "infants")] = p.infants;
  const cabinKey = pick(props, [/cabin/i, /class/i], "");
  if (cabinKey) args[cabinKey] = CABIN[p.cabin] || "economy";
  const curKey = pick(props, [/currency/i], "");
  if (curKey) args[curKey] = "AED";
  // Only send keys the tool accepts (when it publishes a schema).
  if (Object.keys(props).length) for (const k of Object.keys(args)) if (!(k in props)) delete args[k];
  return args;
}

// ---- result parsing ----------------------------------------------------------

const num = (v: J) => (typeof v === "number" ? v : typeof v === "string" && v.trim() && !isNaN(Number(v)) ? Number(v) : NaN);
const str = (...vs: J[]) => vs.find((v) => typeof v === "string" && v.trim()) as string | undefined;

/** Every object inside `root` (depth-limited), so fares can be found whatever the envelope looks like. */
function* walk(root: J, depth = 0): Generator<J> {
  if (!root || typeof root !== "object" || depth > 8) return;
  if (Array.isArray(root)) {
    for (const x of root) yield* walk(x, depth + 1);
    return;
  }
  yield root;
  for (const v of Object.values(root)) if (v && typeof v === "object") yield* walk(v, depth + 1);
}

/** The search ID to poll with, and whether Wego says the search is still running. */
function searchState(data: J): { id?: string; done: boolean } {
  let id: string | undefined;
  let done = true;
  for (const o of walk(data)) {
    id ??= str(o.search_id, o.searchId, o.search?.id);
    const status = String(o.status ?? o.state ?? "").toLowerCase();
    if (o.complete === false || o.completed === false || o.done === false || o.is_complete === false || o.isComplete === false || /pending|running|in_progress|progress|partial/.test(status)) done = false;
  }
  return { id, done };
}

/** "2026-10-28T22:30:00+04:00" / "2026-10-28 22:30" -> "2026-10-28T22:30:00" (local, like other suppliers). */
function localIso(v: J): string {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || ""));
  return m ? `${m[1]}T${m[2]}:${m[3]}:00` : "";
}

function carrier(code: J, name?: J): Carrier {
  const c = String(code || "").toUpperCase();
  return { code: c, name: str(name) || c, logo: c ? LOGO(c) : "" };
}

function endpoint(code: J, city?: J): Endpoint {
  const c = String(code || "").toUpperCase();
  const a = airport(c);
  return { code: c, name: a?.name || c, city: str(city) || a?.city || c, terminal: null };
}

function minutesBetween(a: string, b: string) {
  const d = (Date.parse(b + "Z") - Date.parse(a + "Z")) / 60000;
  return Number.isFinite(d) && d > 0 ? Math.round(d) : 0;
}

/** A segment-like object: has a departure and an arrival airport. */
function toSegment(s: J, i: number, sliceIdx: number): Segment | null {
  const from = str(s.origin?.code, s.origin_code, s.departure_airport, s.departureAirport, s.from?.code, s.from, s.origin, s.departure?.airport, s.departure?.code);
  const to = str(s.destination?.code, s.destination_code, s.arrival_airport, s.arrivalAirport, s.to?.code, s.to, s.destination, s.arrival?.airport, s.arrival?.code);
  const dep = localIso(s.departure_time ?? s.departureTime ?? s.departure_datetime ?? s.departure_at ?? s.departure?.time ?? s.departure?.datetime ?? s.departure?.at ?? s.depart_at);
  const arr = localIso(s.arrival_time ?? s.arrivalTime ?? s.arrival_datetime ?? s.arrival_at ?? s.arrival?.time ?? s.arrival?.datetime ?? s.arrival?.at ?? s.arrive_at);
  if (!from || !to || from.length !== 3 || to.length !== 3 || !dep) return null;
  const airline = str(s.airline_code, s.airlineCode, s.carrier_code, s.marketing_carrier, s.airline?.code, s.carrier?.code, typeof s.airline === "string" && s.airline.length <= 3 ? s.airline : undefined);
  const airlineName = str(s.airline_name, s.airlineName, s.airline?.name, s.carrier?.name, typeof s.airline === "string" && s.airline.length > 3 ? s.airline : undefined);
  const rawNo = String(s.flight_number ?? s.flightNumber ?? s.number ?? s.designator ?? "");
  const mk = carrier(airline || rawNo.replace(/[^A-Z0-9].*$/i, "").replace(/\d+$/, "").slice(0, 3), airlineName);
  const digits = rawNo.replace(/^[A-Z]{2,3}\s*/i, "").replace(/^0+(?=\d)/, "");
  const durationMin = num(s.duration_minutes ?? s.durationMinutes ?? s.duration) || (arr ? minutesBetween(dep, arr) : 0);
  return {
    id: `seg_${sliceIdx}_${i}`,
    origin: endpoint(from, s.origin_city ?? s.departure?.city),
    destination: endpoint(to, s.destination_city ?? s.arrival?.city),
    departingAt: dep,
    arrivingAt: arr || dep,
    durationMin: durationMin > 0 ? durationMin : 0,
    carrier: mk,
    operatingCarrier: null,
    flightNumber: `${mk.code} ${digits}`.trim(),
    aircraft: str(s.aircraft, s.aircraft_name, s.equipment) || "",
    cabin: str(s.cabin, s.cabin_class) || "Economy",
    checkedBags: 0,
    carryOnBags: 1,
  };
}

/** Slices of a fare: arrays of legs/slices, each holding segments (or itself a segment). */
function toSlices(f: J): Slice[] {
  const legs: J[] = f.legs || f.slices || f.itineraries || f.bounds || f.journeys || (f.outbound ? [f.outbound, f.inbound].filter(Boolean) : null) || [f];
  const slices: Slice[] = [];
  legs.forEach((leg: J, li: number) => {
    const raw: J[] = leg?.segments || leg?.flights || leg?.legs || (Array.isArray(leg) ? leg : [leg]);
    const segs = raw.map((s, i) => toSegment(s, i, li)).filter(Boolean) as Segment[];
    if (!segs.length) return;
    const first = segs[0];
    const last = segs[segs.length - 1];
    const total = num(leg?.duration_minutes ?? leg?.durationMinutes ?? leg?.duration);
    slices.push({
      id: `sli_${li}`,
      origin: first.origin,
      destination: last.destination,
      departingAt: first.departingAt,
      arrivingAt: last.arrivingAt,
      durationMin: total > 0 ? total : minutesBetween(first.departingAt, last.arrivingAt) || segs.reduce((n, s) => n + s.durationMin, 0),
      stops: Math.max(0, segs.length - 1),
      segments: segs,
      fareBrand: null,
    });
  });
  return slices;
}

function priceOf(f: J): { amount: number; currency: string } | null {
  const cands = [f.price, f.total_price, f.totalPrice, f.total, f.fare, f.amount, f.cheapest_price, f.best_price];
  for (const c of cands) {
    if (c == null) continue;
    if (typeof c === "object") {
      const a = num(c.amount ?? c.total ?? c.value ?? c.price);
      if (a > 0) return { amount: a, currency: String(c.currency ?? c.currency_code ?? f.currency ?? "AED").toUpperCase() };
    } else {
      const a = num(c);
      if (a > 0) return { amount: a, currency: String(f.currency ?? f.currency_code ?? "AED").toUpperCase() };
    }
  }
  return null;
}

function linkOf(f: J): string | undefined {
  const u = str(f.booking_link, f.bookingLink, f.booking_url, f.bookingUrl, f.deeplink, f.deep_link, f.deeplink_url, f.handoff_url, f.handoffUrl, f.url, f.link, f.book_url);
  return u && /^https:\/\//i.test(u) ? u : undefined;
}

/** Wego's own search page for this trip, when a fare carries no link. */
function fallbackLink(p: SearchParams) {
  const [a, b] = p.slices;
  const pax = `${p.adults}a:${p.children}c:${p.infants}i`;
  const route = b ? `${a.origin}-${a.destination}/${a.date}/${b.date}` : `${a.origin}-${a.destination}/${a.date}`;
  return `https://www.wego.ae/en/flights/searches/${route}/${p.cabin === "premium_economy" ? "premium-economy" : p.cabin}/${pax}`;
}

function passengers(p: SearchParams): OfferPassenger[] {
  let n = 0;
  return [
    ...Array.from({ length: p.adults }, () => ({ id: `pax_${++n}`, type: "adult" as const })),
    ...Array.from({ length: p.children }, () => ({ id: `pax_${++n}`, type: "child" as const })),
    ...Array.from({ length: p.infants }, () => ({ id: `pax_${++n}`, type: "infant_without_seat" as const })),
  ];
}

function toOffers(data: J, p: SearchParams): Offer[] {
  const offers: Offer[] = [];
  const seen = new Set<string>();
  for (const f of walk(data)) {
    const price = priceOf(f);
    if (!price) continue;
    const slices = toSlices(f);
    if (slices.length !== p.slices.length) continue;
    // Must be the trip that was asked for.
    if (slices[0].origin.code !== p.slices[0].origin && airport(p.slices[0].origin)) continue;
    const key = slices.map((s) => s.segments.map((g) => g.flightNumber + g.departingAt).join(",")).join("|");
    if (seen.has(key + price.amount)) continue;
    seen.add(key + price.amount);
    const shown = toDisplay(price.amount, price.currency);
    const owner = slices[0].segments[0].carrier;
    offers.push({
      id: `${WEGO_OFFER_PREFIX}${offers.length}_${key.replace(/[^\w]/g, "").slice(0, 60)}`,
      total: shown,
      base: null,
      tax: null,
      serviceFee: { amount: 0, currency: shown.currency },
      supplierAmount: round2(price.amount).toFixed(2),
      supplierCurrency: price.currency,
      owner,
      slices,
      passengers: passengers(p),
      conditions: { refundable: typeof f.refundable === "boolean" ? f.refundable : null, refundPenalty: null, changeable: null, changePenalty: null },
      expiresAt: null,
      requiresDocuments: true,
      fareBrand: str(f.fare_brand, f.fareBrand, f.brand) || slices[0].segments[0].cabin,
      itineraryKey: "wego:" + owner.code + ":" + key,
      checkedBags: num(f.checked_bags ?? f.checkedBags) > 0 ? num(f.checked_bags ?? f.checkedBags) : 0,
      carryOnBags: 1,
      supplier: "Wego",
      bookable: false,
      bookingUrl: linkOf(f) || fallbackLink(p),
      bookingLabel: "Book on Wego",
    });
    if (offers.length >= MAX_OFFERS) break;
  }
  return offers.sort((a, b) => a.total.amount - b.total.amount);
}

// ---- search --------------------------------------------------------------------

/** Wego is an extra source: if it fails, the search carries on with the other suppliers. */
async function search(p: SearchParams): Promise<Offer[]> {
  try {
    return await runWegoSearch(p);
  } catch (e) {
    console.error("[wego] search skipped:", (e as Error).message);
    return [];
  }
}

async function runWegoSearch(p: SearchParams): Promise<Offer[]> {
  if (!(await getFlags()).wego) return [];
  // Wego's flight search covers one-way and return trips.
  const [a, b] = p.slices;
  if (p.slices.length > 2 || (b && (b.origin !== a.destination || b.destination !== a.origin))) return [];

  const started = Date.now();
  const props = await toolSchema("flights_search");
  const args = searchArgs(props, p);
  let data = await callTool("flights_search", args);
  let offers = toOffers(data, p);

  // The search starts and fills in over a few seconds: poll with its ID until it settles.
  const idKey = pick(props, [/^search_?id$/i, /^id$/i], "search_id");
  for (let i = 0; i < MAX_POLLS && Date.now() - started < DEADLINE_MS; i++) {
    const st = searchState(data);
    if (st.done || !st.id) break;
    await new Promise((r) => setTimeout(r, POLL_MS));
    data = await callTool("flights_search", { ...args, [idKey]: st.id });
    const next = toOffers(data, p);
    if (next.length >= offers.length) offers = next;
  }

  if (!offers.length) console.warn("[wego] no fares parsed; sample:", JSON.stringify(data).slice(0, 1500), "args:", JSON.stringify(args));
  return offers;
}

const compareOnly = () => new ProviderError("This fare is booked on Wego, not on trip27.", 400);

export const wegoProvider: FlightProvider = {
  name: "wego",
  live: true,
  async searchPlaces() {
    return [];
  },
  search,
  async getOffer() {
    throw compareOnly();
  },
  async getSeatMaps() {
    return [];
  },
  async createOrder() {
    throw compareOnly();
  },
  async getOrder() {
    return null;
  },
  async listOrders() {
    return [];
  },
};
