// сборка: xpiki основной канал, свой ключ Anthropic запасной (XPIKI_KEY)
// Прослойка «Помощник» — хранит ключи Anthropic и пароли родственников.
// Ключи и пароли задаются ТОЛЬКО в секретных переменных окружения сервиса,
// в коде их нет.
//
// Переменные окружения:
//   USERS           — JSON с пользователями, пример в README
//   ANTHROPIC_KEY   — общий ключ (если у пользователя нет своего "key")
//   ALLOWED_ORIGIN  — адрес приложения, например https://ai.duetplay.app
//   WEB_SEARCH_TOOL — версия инструмента поиска (по умолчанию web_search_20250305)

import { paHandler } from "./pa.js"; // «Советник» (pomoshnik.ai/pa/)

const API = "https://api.anthropic.com/v1/messages";

function env(name, def = "") {
  try {
    if (typeof Deno !== "undefined") return Deno.env.get(name) ?? def;
  } catch (_) { /* нет доступа к env */ }
  if (typeof process !== "undefined" && process.env) return process.env[name] ?? def;
  return def;
}

function cors(origin) {
  const allowed = env("ALLOWED_ORIGIN", "*");
  // основной адрес приложения и старый, с которого идёт переезд, разрешены всегда
  const list = allowed.split(",").map((s) => s.trim()).concat(["https://pomoshnik.ai", "https://www.pomoshnik.ai", "https://ai.duetplay.app", "https://video.duetplay.app", "https://shuster.pomoshnik.ai", "https://book.pomoshnik.ai"]);
  const ok = list.includes("*") || list.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? (list.includes("*") ? "*" : origin) : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-User, X-Pass, X-Meta",
    "Access-Control-Expose-Headers": "X-TTS-Model, X-TTS-Path, X-TTS-Fallback",
    "Vary": "Origin",
  };
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

function safeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

// Простая защита от подбора пароля: не больше 8 неудачных попыток за 10 минут
const fails = new Map();
function tooManyFails(id) {
  const now = Date.now();
  const list = (fails.get(id) || []).filter((t) => now - t < 600000);
  fails.set(id, list);
  return list.length >= 8;
}
function addFail(id) { (fails.get(id) || fails.set(id, []).get(id)).push(Date.now()); }

// Пароль сравниваем без пробелов по краям и в единой форме букв (й/ё и т.п.)
const norm = (s) => String(s ?? "").trim().normalize("NFC");

// Загружает всех пользователей вместе с паролями и ключами из переменных
function loadAll() {
  let users;
  try { users = JSON.parse(env("USERS", "")); }
  catch (_) { return { err: "Ошибка в настройке USERS: сбиты кавычки или скобки.", status: 500 }; }
  if (!users || typeof users !== "object") return { err: "Настройка USERS пустая.", status: 500 };
  const all = {};
  for (const [id, cfg] of Object.entries(users)) {
    const u = { ...cfg };
    const ID = id.toUpperCase();
    // Пароль и ключ хранятся отдельными переменными: PASSWORD_MAMA, KEY_MAMA
    if (env("PASSWORD_" + ID)) u.password = env("PASSWORD_" + ID);
    if (env("KEY_" + ID)) u.key = env("KEY_" + ID).trim();
    // можно пользоваться ключом другого человека: "keyFrom":"yuri"
    if (!u.key && cfg.keyFrom && env("KEY_" + String(cfg.keyFrom).toUpperCase())) u.key = env("KEY_" + String(cfg.keyFrom).toUpperCase()).trim();
    all[id.toLowerCase()] = u;
  }
  return { all };
}

// Возвращает пользователя или { err, status } с понятной причиной.
// Без имени (вход только по паролю) ищем человека по паролю; пароли у всех должны быть разными.
async function auth(body, ip) {
  const rawId = String(body.user || "").toLowerCase();
  if (/^[gu]_[a-z0-9]{8,}$/.test(rawId)) return acctAuth(rawId, body.password, ip);
  return envAuth(body, ip);
}
function envAuth(body, ip) {
  const loaded = loadAll();
  if (loaded.err) return loaded;
  const all = loaded.all;
  const pass = norm(body.password);
  const limitKey = body.user ? "u:" + String(body.user).toLowerCase() : "ip:" + ip;
  if (tooManyFails(limitKey)) return { err: "Слишком много неверных попыток. Подождите 10 минут.", status: 429 };

  if (body.user) {
    const id = String(body.user).toLowerCase();
    const u = all[id];
    if (!u) return { err: "Неверный пароль", status: 401 };
    if (!u.password || !safeEqual(norm(u.password), pass)) { addFail(limitKey); return { err: "Неверный пароль", status: 401 }; }
    return { id, ...u };
  }

  if (pass.length < 1) return { err: "Введите пароль", status: 401 };
  const found = Object.entries(all).filter(([, u]) => u.password && safeEqual(norm(u.password), pass));
  if (found.length > 1) return { err: "Этот пароль задан у нескольких людей — пароли должны быть разными.", status: 500 };
  if (!found.length) { addFail(limitKey); return { err: "Неверный пароль", status: 401 }; }
  const [id, u] = found[0];
  return { id, ...u };
}

/* ===== Аккаунты без регистрации, тарифы и лимиты (хранятся в KV) ===== */
const DAY = () => new Date().toISOString().slice(0, 10), MONTH = () => new Date().toISOString().slice(0, 7);
const rnd = (n) => { const a = "abcdefghijkmnpqrstuvwxyz23456789"; return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => a[b % a.length]).join(""); };
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sha(s) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); }
async function pwHash(pw, salt) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(norm(pw)), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 60000 }, k, 256));
}
// тарифы: что можно и сколько
const PLANS = {
  trial: { title: "Пробный", models: ["claude-sonnet-5-5", "claude-opus-5-5"], chatDay: 50, web: true, ttsDialog: true, creativeTotal: 3, videoSec: 180, maxTokens: 8000 },
  free: { title: "Бесплатный", models: ["claude-haiku-5-5"], chatDay: 10, web: false, ttsDialog: true, ttsDayChars: 4000, creativeMonth: 1, videoSec: 40, maxTokens: 2500 },
  family: { title: "Семья", models: ["claude-sonnet-5-5"], chatDay: 300, web: true, ttsDialog: true, creativeMonth: 30, videoSec: 180, maxTokens: 8000 },
  familyplus: { title: "Семья+", models: ["claude-sonnet-5-5", "claude-opus-5-5"], chatDay: 500, web: true, ttsDialog: true, creativeMonth: 100, videoSec: 180, maxTokens: 16000, rename: true },
};
const TRIAL_DAYS = 7;
// бесплатный тариф после пробного периода (planOf уже перевёл просроченный пробный в free): дешёвая модель OpenRouter и озвучка диалогов через Cloud TTS
const freeAfterTrial = (plan) => plan === "free";
// счётчики в KV хранятся как Deno.KvU64 — достаём число в любом виде
const u64 = (v) => (v == null ? 0 : Number(typeof v === "object" && "value" in v ? v.value : v));
async function kvNum(kv, key) { return u64((await kv.get(key)).value); }
async function kvInc(kv, key, n = 1, ttlDays = 40) { await kv.atomic().sum(key, BigInt(n)).commit(); if (ttlDays) { const v = (await kv.get(key)).value; await kv.set(key, v, { expireIn: ttlDays * 86400_000 }); } }
async function acctGet(id) { const kv = await kvOpen(); return kv ? (await kv.get(["acct", id])).value : null; }
async function acctPut(a) { const kv = await kvOpen(); await kv.set(["acct", a.id], a); }
async function acctAuth(id, password, ip) {
  const limitKey = "a:" + id;
  if (tooManyFails(limitKey)) return { err: "Слишком много неверных попыток. Подождите 10 минут.", status: 429 };
  const a = await acctGet(id);
  if (!a) return { err: "Аккаунт не найден. Войдите заново.", status: 401, gone: true };
  const ok = a.pw ? safeEqual(await pwHash(password, a.pw.salt), a.pw.hash) : safeEqual(await sha(String(password || "")), a.secret || "");
  if (!ok) { addFail(limitKey); return { err: "Неверный пароль", status: 401 }; }
  return { id, acct: a, key: env("GUEST_KEY") || env("ANTHROPIC_KEY") || env("KEY_YURI").trim() };
}
// действующий тариф: пробный кончается через 7 дней или после 3 творческих роликов, оплаченный — в дату окончания
async function planOf(user) {
  const a = user.acct; if (!a) return null;
  const kv = await kvOpen();
  let p = a.plan || "free";
  if (p === "trial" && (Date.now() > a.trialEnds || (await kvNum(kv, ["cvt", a.id])) >= PLANS.trial.creativeTotal)) p = "free";
  if ((p === "family" || p === "familyplus") && a.planUntil && Date.now() > a.planUntil) p = "free";
  if (p !== a.plan) { a.plan = p; await acctPut(a); }
  return p;
}
async function usageOf(user, plan) {
  const kv = await kvOpen(), P = PLANS[plan], id = user.id;
  const creativeUsed = P.creativeTotal ? await kvNum(kv, ["cvt", id]) : await kvNum(kv, ["cvm", id, MONTH()]);
  const creativeLimit = P.creativeTotal || P.creativeMonth || 0;
  // инкогнито без регистрации: творческие ролики только после сохранения аккаунта
  const needReg = !!(user.acct && user.acct.priv && !user.acct.pw);
  return { chatToday: await kvNum(kv, ["q", id, DAY()]), chatDay: P.chatDay, creativeUsed, creativeLimit, creativeLeft: needReg ? 0 : Math.max(0, creativeLimit - creativeUsed), needReg };
}
const ADMINS = () => env("ADMIN_USERS", "yuri").split(",").map((x) => x.trim().toLowerCase());

// ===== OpenRouter: дешёвая модель для бесплатного тарифа и запасной путь, когда у Anthropic кончились кредиты =====
// Ключ: переменная окружения OPENROUTER_API_KEY. Без ключа всё работает как раньше, только через Claude.
// Модели меняются здесь или переменными OR_CHEAP_MODELS / OR_SMART_MODELS (через запятую, первая основная).
const OR_API = "https://openrouter.ai/api/v1/chat/completions";
const OR_CHEAP = () => env("OR_CHEAP_MODELS", "deepseek/deepseek-v4.1-flash,qwen/qwen3.8-flash").split(",").map((s) => s.trim()).filter(Boolean);
const OR_SMART = () => env("OR_SMART_MODELS", "qwen/qwen3.8-max-0902,moonshotai/kimi-k3.1-pro").split(",").map((s) => s.trim()).filter(Boolean);
const orKey = () => env("OPENROUTER_API_KEY").trim();

// формат Anthropic → формат OpenAI (system, история, картинки, PDF); инструменты, раздумья и кэш не переносятся
function orMessages(payload) {
  const txt = (c) => typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => (b && b.type === "text" ? b.text : "")).join("") : "";
  const out = [];
  const sys = typeof payload.system === "string" ? payload.system : txt(payload.system);
  if (sys && sys.trim()) out.push({ role: "system", content: sys });
  for (const m of payload.messages || []) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
    if (typeof m.content === "string") { if (m.content.trim()) out.push({ role: m.role, content: m.content }); continue; }
    if (!Array.isArray(m.content)) continue;
    if (m.role === "assistant") { const t = txt(m.content); if (t.trim()) out.push({ role: "assistant", content: t }); continue; }
    const parts = [];
    for (const b of m.content) {
      if (!b || typeof b !== "object") continue;
      const s = b.source || {};
      if (b.type === "text" && String(b.text || "").trim()) parts.push({ type: "text", text: b.text });
      else if (b.type === "image" && s.type === "base64") parts.push({ type: "image_url", image_url: { url: `data:${s.media_type || "image/jpeg"};base64,${s.data}` } });
      else if (b.type === "image" && s.type === "url") parts.push({ type: "image_url", image_url: { url: s.url } });
      else if (b.type === "document" && s.type === "base64") parts.push({ type: "file", file: { filename: b.title || "file.pdf", file_data: `data:${s.media_type || "application/pdf"};base64,${s.data}` } });
      else if (b.type === "document" && s.type === "text") parts.push({ type: "text", text: s.data || "" });
      else if (b.type === "tool_result") { const t = txt(b.content); if (t.trim()) parts.push({ type: "text", text: t }); }
    }
    if (parts.length) out.push({ role: "user", content: parts });
  }
  return out;
}

// поток OpenAI → поток событий Anthropic, чтобы приложение и jobRun читали ответ без изменений
function orToAnthropicStream(res, model) {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const ev = (o) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
  const STOP = { stop: "end_turn", length: "max_tokens", content_filter: "refusal" };
  return new ReadableStream({
    async start(ctrl) {
      ctrl.enqueue(ev({ type: "message_start", message: { id: "msg_or", type: "message", role: "assistant", model, content: [], stop_reason: null, usage: { input_tokens: 0, output_tokens: 0 } } }));
      ctrl.enqueue(ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
      const rd = res.body.getReader();
      let buf = "", stop = null, usage = null, failed = false;
      try {
        for (;;) {
          const { value, done } = await rd.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith("data:")) continue;
            const d = line.slice(5).trim();
            if (d === "[DONE]") continue;
            let j; try { j = JSON.parse(d); } catch (_) { continue; }
            if (j.error) { failed = true; ctrl.enqueue(ev({ type: "error", error: { type: "api_error", message: String(j.error.message || "error") } })); continue; }
            if (j.usage) usage = j.usage;
            const c = j.choices && j.choices[0];
            if (!c) continue;
            const t = c.delta && c.delta.content;
            if (t) ctrl.enqueue(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } }));
            if (c.finish_reason) stop = STOP[c.finish_reason] || "end_turn";
          }
        }
      } catch (e) { failed = true; ctrl.enqueue(ev({ type: "error", error: { type: "api_error", message: String(e) } })); }
      ctrl.enqueue(ev({ type: "content_block_stop", index: 0 }));
      if (!failed || stop) ctrl.enqueue(ev({ type: "message_delta", delta: { stop_reason: stop || "end_turn", stop_sequence: null }, usage: { input_tokens: usage?.prompt_tokens || 0, output_tokens: usage?.completion_tokens || 0 } }));
      ctrl.enqueue(ev({ type: "message_stop" }));
      ctrl.close();
    },
  });
}

