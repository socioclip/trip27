import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlockParam, MessageParam, Tool } from "@anthropic-ai/sdk/resources/messages";

// ---------------------------------------------------------------------------
// The chat's model, behind one small interface so the site can run on Gemini
// (free tier, to start) or Claude, switched with CHAT_PROVIDER.
//
// The conversation is always kept in Claude's message format (text, tool_use,
// tool_result blocks); the Gemini adapter converts it on every call. Gemini's
// thought signatures ride along on tool_use blocks as `signature`, because
// Gemini requires them back with its function calls.
// ---------------------------------------------------------------------------

export type ChatProvider = "k2" | "qwen" | "gemini" | "anthropic";

export interface ModelTurn {
  content: ContentBlockParam[]; // text and tool_use blocks
  wantsTools: boolean;
}

export interface ModelCall {
  system: string;
  tools: Tool[];
  messages: MessageParam[];
  allowTools: boolean;
  onText: (delta: string) => void;
  signal: AbortSignal;
}

const env = (k: string) => (process.env[k] || "").trim().replace(/^["']|["']$/g, "");
const anthropicKey = () => env("ANTHROPIC_API_KEY");
const geminiKey = () => env("GEMINI_API_KEY") || env("GOOGLE_API_KEY");
const k2Key = () => env("K2_API_KEY") || env("K2_API_TRIP27") || env("IFM_API_KEY");
const groqKey = () => env("GROQ_API_KEY") || env("GROQ_API_TRIP27");

const HAS_KEY: Record<ChatProvider, () => string> = { k2: k2Key, qwen: groqKey, gemini: geminiKey, anthropic: anthropicKey };
const ALIASES: Record<string, ChatProvider> = {
  k2: "k2", ifm: "k2", "k2-horizon": "k2",
  qwen: "qwen", groq: "qwen",
  gemini: "gemini", google: "gemini",
  anthropic: "anthropic", claude: "anthropic",
};

/**
 * The models to try, in order. CHAT_PROVIDERS (e.g. "k2,qwen,gemini") sets the
 * order; the default is K2, then Qwen on Groq, then Gemini, then Claude. Models
 * without an API key are skipped. A legacy CHAT_PROVIDER goes first.
 */
export function chatProviders(): ChatProvider[] {
  const raw = [env("CHAT_PROVIDER"), ...(env("CHAT_PROVIDERS") || "k2,qwen,gemini,anthropic").split(",")];
  const out: ChatProvider[] = [];
  for (const r of raw) {
    const p = ALIASES[r.trim().toLowerCase()];
    if (p && !out.includes(p) && HAS_KEY[p]()) out.push(p);
  }
  return out;
}

/** The first model in the chain, or null when no model has a key (the chat is then off). */
export function chatProvider(): ChatProvider | null {
  return chatProviders()[0] || null;
}

export function chatModel(p: ChatProvider) {
  const m = env("CHAT_MODEL");
  // A model name for another provider is ignored, so switching provider never breaks the chat.
  if (p === "k2") return env("K2_MODEL") || "IFM/K2-Horizon-375B-A23B";
  if (p === "qwen") return env("QWEN_MODEL") || "qwen/qwen3.8-27b";
  if (p === "gemini") return m.startsWith("gemini") ? m : "gemini-3.8-flash";
  return m.startsWith("claude") ? m : "claude-sonnet-5-5";
}

export class ModelError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function callModel(p: ChatProvider, call: ModelCall): Promise<ModelTurn> {
  if (p === "k2" || p === "qwen") return callOpenAICompat(p, call);
  return p === "gemini" ? callGemini(call) : callAnthropic(call);
}

/**
 * Try each model in order until one answers. A model is skipped when it fails
 * before writing any text to the customer (quota, outage, timeout, bad key);
 * once text has streamed, a failure is passed on, so a reply is never mixed
 * from two models. Returns which model answered, so the next round of the
 * same message can start there.
 */
// A model that just timed out or is over capacity is skipped for a few minutes
// (per server instance), so customers don't each wait for it to fail.
const COOLDOWN_MS = 3 * 60_000;
const resting = new Map<ChatProvider, number>();

export async function callWithFallback(order: ChatProvider[], call: ModelCall): Promise<{ turn: ModelTurn; provider: ChatProvider }> {
  let last: unknown = null;
  const now = Date.now();
  const awake = order.filter((p) => (resting.get(p) || 0) < now);
  // If every model is resting, try them all anyway rather than fail outright.
  for (const p of awake.length ? awake : order) {
    let wrote = false;
    try {
      const turn = await callModel(p, {
        ...call,
        onText: (d) => {
          wrote = true;
          call.onText(d);
        },
      });
      console.info(`[chat] answered by ${p}`);
      return { turn, provider: p };
    } catch (e) {
      if (call.signal.aborted || wrote) throw e;
      console.warn(`[chat] ${p} failed, trying the next model:`, (e as Error).message?.slice(0, 300));
      const status = (e as { status?: number }).status;
      if (status === 504 || status === 429 || status === 503 || status === 529) resting.set(p, Date.now() + COOLDOWN_MS);
      last = e;
    }
  }
  throw last || new ModelError("No chat model is configured.", 503);
}

// ---- K2 Horizon (IFM) and Qwen on Groq: OpenAI-compatible chat completions ----

const COMPAT = {
  // answerMs: how long the model may go without starting its visible answer or a tool
  // call (hidden reasoning doesn't count). maxMs: cap on the whole call.
  k2: { base: () => env("K2_API_URL") || "https://api.ifm.ai/v1", key: k2Key, answerMs: Number(env("K2_ANSWER_MS")) || 30_000, maxMs: 60_000 },
  qwen: { base: () => env("GROQ_API_URL") || "https://api.groq.com/openai/v1", key: groqKey, answerMs: 20_000, maxMs: 50_000 },
} as const;

type OAIToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type OAIMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: OAIToolCall[]; reasoning_content?: string }
  | { role: "tool"; tool_call_id: string; content: string };
type ToolUseR = { type: "tool_use"; id: string; name: string; input: unknown; rc?: string };

/** Claude-format history → OpenAI chat messages. K2 wants each assistant turn's reasoning replayed. */
function toOpenAI(system: string, messages: MessageParam[], k2: boolean): OAIMessage[] {
  const out: OAIMessage[] = [{ role: "system", content: system }];
  for (const m of messages) {
    if (typeof m.content === "string") {
      out.push(m.role === "assistant" ? { role: "assistant", content: m.content, ...(k2 ? { reasoning_content: "" } : {}) } : { role: "user", content: m.content });
      continue;
    }
    if (m.role === "assistant") {
      const text = m.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n\n");
      const uses = m.content.filter((b) => b.type === "tool_use") as unknown as ToolUseR[];
      const rc = uses.find((u) => typeof u.rc === "string")?.rc || "";
      out.push({
        role: "assistant",
        content: text,
        ...(uses.length ? { tool_calls: uses.map((u) => ({ id: u.id, type: "function" as const, function: { name: u.name, arguments: JSON.stringify(u.input || {}) } })) } : {}),
        ...(k2 ? { reasoning_content: rc } : {}),
      });
      continue;
    }
    const texts: string[] = [];
    for (const b of m.content) {
      if (b.type === "tool_result") {
        const c = typeof b.content === "string" ? b.content : "";
        out.push({ role: "tool", tool_call_id: b.tool_use_id, content: b.is_error ? `Error: ${c}` : c || "(empty)" });
      } else if (b.type === "text") texts.push(b.text);
    }
    if (texts.length) out.push({ role: "user", content: texts.join("\n\n") });
  }
  return out;
}

function openAITools(tools: Tool[]) {
  return tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
}

/** Hides <think>…</think> if a model writes its reasoning into the visible text. */
function thinkFilter(emit: (s: string) => void) {
  let buf = "";
  let inThink = false;
  let started = false;
  return {
    push(s: string) {
      buf += s;
      for (;;) {
        if (inThink) {
          const end = buf.indexOf("</think>");
          if (end < 0) return;
          buf = buf.slice(end + 8).replace(/^\s+/, "");
          inThink = false;
          continue;
        }
        const open = buf.indexOf("<think>");
        if (open >= 0) {
          if (open > 0) out(buf.slice(0, open));
          buf = buf.slice(open + 7);
          inThink = true;
          continue;
        }
        // Hold back a possible partial "<think" at the end.
        const keep = Math.min(buf.length, 6);
        const tail = buf.slice(-keep);
        const partial = "<think>".startsWith(tail.slice(tail.lastIndexOf("<"))) && tail.includes("<") ? tail.slice(tail.lastIndexOf("<")) : "";
        out(buf.slice(0, buf.length - partial.length));
        buf = partial;
        return;
      }
    },
    end() {
      if (!inThink && buf) out(buf);
      buf = "";
    },
  };
  function out(s: string) {
    if (!started) s = s.replace(/^\s+/, "");
    if (!s) return;
    started = true;
    emit(s);
  }
}

async function callOpenAICompat(p: "k2" | "qwen", call: ModelCall, extras = true): Promise<ModelTurn> {
  const cfg = COMPAT[p];
  const k2 = p === "k2";
  const body: Record<string, unknown> = {
    model: chatModel(p),
    messages: toOpenAI(call.system, call.messages, k2),
    tools: openAITools(call.tools),
    tool_choice: call.allowTools ? "auto" : "none",
    stream: true,
    max_tokens: 4096,
    ...(k2 ? { temperature: 1.0, top_p: 0.95 } : { temperature: 0.4 }),
  };
  if (extras) {
    if (k2) body.chat_template_kwargs = { reasoning_effort: "high" };
    else body.reasoning_format = "hidden";
  }

  // Give up on a model that hasn't started answering in time (reasoning models can
  // think for minutes), or runs too long overall, so the next one can take over.
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  call.signal.addEventListener("abort", onAbort);
  let timedOut = false;
  const stop = () => {
    timedOut = true;
    ctrl.abort();
  };
  const timer = setTimeout(stop, cfg.answerMs);
  const cap = setTimeout(stop, cfg.maxMs);

  try {
    let res: Response;
    try {
      res = await fetch(`${cfg.base().replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key()}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      if (timedOut) throw new ModelError(`${p} took too long to answer`, 504);
      throw e;
    }
    if (!res.ok || !res.body) {
      const text = await res.text().catch(() => "");
      // An optional parameter the endpoint doesn't know: retry once without the extras.
      if (res.status === 400 && extras && /reasoning|chat_template|unknown|unsupported|property/i.test(text)) {
        clearTimeout(timer);
        clearTimeout(cap);
        call.signal.removeEventListener("abort", onAbort);
        return callOpenAICompat(p, call, false);
      }
      throw new ModelError(`${p} ${res.status}: ${text.slice(0, 600)}`, res.status);
    }

    let text = "";
    let reasoning = "";
    const calls = new Map<number, { id: string; name: string; args: string }>();
    const filter = thinkFilter((s) => {
      text += s;
      call.onText(s);
    });

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let answering = false;
    const started = () => {
      if (!answering) {
        answering = true;
        clearTimeout(timer);
      }
    };
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (e) {
        if (timedOut) throw new ModelError(`${p} took too long to answer`, 504);
        throw e;
      }
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        let j: { choices?: { delta?: Record<string, unknown> }[]; error?: { message?: string } };
        try {
          j = JSON.parse(data);
        } catch {
          continue;
        }
        if (j.error) throw new ModelError(`${p}: ${j.error.message || "stream error"}`, 502);
        const d = j.choices?.[0]?.delta;
        if (!d) continue;
        const r = (d.reasoning_content ?? d.reasoning) as string | undefined;
        if (typeof r === "string") reasoning += r;
        if (typeof d.content === "string" && d.content) {
          started();
          filter.push(d.content);
        }
        if (Array.isArray(d.tool_calls) && d.tool_calls.length) started();
        for (const tc of (d.tool_calls || []) as { index?: number; id?: string; function?: { name?: string; arguments?: string } }[]) {
          const i = tc.index ?? calls.size;
          const cur = calls.get(i) || { id: "", name: "", args: "" };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name += tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          calls.set(i, cur);
        }
      }
    }
    filter.end();

    const content: ContentBlockParam[] = [];
    if (text.trim()) content.push({ type: "text", text: text.trim() });
    let n = 0;
    for (const c of [...calls.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])) {
      if (!c.name) continue;
      let input: unknown = {};
      try {
        input = c.args ? JSON.parse(c.args) : {};
      } catch {
        input = {};
      }
      const block: ToolUseR = { type: "tool_use", id: c.id || `${p}_${Date.now().toString(36)}_${++n}`, name: c.name, input };
      // K2 replays its reasoning on the next round of the same message.
      if (k2 && n === 0 && reasoning) block.rc = reasoning.slice(0, 40_000);
      n++;
      content.push(block as unknown as ContentBlockParam);
    }
    if (!content.length) throw new ModelError(`${p} returned an empty reply`, 502);
    return { content, wantsTools: content.some((b) => b.type === "tool_use") };
  } finally {
    clearTimeout(timer);
    clearTimeout(cap);
    call.signal.removeEventListener("abort", onAbort);
  }
}

// ---- Claude -----------------------------------------------------------------

/** Our Gemini-only extras must not reach Claude. */
function forClaude(messages: MessageParam[]): MessageParam[] {
  return messages.map((m) =>
    typeof m.content === "string"
      ? m
      : { ...m, content: m.content.map((b) => (b.type === "tool_use" ? { type: "tool_use", id: b.id, name: b.name, input: b.input } : b)) as ContentBlockParam[] }
  );
}

async function callAnthropic(call: ModelCall): Promise<ModelTurn> {
  const client = new Anthropic({ apiKey: anthropicKey() });
  const s = client.messages.stream(
    {
      model: chatModel("anthropic"),
      max_tokens: 1200,
      system: [{ type: "text", text: call.system, cache_control: { type: "ephemeral" } }],
      tools: call.tools,
      tool_choice: call.allowTools ? { type: "auto" } : { type: "none" },
      messages: forClaude(call.messages),
    },
    { signal: call.signal }
  );
  s.on("text", call.onText);
  const msg = await s.finalMessage();
  const content = msg.content.filter((b) => b.type === "text" || b.type === "tool_use") as ContentBlockParam[];
  return { content, wantsTools: msg.stop_reason === "tool_use" };
}

// ---- Gemini -----------------------------------------------------------------

type GPart = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
};
type GContent = { role: "user" | "model"; parts: GPart[] };
type ToolUseX = { type: "tool_use"; id: string; name: string; input: unknown; signature?: string; gid?: boolean };

/** Claude-format history → Gemini contents. */
function toGemini(messages: MessageParam[]): GContent[] {
  const names = new Map<string, { name: string; gid: boolean }>();
  const out: GContent[] = [];
  for (const m of messages) {
    const role = m.role === "assistant" ? "model" : "user";
    const parts: GPart[] = [];
    if (typeof m.content === "string") parts.push({ text: m.content });
    else
      for (const b of m.content) {
        if (b.type === "text") parts.push({ text: b.text });
        else if (b.type === "tool_use") {
          const u = b as unknown as ToolUseX;
          names.set(u.id, { name: u.name, gid: !!u.gid });
          parts.push({
            functionCall: { ...(u.gid ? { id: u.id } : {}), name: u.name, args: (u.input || {}) as Record<string, unknown> },
            ...(u.signature ? { thoughtSignature: u.signature } : {}),
          });
        } else if (b.type === "tool_result") {
          const call = names.get(b.tool_use_id);
          if (!call) continue;
          const text = typeof b.content === "string" ? b.content : "";
          parts.push({
            functionResponse: { ...(call.gid ? { id: b.tool_use_id } : {}), name: call.name, response: b.is_error ? { error: text } : { result: text } },
          });
        }
      }
    if (parts.length) out.push({ role, parts });
  }
  return out;
}

/** Gemini takes a JSON Schema per function; drop Claude-only fields. */
function geminiTools(tools: Tool[]) {
  return [
    {
      functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.input_schema })),
    },
  ];
}

let callSeq = 0;

// Gemini 3 thinks at "medium" by default, which made chat replies take 30-45 s.
// Flight search needs little reasoning, so ask for "low" (CHAT_THINKING overrides;
// "default" sends nothing). If the API rejects the setting, retry once without it.
let thinkingRejected = false;
function thinkingConfig() {
  const level = (env("CHAT_THINKING") || "low").toLowerCase();
  if (thinkingRejected || level === "default") return undefined;
  return { thinkingLevel: level };
}

async function callGemini(call: ModelCall): Promise<ModelTurn> {
  try {
    return await callGeminiOnce(call, thinkingConfig());
  } catch (e) {
    if (e instanceof ModelError && e.status === 400 && /thinking/i.test(e.message) && !thinkingRejected) {
      console.warn("[chat] Gemini rejected thinkingConfig; continuing without it", e.message.slice(0, 300));
      thinkingRejected = true;
      return callGeminiOnce(call, undefined);
    }
    throw e;
  }
}

async function callGeminiOnce(call: ModelCall, thinking: Record<string, unknown> | undefined): Promise<ModelTurn> {
  const model = chatModel("gemini");
  const base = (env("GEMINI_API_URL") || "https://generativelanguage.googleapis.com").replace(/\/$/, "");
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: call.system }] },
      contents: toGemini(call.messages),
      tools: geminiTools(call.tools),
      toolConfig: { functionCallingConfig: { mode: call.allowTools ? "AUTO" : "NONE" } },
      generationConfig: { maxOutputTokens: 2048, temperature: 0.4, ...(thinking ? { thinkingConfig: thinking } : {}) },
    }),
    signal: call.signal,
  });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    throw new ModelError(`Gemini ${res.status}: ${text.slice(0, 800)}`, res.status);
  }

  const content: ContentBlockParam[] = [];
  let text = "";
  const flush = () => {
    if (text) content.push({ type: "text", text });
    text = "";
  };
  let blocked = "";

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const events = buf.split(/\r?\n\r?\n/);
    buf = events.pop() || "";
    for (const ev of events) {
      const data = ev
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      if (!data) continue;
      const chunk = JSON.parse(data);
      if (chunk.promptFeedback?.blockReason) blocked = chunk.promptFeedback.blockReason;
      const cand = chunk.candidates?.[0];
      for (const part of (cand?.content?.parts || []) as GPart[]) {
        if (part.thought) continue;
        if (part.functionCall) {
          flush();
          const gid = !!part.functionCall.id;
          const block: ToolUseX = {
            type: "tool_use",
            id: part.functionCall.id || `gm_${Date.now().toString(36)}_${++callSeq}`,
            name: part.functionCall.name,
            input: part.functionCall.args || {},
            ...(part.thoughtSignature ? { signature: part.thoughtSignature } : {}),
            ...(gid ? { gid } : {}),
          };
          content.push(block as unknown as ContentBlockParam);
        } else if (typeof part.text === "string" && part.text) {
          text += part.text;
          call.onText(part.text);
        }
      }
    }
  }
  flush();
  if (!content.length && blocked) throw new ModelError(`Gemini blocked the prompt: ${blocked}`, 400);
  return { content, wantsTools: content.some((b) => b.type === "tool_use") };
}
