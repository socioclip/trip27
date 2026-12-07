import "server-only";

// Live web lookups for the chat's travel_lookup tool. Uses Groq's GPT-OSS 120B
// with its built-in browser search (same GROQ key as the chat); falls back to
// Gemini with Google Search grounding.

const env = (k: string) => (process.env[k] || "").trim().replace(/^["']|["']$/g, "");
const groqKey = () => env("GROQ_API_KEY") || env("GROQ_API_TRIP27");
const geminiKey = () => env("GEMINI_API_KEY") || env("GOOGLE_API_KEY");

const SYSTEM =
  "You answer one travel question using live web search. Prefer official sources (operators, government, airports). Give the facts that answer the question in at most 8 short lines: times, frequencies, journey time, station names, prices if found. Say plainly if you couldn't find something. Do not invent times. End with the URLs you used, one per line, prefixed 'Source: '.";

export interface Lookup {
  answer: string;
  sources: string[];
  via: string;
}

function withTimeout(ms: number) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  return { signal: c.signal, done: () => clearTimeout(t) };
}

function splitSources(text: string, extra: string[] = []) {
  const sources = new Set(extra);
  for (const m of text.matchAll(/https?:\/\/[^\s)\]>"']+/g)) sources.add(m[0].replace(/[.,;]+$/, ""));
  const answer = text.replace(/^\s*Source:.*$/gim, "").trim();
  return { answer, sources: [...sources].slice(0, 5) };
}

async function viaGroq(q: string): Promise<Lookup> {
  const t = withTimeout(30_000);
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${groqKey()}` },
      body: JSON.stringify({
        model: env("LOOKUP_MODEL") || "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: q },
        ],
        tools: [{ type: "browser_search" }],
        tool_choice: "required",
        reasoning_effort: "low",
        max_completion_tokens: 2000,
      }),
      signal: t.signal,
    });
    if (!res.ok) throw new Error(`groq lookup ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json();
    const msg = j.choices?.[0]?.message || {};
    const text = String(msg.content || "").trim();
    if (!text) throw new Error("groq lookup returned no answer");
    const urls: string[] = [];
    for (const tool of msg.executed_tools || []) {
      for (const r of tool?.search_results?.results || []) if (r?.url) urls.push(r.url);
    }
    return { ...splitSources(text, urls.slice(0, 3)), via: "web search" };
  } finally {
    t.done();
  }
}

async function viaGemini(q: string): Promise<Lookup> {
  const t = withTimeout(30_000);
  try {
    const model = env("LOOKUP_GEMINI_MODEL") || "gemini-3.8-flash";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: q }] }],
        tools: [{ google_search: {} }],
      }),
      signal: t.signal,
    });
    if (!res.ok) throw new Error(`gemini lookup ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json();
    const cand = j.candidates?.[0];
    const text = (cand?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("").trim();
    if (!text) throw new Error("gemini lookup returned no answer");
    const urls = (cand?.groundingMetadata?.groundingChunks || [])
      .map((c: { web?: { title?: string; uri?: string } }) => c.web?.title || c.web?.uri)
      .filter(Boolean)
      .slice(0, 3);
    return { ...splitSources(text, urls), via: "Google Search" };
  } finally {
    t.done();
  }
}

export async function webLookup(q: string): Promise<Lookup> {
  const tries: (() => Promise<Lookup>)[] = [];
  if (groqKey()) tries.push(() => viaGroq(q));
  if (geminiKey()) tries.push(() => viaGemini(q));
  let last: unknown = new Error("No web lookup is configured (needs GROQ or GEMINI key).");
  for (const t of tries) {
    try {
      return await t();
    } catch (e) {
      console.warn("[lookup]", (e as Error).message);
      last = e;
    }
  }
  throw last;
}