async function callOpenRouter(payload, models, signal) {
  const body = {
    model: models[0], models,
    messages: orMessages(payload),
    max_tokens: Math.max(256, Math.min(Number(payload.max_tokens) || 4000, 32000)),
    stream: !!payload.stream,
  };
  if (body.stream) body.stream_options = { include_usage: true };
  // раздумья модели в ответ не попадают; на коротких запросах (названия, подписи) думать почти не даём
  body.reasoning = { exclude: true, ...(Number(payload.max_tokens) < 1000 ? { effort: "low" } : {}) };
  if (Number(payload.max_tokens) < 1000) body.max_tokens = 1500;
  const res = await fetch(OR_API, {
    method: "POST", signal,
    headers: { "Authorization": "Bearer " + orKey(), "content-type": "application/json", "HTTP-Referer": "https://pomoshnik.ai", "X-Title": "Pomoshnik" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  if (body.stream) return new Response(orToAnthropicStream(res, payload.model), { status: 200, headers: { "content-type": "text/event-stream" } });
  const d = await res.json();
  const c = d.choices && d.choices[0];
  const text = (c && c.message && c.message.content) || "";
  return new Response(JSON.stringify({ type: "message", role: "assistant", model: payload.model, content: [{ type: "text", text }],
    stop_reason: c && c.finish_reason === "length" ? "max_tokens" : "end_turn", usage: { input_tokens: d.usage?.prompt_tokens || 0, output_tokens: d.usage?.completion_tokens || 0 } }),
    { status: 200, headers: { "content-type": "application/json" } });
}

// кредиты кончились, ключ не принят или Claude перегружен — такой ответ уводим на OpenRouter
const isCreditErr = (st, t) => st === 401 || st === 402 || ([400, 403, 429].includes(st) && /credit|billing|balance|spend|usage limit|quota|payment/i.test(t));
const isBusyErr = (st) => [429, 500, 502, 503, 504, 529].includes(st);

// orModels: сразу через OpenRouter (бесплатный тариф). Иначе Claude, а при нехватке кредитов или перегрузке — OpenRouter
// signal (необязательно): прервать запрос, если канал завис (фоновое задание ролика)
async function callAnthropic(key, payload, orModels, signal) {
  if (orModels && orKey()) return callOpenRouter(payload, orModels, signal);
  let res = await anthropicFetch(key, payload, signal);
  if (res.ok || !orKey()) return res;
  for (let a = 0; a < 2 && isBusyErr(res.status); a++) {
    const t = await res.text();
    if (isCreditErr(res.status, t)) return callOpenRouter(payload, /haiku/.test(payload.model || "") ? OR_CHEAP() : OR_SMART(), signal);
    await new Promise((r) => setTimeout(r, 3000 * (a + 1)));
    res = await anthropicFetch(key, payload, signal);
    if (res.ok) return res;
  }
  const t = await res.text();
  if (isCreditErr(res.status, t) || isBusyErr(res.status)) {
    console.log("fallback openrouter", res.status);
    return callOpenRouter(payload, /haiku/.test(payload.model || "") ? OR_CHEAP() : OR_SMART(), signal);
  }
  return new Response(t, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } });
}

// ПОЛНАЯ ВЕРСИЯ РОЛИКОВ (v156): творческие ролики пользователей из FULL_VIDEO_USERS (по умолчанию yuri и amanda)
// идут напрямую на api.anthropic.com с ключом Anthropic сервера (ANTHROPIC_KEY, иначе личный ключ), мимо xpiki.
// Если прямой канал отказал (ключ, баланс, перегрузка, сеть), запрос уходит обычным путём через xpiki; via говорит, кто ответил
const FULL_VIDEO = () => env("FULL_VIDEO_USERS", "yuri,amanda").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
async function videoFetch(key, payload, orModels, signal, direct) {
  if (direct) {
    const dk = (env("ANTHROPIC_KEY") || "").trim() || key;
    if (dk) {
      try {
        const r = await fetch(API, { method: "POST", signal, headers: { "x-api-key": dk, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(payload) });
        // 400 — ошибка самого запроса (её разбирает вызывающий: кэш и т.п.), прямой канал при этом исправен
        if (r.ok || r.status === 400) return { res: r, via: "direct" };
        console.log("прямой канал отказал", r.status, (await r.text()).slice(0, 200));
      } catch (e) {
        if (signal && signal.aborted) throw e;
        console.log("прямой канал: сеть", String(e).slice(0, 200));
      }
    }
    return { res: await callAnthropic(key, payload, orModels, signal), via: "xpiki" };
  }
  return { res: await callAnthropic(key, payload, orModels, signal), via: null };
}

// ОСНОВНОЙ КАНАЛ xpiki: если в переменных сервиса задан XPIKI_KEY, запросы к Claude сначала идут
// через api.xpiki.com (экономия). Если xpiki недоступен (ключ отклонён, кончился баланс, сервер не отвечает
// после всех повторов), запрос уходит на запасной канал: свой ключ Anthropic (решение Юрия 02.12.2026).
// Работать только на своём ключе: удалить переменную XPIKI_KEY (или поставить XPIKI_OFF=1).
const XPIKI_API = "https://api.xpiki.com/v1/messages";
// замены, если xpiki отключил модель: цепочка до доступной
const XPIKI_ALT = { "claude-sonnet-5-5": "claude-sonnet-5", "claude-sonnet-5": "claude-opus-5-5", "claude-haiku-5-5": "claude-haiku-4-5" };
async function anthropicFetch(key, payload, signal) {
  const xk = env("XPIKI_KEY").trim();
  const origPayload = payload;
  if (xk && env("XPIKI_OFF") !== "1") {
    // xpiki часто отвечает 429 «нет свободных мощностей, повторите»: повторяем с паузами,
    // и только если так и не вышло, запрос уходит на свой ключ Anthropic
    const waits = [0, 3000, 5000, 8000, 10000, 12000, 15000];
    for (let a = 0; a < waits.length; a++) {
      if (waits[a]) await new Promise((r) => setTimeout(r, waits[a]));
      try {
        if (signal && signal.aborted) throw signal.reason || new DOMException("aborted", "AbortError");
        const xr = await fetch(XPIKI_API, {
          method: "POST", signal,
          headers: {
            "authorization": "Bearer " + xk,
            "x-api-key": xk,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
          },
          body: JSON.stringify(payload),
        });
        if (xr.ok) { console.log("xpiki ok", payload.model, a ? "попытка " + (a + 1) : ""); return xr; }
        const t = (await xr.text()).slice(0, 200);
        console.log("xpiki error", xr.status, "попытка " + (a + 1), t);
        // xpiki не знает модель (например, Sonnet 5.5 у них отключена): берём ближайшую доступную
        const alt = XPIKI_ALT[payload.model];
        if (/model_not_found|does not exist|is disabled/i.test(t) && alt) {
          console.log("xpiki: модели", payload.model, "нет, беру", alt);
          payload = { ...payload, model: alt }; a--; continue;
        }
        if (![408, 429, 500, 502, 503, 504, 529].includes(xr.status)) break;
      } catch (e) {
        if (signal && signal.aborted) throw e;
        console.log("xpiki network error", "попытка " + (a + 1), String(e).slice(0, 200));
      }
    }
    // xpiki недоступен: запасной канал ниже. Ключ для него: общий ANTHROPIC_KEY, иначе личный ключ пользователя.
    // Если своего ключа Anthropic нет совсем, возвращаем ошибку.
    key = env("ANTHROPIC_KEY").trim() || key;
    if (!key) {
      console.log("xpiki не ответил, своего ключа Anthropic нет, запрос отклонён", payload.model);
      return new Response(JSON.stringify({ type: "error", error: { type: "xpiki_busy", message: "Сервер перегружен, попробуйте через минуту" } }),
        { status: 424, headers: { "content-type": "application/json" } });
    }
    console.log("xpiki недоступен, запасной канал: свой ключ Anthropic", origPayload.model);
    payload = origPayload;
  }
  return fetch(API, {
    method: "POST", signal,
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

const TTS_MODELS = ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-3.8-flash-lite-tts"];

// Генерация речи через Gemini; модели пробуем по очереди — у каждой свой лимит в минуту
async function geminiTTS(text, voiceIn, modelIn) {
  const gkey = env("GEMINI_KEY");
  if (!gkey) return { error: "Голос Gemini не настроен", status: 501 };
  const voice = /^[A-Za-z]{3,20}$/.test(voiceIn || "") ? voiceIn : env("GEMINI_VOICE", "Sulafat");
  const first = TTS_MODELS.includes(modelIn) ? modelIn : env("GEMINI_TTS_MODEL", "gemini-3.8-flash-tts");
  const order = [first, ...TTS_MODELS.filter((m) => m !== first)];
  let r = null, lastErr = "", usedModel = "";
  const t0 = Date.now();
  for (let i = 0; i < order.length; i++) {
    const model = order[i];
    r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "x-goog-api-key": gkey, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        input: [{ type: "user_input", content: [{ type: "text", text,
          annotations: [{ type: "speech_metadata", style: env("GEMINI_STYLE", "спокойно, тепло и неторопливо, как добрый собеседник") }] }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice }] },
      }),
    });
    if (r.ok) { usedModel = model; break; }
    lastErr = `${model}: ${r.status} ${(await r.text()).slice(0, 300)}`;
    console.log("TTS error", lastErr);
    // основной голос упёрся в лимит в минуту: лучше подождать несколько секунд, чем переключаться на голос похуже
    const wait = Number((lastErr.match(/retry in ([\d.]+)s/) || [])[1]) || 0;
    const daily = /per.?day|PerDay|daily/i.test(lastErr);
    if (r.status === 429 && i === 0 && !daily && Date.now() - t0 < 30000) {
      await new Promise((res) => setTimeout(res, Math.min(Math.max(wait, 3), 20) * 1000));
      i--; if (Date.now() - t0 > 28000) i++;
      continue;
    }
  }
  if (!r.ok) {
    const wait = Number((lastErr.match(/retry in (\d+)s/) || [])[1]) || 0;
    return r.status === 429
      ? { error: "Слишком много запросов озвучки, подождите минуту", retryAfter: wait, details: lastErr, status: 429 }
      : { error: "Gemini не смог озвучить", details: lastErr, status: 502 };
  }
  const audio = findAudio(await r.json());
  if (!audio) return { error: "Gemini вернул ответ без звука", status: 502 };
  let bytes = Uint8Array.from(atob(audio.data), (c) => c.charCodeAt(0));
  if (!/wav/i.test(audio.mime || "") && !(bytes[0] === 0x52 && bytes[1] === 0x49)) bytes = pcmToWav(bytes, 24000);
  return { bytes, model: usedModel, backup: usedModel !== first };
}

// Голоса Fish Audio (id вида fish:<32 hex>). Бесплатная модель s3-pro-free, ключ FISH_API_KEY.
// Любая ошибка: вызывающий молча читает голосом Gemini.
const isFishVoice = (v) => /^fish:[0-9a-f]{32}$/.test(v || "");
async function fishTTS(text, voice) {
  const key = env("FISH_API_KEY").trim();
  if (!key) return { error: "FISH_API_KEY не задан", status: 501 };
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 55000);
  try {
    const r = await fetch("https://api.fish.audio/v1/tts", {
      method: "POST", signal: ctl.signal,
      headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json", "model": env("FISH_MODEL", "s3-pro-free") },
      body: JSON.stringify({ text, reference_id: voice.slice(5), format: "wav", sample_rate: 24000, normalize: true }),
    });
    if (!r.ok) { const t = (await r.text()).slice(0, 300); console.log("Fish TTS error", r.status, t); return { error: "Fish Audio: " + r.status + " " + t, status: r.status }; }
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length < 1000) return { error: "Fish Audio вернул пустой звук", status: 502 };
    return { bytes, model: "fish-" + env("FISH_MODEL", "s3-pro-free") };
  } catch (e) { return { error: "Fish Audio не ответил: " + String(e), status: 504 }; }
  finally { clearTimeout(timer); }
}

// Чтение вслух в диалогах: Google Cloud Text-to-Speech (Chirp 3 HD, 1 млн знаков в месяц бесплатно).
// Голос меняется переменной TTS_DIALOG_VOICE (без кода языка), ключ GOOGLE_TTS_API_KEY, иначе ключ Gemini.
// Ролики сюда не идут. Любая ошибка: вызывающий молча уходит на Gemini TTS.
const TTS_DIALOG_VOICE = () => env("TTS_DIALOG_VOICE", "Chirp3-HD-Kore");
async function cloudTTS(text, lang, voiceIn) {
  const keyVar = env("GOOGLE_TTS_API_KEY").trim() ? "GOOGLE_TTS_API_KEY" : "GEMINI_KEY";
  const key = env(keyVar).trim();
  if (!key) return { error: "no key", reason: "NO_KEY", keyVar };
  const code = lang === "en" ? "en-US" : "ru-RU";
  const name = `${code}-${/^[A-Za-z]{3,20}$/.test(voiceIn || "") ? "Chirp3-HD-" + voiceIn : TTS_DIALOG_VOICE()}`;
  // лимит запроса 5000 байт: длинный текст режем по предложениям
  const enc = new TextEncoder(), parts = [];
  let cur = "";
  for (const s of text.match(/[^.!?…\n]+[.!?…]*["»)]*\s*|\n+/g) || [text]) {
    if (cur && enc.encode(cur + s).length > 4500) { parts.push(cur); cur = ""; }
    cur += s;
    while (enc.encode(cur).length > 4500) { parts.push(cur.slice(0, 1500)); cur = cur.slice(1500); }
  }
  if (cur.trim()) parts.push(cur);
  const pcm = [];
  for (const p of parts) {
    const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ input: { text: p }, voice: { languageCode: code, name }, audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: 24000 } }),
    });
    if (!r.ok) {
      const raw = await r.text(); let e = {}; try { e = JSON.parse(raw).error || {}; } catch (_) {}
      const reason = ((e.details || []).find((d) => d && d.reason) || {}).reason || e.status || ("HTTP_" + r.status);
      console.log("Cloud TTS error", r.status, reason);
      return { error: String(e.message || raw).slice(0, 300), status: r.status, reason, keyVar, voice: name };
    }
    const d = await r.json();
    if (!d.audioContent) return { error: "empty", reason: "EMPTY_AUDIO", keyVar, voice: name };
    let b = Uint8Array.from(atob(d.audioContent), (c) => c.charCodeAt(0));
    // у LINEAR16 в ответе заголовок WAV: берём только звук после блока data
    if (b[0] === 0x52 && b[1] === 0x49) {
      for (let i = 12; i + 8 <= b.length;) {
        const id = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]), n = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24);
        if (id === "data") { b = b.slice(i + 8, Math.min(b.length, i + 8 + n)); break; }
        i += 8 + n + (n & 1);
      }
    }
    pcm.push(b);
  }
  const all = new Uint8Array(pcm.reduce((a, x) => a + x.length, 0));
  let o = 0; for (const x of pcm) { all.set(x, o); o += x.length; }
  return { bytes: pcmToWav(all, 24000), model: "chirp3-hd", keyVar, voice: name };
}

// Хранилище образцов голосов (Deno KV). Значение в KV — до 64 КБ, поэтому режем на части
const SAMPLE_TEXT = "Здравствуйте! Так звучит мой голос. Я буду читать вам ответы.";
const SAMPLE_TEXT_EN = "Hello! This is how my voice sounds. I will read the answers to you.";
const SAMPLE_VER = "v1";
let KV = null, KV_TRIED = false;
async function kvOpen() {
  if (KV || KV_TRIED) return KV;
  KV_TRIED = true;
  try { if (typeof Deno !== "undefined" && Deno.openKv) KV = await Deno.openKv(); } catch (e) { console.log("KV недоступен", String(e)); }
  return KV;
}
/* Код творческого ролика пишется на сервере: телефон может уйти в фон или потерять связь,
   а сервер сам дождётся ответа Claude и сложит его в хранилище; телефон забирает текст кусками (/job). */
const JOB_PART = 20000, JOB_TTL = { expireIn: 86400_000 };
// ---- Кэширование промптов Anthropic ----
// Точки кэша: system + два последних сообщения пользователя (текущее и предыдущее), итого не больше 3 из 4.
// Точка на предыдущем вопросе гарантирует, что следующий запрос найдёт запись прошлого шага,
// даже если ответы длинные (веб-поиск и т. п.). Короткие префиксы API просто не кэширует, это не ошибка.
// Тексты навыков держим в памяти процесса минуту: не читаем KV на каждом вопросе.
// getMany в Deno KV берёт не больше 10 ключей, поэтому читаем пачками по 10 параллельно
const SKILL_TXT = new Map(); // `${user}:${id}:${parts}` → { text, t }
async function skillText(kv, uid, s) {
  const k = `${uid}:${s.id}:${s.parts || 0}`, hit = SKILL_TXT.get(k);
  if (hit && Date.now() - hit.t < 60000) return hit.text;
  const keys = Array.from({ length: s.parts || 0 }, (_, n) => ["skillt", uid, s.id, n]);
  const packs = [];
  for (let i = 0; i < keys.length; i += 10) packs.push(kv.getMany(keys.slice(i, i + 10)));
  const text = (await Promise.all(packs)).flat().map((x) => x.value || "").join("");
  SKILL_TXT.set(k, { text, t: Date.now() });
  return text;
}
function addCache(payload, ttl, onlySystem) {
  stripCache(payload); // вдруг клиент сам прислал cache_control: не превысим лимит 4
  const cc = ttl ? { type: "ephemeral", ttl } : { type: "ephemeral" };
  if (typeof payload.system === "string" && payload.system.trim()) {
    payload.system = [{ type: "text", text: payload.system, cache_control: cc }];
  }
  if (onlySystem || !Array.isArray(payload.messages)) return;
  const msgs = payload.messages.slice(); // не трогаем body.messages
  let marked = 0;
  for (let i = msgs.length - 1; i >= 0 && marked < 2; i--) {
    const m = msgs[i];
    if (!m || m.role !== "user") continue;
    const c = cacheContent(m.content, cc);
    if (c) { msgs[i] = { ...m, content: c }; marked++; }
  }
  payload.messages = msgs;
}
function cacheContent(content, cc) {
  // строка = короткая запись одного текстового блока, префикс от этого не меняется
  if (typeof content === "string") return content.trim() ? [{ type: "text", text: content, cache_control: cc }] : null;
  if (!Array.isArray(content)) return null;
  for (let j = content.length - 1; j >= 0; j--) {
    const b = content[j];
    if (!b || typeof b !== "object") continue;
    if (b.type === "text" && !String(b.text || "").trim()) continue; // на пустой текст метку ставить нельзя
    if (!["text", "image", "document", "tool_result"].includes(b.type)) continue;
    const out = content.slice(); out[j] = { ...b, cache_control: cc };
    return out;
  }
  return null;
}
// Убирает все cache_control. Возвращает true, если было что убирать (для повтора после 400)
function stripCache(payload) {
  let found = false;
  const clean = (arr) => arr.map((b) => {
    if (b && typeof b === "object" && "cache_control" in b) { found = true; const { cache_control: _, ...r } = b; return r; }
    return b;
  });
  if (Array.isArray(payload.system)) payload.system = clean(payload.system);
  if (Array.isArray(payload.messages)) {
    payload.messages = payload.messages.map((m) => Array.isArray(m?.content) && m.content.some((b) => b && b.cache_control) ? { ...m, content: clean(m.content) } : m);
  }
  return found;
}

