import { Inquiry } from '../../models/Inquiry.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { currentFee } from '../subscription/subscription.service.js';
import { issueChatToken, decoyChatToken } from './chatToken.js';
import { buildSystemPrompt } from './chatKnowledge.js';

// Site chat (D79). `start` saves the visitor as a lead (platform data, like a contact-form message) and hands back a token; `ask` answers a typed
// question with Google Gemini. Nothing personal is ever logged, and the visitor's name and phone never leave this server.

const DEDUPE_MS = 10 * 60_000;
export const CHAT_MESSAGE = 'Chat started'; // 12 characters: inside the 10-1000 rule of an inquiry's message
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite'; // verified live 2026-12-28 (fast, answers in Bangla); GEMINI_MODEL overrides it. 2.5-flash and 2.0-flash are closed to new keys
export const GEMINI_TIMEOUT_MS = 12_000;
export const MAX_OUTPUT_TOKENS = 1600;
export const HISTORY_TURNS = 6;
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Save the lead and return a chat token. The hidden `website` field is a trap: a bot that fills it is answered the same way and nothing is stored
 * (its token is a decoy, refused on the first question). The same phone and name starting again within 10 minutes reuses the one lead.
 */
export async function startChat(body) {
  if (body.website) return { chatToken: decoyChatToken() };
  const { name, phone, lang } = body;
  const since = new Date(Date.now() - DEDUPE_MS);
  const twin = await Inquiry.findOne({ source: 'chat', phone, name, createdAt: { $gte: since } }).select('_id');
  const inquiry = twin ?? (await Inquiry.create({ name, phone, lang, source: 'chat', message: CHAT_MESSAGE }));
  return { chatToken: issueChatToken(inquiry._id) };
}

// ---- the model call ---------------------------------------------------------------------------------------------------------------------------

/** The turns Gemini gets: the last six of the history, then the question. It wants user first and alternating roles, so strays are dropped or merged. */
export function buildContents(history = [], message) {
  const turns = history
    .slice(-HISTORY_TURNS)
    .map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', text: String(t.text ?? '').trim() }))
    .filter((t) => t.text);
  turns.push({ role: 'user', text: message });
  const out = [];
  for (const t of turns) {
    if (!out.length && t.role !== 'user') continue; // must start with the visitor
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.parts[0].text += `\n${t.text}`;
    else out.push({ role: t.role, parts: [{ text: t.text }] });
  }
  return out;
}

let warnedNoKey = false;
const fail = (errClass) => {
  if (errClass === 'no_key') {
    if (!warnedNoKey) logger.warn({ errClass }, 'site chat: GEMINI_API_KEY is not set, answering unavailable');
    warnedNoKey = true;
  } else {
    logger.warn({ errClass }, 'site chat: model call failed'); // a short class only: never the question, the answer, the key or the response body
  }
  return null;
};

/** The model's text, or null when there is no key, the call fails or times out, the answer is blocked or empty. Never throws. */
export async function askGemini({ systemPrompt, contents }, { timeoutMs = GEMINI_TIMEOUT_MS } = {}) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) return fail('no_key');
  const model = env.GEMINI_MODEL || DEFAULT_MODEL;
  const generationConfig = { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.3 };
  // Gemini 2.5 Flash "thinks" before answering and the thinking counts against maxOutputTokens: switch it off so the 1600 are all answer.
  if (/^gemini-2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await globalThis.fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt }] }, contents, generationConfig }),
      signal: controller.signal,
    });
    if (!res.ok) return fail(`http_${res.status}`);
    const data = await res.json();
    if (data?.promptFeedback?.blockReason) return fail('blocked');
    const candidate = data?.candidates?.[0];
    if (!candidate) return fail('empty');
    if (candidate.finishReason && ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(candidate.finishReason)) return fail('blocked');
    const text = (candidate.content?.parts ?? []).map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim();
    return text ? text.slice(0, 4000) : fail('empty');
  } catch (e) {
    return fail(e?.name === 'AbortError' || controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

/** Answer one typed question. `{ reply }` or `{ reply: null, unavailable: true }`; the frontend then shows the human hand-off. */
export async function answerQuestion({ message, history, lang }) {
  let fee = null;
  try {
    fee = await currentFee();
  } catch {
    fee = null; // the prompt then forbids quoting a price
  }
  const reply = await askGemini({ systemPrompt: buildSystemPrompt({ fee, lang }), contents: buildContents(history, message) });
  return reply ? { reply } : { reply: null, unavailable: true };
}