// JOB_BEAT: отметка жизни задания пишется по таймеру, даже пока от модели нет кусков (телефон считает задание умершим через 180 с без отметки);
// JOB_STALL: от модели нет ни байта дольше этого (до первого байта или посреди потока) — запрос прерывается:
// без текста повторяется в том же цикле попыток, с текстом задание завершается ошибкой «Claude прервал ответ»
async function jobRun(kv, id, owner, key, payload, selfUrl, orModels, direct) {
  const BEAT = Number(env("JOB_BEAT_MS", "15000")), STALL = Number(env("JOB_STALL_MS", "240000"));
  let text = "", stop = null, err = null, saved = 0, last = 0, finished = false, wq = Promise.resolve(), via = null, usage = null;
  // записи о задании идут строго по очереди: отметка жизни не может лечь после итоговой записи done
  const put = (done) => (wq = wq.then(async () => {
    if (finished && !done) return;
    const at = kv.atomic();
    for (let i = Math.floor(saved / JOB_PART); i <= Math.floor(text.length / JOB_PART); i++) at.set(["cjob", id, "p", i], text.slice(i * JOB_PART, (i + 1) * JOB_PART), JOB_TTL);
    at.set(["cjob", id, "m"], { user: owner, len: text.length, stop, err, done: !!done, t: Date.now(), via, usage }, JOB_TTL);
    await at.commit(); saved = text.length; last = Date.now();
  }).catch((e) => console.log("job flush", String(e))));
  const flush = (done) => { if (done) finished = true; return put(done); };
  // пока пишется ответ, сервер сам себя будит, чтобы его не усыпили без запросов от телефона
  const ping = setInterval(() => { fetch(selfUrl + "/").catch(() => {}); }, 20000);
  const beat = setInterval(() => { if (!finished && Date.now() - last >= BEAT - 50) put(false); }, BEAT);
  let ctl = null, lastByte = Date.now();
  const watch = setInterval(() => { if (ctl && Date.now() - lastByte > STALL) { console.log("job: модель молчит", Math.round((Date.now() - lastByte) / 1000), "с — прерываю"); ctl.abort(new Error("stall")); } }, Math.min(5000, Math.max(200, STALL / 4)));
  try {
    for (let a = 0; a < 4; a++) {
      ctl = new AbortController(); lastByte = Date.now();
      let res;
      try { const vr = await videoFetch(key, payload, orModels, ctl.signal, direct); res = vr.res; via = vr.via; }
      catch (e) { if (ctl.signal.aborted && a < 3) { console.log("job: нет ответа модели, повтор", a + 1); continue; } throw ctl.signal.aborted ? new Error("Claude не ответил") : e; }
      if (!res.ok) {
        const t = await res.text();
        if (res.status === 400 && /cache_control|cache|ttl/i.test(t) && stripCache(payload)) continue;
        if (res.status === 400 && payload.tools && /tool/i.test(t)) { delete payload.tools; continue; }
        if (res.status === 400 && payload.output_config && /effort|output_config/i.test(t)) { delete payload.output_config; continue; }
        if ([429, 500, 502, 503, 529].includes(res.status) && a < 3) { await new Promise((r) => setTimeout(r, 6000 * (a + 1))); continue; }
        throw new Error(res.status === 529 ? "Claude перегружен, попробуйте через минуту" : res.status === 429 ? "Слишком много запросов, подождите немного" : "Claude сейчас недоступен (" + res.status + ")");
      }
      const rd = res.body.getReader(), dec = new TextDecoder();
      let buf = "";
      try {
        for (;;) {
          const { value, done } = await rd.read();
          if (done) break;
          lastByte = Date.now();
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith("data:")) continue;
            let ev; try { ev = JSON.parse(line.slice(5)); } catch (_) { continue; }
            if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") text += ev.delta.text;
            else if (ev.type === "message_start" && ev.message?.usage) usage = { ...ev.message.usage };
            else if (ev.type === "message_delta") { if (ev.delta?.stop_reason) stop = ev.delta.stop_reason; if (ev.usage) usage = { ...(usage || {}), ...ev.usage }; }
            else if (ev.type === "error") err = "Claude прервал ответ";
          }
          if (Date.now() - last > 1500) await flush(false);
        }
      } catch (e) {
        if (!ctl.signal.aborted) throw e;
        try { rd.cancel().catch(() => {}); } catch (_) {}
        if (!text && a < 3) { console.log("job: поток завис до текста, повтор", a + 1); stop = null; err = null; continue; }
        err = "Claude прервал ответ";
      }
      if (!stop && !err) err = "Ответ Claude оборвался";
      break;
    }
    if (!stop && !err) err = "Claude не ответил";
  } catch (e) { err = String(e.message || e).slice(0, 200); }
  finally { ctl = null; clearInterval(ping); clearInterval(beat); clearInterval(watch); }
  await flush(true);
}
async function sampleGet(voice) {
  const kv = await kvOpen();
  if (!kv) return null;
  const n = (await kv.get(["sample", SAMPLE_VER, voice, "n"])).value;
  if (!n) return null;
  const parts = [];
  for (let i = 0; i < n; i++) { const p = (await kv.get(["sample", SAMPLE_VER, voice, i])).value; if (!p) return null; parts.push(p); }
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function samplePut(voice, bytes) {
  const kv = await kvOpen();
  if (!kv) return;
  const size = 60000, n = Math.ceil(bytes.length / size);
  try {
    for (let i = 0; i < n; i++) await kv.set(["sample", SAMPLE_VER, voice, i], bytes.slice(i * size, (i + 1) * size));
    await kv.set(["sample", SAMPLE_VER, voice, "n"], n);
  } catch (e) { console.log("KV запись не удалась", String(e)); }
}

// ===== Ролики, которыми делятся: хранятся в KV частями, живут полгода =====
const VID_TTL = { expireIn: 180 * 24 * 3600_000 };
const VID_MEM = new Map();
function vidId() { const a = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => a[b % a.length]).join(""); }
// учёт хранилища: сколько байт записано и прочитано за месяц (лимиты бесплатного Deno KV)
async function storCount(kv, kind, n) { try { await kv.atomic().sum(["stor", kind, new Date().toISOString().slice(0, 7)], BigInt(Math.round(n))).commit(); } catch (_) {} }
async function blobPut(kv, prefix, bytes) {
  storCount(kv, "w", bytes.length);
  const size = 60000, n = Math.ceil(bytes.length / size);
  for (let i = 0; i < n; i += 10) {
    const op = kv.atomic();
    for (let j = i; j < Math.min(n, i + 10); j++) op.set([...prefix, j], bytes.slice(j * size, (j + 1) * size), VID_TTL);
    await op.commit();
  }
  return n;
}
async function blobGet(kv, prefix, n) {
  storCount(kv, "r", n * 60000);
  const keys = []; for (let i = 0; i < n; i++) keys.push([...prefix, i]);
  const parts = [];
  for (let i = 0; i < keys.length; i += 10) { const got = await kv.getMany(keys.slice(i, i + 10)); for (const g of got) { if (!g.value) return null; parts.push(g.value); } }
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function vidCounts(kv, id) {
  const [v, hh, cta, sh, jn] = await kv.getMany([["vidc", id, "views"], ["vidc", id, "hearts"], ["vidc", id, "cta"], ["vidc", id, "shares"], ["vidc", id, "joins"]]);
  return { views: u64(v.value), hearts: u64(hh.value), cta: u64(cta.value), shares: u64(sh.value), joins: u64(jn.value) };
}
function rangeResponse(req, bytes, type, h) {
  const base = { ...h, "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", "Accept-Ranges": "bytes", "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges" };
  const rg = (req.headers.get("Range") || "").match(/bytes=(\d*)-(\d*)/);
  if (rg) {
    const a = rg[1] === "" ? Math.max(0, bytes.length - Number(rg[2])) : Number(rg[1]);
    const b = Math.min(rg[1] !== "" && rg[2] !== "" ? Number(rg[2]) : bytes.length - 1, bytes.length - 1);
    if (a > b) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${bytes.length}` } });
    return new Response(bytes.slice(a, b + 1), { status: 206, headers: { ...base, "Content-Range": `bytes ${a}-${b}/${bytes.length}`, "Content-Length": String(b - a + 1) } });
  }
  return new Response(bytes, { status: 200, headers: { ...base, "Content-Length": String(bytes.length) } });
}
const REACT_HITS = new Map();
function reactLimited(ip) {
  const now = Date.now(), arr = (REACT_HITS.get(ip) || []).filter((t) => now - t < 3600_000);
  arr.push(now); REACT_HITS.set(ip, arr);
  return arr.length > 40;
}
async function headerAuth(req, ip) {
  const dec = (v) => { try { return decodeURIComponent(v || ""); } catch (_) { return ""; } };
  return auth({ user: dec(req.headers.get("X-User")), password: dec(req.headers.get("X-Pass")) }, ip);
}

// Музыка для видео (сгенерирована в Runway) — хранится в KV частями по 60 КБ
async function musicGet(id) {
  const kv = await kvOpen(); if (!kv) return null;
  storCount(kv, "r", 3_800_000);
  const n = (await kv.get(["music", id, "n"])).value; if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(["music", id, i]);
  const parts = [];
  for (let i = 0; i < keys.length; i += 10) { const got = await kv.getMany(keys.slice(i, i + 10)); for (const g of got) { if (!g.value) return null; parts.push(g.value); } }
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function musicPut(id, bytes) {
  const kv = await kvOpen(); if (!kv) throw new Error("хранилище недоступно");
  storCount(kv, "w", bytes.length);
  const size = 60000, n = Math.ceil(bytes.length / size);
  for (let i = 0; i < n; i++) await kv.set(["music", id, i], bytes.slice(i * size, (i + 1) * size));
  await kv.set(["music", id, "n"], n);
}
const MUSIC_MEM = new Map();

// Ищем в ответе Gemini звук в base64 (поле data рядом с mime_type/audio)
function findAudio(o, depth = 0) {
  if (!o || typeof o !== "object" || depth > 8) return null;
  if (typeof o.data === "string" && o.data.length > 200) {
    const mime = o.mime_type || o.mimeType || o.type || "";
    return { data: o.data, mime };
  }
  for (const v of Object.values(o)) { const f = findAudio(v, depth + 1); if (f) return f; }
  return null;
}
// Сырой PCM 16 бит моно -> WAV
function pcmToWav(pcm, rate) {
  const buf = new Uint8Array(44 + pcm.length);
  const dv = new DataView(buf.buffer);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  w(0, "RIFF"); dv.setUint32(4, 36 + pcm.length, true); w(8, "WAVE"); w(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  w(36, "data"); dv.setUint32(40, pcm.length, true); buf.set(pcm, 44);
  return buf;
}

// Живой режим с камерой через Gemini: ответ отдаём в том же потоковом формате, что у Claude,
// поэтому приложение ничего не замечает. Если Gemini не ответил, вызывающий код уйдёт в Claude.
function toGemini(messages) {
  return messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: (Array.isArray(m.content) ? m.content : [{ type: "text", text: String(m.content || "") }]).map((b) => {
    if (b.type === "image" && b.source?.data) return { inline_data: { mime_type: b.source.media_type || "image/jpeg", data: b.source.data } };
    return { text: b.type === "text" ? (b.text || " ") : " " };
  }) }));
}
// Что приняла каждая модель Gemini (в памяти процесса): варианты перебираем один раз, а не на каждой реплике
const GEM_CAP = new Map(); // модель → { lvl, res, search, t }
const GEM_BAD = new Map(); // модель → до какого времени её не пробовать (404, нет такой модели)
const GEM_CAP_TTL = 6 * 3600000; // раз в 6 часов перепроверяем: вдруг модель начала принимать minimal
// Поиск Google только по целым словам (\b в JS не понимает кириллицу, поэтому \p{L} и флаг u)
const LIVE_SEARCH_RE = /(?<![\p{L}\d])(?:цен(?:а|ы|у|е|ой|ам|ами|ах|ник\p{L}*)?|стоимост\p{L}*|почём|почем|сколько\s+(?:стоит|стоят|стоил\p{L}*|будет\s+стоить)|курс(?:а|е|ы)?\s+(?:валют\p{L}*|рубл\p{L}*|доллар\p{L}*|евро|рупи\p{L}*|бат\p{L}*|юан\p{L}*)|отзыв(?:ы|ов|а|ам|ах)?|марк(?:а|и|у|ой)|что\s+это\s+за|где\s+(?:купить|продаётся|продается|продают|достать)|рупи(?:я|и|ю|й|ям|ях)|доставк\p{L}*|рейтинг\p{L}*|маркетплейс\p{L}*|оценк(?:а|и|у|ой)\s+(?:\p{L}+\s+)?(?:товар\p{L}*|на\s+маркетплейс\p{L}*)|price[sd]?|how\s+much|where\s+to\s+buy|reviews?|ratings?|stars|exchange\s+rate)(?![\p{L}\d])/iu;
// Высокое разрешение кадра только когда просят прочитать или перевести текст
const LIVE_TEXT_RE = /(?<![\p{L}\d])(?:прочит\p{L}*|прочт\p{L}*|прочесть|читай\p{L}*|написан\p{L}*|перевед\p{L}*|перевест\p{L}*|перевод\p{L}*|надпис\p{L}*|мелк\p{L}*\s+шрифт\p{L}*|рейтинг\p{L}*|read|translat\p{L}*|what\s+does\s+it\s+say)(?![\p{L}\d])/iu;
async function geminiLiveStream(payload) {
  const gkey = env("GEMINI_KEY");
  if (!gkey) return null;
  const sys = Array.isArray(payload.system) ? payload.system.map((x) => x.text || "").join("\n") : String(payload.system || "");
  const models = [...new Set([env("GEMINI_LIVE_MODEL", "gemini-3.8-flash"), "gemini-3.7-flash"])];
  // Текст последней реплики пользователя
  const msgs = Array.isArray(payload.messages) ? payload.messages : [];
  const lastU = [...msgs].reverse().find((x) => x && x.role === "user");
  const lastText = !lastU ? "" : typeof lastU.content === "string" ? lastU.content
    : (Array.isArray(lastU.content) ? lastU.content.filter((b) => b && b.type === "text").map((b) => b.text || "").join(" ") : "");
  const wantSearch = LIVE_SEARCH_RE.test(lastText);
  const wantHi = LIVE_TEXT_RE.test(lastText);
  const contents = toGemini(payload.messages);
  for (const m of models) {
    if ((GEM_BAD.get(m) || 0) > Date.now()) continue;
    const known = GEM_CAP.get(m);
    const fresh = !!known && Date.now() - known.t < GEM_CAP_TTL;
    // по умолчанию: размышления minimal, разрешение задаём явно, поиск по надобности
    const cap = fresh ? { ...known } : { lvl: "minimal", res: true, search: true };
    let r = null, changed = false;
    for (let tries = 0; tries < 4; tries++) {
      const srch = wantSearch && cap.search;
      const gen = { maxOutputTokens: 900, temperature: 1.0 };
      if (cap.lvl) gen.thinkingConfig = { thinkingLevel: cap.lvl };
      if (cap.res) gen.mediaResolution = wantHi ? "MEDIA_RESOLUTION_HIGH" : "MEDIA_RESOLUTION_MEDIUM";
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:streamGenerateContent?alt=sse`, {
        method: "POST", headers: { "x-goog-api-key": gkey, "content-type": "application/json" },
        body: JSON.stringify({
          contents,
          ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}),
          ...(srch ? { tools: [{ google_search: {} }] } : {}),
          generationConfig: gen,
        }),
      }).catch(() => null);
      if (!r) return null;
      if (r.ok) break;
      const err = await r.text().catch(() => ""); // тело освобождаем всегда
      if (r.status === 404) GEM_BAD.set(m, Date.now() + 3600000);
      if (r.status !== 400) break;
      // 400: убираем то, на что ругается Gemini; если по тексту не понять, по очереди.
      // Без thinkingLevel модель думает на уровне high, поэтому minimal → low, а не «по умолчанию»
      changed = true;
      if (/thinking/i.test(err) && cap.lvl) cap.lvl = cap.lvl === "minimal" ? "low" : null;
      else if (/media.?resolution/i.test(err) && cap.res) cap.res = false;
      else if (srch && /tool|search|ground/i.test(err)) cap.search = false;
      else if (cap.lvl === "minimal") cap.lvl = "low";
      else if (cap.res) cap.res = false;
      else if (srch) cap.search = false;
      else break;
    }
    if (r && r.ok) {
      if (changed || !fresh) GEM_CAP.set(m, { ...cap, t: Date.now() });
      const enc = new TextEncoder(), dec = new TextDecoder();
      const ev = (o) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
      const reader = r.body.getReader();
      const stream = new ReadableStream({
        async start(c) {
          c.enqueue(ev({ type: "message_start", message: { id: "gemini", type: "message", role: "assistant", model: m, content: [], usage: { input_tokens: 0, output_tokens: 0 } } }));
          c.enqueue(ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
          let buf = "";
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              let i;
              while ((i = buf.indexOf("\n")) >= 0) {
                const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
                if (!line.startsWith("data:")) continue;
                let d; try { d = JSON.parse(line.slice(5)); } catch (_) { continue; }
                const t = (d.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || "").join("");
                if (t) c.enqueue(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } }));
              }
            }
          } catch (_) { /* обрыв: отдаём, что успели */ }
          c.enqueue(ev({ type: "content_block_stop", index: 0 }));
          c.enqueue(ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 0 } }));
          c.enqueue(ev({ type: "message_stop" }));
          c.close();
        },
      });
      return stream;
    }
  }
  return null;
}

// Разбор видео, звука и картинок через Gemini для администратора (задачи Claude для Юрия).
// Файл приходит телом запроса, задание и тип — в заголовке X-Meta. Большие файлы идут через File API.
// ответ Gemini о записи → { lang, phrases: [{t0, t1, text}] } по времени, в пределах записи; null, если это не JSON
export function parseVoicePhrases(txt, sec) {
  let d = null;
  const s = String(txt || "").replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "");
  try { d = JSON.parse(s); } catch (_) { const m = s.match(/\{[\s\S]*\}/); if (m) { try { d = JSON.parse(m[0]); } catch (_) {} } }
  if (!d || typeof d !== "object") return null;
  const list = Array.isArray(d) ? d : Array.isArray(d.phrases) ? d.phrases : null;
  if (!list) return null;
  const dur = sec > 0 ? sec : Infinity;
  const phrases = list.slice(0, 400).map((p) => ({ t0: Number(p && p.t0), t1: Number(p && p.t1), text: String((p && p.text) || "").replace(/\s+/g, " ").trim().slice(0, 600) }))
    .filter((p) => p.text && Number.isFinite(p.t0) && Number.isFinite(p.t1) && p.t1 > p.t0 && p.t0 < dur)
    .map((p) => ({ t0: Math.max(0, +p.t0.toFixed(2)), t1: +Math.min(dur, p.t1).toFixed(2), text: p.text }))
    .sort((a, b) => a.t0 - b.t0);
  return { lang: String((!Array.isArray(d) && d.lang) || "").slice(0, 12), phrases };
}

async function geminiAnalyze(bytes, mime, prompt) {
  const gkey = env("GEMINI_KEY");
  if (!gkey) return { error: "Нет ключа Gemini" };
  let part = null;
  if (!bytes.length) { /* только текст */ }
  else if (bytes.length > 15_000_000) {
    const st = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", { method: "POST",
      headers: { "x-goog-api-key": gkey, "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(bytes.length), "X-Goog-Upload-Header-Content-Type": mime, "content-type": "application/json" },
      body: JSON.stringify({ file: { display_name: "analyze" } }) });
    const up = st.headers.get("x-goog-upload-url");
    if (!up) return { error: "Не удалось начать загрузку: " + st.status };
    const fr = await fetch(up, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: bytes });
    let f = (await fr.json().catch(() => ({}))).file;
    if (!f?.uri) return { error: "Файл не загрузился" };
    for (let i = 0; i < 60 && f.state === "PROCESSING"; i++) {
      await new Promise((s) => setTimeout(s, 3000));
      f = await (await fetch(`https://generativelanguage.googleapis.com/v1beta/${f.name}`, { headers: { "x-goog-api-key": gkey } })).json();
    }
    part = { file_data: { mime_type: mime, file_uri: f.uri } };
  } else {
    let bin = ""; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
    part = { inline_data: { mime_type: mime, data: btoa(bin) } };
  }
  let last = "";
  for (const m of [env("GEMINI_ANALYZE_MODEL", "gemini-3.8-flash"), "gemini-3.7-flash", "gemini-2.5-flash"]) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: "POST",
      headers: { "x-goog-api-key": gkey, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: part ? [part, { text: prompt }] : [{ text: prompt }] }], generationConfig: { temperature: 0.2 } }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { last = d.error?.message || ("Gemini " + r.status); continue; }
    return { text: (d.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || "").join("").trim(), model: m, usage: d.usageMetadata };
  }
  return { error: last };
}

// Omni идёт через пересылку Cloudflare в регионе США: из Нидерландов (где стоит этот сервер) Google не даёт править загруженное видео.
const OMNI_BASE = env("OMNI_BASE", "https://gemini-relay.j-a-g.workers.dev");
// Gemini Omni: правка ролика по заданию. Модели по очереди (переменная OMNI_MODEL первой).
async function omniEdit(bytes, mime, prompt, ar, kv, id) {
  const gkey = env("GEMINI_KEY");
  let bin = ""; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const data = btoa(bin);
  const task = prompt + "\nKeep the people, faces, lip movements, timing and camera motion exactly as in the source. No text, captions, logos or watermarks.";
  let last = "";
  for (const model of [...new Set([env("OMNI_MODEL", "gemini-omni-1.2-flash"), "gemini-omni-1.2-flash-preview", "gemini-omni-1.1-flash", "gemini-omni-flash-preview"])]) {
    const r = await fetch(OMNI_BASE + "/v1beta/interactions", { method: "POST",
      headers: { "x-goog-api-key": gkey, "content-type": "application/json" },
      body: JSON.stringify({ model, input: [{ type: "video", mime_type: mime, data }, { type: "text", text: task }],
        response_format: { type: "video", aspect_ratio: ar, resolution: "720p" }, store: false, background: false, stream: false }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const m = model + ": " + (d.error?.message || r.status); last = last ? last + " | " + m : m; console.log("omni", m); if (r.status === 429) return { error: "Gemini занят, попробуйте позже" }; continue; }
    let vid = null; const walk = (x) => { if (!x || vid) return; if (Array.isArray(x)) return x.forEach(walk); if (typeof x === "object") { if (x.type === "video" && (x.data || x.uri)) { vid = x; return; } Object.values(x).forEach(walk); } };
    walk(d.steps || d.outputs || d);
    if (!vid) { last = model + ": ответ без видео"; continue; }
    if (vid.uri) return { uri: vid.uri, mime: vid.mime_type || "video/mp4", model };
    const raw = Uint8Array.from(atob(vid.data), (c) => c.charCodeAt(0)), PART = 60000, n = Math.ceil(raw.length / PART);
    for (let i = 0; i < n; i++) await kv.set(["ofile", id, i], raw.subarray(i * PART, (i + 1) * PART), JOB_TTL);
    return { parts: n, mime: vid.mime_type || "video/mp4", model, bytes: raw.length };
  }
  return { error: last || "Omni не ответил" };
}

export async function handler(req, info) {
  try { if (new URL(req.url).pathname.startsWith("/pa/")) return await paHandler(req, { geminiTTS }); } catch (e) { console.log("pa error", String(e)); }
  // фото-сервис photo.duetplay.app: отдельный модуль photo.js, всё под /photo/
  if (new URL(req.url).pathname.startsWith("/photo/")) { try { return await (await import("./photo.js")).photoHandler(req, info); } catch (e) { console.log("photo error", String(e)); return new Response(JSON.stringify({ error: "unavailable" }), { status: 503, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } }); } }
  const ip = info?.remoteAddr?.hostname || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "anon";
  const origin = req.headers.get("Origin") || "";
  const h = cors(origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });

  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname === "/") {
    return json({ ok: true, service: "pomoshnik-proxy" }, 200, h);
  }
  // переходник к API ВКонтакте для раздела статей shuster.pomoshnik.ai: отложенные посты групп.
  // Ключ ВК присылает сама страница (ключ редактора), здесь он не хранится. Только методы стены.
  if (req.method === "POST" && url.pathname === "/vk") {
    if (origin !== "https://shuster.pomoshnik.ai") return json({ error: "Нет доступа" }, 403, h);
    const VK_METHODS = ["wall.get", "wall.getById", "wall.post", "wall.edit", "wall.delete", "groups.getById", "utils.resolveScreenName", "users.get"];
    let b = {};
    try { b = await req.json(); } catch (_) { /* пусто */ }
    if (!VK_METHODS.includes(b.method)) return json({ error: "Метод не разрешён" }, 400, h);
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(b.params || {})) if (v !== undefined && v !== null) form.set(k, String(v));
    form.set("access_token", String(b.token || ""));
    form.set("v", "5.199");
    const r = await fetch("https://api.vk.com/method/" + b.method, { method: "POST", body: form });
    return new Response(await r.text(), { status: 200, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } });
  }
  // картинки поста с Яндекс Диска в ВК для отложенного поста: вернёт строки вложений photo<owner>_<id>
  if (req.method === "POST" && url.pathname === "/vk-photo") {
    if (origin !== "https://shuster.pomoshnik.ai") return json({ error: "Нет доступа" }, 403, h);
    let b = {};
    try { b = await req.json(); } catch (_) { /* пусто */ }
    const vkm = async (m, params) => {
      const f = new URLSearchParams(params); f.set("access_token", String(b.token || "")); f.set("v", "5.199");
      const d = await (await fetch("https://api.vk.com/method/" + m, { method: "POST", body: f })).json();
      if (d.error) throw new Error(d.error.error_msg || "ВК: ошибка");
      return d.response;
    };
    const okHost = (u) => { try { const x = new URL(u); return x.protocol === "https:" && /(^|\.)(yandex\.ru|yandex\.net|yadi\.sk|yandex\.com)$/.test(x.hostname); } catch (_) { return false; } };
    const gid = String(Math.abs(Number(b.group_id) || 0));
    const urls = (Array.isArray(b.urls) ? b.urls : []).filter(okHost).slice(0, 10);
    if (!gid || gid === "0" || !urls.length) return json({ error: "Нет группы или картинок" }, 400, h);
    try {
      const out = [];
      for (const u of urls) {
        const srv = await vkm("photos.getWallUploadServer", { group_id: gid });
        const img = await fetch(u);
        if (!img.ok) throw new Error("Картинка не скачалась: " + img.status);
        const blob = await img.blob();
        const fd = new FormData();
        fd.append("photo", new File([blob], "image.jpg", { type: blob.type || "image/jpeg" }));
        const up = await (await fetch(srv.upload_url, { method: "POST", body: fd })).json();
        const saved = await vkm("photos.saveWallPhoto", { group_id: gid, server: String(up.server), photo: up.photo, hash: up.hash });
        const ph = saved[0];
        out.push("photo" + ph.owner_id + "_" + ph.id);
      }
      return json({ attachments: out }, 200, h);
    } catch (e) {
      return json({ error: String(e.message || e) }, 200, h);
    }
  }
  // готовый образец голоса отдаём без пароля — генерировать новые может только вошедший пользователь
  // проверка озвучки диалогов: открыть в браузере, ответ показывает, работает ли Cloud TTS и почему нет
  // проверка голосов Fish Audio: /fish-check показывает, работает ли ключ и бесплатная модель
  if (req.method === "GET" && url.pathname === "/fish-check") {
    const v = isFishVoice(url.searchParams.get("voice")) ? url.searchParams.get("voice") : "fish:88b5c796d3cc4f169fae6d6527357c3b";
    const r = await fishTTS("Проверка голоса.", v);
    return json(r.error ? { ok: false, status: r.status, message: String(r.error).slice(0, 300) } : { ok: true, model: r.model, audioBytes: r.bytes.length }, 200, { ...cors(req.headers.get("Origin") || ""), "Cache-Control": "no-store" });
  }
  if (req.method === "GET" && url.pathname === "/tts-check") {
    const r = await cloudTTS("Проверка", url.searchParams.get("lang") === "en" ? "en" : "ru", null).catch((e) => ({ error: String(e), reason: "EXCEPTION" }));
    return json(r.error ? { ok: false, googleStatus: r.status || 0, reason: r.reason || "ERROR", message: String(r.error).slice(0, 300), keyVar: r.keyVar || "", voice: r.voice || "" }
      : { ok: true, googleStatus: 200, keyVar: r.keyVar, voice: r.voice, audioBytes: r.bytes.length }, 200, { ...cors(req.headers.get("Origin") || ""), "Cache-Control": "no-store" });
  }
  if (req.method === "GET" && url.pathname === "/sample") {
    const voice = url.searchParams.get("voice") || "";
    const en = url.searchParams.get("lang") === "en";
    const bytes = /^[A-Za-z]{3,20}$/.test(voice) || isFishVoice(voice) ? await sampleGet(en ? voice + "@en" : voice) : null;
    if (!bytes) return json({ error: "Образца пока нет" }, 404, h);
    return new Response(bytes, { status: 200, headers: { ...h, "Content-Type": "audio/wav", "Cache-Control": "public, max-age=31536000" } });
  }
  // музыка для видео — без пароля, с поддержкой Range (iPhone просит звук кусками)
  const mm = url.pathname.match(/^\/music\/([a-z0-9]{2,24})\.mp3$/);
  if (req.method === "GET" && mm) {
    let bytes = MUSIC_MEM.get(mm[1]);
    if (!bytes) { bytes = await musicGet(mm[1]); if (bytes && MUSIC_MEM.size < 30) MUSIC_MEM.set(mm[1], bytes); }
    if (!bytes) return json({ error: "Трека нет" }, 404, h);
    const base = { ...h, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable", "Accept-Ranges": "bytes", "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges" };
    const rg = (req.headers.get("Range") || "").match(/bytes=(\d*)-(\d*)/);
    if (rg) {
      let a = rg[1] === "" ? Math.max(0, bytes.length - Number(rg[2])) : Number(rg[1]);
      let b = rg[1] !== "" && rg[2] !== "" ? Number(rg[2]) : bytes.length - 1;
      b = Math.min(b, bytes.length - 1);
      if (a > b) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${bytes.length}` } });
      return new Response(bytes.slice(a, b + 1), { status: 206, headers: { ...base, "Content-Range": `bytes ${a}-${b}/${bytes.length}`, "Content-Length": String(b - a + 1) } });
    }
    return new Response(bytes, { status: 200, headers: { ...base, "Content-Length": String(bytes.length) } });
  }
  // ===== ролики =====
  const vm = url.pathname.match(/^\/video\/([A-Za-z0-9]{8})\.(mp4|webm|jpg)$/);
  if (req.method === "GET" && vm) {
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const meta = (await kv.get(["vid", vm[1], "meta"])).value;
    if (!meta) return json({ error: "Ролик не найден или срок хранения истёк" }, 404, h);
    if (vm[2] === "jpg") {
      if (!meta.posterN) return json({ error: "Нет обложки" }, 404, h);
      const img = await blobGet(kv, ["vid", vm[1], "p"], meta.posterN);
      return img ? new Response(img, { status: 200, headers: { ...h, "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" } }) : json({ error: "Нет обложки" }, 404, h);
    }
    let bytes = VID_MEM.get(vm[1]);
    if (!bytes) { bytes = await blobGet(kv, ["vid", vm[1], "d"], meta.n); if (bytes && VID_MEM.size < 12) VID_MEM.set(vm[1], bytes); }
    if (!bytes) return json({ error: "Ролик повреждён" }, 404, h);
    return rangeResponse(req, bytes, meta.type || "video/mp4", h);
  }
  const vmeta = url.pathname.match(/^\/video-meta\/([A-Za-z0-9]{8})$/);
  if (req.method === "GET" && vmeta) {
    const kv = await kvOpen(); const meta = kv && (await kv.get(["vid", vmeta[1], "meta"])).value;
    if (!meta) return json({ error: "Ролик не найден" }, 404, h);
    return json({ id: meta.id, title: meta.title, caption: meta.caption, name: meta.name, lang: meta.lang, created: meta.created, type: meta.type, poster: !!meta.posterN, ...(await vidCounts(kv, meta.id)) }, 200, h);
  }
  // ===== Страница из ролика: публичная часть (просмотр и заявки) =====
  const pg = url.pathname.match(/^\/page\/([A-Za-z0-9]{8})$/);
  if (req.method === "GET" && pg) {
    const kv = await kvOpen(); const page = kv && (await kv.get(["page", pg[1]])).value;
    if (!page) return json({ error: "Страница не найдена" }, 404, h);
    const meta = page.videoId ? (await kv.get(["vid", page.videoId, "meta"])).value : null;
    if (!url.searchParams.has("nocount") && !reactLimited(ip)) await kv.atomic().sum(["pagec", pg[1], "views"], 1n).commit();
    return json({ id: page.id, content: page.content, contacts: page.contacts, videoId: meta ? page.videoId : null, poster: !!(meta && meta.posterN), lang: page.lang || "ru" }, 200, h);
  }
  if (req.method === "POST" && url.pathname === "/page-lead") {
    let b; try { b = JSON.parse(await req.text()); } catch (_) { return json({ error: "Неверный запрос" }, 400, h); }
    const id = String(b.id || ""), kv = await kvOpen();
    if (!kv || !/^[A-Za-z0-9]{8}$/.test(id)) return json({ error: "Неверная страница" }, 400, h);
    if (reactLimited(ip)) return json({ error: "Слишком часто, попробуйте через минуту" }, 429, h);
    const page = (await kv.get(["page", id])).value; if (!page) return json({ error: "Страница не найдена" }, 404, h);
    const lead = { name: String(b.name || "").slice(0, 80), phone: String(b.phone || "").slice(0, 40), msg: String(b.msg || "").slice(0, 600), at: Date.now() };
    if (!lead.phone && !lead.msg) return json({ error: "Оставьте телефон или сообщение" }, 400, h);
    await kv.atomic().set(["plead", id, lead.at], lead, VID_TTL).sum(["pagec", id, "leads"], 1n).commit();
    return json({ ok: true }, 200, h);
  }
  // просмотр и реакции — без пароля (их оставляют получатели)
  if (req.method === "POST" && (url.pathname === "/video-cta" || url.pathname === "/video-share")) {
    let b; try { b = JSON.parse(await req.text()); } catch (_) { return json({ error: "Неверный запрос" }, 400, h); }
    const id = String(b.id || ""); const kv = await kvOpen();
    if (!kv || !/^[A-Za-z0-9]{8}$/.test(id) || !(await kv.get(["vid", id, "meta"])).value || reactLimited(ip)) return json({ ok: false }, 200, h);
    await kv.atomic().sum(["vidc", id, url.pathname === "/video-cta" ? "cta" : "shares"], 1n).commit();
    return json({ ok: true }, 200, h);
  }
  if (req.method === "POST" && (url.pathname === "/video-view" || url.pathname === "/video-react" || url.pathname === "/video-watch")) {
    let b; try { b = await req.json(); } catch (_) { return json({ error: "Неверный запрос" }, 400, h); }
    const id = String(b.id || ""); if (!/^[A-Za-z0-9]{8}$/.test(id)) return json({ error: "Неверный ролик" }, 400, h);
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    if (!(await kv.get(["vid", id, "meta"])).value) return json({ error: "Ролик не найден" }, 404, h);
    const ipKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + id)))].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
    const clip = (v, n) => String(v || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
    if (url.pathname === "/video-view") {
      const seenKey = ["vidv", id, ipKey];
      const fresh = !(await kv.get(seenKey)).value;
      if (fresh) await kv.atomic().set(seenKey, 1, { expireIn: 6 * 3600_000 }).sum(["vidc", id, "views"], 1n).commit();
      // подробная запись просмотра: что сообщает сам телефон зрителя (без IP)
      const key = Date.now() + "-" + rnd(6);
      await kv.set(["vidlog", id, key], { at: Date.now(), tz: clip(b.tz, 40), lang: clip(b.lang, 12), os: clip(b.os, 12), app: clip(b.app, 14), name: clip(b.name, 40), viewer: clip(b.viewer, 30), repeat: !fresh, pct: 0, ip: ipKey.slice(0, 6) }, VID_TTL);
      return json({ ok: true, key, ...(await vidCounts(kv, id)) }, 200, h);
    }
    if (url.pathname === "/video-watch") {
      const k = ["vidlog", id, clip(b.key, 30)], rec = (await kv.get(k)).value;
      if (rec) { rec.pct = Math.max(rec.pct || 0, Math.min(100, Math.round(Number(b.pct) || 0))); if (b.name) rec.name = clip(b.name, 40); await kv.set(k, rec, VID_TTL); }
      return json({ ok: true }, 200, h);
    }
    if (reactLimited(ip)) return json({ error: "Слишком много, попробуйте позже" }, 429, h);
    const kind = b.kind === "reply" ? "reply" : "heart";
    const text = String(b.text || "").trim().slice(0, 500), name = String(b.name || "").trim().slice(0, 40);
    if (kind === "reply" && !text) return json({ error: "Пустой ответ" }, 400, h);
    const at = Date.now(), op = kv.atomic().set(["vidr", id, at + "-" + ipKey], { kind, text, name, at }, VID_TTL);
    if (kind === "heart") op.sum(["vidc", id, "hearts"], 1n);
    await op.commit();
    return json({ ok: true, ...(await vidCounts(kv, id)) }, 200, h);
  }
  // загрузка ролика: тело — сам файл, пароль в заголовках
  if (req.method === "POST" && url.pathname === "/analyze") {
    const user = await headerAuth(req, ip);
    if (!user || user.acct || !ADMINS().includes(user.id)) return json({ error: "Нет доступа" }, 403, h);
    let meta = {}; try { meta = JSON.parse(decodeURIComponent(req.headers.get("X-Meta") || "{}")); } catch (_) {}
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.length) return json({ error: "Пустой файл" }, 400, h);
    const mime = String(meta.mime || req.headers.get("Content-Type") || "video/mp4");
    const prompt = String(meta.prompt || "Подробно опиши с таймкодами: речь (дословно), музыку и доли, звуки, что происходит в кадре.");
    // Долгий разбор: сервер сам ждёт Gemini и кладёт ответ в хранилище, браузер забирает его через /analyze-job.
    // Так связь не обрывается на ~2 минутах, и оплаченный ответ не теряется.
    if (meta.async) {
      const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      await kv.set(["gjob", id], { user: user.id, done: false, t: Date.now() }, JOB_TTL);
      const ping = setInterval(() => { fetch(url.origin + "/").catch(() => {}); }, 20000);
      geminiAnalyze(bytes, mime, prompt)
        .catch((e) => ({ error: String(e?.message || e) }))
        .then((out) => kv.set(["gjob", id], { user: user.id, done: true, t: Date.now(), ...out }, JOB_TTL))
        .finally(() => clearInterval(ping));
      return json({ job: id }, 200, h);
    }
    const out = await geminiAnalyze(bytes, mime, prompt);
    return json(out, out.error ? 502 : 200, h);
  }
  // Video (video.duetplay.app): открытый ИИ-монтаж. Тело: JSON {prompt, parts:[{text}|{mime,data(base64)}]}.
  if (req.method === "POST" && url.pathname === "/montage") {
    if (origin !== "https://video.duetplay.app") return json({ error: "Нет доступа" }, 403, h);
    const raw = await req.text();
    if (raw.length > 26_000_000) return json({ error: "Слишком длинный ролик" }, 413, h);
    let b = {}; try { b = JSON.parse(raw); } catch (_) { return json({ error: "Плохой запрос" }, 400, h); }
    const prompt = String(b.prompt || "").slice(0, 60000);
    if (!prompt) return json({ error: "Нет задания" }, 400, h);
    const parts = (Array.isArray(b.parts) ? b.parts : []).slice(0, 80).map((x) => x && x.data ? { inline_data: { mime_type: String(x.mime || "image/jpeg"), data: String(x.data) } } : { text: String(x?.text || "") });
    const gkey = env("GEMINI_KEY"); if (!gkey) return json({ error: "Нет ключа Gemini" }, 500, h);
    let last = "";
    for (const m of [env("GEMINI_ANALYZE_MODEL", "gemini-3.8-flash"), "gemini-3.7-flash", "gemini-2.5-flash"]) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: "POST",
        headers: { "x-goog-api-key": gkey, "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [...parts, { text: prompt }] }], generationConfig: { temperature: Number(b.temperature ?? 0.9), responseMimeType: "application/json" } }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { last = d.error?.message || ("Gemini " + r.status); continue; }
      return json({ text: (d.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || "").join("").trim(), model: m }, 200, h);
    }
    return json({ error: last }, 502, h);
  }
  // Video: дизайн вставок и проверка результата делает Claude (Opus). Тело: {prompt, images:[{mime,data}]}.
  if (req.method === "POST" && url.pathname === "/montage-claude") {
    if (origin !== "https://video.duetplay.app") return json({ error: "Нет доступа" }, 403, h);
    const raw = await req.text();
    if (raw.length > 12_000_000) return json({ error: "Слишком большой запрос" }, 413, h);
    let b = {}; try { b = JSON.parse(raw); } catch (_) { return json({ error: "Плохой запрос" }, 400, h); }
    const prompt = String(b.prompt || "").slice(0, 120000);
    const hasMsgs = Array.isArray(b.messages) && b.messages.length;
    if (!prompt && !hasMsgs) return json({ error: "Нет задания" }, 400, h);
    const kv = await kvOpen();
    const content = [];
    for (const im of (Array.isArray(b.images) ? b.images : []).slice(0, 40)) if (im && im.data) content.push({ type: "image", source: { type: "base64", media_type: String(im.mime || "image/jpeg"), data: String(im.data) } });
    if (prompt) content.push({ type: "text", text: prompt });
    const messages = hasMsgs ? b.messages.slice(-12).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: typeof m.content === "string" ? m.content.slice(0, 200000) : m.content })) : [{ role: "user", content }];
    const deep = b.model === "deepseek";
    const model = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"].includes(b.model) ? b.model : env("MONTAGE_CLAUDE_MODEL", "claude-opus-5-5");
    const system = b.system ? [{ type: "text", text: String(b.system).slice(0, 200000), cache_control: { type: "ephemeral" } }] : undefined;
    // монтаж: Claude только напрямую через api.anthropic.com своим ключом, без xpiki (решение Юрия 07.12.2026)
    const akey = (env("ANTHROPIC_KEY") || env("KEY_YURI") || "").trim();
    if (!akey) return json({ error: "Нет ключа Claude" }, 500, h);
    const call = async () => {
      // DeepSeek (через OpenRouter): технические правки кода графики
      const res = deep && orKey()
        ? await callOpenRouter({ model: "deepseek", max_tokens: Math.min(32000, Number(b.max_tokens) || 16000), ...(system ? { system } : {}), messages }, env("MONTAGE_DEEPSEEK_MODELS", "~deepseek/deepseek-pro-latest,deepseek/deepseek-v4.1-flash").split(",").map((x) => x.trim()).filter(Boolean))
        : await fetch(API, { method: "POST", headers: { "x-api-key": akey, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model: deep ? "claude-sonnet-5-5" : model, max_tokens: Math.min(32000, Number(b.max_tokens) || 16000), ...(system ? { system } : {}), messages }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return { error: d.error?.message || ("Claude " + res.status) };
      return { text: (d.content || []).filter((x) => x.type === "text").map((x) => x.text).join(""), usage: d.usage, via: deep && orKey() ? "deepseek" : (deep ? "claude-sonnet-5-5 напрямую (нет ключа OpenRouter)" : model + " напрямую") };
    };
    // долгий ответ: сервер ждёт Claude сам, браузер забирает результат через /montage-job
    if (kv) {
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      await kv.set(["mjob", id], { done: false, t: Date.now() }, JOB_TTL);
      const ping = setInterval(() => { fetch(url.origin + "/").catch(() => {}); }, 20000);
      call().catch((e) => ({ error: String(e?.message || e) })).then((out) => kv.set(["mjob", id], { done: true, t: Date.now(), ...out }, JOB_TTL)).finally(() => clearInterval(ping));
      return json({ job: id }, 200, h);
    }
    const out = await call();
    return json(out, out.error ? 502 : 200, h);
  }
  // Video: стилизация одной сцены через Gemini Omni (видео до 10 с). Тело — сам ролик сцены, задание в X-Meta.
  // Звук Omni приложение не использует: остаётся оригинальный. Готовый ролик забирается через /montage-omni-file.
  if (req.method === "POST" && url.pathname === "/montage-omni") {
    if (origin !== "https://video.duetplay.app") return json({ error: "Нет доступа" }, 403, h);
    let meta = {}; try { meta = JSON.parse(decodeURIComponent(req.headers.get("X-Meta") || "{}")); } catch (_) {}
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.length || bytes.length > 30_000_000) return json({ error: "Сцена должна быть до 30 МБ" }, 413, h);
    const prompt = String(meta.prompt || "").slice(0, 2000); if (!prompt) return json({ error: "Нет задания" }, 400, h);
    const gkey = env("GEMINI_KEY"); if (!gkey) return json({ error: "Нет ключа Gemini" }, 500, h);
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    await kv.set(["ojob", id], { done: false, t: Date.now() }, JOB_TTL);
    const ping = setInterval(() => { fetch(url.origin + "/").catch(() => {}); }, 20000);
    omniEdit(bytes, String(meta.mime || "video/mp4"), prompt, meta.ar === "16:9" ? "16:9" : "9:16", kv, id)
      .catch((e) => ({ error: String(e?.message || e) }))
      .then((out) => kv.set(["ojob", id], { done: true, t: Date.now(), ...out }, JOB_TTL))
      .finally(() => clearInterval(ping));
    return json({ job: id }, 200, h);
  }
  if (req.method === "GET" && url.pathname === "/montage-where") {
    const tr = await fetch("https://www.cloudflare.com/cdn-cgi/trace").then((r) => r.text()).catch(() => "");
    const rt = await fetch(OMNI_BASE + "/where").then((r) => r.text()).catch(() => "");
    return json({ relay: { loc: (rt.match(/loc=(\w+)/) || [])[1] || "", colo: (rt.match(/colo=(\w+)/) || [])[1] || "" }, region: env("DENO_REGION", ""), loc: (tr.match(/loc=(\w+)/) || [])[1] || "", colo: (tr.match(/colo=(\w+)/) || [])[1] || "" }, 200, h);
  }
  if (req.method === "GET" && url.pathname === "/montage-omni-job") {
    const kv = await kvOpen(), id = url.searchParams.get("id") || "";
    const r = kv && /^[a-f0-9]{16}$/.test(id) && (await kv.get(["ojob", id])).value;
    if (!r) return json({ error: "Задание не найдено" }, 404, h);
    const { uri: _u, ...out } = r;
    return json(out, 200, h);
  }
  if (req.method === "GET" && url.pathname === "/montage-omni-file") {
    const kv = await kvOpen(), id = url.searchParams.get("id") || "";
    const r = kv && /^[a-f0-9]{16}$/.test(id) && (await kv.get(["ojob", id])).value;
    if (!r || !r.done || r.error) return json({ error: "Ролик не готов" }, 404, h);
    if (r.parts) {
      const chunks = []; for (let i = 0; i < r.parts; i += 10) { const got = await kv.getMany(Array.from({ length: Math.min(10, r.parts - i) }, (_, n) => ["ofile", id, i + n])); for (const g of got) chunks.push(g.value); }
      const all = new Uint8Array(chunks.reduce((a, c) => a + (c ? c.length : 0), 0)); let o = 0; for (const c of chunks) if (c) { all.set(c, o); o += c.length; }
      return new Response(all, { status: 200, headers: { ...h, "Content-Type": r.mime || "video/mp4" } });
    }
    const gkey = env("GEMINI_KEY"), u = String(r.uri || "");
    const name = (u.match(/files\/[A-Za-z0-9_-]+/) || [])[0];
    if (!name) return json({ error: "Нет файла" }, 404, h);
    const fr = await fetch(`${OMNI_BASE}/v1beta/${name}:download?alt=media`, { headers: { "x-goog-api-key": gkey } });
    if (!fr.ok) return json({ error: "Google: " + fr.status }, 502, h);
    return new Response(fr.body, { status: 200, headers: { ...h, "Content-Type": "video/mp4" } });
  }
  if (req.method === "GET" && url.pathname === "/montage-job") {
    const kv = await kvOpen(), id = url.searchParams.get("id") || "";
    const r = kv && /^[a-f0-9]{16}$/.test(id) && (await kv.get(["mjob", id])).value;
    if (!r) return json({ error: "Задание не найдено" }, 404, h);
    return json(r, 200, h);
  }
  if (req.method === "GET" && url.pathname === "/analyze-job") {
    const user = await headerAuth(req, ip);
    if (!user || user.acct || !ADMINS().includes(user.id)) return json({ error: "Нет доступа" }, 403, h);
    const kv = await kvOpen(), id = url.searchParams.get("id") || "";
    const r = kv && /^[a-f0-9]{16}$/.test(id) && (await kv.get(["gjob", id])).value;
    if (!r || r.user !== user.id) return json({ error: "Задание не найдено" }, 404, h);
    const { user: _, ...out } = r;
    return json(out, 200, h);
  }
  if (req.method === "POST" && (url.pathname === "/video-upload" || url.pathname === "/video-poster")) {
    const user = await headerAuth(req, ip);
    if (user.err) return json({ error: user.err }, user.status, h);
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (url.pathname === "/video-poster") {
      const id = url.searchParams.get("id") || "";
      const meta = /^[A-Za-z0-9]{8}$/.test(id) && (await kv.get(["vid", id, "meta"])).value;
      if (!meta || meta.user !== user.id) return json({ error: "Ролик не найден" }, 404, h);
      if (bytes.length > 600_000) return json({ error: "Обложка слишком большая" }, 413, h);
      meta.posterN = await blobPut(kv, ["vid", id, "p"], bytes);
      await kv.set(["vid", id, "meta"], meta, VID_TTL);
      return json({ ok: true }, 200, h);
    }
    if (bytes.length < 10_000 || bytes.length > 40_000_000) return json({ error: "Размер ролика не подходит" }, 413, h);
    let m = {}; try { m = JSON.parse(decodeURIComponent(req.headers.get("X-Meta") || "{}")); } catch (_) {}
    const id = vidId(), created = Date.now();
    const n = await blobPut(kv, ["vid", id, "d"], bytes);
    const meta = { id, user: user.id, name: String(m.name || "").slice(0, 40), title: String(m.title || "").slice(0, 80), caption: String(m.caption || "").slice(0, 600),
      lang: m.lang === "en" ? "en" : "ru", type: /webm/.test(req.headers.get("Content-Type") || "") ? "video/webm" : "video/mp4", size: bytes.length, n, created, pub: false };
    await kv.atomic().set(["vid", id, "meta"], meta, VID_TTL).set(["vidu", user.id, created, id], 1, VID_TTL).commit();
    return json({ ok: true, id }, 200, h);
  }
  if (url.pathname === "/samples") {
    const have = [];
    const kv = await kvOpen();
    if (kv) { for await (const e of kv.list({ prefix: ["sample", SAMPLE_VER] })) if (e.key[3] === "n") have.push(e.key[2]); }
    return json({ have }, 200, h);
  }
  // Переезд на новый адрес: забрать упакованные данные (один раз, по секретному коду)
  if (req.method === "GET" && url.pathname === "/migrate") {
    const code = url.searchParams.get("code") || "";
    const kv = await kvOpen();
    if (!kv || !/^[a-f0-9]{32}$/.test(code)) return json({ error: "Нет данных" }, 404, h);
    const n = (await kv.get(["mig", code, "n"])).value;
    if (!n) return json({ error: "Данные не найдены или уже перенесены" }, 404, h);
    let data = "";
    for (let i = 0; i < n; i++) { data += (await kv.get(["mig", code, i])).value || ""; await kv.delete(["mig", code, i]); }
    await kv.delete(["mig", code, "n"]);
    return new Response(data, { status: 200, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } });
  }
  if (req.method !== "POST") return json({ error: "Метод не поддерживается" }, 405, h);

  let body;
  try { body = await req.json(); } catch (_) { return json({ error: "Неверный запрос" }, 400, h); }

  // новый гость: заходит без регистрации, получает свой аккаунт с пробным периодом
  if (url.pathname === "/guest") {
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const hour = new Date().toISOString().slice(0, 13), ipKey = ["gip", await sha(ip), hour];
    if ((await kvNum(kv, ipKey)) >= Number(env("GUESTS_PER_IP_HOUR", "6"))) return json({ error: "Слишком много новых входов с этого адреса. Попробуйте через час." }, 429, h);
    await kvInc(kv, ipKey, 1, 1);
    const id = "g_" + rnd(12), secret = rnd(28), now = Date.now();
    const ref = String(body.ref || "").slice(0, 20);
    await acctPut({ id, kind: "guest", plan: "trial", created: now, trialEnds: now + TRIAL_DAYS * 86400_000, secret: await sha(secret), lang: body.lang === "en" ? "en" : "ru", ref, priv: !!body.priv,
      tz: String(body.tz || "").slice(0, 40), plang: String(body.plang || "").slice(0, 12), os: String(body.os || "").slice(0, 12) });
    // пришёл по ссылке на ролик — засчитываем ролику и его автору нового пользователя
    if (/^[A-Za-z0-9]{8}$/.test(ref)) { const meta = (await kv.get(["vid", ref, "meta"])).value; if (meta) await kv.atomic().sum(["vidc", ref, "joins"], 1n).sum(["mk", meta.user, "joins"], 1n).commit(); }
    return json({ ok: true, user: id, password: secret }, 200, h);
  }
  // вход по имени и паролю (зарегистрированные); без имени — как раньше, только по паролю
  if (url.pathname === "/login" && body.login) {
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const login = norm(body.login).toLowerCase();
    if (tooManyFails("l:" + login)) return json({ error: "Слишком много неверных попыток. Подождите 10 минут." }, 429, h);
    const id = (await kv.get(["login", login])).value;
    const a = id && (await acctGet(id));
    if (!a || !a.pw || !safeEqual(await pwHash(body.password, a.pw.salt), a.pw.hash)) { addFail("l:" + login); return json({ error: "Неверное имя или пароль" }, 401, h); }
    const plan = await planOf({ id, acct: a });
    return json({ ok: true, user: id, models: PLANS[plan].models, webSearch: PLANS[plan].web, plan }, 200, h);
  }

  // book.pomoshnik.ai (Storybook Splitter): голоса, образцы и озвучка без входа, как у администратора
  const BOOK = (req.headers.get("Origin") || "") === "https://book.pomoshnik.ai" && /^\/(tts|sample|voice-favs)$/.test(url.pathname);
  const user = BOOK ? { id: ADMINS()[0] } : await auth(body, ip);
  if (user.err) return json({ error: user.err, gone: !!user.gone }, user.status, h);
  const plan = user.acct ? await planOf(user) : null, P = plan ? PLANS[plan] : null;
  if (P) { user.models = P.models; user.webSearch = P.web; user.maxTokens = P.maxTokens; }

  const models = user.models && user.models.length ? user.models : ["claude-sonnet-5-5"];

  if (url.pathname === "/login") {
    return json({ ok: true, user: user.id, models, webSearch: !!user.webSearch, plan: plan || "owner" }, 200, h);
  }
  // только админ: навыки Claude (KV) и задачи для программы на ноутбуке
  if (/^\/(skills-(list|save|toggle|del)|pc-(task|status|poll|report))$/.test(url.pathname)) {
    if (user.acct || !ADMINS().includes(user.id)) return json({ error: "Нет доступа" }, 403, h);
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 503, h);
    const p = url.pathname, now = Date.now(), uid = user.id;
    // запись с проверкой версии: параллельные запросы не затирают друг друга; fn вернул undefined = без изменений
    const upd = async (k, fn, opt) => {
      for (let i = 0; i < 6; i++) {
        const r = await kv.get(k), v = fn(r.value);
        if (v === undefined) return r.value;
        if ((await kv.atomic().check(r).set(k, v, opt).commit()).ok) return v;
      }
      throw new Error("Хранилище занято, повторите");
    };
    try {
      if (p.startsWith("/skills-")) {
        // мета в ["skills", uid], текст кусками в ["skillt", uid, id, n]: значение в KV не больше 64 КБ
        const key = ["skills", uid], CH = 20000;
        const out = (l) => json({ ok: true, skills: (l || []).map((s) => ({ id: s.id, name: s.name, description: s.description, on: !!s.on, size: s.size })) }, 200, h);
        if (p === "/skills-list") return out((await kv.get(key)).value);
        if (p === "/skills-save") {
          const inc = (Array.isArray(body.skills) ? body.skills : []).map((s) => ({
            name: String((s && s.name) || "").trim().slice(0, 100) || "Навык",
            description: String((s && s.description) || "").trim().slice(0, 300),
            text: String((s && s.text) || ""),
          })).filter((s) => s.text.trim());
          const big = inc.find((s) => s.text.length > 60000);
          if (big) return json({ error: `Навык «${big.name}» длиннее 60000 символов` }, 400, h);
          const cur = (await kv.get(key)).value || [];
          const fresh = new Set(inc.filter((s) => !cur.some((x) => x.name === s.name)).map((s) => s.name));
          if (cur.length + fresh.size > 30) return json({ error: "Не больше 30 навыков" }, 400, h);
          for (const s of inc) {
            const old = cur.find((x) => x.name === s.name), id = old ? old.id : crypto.randomUUID().slice(0, 12);
            const parts = Math.ceil(s.text.length / CH);
            for (let n = 0; n < parts; n++) await kv.set(["skillt", uid, id, n], s.text.slice(n * CH, (n + 1) * CH));
            for (let n = parts; n < (old ? old.parts || 0 : 0); n++) await kv.delete(["skillt", uid, id, n]);
            const m = { id, name: s.name, description: s.description, on: old ? !!old.on : true, size: s.text.length, parts };
            if (old) cur[cur.indexOf(old)] = m; else cur.push(m);
          }
          await kv.set(key, cur);
          return out(cur);
        }
        if (p === "/skills-toggle") return out(await upd(key, (l) => (l || []).map((s) => (s.id === body.id ? { ...s, on: !!body.on } : s))));
        // /skills-del
        const cur = (await kv.get(key)).value || [], s = cur.find((x) => x.id === body.id);
        if (s) for (let n = 0; n < (s.parts || 0); n++) await kv.delete(["skillt", uid, s.id, n]);
        return out(await upd(key, (l) => (l || []).filter((x) => x.id !== body.id)));
      }
      // задачи ноутбука
      const TTL = 7 * 864e5, OLD = 36e5, qk = ["pcq", uid];
      const clip = (l) => (Array.isArray(l) ? l : []).map((x) => String(x).slice(0, 300)).slice(-40);
      if (p === "/pc-task") {
        const text = String(body.text || "").trim().slice(0, 2000);
        if (!text) return json({ error: "Пустая задача" }, 400, h);
        const id = crypto.randomUUID();
        await kv.set(["pc", uid, id], { id, text, status: "queued", log: [], answer: "", created: now, updated: now }, { expireIn: TTL });
        await upd(qk, (q) => [...(q || []), id].slice(-50));
        return json({ ok: true, id }, 200, h);
      }
      const tk = ["pc", uid, String(body.id || "")];
      if (p === "/pc-status") {
        let t = (await kv.get(tk)).value;
        if (!t) return json({ error: "Задача не найдена" }, 404, h);
        if (t.status === "queued" && now - t.created > OLD) {
          t = (await upd(tk, (v) => (v && v.status === "queued" ? { ...v, status: "error", answer: "Задача устарела: ноутбук не забрал её за час", updated: now } : undefined), { expireIn: TTL })) || t;
        }
        return json({ ok: true, status: t.status, log: t.log || [], answer: t.answer || "" }, 200, h);
      }
      if (p === "/pc-poll") {
        for (let i = 0; i < 20; i++) {
          let id = null, took = false;
          await upd(qk, (q) => { id = q && q.length ? q[0] : null; return id ? q.slice(1) : undefined; });
          if (!id) break;
          const t = await upd(["pc", uid, id], (v) => {
            took = false;
            if (!v || v.status !== "queued") return undefined;
            if (now - v.created > OLD) return { ...v, status: "error", answer: "Задача устарела", updated: now };
            took = true;
            return { ...v, status: "running", updated: now };
          }, { expireIn: TTL });
          if (took && t) return json({ id: t.id, text: t.text }, 200, h);
        }
        return json({ id: null }, 200, h);
      }
      // /pc-report
      const st = ["queued", "running", "done", "error"].includes(body.status) ? body.status : "running";
      const t = await upd(tk, (v) => (v ? {
        ...v, status: st,
        log: body.log !== undefined ? clip(body.log) : v.log,
        answer: body.answer !== undefined ? String(body.answer || "").slice(0, 6000) : v.answer,
        updated: now,
      } : undefined), { expireIn: TTL });
      return t ? json({ ok: true }, 200, h) : json({ error: "Задача не найдена" }, 404, h);
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500, h);
    }
  }
  // автор сделал ролик: считаем творческие и простые, запоминаем, откуда он и с какого устройства
  if (url.pathname === "/video-made") {
    const kv = await kvOpen(); if (!kv) return json({ ok: false }, 200, h);
    const op = kv.atomic().sum(["mk", user.id, body.creative ? "creative" : "simple"], 1n).sum(["mk", user.id, "sec"], BigInt(Math.max(0, Math.min(3600, Math.round(Number(body.sec) || 0)))));
    op.set(["mkp", user.id], { tz: String(body.tz || "").slice(0, 40), plang: String(body.plang || "").slice(0, 12), os: String(body.os || "").slice(0, 12), last: Date.now(), name: String(body.name || "").slice(0, 40) });
    await op.commit();
    return json({ ok: true }, 200, h);
  }
  // тариф, лимиты и расход — для экрана «Тарифы»
  if (url.pathname === "/me") {
    if (!plan) return json({ ok: true, plan: "owner", registered: true, admin: ADMINS().includes(user.id) }, 200, h);
    const a = user.acct;
    return json({ ok: true, plan, title: P.title, registered: !!a.pw, login: a.login || "", name: a.name || "", trialEnds: a.trialEnds, planUntil: a.planUntil || 0,
      ttsDialog: P.ttsDialog, videoSec: P.videoSec, rename: !!P.rename, usage: await usageOf(user, plan) }, 200, h);
  }
  // сохранить аккаунт: имя для входа и свой пароль; всё, что гость сделал, остаётся
  if (url.pathname === "/register") {
    if (!user.acct) return json({ error: "Этот аккаунт уже сохранён" }, 400, h);
    const kv = await kvOpen(), login = norm(body.login).toLowerCase(), pw = norm(body.newPassword);
    if (!/^[\p{L}\p{N}._@+-]{3,40}$/u.test(login)) return json({ error: "Имя для входа: от 3 до 40 букв или цифр, без пробелов" }, 400, h);
    if (pw.length < 6) return json({ error: "Пароль должен быть не короче 6 символов" }, 400, h);
    const taken = (await kv.get(["login", login])).value;
    if (taken && taken !== user.id) return json({ error: "Это имя уже занято, придумайте другое" }, 409, h);
    const a = user.acct, salt = rnd(16);
    if (a.login && a.login !== login) await kv.delete(["login", a.login]);
    Object.assign(a, { kind: "user", login, name: String(body.name || "").trim().slice(0, 40), pw: { salt, hash: await pwHash(pw, salt) } });
    delete a.secret;
    await kv.atomic().set(["acct", a.id], a).set(["login", login], a.id).commit();
    return json({ ok: true, user: a.id, login }, 200, h);
  }
  // заявка на тариф (оплата подключается позже)
  if (url.pathname === "/lead") {
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const lead = { at: Date.now(), user: user.id, plan: String(body.plan || "").slice(0, 20), contact: String(body.contact || "").trim().slice(0, 120), note: String(body.note || "").trim().slice(0, 600), company: String(body.company || "").trim().slice(0, 120) };
    if (!lead.contact) return json({ error: "Оставьте телефон, Telegram или почту" }, 400, h);
    await kv.set(["lead", lead.at + "-" + rnd(4)], lead);
    return json({ ok: true }, 200, h);
  }
  // избранные голоса: общий список для всех, менять может только администратор
  if (url.pathname === "/voice-favs") {
    const kv = await kvOpen(); if (!kv) return json({ favs: [] }, 200, h);
    let favs = (await kv.get(["voicefavs"])).value || [];
    if (body.action === "toggle") {
      if (!ADMINS().includes(user.id) || user.acct) return json({ error: "Нет доступа" }, 403, h);
      const v = String(body.voice || "");
      if (!/^[A-Za-z]{3,20}$/.test(v) && !isFishVoice(v)) return json({ error: "Не указан голос" }, 400, h);
      favs = favs.includes(v) ? favs.filter((x) => x !== v) : [v, ...favs];
      await kv.set(["voicefavs"], favs.slice(0, 200));
    }
    return json({ favs }, 200, h);
  }
  // администратор: заявки и ручная смена тарифа
  if (url.pathname === "/admin") {
    if (!ADMINS().includes(user.id) || user.acct) return json({ error: "Нет доступа" }, 403, h);
    const kv = await kvOpen();
    if (body.action === "creators") {
      const C = {};
      const get = (uid) => (C[uid] = C[uid] || { user: uid, creative: 0, simple: 0, sec: 0, shared: 0, joins: 0, videos: 0, views: 0, hearts: 0, replies: 0, cta: 0, shares: 0 });
      for await (const e of kv.list({ prefix: ["mk"] }, { limit: 5000 })) { const [, uid, k] = e.key; get(uid)[k] = u64(e.value); }
      for await (const e of kv.list({ prefix: ["vidu"] }, { limit: 3000 })) {
        const [, uid, , vid] = e.key, c = get(uid), n = await vidCounts(kv, vid);
        c.videos++; c.views += n.views; c.hearts += n.hearts; c.cta += n.cta; c.shares += n.shares;
        for await (const r of kv.list({ prefix: ["vidr", vid] }, { limit: 200 })) if (r.value.kind === "reply") c.replies++;
      }
      const out = [];
      for (const c of Object.values(C)) {
        const p = (await kv.get(["mkp", c.user])).value || {};
        const a = /^[gu]_/.test(c.user) ? await acctGet(c.user) : null;
        out.push({ ...c, name: (a && (a.name || a.login)) || p.name || (a ? "" : c.user), login: a ? a.login || "" : c.user, plan: a ? a.plan : "семья", since: a ? a.created : 0,
          tz: p.tz || (a && a.tz) || "", plang: p.plang || (a && a.plang) || "", os: p.os || (a && a.os) || "", last: p.last || 0, ref: a ? a.ref || "" : "" });
      }
      out.sort((x, y) => (y.creative + y.simple + y.shared) - (x.creative + x.simple + x.shared) || y.last - x.last);
      return json({ ok: true, creators: out.slice(0, 300) }, 200, h);
    }
    if (body.action === "plan") {
      let id = String(body.id || "").toLowerCase();
      if (!/^[gu]_/.test(id)) id = (await kv.get(["login", id])).value || id;
      const a = await acctGet(id); if (!a || !PLANS[body.plan]) return json({ error: "Нет такого аккаунта или тарифа" }, 404, h);
      a.plan = body.plan; a.planUntil = body.months ? Date.now() + Number(body.months) * 31 * 86400_000 : 0; await acctPut(a);
      return json({ ok: true, id, plan: a.plan }, 200, h);
    }
    const leads = []; for await (const e of kv.list({ prefix: ["lead"] }, { reverse: true, limit: 100 })) leads.push(e.value);
    let guests = 0, users = 0; for await (const e of kv.list({ prefix: ["acct"] }, { limit: 5000 })) e.value.pw ? users++ : guests++;
    // хранилище: занятое место по роликам и музыке, запись и чтение за месяц
    let vids = 0, vbytes = 0, mbytes = 0, upMonth = 0; const m0 = new Date(MONTH() + "-01T00:00:00Z").getTime();
    for await (const e of kv.list({ prefix: ["vidu"] }, { limit: 5000 })) {
      const meta = (await kv.get(["vid", e.key[3], "meta"])).value; if (!meta) continue;
      vids++; vbytes += (meta.size || 0) + (meta.posterN || 0) * 40000; if (e.key[2] >= m0) upMonth++;
    }
    for await (const e of kv.list({ prefix: ["music"] }, { limit: 2000 })) if (e.key[2] === "n") mbytes += u64(e.value) * 60000;
    const stor = { vids, vbytes, mbytes, upMonth, wMonth: await kvNum(kv, ["stor", "w", MONTH()]), rMonth: await kvNum(kv, ["stor", "r", MONTH()]) };
    return json({ ok: true, leads, guests, users, stor, today: await kvNum(kv, ["q", "_guests", DAY()]) }, 200, h);
  }
  // Переезд: положить данные приложения на час, вернуть одноразовый код
  if (url.pathname === "/migrate") {
    const data = String(body.data || "");
    if (!data || data.length > 30_000_000) return json({ error: "Слишком много данных" }, 413, h);
    const kv = await kvOpen();
    if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const code = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const parts = Math.ceil(data.length / 30000), ttl = { expireIn: 3600_000 };
    for (let i = 0; i < parts; i++) await kv.set(["mig", code, i], data.slice(i * 30000, (i + 1) * 30000), ttl);
    await kv.set(["mig", code, "n"], parts, ttl);
    return json({ ok: true, code }, 200, h);
  }

  // мои ролики: просмотры, сердечки, ответы; и ролики семьи за неделю
  if (url.pathname === "/video-stats") {
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const mine = [], family = [], every = [], weekAgo = Date.now() - 7 * 24 * 3600_000;
    // круги семьи: кто чьи ролики видит (Vie отдельно от русскоязычной семьи; администратор видит всех)
    let circles = { mama: ["ru"], papa: ["ru"], sister: ["ru"], yuri: ["ru", "vie"], vie: ["vie"] };
    try { if (env("FAMILY_CIRCLES")) circles = JSON.parse(env("FAMILY_CIRCLES")); } catch (_) {}
    const myCircles = user.acct ? [] : circles[user.id] || [];
    const isAdmin = !user.acct && ADMINS().includes(user.id);
    for await (const e of kv.list({ prefix: ["vidu"] }, { reverse: true, limit: 1000 })) {
      const [, uid, created, id] = e.key;
      const isMine = uid === user.id;
      const theirs = circles[uid] ? circles[uid][0] : null;
      // кому автор показал ролик: никому не выбрал — всем в его круге; выбрал людей — только им (даже из другого круга)
      let inFamily = !isMine && created >= weekAgo && !user.acct && !!circles[user.id];
      let metaPre = null;
      if (inFamily) { metaPre = (await kv.get(["vid", id, "meta"])).value; inFamily = !!metaPre && metaPre.pub !== false && (Array.isArray(metaPre.aud) ? metaPre.aud.includes(user.id) : !!theirs && myCircles.includes(theirs)); }
      if (isAdmin && every.length < 150) {
        const meta = (await kv.get(["vid", id, "meta"])).value;
        if (meta) every.push({ id, title: meta.title, name: meta.name || (/^[gu]_/.test(uid) ? "" : uid), user: uid, created, poster: !!meta.posterN, ...(await vidCounts(kv, id)) });
      }
      if (!isMine && !inFamily) continue;
      const meta = metaPre || (await kv.get(["vid", id, "meta"])).value; if (!meta) continue;
      const c = await vidCounts(kv, id);
      const item = { id, title: meta.title, name: meta.name, user: uid, created, poster: !!meta.posterN, ...c };
      if (isMine) {
        item.replies = [];
        for await (const r of kv.list({ prefix: ["vidr", id] }, { reverse: true, limit: 20 })) if (r.value.kind === "reply") item.replies.push(r.value);
        mine.push(item);
      }
      if (created >= weekAgo) family.push(item);
    }
    mine.sort((a, b) => b.created - a.created); family.sort((a, b) => b.views + b.hearts * 3 - (a.views + a.hearts * 3));
    every.sort((a, b) => b.created - a.created);
    return json({ mine: mine.slice(0, 50), family: family.slice(0, 20), all: isAdmin ? every : undefined }, 200, h);
  }

  // автор выбирает, кто из семьи увидит ролик в ленте: null — все, [] — только по ссылке, [...] — выбранные
  // автор поделился роликом (ссылкой или файлом) — только тогда он появляется в семейной ленте
  if (url.pathname === "/video-pub") {
    const kv = await kvOpen(), id = String(body.id || "");
    const meta = /^[A-Za-z0-9]{8}$/.test(id) && (await kv.get(["vid", id, "meta"])).value;
    if (!meta || meta.user !== user.id) return json({ error: "Ролик не найден" }, 404, h);
    if (meta.pub === false) { meta.pub = true; await kv.atomic().set(["vid", id, "meta"], meta, VID_TTL).sum(["mk", user.id, "shared"], 1n).commit(); }
    return json({ ok: true }, 200, h);
  }
  if (url.pathname === "/video-aud") {
    const kv = await kvOpen(), id = String(body.id || "");
    const meta = /^[A-Za-z0-9]{8}$/.test(id) && (await kv.get(["vid", id, "meta"])).value;
    if (!meta || meta.user !== user.id) return json({ error: "Ролик не найден" }, 404, h);
    meta.aud = Array.isArray(body.aud) ? body.aud.map((x) => String(x).toLowerCase().slice(0, 30)).slice(0, 20) : null;
    await kv.set(["vid", id, "meta"], meta, VID_TTL);
    return json({ ok: true, aud: meta.aud }, 200, h);
  }
  // подробная статистика ролика
  if (url.pathname === "/video-detail") {
    const kv = await kvOpen(), id = String(body.id || "");
    const meta = /^[A-Za-z0-9]{8}$/.test(id) && (await kv.get(["vid", id, "meta"])).value;
    if (!meta) return json({ error: "Ролик не найден" }, 404, h);
    if (meta.user !== user.id && !(!user.acct && ADMINS().includes(user.id))) return json({ error: "Нет доступа" }, 403, h);
    const views = [], reacts = [];
    for await (const e of kv.list({ prefix: ["vidlog", id] }, { reverse: true, limit: 300 })) views.push(e.value);
    for await (const e of kv.list({ prefix: ["vidr", id] }, { reverse: true, limit: 100 })) reacts.push(e.value);
    const c = await vidCounts(kv, id);
    return json({ ok: true, title: meta.title, created: meta.created, expires: meta.created + 180 * 86400_000, views, reacts, viewCount: c.views, hearts: c.hearts }, 200, h);
  }

  // забрать треки из Runway (только с его CDN) и положить в хранилище; уже лежащие не трогаем
  if (url.pathname === "/music-import") {
    const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
    const kv = await kvOpen(); if (!kv) return json({ error: "Хранилище недоступно" }, 500, h);
    const out = [];
    for (const it of items) {
      const id = String(it.id || ""), src = String(it.url || "");
      if (!/^[a-z0-9]{2,24}$/.test(id) || !/^https:\/\/dnznrvs05pmza\.cloudfront\.net\/lyria3-pro\//.test(src)) { out.push({ id, error: "неверные данные" }); continue; }
      if ((await kv.get(["music", id, "n"])).value) { out.push({ id, ok: true, existed: true }); continue; }
      try {
        const r = await fetch(src); if (!r.ok) throw new Error("CDN " + r.status);
        const bytes = new Uint8Array(await r.arrayBuffer());
        if (bytes.length > 9_000_000 || bytes.length < 50_000) throw new Error("размер " + bytes.length);
        await musicPut(id, bytes); out.push({ id, ok: true, size: bytes.length });
      } catch (e) { out.push({ id, error: String(e.message || e) }); }
    }
    return json({ ok: true, items: out }, 200, h);
  }

  const key = user.key || env("ANTHROPIC_KEY");
  if (!key) return json({ error: "Ключ не настроен" }, 500, h);

  // ===== Страница из ролика: создание и заявки (пока только администратор) =====
  if (url.pathname === "/page-make") {
    if (!ADMINS().includes(user.id)) return json({ error: "Пока недоступно" }, 403, h);
    const kv = await kvOpen(), vid = String(body.videoId || "");
    const meta = /^[A-Za-z0-9]{8}$/.test(vid) && (await kv.get(["vid", vid, "meta"])).value;
    if (!meta || meta.user !== user.id) return json({ error: "Ролик не найден" }, 404, h);
    const c = body.contacts || {}, contacts = { name: String(c.name || "").slice(0, 60), whatsapp: String(c.whatsapp || "").replace(/[^\d+]/g, "").slice(0, 20), telegram: String(c.telegram || "").replace(/[^\w@]/g, "").replace(/^@/, "").slice(0, 40), phone: String(c.phone || "").replace(/[^\d+()\- ]/g, "").slice(0, 24) };
    const lang = body.lang === "en" ? "en" : "ru";
    const sys = `Ты копирайтер и дизайнер посадочных страниц. По тексту ролика сделай содержание одностраничного сайта, на котором вверху будет этот ролик. Ответь ТОЛЬКО JSON без пояснений, по схеме:
{"brand": "короткое имя/название (если дано — используй его)", "headline": "сильный заголовок до 8 слов", "sub": "подзаголовок 1–2 предложения", "accent": "#RRGGBB — акцентный цвет под тему, хорошо читается на светлом фоне", "sections": [ ... ], "cta": {"title": "призыв", "text": "1 предложение", "button": "текст кнопки до 3 слов"}}
Секции (3–5 штук, порядок на твой выбор), типы:
{"type":"benefits","title":"...","items":[{"icon":"одно эмодзи","title":"до 5 слов","text":"1–2 предложения"}]} (3–4 пункта)
{"type":"steps","title":"...","items":[{"title":"...","text":"..."}]} (3–4 шага)
{"type":"facts","title":"...","items":[{"value":"число или короткое значение","label":"что это"}]} (2–4, только факты из текста)
{"type":"faq","title":"...","items":[{"q":"вопрос","a":"ответ"}]} (2–4)
{"type":"prices","title":"...","items":[{"name":"...","price":"...","note":"..."}]} — ТОЛЬКО если цены есть в тексте.
Правила: опирайся только на текст ролика, ничего не выдумывай (никаких отзывов, цен, гарантий, адресов, которых нет в тексте). Пиши живо и конкретно, без канцелярита и без длинных тире. Язык: ${lang === "en" ? "английский" : "русский"}.`;
    const r = await callAnthropic(key, { model: env("PAGE_MODEL", "claude-opus-5-5"), max_tokens: 3000, system: sys,
      messages: [{ role: "user", content: `Название/имя: ${contacts.name || "(не задано)"}\nТема ролика: ${String(body.title || meta.title || "").slice(0, 100)}\n\nТекст ролика:\n${String(body.text || "").slice(0, 6000)}` }] });
    if (!r.ok) return json({ error: "Не удалось придумать страницу" }, 502, h);
    const d = await r.json(); const txt = (d.content || []).filter((x) => x.type === "text").map((x) => x.text).join("");
    let content; try { content = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)); } catch (_) { return json({ error: "Страница получилась с ошибкой, попробуйте ещё раз" }, 502, h); }
    const id = String(body.pageId || "");
    const pid = /^[A-Za-z0-9]{8}$/.test(id) && ((await kv.get(["page", id])).value || {}).owner === user.id ? id : vidId();
    const created = Date.now();
    await kv.atomic().set(["page", pid], { id: pid, owner: user.id, videoId: vid, content, contacts, lang, created }, VID_TTL).set(["pageu", user.id, created, pid], 1, VID_TTL).commit();
    return json({ ok: true, id: pid }, 200, h);
  }
  if (url.pathname === "/page-leads") {
    const kv = await kvOpen(), id = String(body.id || "");
    const page = /^[A-Za-z0-9]{8}$/.test(id) && (await kv.get(["page", id])).value;
    if (!page || page.owner !== user.id) return json({ error: "Страница не найдена" }, 404, h);
    const leads = []; for await (const e of kv.list({ prefix: ["plead", id] }, { reverse: true, limit: 100 })) leads.push(e.value);
    const views = (await kv.get(["pagec", id, "views"])).value;
    return json({ ok: true, leads, views: Number(views && views.value !== undefined ? views.value : views || 0) }, 200, h);
  }
  // Название и эмодзи для разговора — коротко и дёшево, через Haiku
  if (url.pathname === "/title") {
    const text = String(body.text || "").slice(0, 3000);
    const r = await callAnthropic(key, {
      model: env("TITLE_MODEL", "claude-haiku-5-5"),
      max_tokens: 60,
      system: body.lang === "en"
        ? "Come up with one fitting emoji and a short title of 2–5 words in English for this chat. Reply with exactly one line: emoji, space, title. No quotes, no period."
        : "Придумай для разговора одно подходящее по смыслу эмодзи и короткое название из 2–5 слов на русском. Ответь строго одной строкой: эмодзи, пробел, название. Без кавычек и точки.",
      messages: [{ role: "user", content: text }],
    }, freeAfterTrial(plan) ? OR_CHEAP() : null);
    if (!r.ok) return json({ error: "Не удалось придумать название" }, 502, h);
    const d = await r.json();
    const line = (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim().split("\n")[0];
    const m = line.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.*)$/u);
    return json({ emoji: m ? m[1] : "💬", title: (m ? m[2] : line).replace(/^["«]|["».]$/g, "").slice(0, 60) }, 200, h);
  }

  // подпись к ролику для мессенджера — от лица отправителя
  if (url.pathname === "/caption") {
    const text = String(body.text || "").slice(0, 2500);
    const r = await callAnthropic(key, {
      model: env("TITLE_MODEL", "claude-haiku-5-5"),
      max_tokens: 160,
      system: body.lang === "en"
        ? "Write a short warm message (1–2 sentences, up to 200 characters) that a person sends to family or friends together with a short video about the text below. First person, natural, like a real message in a messenger, one fitting emoji. No hashtags, no quotes, do not mention AI or apps."
        : "Напиши короткое тёплое сообщение (1–2 предложения, до 200 символов), которое человек отправляет родным или друзьям вместе с коротким видео по тексту ниже. От первого лица, живо, как в мессенджере, одно подходящее эмодзи. Без хэштегов и кавычек, не упоминай ИИ и приложения.",
      messages: [{ role: "user", content: (body.title ? "Тема: " + String(body.title).slice(0, 80) + "\n\n" : "") + text }],
    }, freeAfterTrial(plan) ? OR_CHEAP() : null);
    if (!r.ok) return json({ error: "Не удалось придумать подпись" }, 502, h);
    const d = await r.json();
    return json({ caption: (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim().replace(/^["«]|["»]$/g, "").slice(0, 300) }, 200, h);
  }

  // Расшифровка звука из видео (Gemini слышит, Claude — нет)
  if (url.pathname === "/transcribe" && plan === "free") return json({ error: "Расшифровка видео есть на тарифе «Семья»", code: "plan" }, 402, h);
  if (url.pathname === "/transcribe") {
    const gkey = env("GEMINI_KEY");
    if (!gkey) return json({ error: "Нет ключа Gemini" }, 500, h);
    const data = String(body.audio || "");
    if (!data || data.length > 19_000_000) return json({ error: "Звук слишком длинный" }, 400, h);
    const models = [env("GEMINI_STT_MODEL", ""), "gemini-3.8-flash", "gemini-3-flash", "gemini-2.5-flash"].filter(Boolean);
    let last = "";
    for (const m of models) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${gkey}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [
          { inline_data: { mime_type: body.mime || "audio/wav", data } },
          { text: "Дословно расшифруй речь из этой аудиодорожки видео на языке оригинала. Если речи нет — коротко опиши, что слышно (музыка, шум, тишина). Только текст, без пояснений." },
        ] }], generationConfig: { temperature: 0 } }),
      });
      if (r.status === 404) { last = m + ": нет модели"; continue; }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { last = d.error?.message || ("Gemini " + r.status); continue; }
      const text = (d.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("").trim();
      return json({ text, model: m }, 200, h);
    }
    return json({ error: "Не удалось расшифровать звук: " + last }, 502, h);
  }

  // Своя озвучка ролика: Gemini слушает запись заказчика и возвращает язык и фразы с временем (строго JSON).
  // Доступно тем, кому доступны творческие ролики; не больше VOICE_PARSE_DAY разборов в день на человека
  if (url.pathname === "/voice-parse") {
    const en = user.acct ? user.acct.lang === "en" : false;
    const gkey = env("GEMINI_KEY");
    if (!gkey) return json({ error: "Нет ключа Gemini" }, 500, h);
    const data = String(body.audio || "");
    // 16 кГц моно WAV: 120 с ≈ 3,8 МБ (≈ 5,1 млн знаков base64)
    if (!data || data.length > 7_000_000) return json({ error: en ? "The recording is too long (up to 2 minutes)." : "Запись слишком длинная (до 2 минут)." }, 413, h);
    if (P) {
      const kv = await kvOpen();
      const u = await usageOf(user, plan);
      if (u.needReg) return json({ error: en ? "Creative videos unlock once you save your account: ⚙️ → choose a name and password." : "Творческие ролики откроются после сохранения аккаунта: ⚙️ → придумайте имя и пароль.", code: "creative_reg" }, 402, h);
      if (u.creativeLeft <= 0) return json({ error: plan === "free" ? "Творческий ролик на бесплатном тарифе: 1 в месяц." : "Творческие ролики на этот месяц закончились.", code: "creative_limit" }, 402, h);
      const dk = ["vpd", user.id, DAY()];
      if ((await kvNum(kv, dk)) >= Number(env("VOICE_PARSE_DAY", "20"))) return json({ error: en ? "Too many recordings today, try again tomorrow." : "На сегодня разборов записей слишком много, завтра снова можно.", code: "voice_limit" }, 429, h);
      await kvInc(kv, dk, 1, 2);
    }
    const sec = Math.max(0, Math.min(600, Number(body.sec) || 0));
    const prompt = `Расшифруй речь в этой аудиозаписи дословно, на языке оригинала (если голосов несколько, это диалог: каждая реплика отдельной фразой). Длительность записи ${sec.toFixed(1)} с. Раздели речь на фразы (законченное предложение или реплика, обычно 1–6 с) и для каждой укажи время начала и конца звучания в секундах от начала записи (с точностью до сотых, по самому звуку; музыку и паузы в фразы не включай).
Ответь строго JSON без пояснений: {"lang": "код языка ISO 639-1", "phrases": [{"t0": 0.00, "t1": 0.00, "text": "дословный текст фразы"}]}. Если речи нет, верни {"lang": "", "phrases": []}.`;
    const models = [env("GEMINI_VOICE_MODEL", ""), env("GEMINI_ANALYZE_MODEL", "gemini-3.8-flash"), "gemini-3.7-flash", "gemini-2.5-flash"].filter(Boolean);
    let last = "";
    for (const m of [...new Set(models)]) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": gkey, "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ inline_data: { mime_type: String(body.mime || "audio/wav"), data } }, { text: prompt }] }],
          generationConfig: { temperature: 0, responseMimeType: "application/json" } }),
      });
      if (r.status === 404) { last = m + ": нет модели"; continue; }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { last = d.error?.message || ("Gemini " + r.status); continue; }
      const out = parseVoicePhrases((d.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || "").join(""), sec);
      if (!out) { last = m + ": ответ не JSON"; continue; }
      return json({ ...out, model: m }, 200, h);
    }
    return json({ error: (en ? "Couldn't read the recording: " : "Не удалось разобрать запись: ") + last }, 502, h);
  }

  // Озвучка ответа голосом Gemini. Ключ — переменная GEMINI_KEY
  if (url.pathname === "/tts") {
    const text = String(body.text || "").slice(0, 5000);
    if (!text.trim()) return json({ error: "Пустой текст" }, 400, h);
    let ttsModel = body.model;
    // бесплатные после пробного: диалоги сначала через Cloud TTS (бесплатный лимит Google, в дневной лимит знаков не идёт),
    // при ошибке как раньше через Gemini; остальные и ролики только через Gemini, как до v140
    let res = null, path = "gemini", fb = "";
    // выбран голос Fish Audio: озвучка бесплатная, поэтому без дневного лимита знаков; при сбое читает Gemini
    if (isFishVoice(body.voice)) {
      if (P && !P.ttsDialog && body.purpose !== "video") return json({ error: "Чтение вслух живым голосом есть на тарифе «Семья»", code: "tts_plan" }, 402, h);
      res = await fishTTS(text, body.voice);
      if (res.error) { fb = "FISH_" + (res.status || "ERROR"); res = await geminiTTS(text, null, ttsModel); if (!res.error) res.backup = true; }
      else path = "fish";
      const th = { "X-TTS-Path": path, ...(fb ? { "X-TTS-Fallback": fb } : {}) };
      if (res.error) return json(res, res.status, { ...h, ...th });
      return new Response(res.bytes, { status: 200, headers: { ...h, "Content-Type": "audio/wav", "Cache-Control": "no-store", ...th, "X-TTS-Model": (res.backup ? "backup:" : "") + (res.model || "") } });
    }
    if (body.purpose !== "video" && freeAfterTrial(plan)) {
      res = await cloudTTS(text, user.acct ? user.acct.lang : body.lang, body.picked ? body.voice : null).catch((e) => ({ error: String(e), reason: "EXCEPTION" }));
      if (res.error) { fb = res.reason || "ERROR"; res = null; } else path = "cloud";
    }
    if (!res && P) {
      if (!P.ttsDialog && body.purpose !== "video") return json({ error: "Чтение вслух живым голосом есть на тарифе «Семья»", code: "tts_plan" }, 402, h);
      if (P.ttsDayChars) {
        const kv = await kvOpen(), k = ["tts", user.id, DAY()];
        if ((await kvNum(kv, k)) + text.length > P.ttsDayChars) return json({ error: "На сегодня озвучка на бесплатном тарифе закончилась. Завтра снова можно.", code: "tts_limit" }, 402, h);
        await kvInc(kv, k, text.length, 3);
        ttsModel = "gemini-3.8-flash-lite-tts";
      }
    }
    if (!res) res = await geminiTTS(text, body.voice, ttsModel);
    const th = { "X-TTS-Path": path, ...(fb ? { "X-TTS-Fallback": fb } : {}) };
    if (res.error) return json(res, res.status, { ...h, ...th });
    return new Response(res.bytes, { status: 200, headers: { ...h, "Content-Type": "audio/wav", "Cache-Control": "no-store", ...th, "X-TTS-Model": (res.backup ? "backup:" : "") + (res.model || "") } });
  }

  // Образец голоса: генерируется один раз и хранится на сервере для всех
  if (url.pathname === "/sample") {
    const voice = /^[A-Za-z]{3,20}$/.test(body.voice || "") || isFishVoice(body.voice) ? body.voice : null;
    if (!voice) return json({ error: "Не указан голос" }, 400, h);
    const en = body.lang === "en", skey = en ? voice + "@en" : voice;
    let bytes = await sampleGet(skey);
    if (!bytes) {
      const res = isFishVoice(voice) ? await fishTTS(en ? SAMPLE_TEXT_EN : SAMPLE_TEXT, voice) : await geminiTTS(en ? SAMPLE_TEXT_EN : SAMPLE_TEXT, voice);
      if (res.error) return json(res, res.status, h);
      bytes = res.bytes;
      await samplePut(skey, bytes);
    }
    return new Response(bytes, { status: 200, headers: { ...h, "Content-Type": "audio/wav", "Cache-Control": "public, max-age=31536000" } });
  }


  // текст творческого ролика, который пишется на сервере: отдаём с того места, где телефон остановился
  if (url.pathname === "/job") {
    const kv = await kvOpen(), id = String(body.job || "");
    const m = kv && /^[a-z0-9]{16}$/.test(id) && (await kv.get(["cjob", id, "m"])).value;
    if (!m || m.user !== user.id) return json({ error: "Задание не найдено" }, 404, h);
    const from = Math.max(0, Math.min(Math.floor(Number(body.from) || 0), m.len)), p0 = Math.floor(from / JOB_PART);
    let text = "";
    for (let i = p0; i * JOB_PART < m.len; i++) text += (await kv.get(["cjob", id, "p", i])).value || "";
    text = text.slice(from - p0 * JOB_PART);
    return json({ text, done: m.done, stop: m.stop, err: m.err, age: Date.now() - m.t, via: m.via || null, usage: m.done ? m.usage || null : null }, 200, h);
  }
  // настроение по ходу рассказа — для смены фоновой музыки в длинном ролике
  if (url.pathname === "/music-moods") {
    const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 500).map((x, i) => `${i}. ${String(x || "").slice(0, 160)}`).join("\n");
    if (!lines) return json({ error: "Нет текста" }, 400, h);
    const r = await callAnthropic(key, {
      model: env("MOOD_MODEL", "claude-sonnet-5-5"), max_tokens: 1500,
      system: `Ты музыкальный редактор. Ниже фразы озвучки ролика по порядку, с номерами. Раздели их на последовательные куски по настроению, чтобы под каждый кусок подобрать фоновую музыку.
Настроения: joyful (весело, бодро, игриво), calm (спокойно, нейтральный рассказ), tender (тепло, нежно, трогательно), sad (грусть, потеря, слёзы), tense (тревога, страх, опасность, напряжение), triumphant (победа, счастливая развязка, праздник).
Меняй настроение только при явной смене того, что происходит; кусок не короче 5–6 фраз. Ответь ТОЛЬКО JSON-массивом без пояснений: [{"from":0,"mood":"calm"},{"from":14,"mood":"sad"}] — from это номер первой фразы куска, первый кусок с 0.`,
      messages: [{ role: "user", content: lines }],
    });
    if (!r.ok) return json({ error: "Не удалось разобрать настроение" }, 502, h);
    const d = await r.json(); const txt = (d.content || []).filter((x) => x.type === "text").map((x) => x.text).join("");
    let seg = []; try { seg = JSON.parse(txt.slice(txt.indexOf("["), txt.lastIndexOf("]") + 1)); } catch (_) {}
    const OK = ["joyful", "calm", "tender", "sad", "tense", "triumphant"];
    seg = (Array.isArray(seg) ? seg : []).filter((s) => s && OK.includes(s.mood) && Number.isFinite(+s.from)).map((s) => ({ from: Math.max(0, Math.floor(+s.from)), mood: s.mood })).sort((a, b) => a.from - b.from);
    return json({ segments: seg }, 200, h);
  }
  if (url.pathname !== "/chat") return json({ error: "Не найдено" }, 404, h);

  // живой режим: быстрые модели доступны всем (они дешевле основной)
  const LIVE_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"];
  const isLive = body.purpose === "live";
  const liveOk = isLive && LIVE_MODELS.includes(body.model) && (!user.acct || (user.models || []).includes(body.model) || body.model === "claude-haiku-5-5");
  const model = liveOk ? body.model : (user.models || models).includes(body.model) ? body.model : (user.models || models)[0];
  if (!Array.isArray(body.messages) || !body.messages.length) {
    return json({ error: "Пустой разговор" }, 400, h);
  }

  if (P) {
    const kv = await kvOpen();
    if (body.purpose === "video") {
      const vid = String(body.videoId || "").slice(0, 40);
      if (!vid) return json({ error: "Нет номера ролика" }, 400, h);
      const editOf = body.editOf ? String(body.editOf).slice(0, 40) : "";
      const callsKey = ["cvid", user.id, vid], calls = await kvNum(kv, callsKey);
      const en = user.acct.lang === "en";
      // повтор после смерти фонового задания (перезапуск сервера): то же обращение заново, второй раз не считается;
      // задание должно быть своим, недописанным, без отметки жизни дольше 150 с и ещё не повторённым
      let isRetry = false;
      const rj = String(body.retryJob || "");
      if (/^[a-z0-9]{16}$/.test(rj) && calls > 0) {
        const jm = (await kv.get(["cjob", rj, "m"])).value;
        if (jm && jm.user === user.id && !jm.done && !jm.retried && Date.now() - jm.t > 150000) { isRetry = true; await kv.set(["cjob", rj, "m"], { ...jm, retried: true }, JOB_TTL); }
      }
      if (isRetry) { /* обращение уже посчитано за умершее задание */ }
      else if (editOf) {
        // правки готового ролика: свой счётчик (не больше CREATIVE_EDITS на ролик), творческий ролик не расходуют;
        // править можно только свой ролик, сделанный за последние 40 дней
        if (!calls) {
          if (!(await kv.get(["cvown", user.id, editOf])).value) return json({ error: en ? "This video can't be changed any more." : "Этот ролик больше нельзя править.", code: "creative_edit" }, 403, h);
          if ((await usageOf(user, plan)).needReg) return json({ error: en ? "Creative videos unlock once you save your account: ⚙️ → choose a name and password." : "Творческие ролики откроются после сохранения аккаунта: ⚙️ → придумайте имя и пароль.", code: "creative_reg" }, 402, h);
          const edKey = ["cved", user.id, editOf];
          if ((await kvNum(kv, edKey)) >= Number(env("CREATIVE_EDITS", "3"))) return json({ error: en ? "No more changes for this video." : "Правок для этого ролика больше нет.", code: "creative_edits" }, 402, h);
          await kvInc(kv, edKey, 1, 40);
        } else if (calls >= Number(env("CREATIVE_EDIT_CALLS", "8"))) return json({ error: "Слишком много обращений на одну правку", code: "creative_calls" }, 429, h);
      } else if (!calls) {
        const u = await usageOf(user, plan);
        if (u.needReg) return json({ error: user.acct.lang === "en" ? "Creative videos unlock once you save your account: ⚙️ → choose a name and password." : "Творческие ролики откроются после сохранения аккаунта: ⚙️ → придумайте имя и пароль.", code: "creative_reg" }, 402, h);
        // незарегистрированные гости: с одного адреса не больше 3 пробных творческих роликов в неделю
        const guestIpKey = !user.acct.pw ? ["cvip", await sha(ip), Math.floor(Date.now() / 604800000)] : null;
        if (guestIpKey && (await kvNum(kv, guestIpKey)) >= Number(env("CREATIVE_PER_IP_WEEK", "3"))) return json({ error: user.acct.lang === "en" ? "Trial creative videos from this internet connection are used up this week. Save your account (⚙️ → name and password) to unlock them." : "С этого интернета пробные творческие ролики на этой неделе уже взяли. Сохраните аккаунт (⚙️ → имя и пароль), и они откроются.", code: "creative_reg" }, 402, h);
        // незарегистрированные гости: между творческими роликами минимум 10 минут
        if (!user.acct.pw && u.creativeLeft > 0) {
          const last = (await kv.get(["cvlast", user.id])).value || 0, gap = Number(env("CREATIVE_GAP_MIN", "10")) * 60000, wait = Math.ceil((last + gap - Date.now()) / 60000);
          if (wait > 0) return json({ error: user.acct.lang === "en" ? `Next creative video in ${wait} min, or right away after you save your account (⚙️ → name and password).` : `Следующий творческий ролик через ${wait} мин., а после сохранения аккаунта (⚙️ → имя и пароль) без ожидания.`, code: "creative_wait" }, 402, h);
          await kv.set(["cvlast", user.id], Date.now(), { expireIn: gap });
        }
        if (guestIpKey && u.creativeLeft > 0) await kvInc(kv, guestIpKey, 1, 8);
        if (u.creativeLeft <= 0) return json({ error: plan === "free" ? "Творческий ролик на бесплатном тарифе: 1 в месяц." : "Творческие ролики на этот месяц закончились.", code: "creative_limit" }, 402, h);
        await kvInc(kv, ["cvt", user.id], 1, 0); await kvInc(kv, ["cvm", user.id, MONTH()], 1, 40);
        // ролик этого человека: к нему потом можно прислать правки
        try { await kv.set(["cvown", user.id, vid], 1, { expireIn: 40 * 86400_000 }); } catch (e) { console.log("cvown", String(e)); }
      } else if (calls >= Number(env("CREATIVE_CALLS", "12"))) return json({ error: "Слишком много правок одного ролика", code: "creative_calls" }, 429, h);
      if (!isRetry) await kvInc(kv, callsKey, 1, 2);
    } else {
      // проверки и счётчики параллельно: на каждом вопросе минус несколько обращений к KV подряд
      const [u, all] = await Promise.all([usageOf(user, plan), kvNum(kv, ["q", "_guests", DAY()])]);
      if (u.chatToday >= P.chatDay) return json({ error: plan === "free" ? `На бесплатном тарифе ${P.chatDay} вопросов в день. Завтра снова можно, а без ограничений на тарифе «Семья».` : "На сегодня вопросы закончились, завтра снова можно.", code: "chat_limit" }, 402, h);
      if (all >= Number(env("GUEST_DAILY", "500"))) return json({ error: "Сейчас очень много желающих. Попробуйте чуть позже.", code: "busy" }, 503, h);
      await Promise.all([kvInc(kv, ["q", user.id, DAY()], 1, 3), kvInc(kv, ["q", "_guests", DAY()], 1, 3)]);
    }
    if (isLive && !P.models.includes(body.model)) body.model = P.models[0];
  }
  const think = !!body.think && !isLive && (!P || plan !== "free");
  // бесплатный тариф после пробного периода: ответы через дешёвую модель OpenRouter (живой режим как был, через Gemini)
  const orModels = freeAfterTrial(plan) && !isLive ? OR_CHEAP() : null;
  const payload = {
    model,
    // творческое видео: длинный код ролика — даём больший запас длины ответа
    max_tokens: isLive ? 600 : body.purpose === "video" ? 32000 : Math.min(Math.max(Number(user.maxTokens) || 8000, think ? 16000 : 0), 32000),
    stream: true,
    messages: body.messages,
  };
  // творческий ролик: Opus 5.5 думает всегда, и раздумья тратят тот же лимит длины ответа.
  // На длинной озвучке он раньше выдумывал весь запас и не успевал написать код,
  // поэтому даём максимальный запас: думает сколько нужно и успевает написать код
  if (body.purpose === "video") payload.max_tokens = Number(env("VIDEO_MAX_TOKENS", "128000"));
  // «Подумать»: модель сначала рассуждает, сама решая, сколько думать
  if (think) {
    payload.thinking = { type: "adaptive" };
    payload.output_config = { effort: "high" };
  }
  // system: админу и роликам лимит 120000; включённые навыки идут отдельным блоком в начале system
  // (см. после addCache), чтобы смена даты, пресета или помощника не сбрасывала их кэш
  let skillsSys = "";
  {
    const adm = !user.acct && ADMINS().includes(user.id);
    // творческий ролик: задание режиссёра с правилами стиля длиннее 20000, режем только по 120000 для всех
    let sys = body.system ? String(body.system).slice(0, adm || body.purpose === "video" ? 120000 : 20000) : "";
    if (adm && !isLive && body.purpose !== "video") {
      try {
        const kv = await kvOpen();
        const on = kv ? ((await kv.get(["skills", user.id])).value || []).filter((s) => s && s.on) : [];
        const texts = await Promise.all(on.map((s) => skillText(kv, user.id, s)));
        const blocks = on.map((s, i) => texts[i].trim() ? `## Навык: ${s.name}${s.description ? ". " + s.description : ""}\n${texts[i]}` : "").filter(Boolean);
        if (blocks.length) skillsSys = "НАВЫКИ (применяй тот, что подходит к задаче):\n\n" + blocks.join("\n\n");
      } catch (_) { /* без навыков, если KV недоступно */ }
    }
    if (sys) payload.system = sys;
  }
  if (user.webSearch && body.web !== false && !isLive) {
    payload.tools = [{
      type: env("WEB_SEARCH_TOOL", "web_search_20250305"),
      name: "web_search",
      max_uses: 5,
    }];
  }

  // кэш промптов: ролик живёт дольше 5 минут (генерация + просмотр + правки), поэтому для него TTL 1 час.
  // В LIVE кэшируем только system: кадры каждый раз новые, запись истории была бы переплатой
  addCache(payload, body.purpose === "video" ? "1h" : null, isLive);
  // навыки: свой блок с кэшем на 1 час впереди остального system
  // (блоки с 1h обязаны идти раньше 5-минутных). Меток кэша 4: навыки + system + 2 последние реплики
  if (skillsSys) {
    const rest = Array.isArray(payload.system) ? payload.system : payload.system ? [{ type: "text", text: String(payload.system) }] : [];
    payload.system = [{ type: "text", text: skillsSys, cache_control: { type: "ephemeral", ttl: "1h" } }, ...rest];
  }
  const fullDirect = body.purpose === "video" && !user.acct && FULL_VIDEO().includes(user.id);
  // творческий ролик: пишем на сервере, телефону сразу отдаём номер задания
  if (body.purpose === "video" && body.bg) {
    const kv = await kvOpen();
    if (kv) {
      const id = rnd(16);
      await kv.set(["cjob", id, "m"], { user: user.id, len: 0, stop: null, err: null, done: false, t: Date.now() }, JOB_TTL);
      jobRun(kv, id, user.id, key, payload, url.origin, orModels, fullDirect).catch((e) => console.log("job", String(e)));
      return json({ job: id }, 200, h);
    }
  }
  if (isLive) {
    const gs = await geminiLiveStream(payload).catch(() => null);
    if (gs) return new Response(gs, { status: 200, headers: { ...h, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" } });
  }
  const send = async () => fullDirect ? (await videoFetch(key, payload, orModels, undefined, true)).res : await callAnthropic(key, payload, orModels);
  let res = await send();
  // Если что-то из дополнительных настроек не принято — повторяем без него
  for (let i = 0; i < 3 && res.status === 400; i++) {
    const text = await res.text();
    if (/cache_control|cache|ttl/i.test(text) && stripCache(payload)) { res = await send(); continue; }
    if (payload.thinking && /thinking|effort|output_config/i.test(text)) { delete payload.thinking; delete payload.output_config; }
    else if (payload.output_config && /effort|output_config/i.test(text)) delete payload.output_config;
    else if (payload.tools && /tool/i.test(text)) delete payload.tools;
    else return json({ error: "Ошибка запроса", details: text.slice(0, 500) }, 400, h);
    res = await send();
  }

  if (!res.ok) {
    const text = await res.text();
    let msg = "Claude сейчас недоступен, попробуйте позже";
    if (res.status === 401) msg = "Ключ API недействителен";
    if (res.status === 429) msg = "Слишком много запросов или закончился лимит — подождите немного";
    if (res.status === 529) msg = "Claude перегружен, попробуйте через минуту";
    if (res.status === 403) msg = "Anthropic отказал в доступе (ключ или регион)";
    if (/credit|billing|spend/i.test(text)) msg = "Закончился лимит на этот месяц";
    // Ошибки Anthropic отдаём как 502, чтобы приложение не путало их с неверным паролем
    return json({ error: msg, details: text.slice(0, 500) }, res.status === 401 || res.status === 403 ? 502 : res.status, h);
  }

  return new Response(res.body, {
    status: 200,
    headers: { ...h, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" },
  });
}

if (typeof Deno !== "undefined" && typeof Deno.serve === "function") {
  Deno.serve(handler);
}

export default { fetch: handler };
