// photo.duetplay.app: прослойка к OpenRouter Image API (POST /api/v1/images).
// Без зависимостей. Ключ только из переменной окружения OPENROUTER_API_KEY.
// Подключение в чужой сервер одной строкой (внутри fetch-обработчика):
//   if (new URL(req.url).pathname.startsWith("/photo/")) return (await import("./photo.js")).photoHandler(req, info);

// ---------- настройки ----------
const env = (k, d = "") => {
  try { return Deno.env.get(k) ?? d; } catch { return d; }
};
const num = (v, d) => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : d);

export const IP_DAILY_LIMIT = num(env("PHOTO_IP_LIMIT"), 5);      // обработок на один IP в сутки (UTC)
export const TOTAL_DAILY_LIMIT = num(env("PHOTO_DAILY_LIMIT"), 40); // обработок на весь сайт в сутки
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_PROMPT = 2000;
const MAX_BODY_CHARS = 9 * 1024 * 1024; // base64 от 6 МБ + запас
const EFFECTS_TTL = 10 * 60 * 1000;
const UPSTREAM_TIMEOUT = 170_000;
const OR_BASE = env("OPENROUTER_BASE", "https://openrouter.ai/api/v1");
const EFFECTS_URL = env("EFFECTS_URL", "https://photo.duetplay.app/effects.json");
const ORIGINS = new Set(
  ["https://photo.duetplay.app", ...env("ALLOWED_ORIGIN").split(",")].map((s) => s.trim()).filter(Boolean),
);

// Белый список моделей. Порядок = порядок на сайте, первая = по умолчанию.
export const MODELS = [
  {
    id: "bytedance-seed/seedream-5-5",
    name_ru: "Быстрая", name_en: "Quick",
    vendor: "Seedream 5.5 (ByteDance)",
    price: "~$0.03",
    extra: { aspect_ratio: "auto", resolution: "2K", output_format: "jpeg" },
  },
  {
    id: "google/gemini-nano-banana-2.1",
    name_ru: "Точная", name_en: "Precise",
    vendor: "Nano Banana 2.1 (Google)",
    price: "~$0.04",
    extra: { resolution: "1K" },
  },
  {
    id: "openai/gpt-image-2.6-flare",
    name_ru: "Художник", name_en: "Artist",
    vendor: "GPT Image 2.6 Flare (OpenAI)",
    price: "~$0.05",
    extra: { aspect_ratio: "auto", quality: "medium", output_format: "jpeg" },
  },
];
const MODEL_IDS = new Set(MODELS.map((m) => m.id));

// ---------- тексты ошибок ----------
const MSG = {
  not_found: ["Нет такого адреса", "Not found"],
  bad_json: ["Неверный запрос", "Bad request"],
  too_large: ["Фото слишком большое (до 6 МБ)", "Photo is too large (6 MB max)"],
  bad_image: ["Нужна картинка JPEG, PNG или WebP", "Image must be JPEG, PNG or WebP"],
  bad_model: ["Эта модель недоступна", "This model is not available"],
  no_prompt: ["Выберите эффект или напишите промпт", "Pick an effect or write a prompt"],
  long_prompt: ["Промпт длиннее 2000 символов", "Prompt is longer than 2000 characters"],
  bad_effect: ["Эффект не найден", "Effect not found"],
  catalog: ["Каталог эффектов недоступен, попробуйте позже", "Effects catalog is unavailable, try later"],
  ip_limit: ["На сегодня ваши бесплатные обработки закончились. Приходите завтра", "You have used today's free edits. Come back tomorrow"],
  total_limit: ["Сервис на сегодня исчерпал лимит. Попробуйте завтра", "The service has reached today's limit. Try tomorrow"],
  no_key: ["Сервис временно не настроен", "Service is not configured yet"],
  upstream: ["Нейросеть не справилась, попробуйте ещё раз или другую модель", "The model failed, try again or pick another model"],
  refused: ["Нейросеть отказалась обрабатывать это фото или запрос", "The model refused this photo or request"],
  timeout: ["Нейросеть отвечает слишком долго, попробуйте ещё раз", "The model took too long, please try again"],
  busy: ["Нейросеть сейчас перегружена, попробуйте через минуту", "The model is busy, try again in a minute"],
};

function langOf(req, body) {
  const l = String(body?.lang || new URL(req.url).searchParams.get("lang") || req.headers.get("accept-language") || "")
    .toLowerCase();
  return l.startsWith("ru") ? "ru" : "en";
}

function cors(req) {
  const o = req.headers.get("origin");
  const h = { "Vary": "Origin" };
  if (o && ORIGINS.has(o)) {
    h["Access-Control-Allow-Origin"] = o;
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

function json(req, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(req) },
  });
}

function fail(req, code, status, lang, extra = {}) {
  const m = MSG[code] || MSG.upstream;
  return json(req, { error: code, message: lang === "ru" ? m[0] : m[1], ...extra }, status);
}

// ---------- счётчики: Deno KV, запасной вариант в памяти ----------
let kvPromise = null;
function getKv() {
  if (!kvPromise) {
    kvPromise = (async () => {
      try {
        if (typeof Deno?.openKv !== "function") return null;
        return await Deno.openKv();
      } catch { return null; }
    })();
  }
  return kvPromise;
}
const mem = new Map();
const today = () => new Date().toISOString().slice(0, 10);

async function readCount(key) {
  const kv = await getKv();
  if (kv) {
    try { return Number((await kv.get(key)).value || 0); } catch { /* на память */ }
  }
  return mem.get(key.join("|")) || 0;
}

// Атомарно прибавить delta, если после этого значение не превысит limit. Возвращает новое значение или -1.
async function bump(key, delta, limit) {
  const kv = await getKv();
  if (kv) {
    try {
      for (let i = 0; i < 8; i++) {
        const cur = await kv.get(key);
        const v = Number(cur.value || 0) + delta;
        if (delta > 0 && v > limit) return -1;
        const r = await kv.atomic().check(cur).set(key, Math.max(0, v), { expireIn: 2 * 86400_000 }).commit();
        if (r.ok) return Math.max(0, v);
      }
    } catch { /* на память */ }
  }
  const k = key.join("|");
  const v = (mem.get(k) || 0) + delta;
  if (delta > 0 && v > limit) return -1;
  if (mem.size > 50_000) for (const old of mem.keys()) if (!old.includes(today())) mem.delete(old);
  mem.set(k, Math.max(0, v));
  return Math.max(0, v);
}

function clientIp(req, info) {
  if (env("TRUST_PROXY") === "1") {
    const f = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0];
    if (f) return f.trim();
  }
  return info?.remoteAddr?.hostname || "unknown";
}

async function quota(ip) {
  const d = today();
  const ipUsed = await readCount(["photo", d, "ip", ip]);
  const total = await readCount(["photo", d, "total"]);
  return Math.max(0, Math.min(IP_DAILY_LIMIT - ipUsed, TOTAL_DAILY_LIMIT - total));
}

// ---------- каталог эффектов ----------
let effCache = { at: 0, data: null };
async function loadEffects() {
  if (effCache.data && Date.now() - effCache.at < EFFECTS_TTL) return effCache.data;
  try {
    let text;
    if (/^https?:\/\//.test(EFFECTS_URL)) {
      const r = await fetch(EFFECTS_URL, { signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error("effects " + r.status);
      text = await r.text();
    } else {
      text = await Deno.readTextFile(EFFECTS_URL.replace(/^file:\/\//, ""));
    }
    const data = JSON.parse(text);
    if (!Array.isArray(data?.effects)) throw new Error("effects format");
    effCache = { at: Date.now(), data };
    return data;
  } catch (e) {
    if (effCache.data) return effCache.data; // старая копия лучше, чем ничего
    throw e;
  }
}

// ---------- запрос к OpenRouter ----------
async function callOpenRouter(model, prompt, image, key) {
  const m = MODELS.find((x) => x.id === model);
  const body = {
    model,
    prompt,
    n: 1,
    input_references: [{ type: "image_url", image_url: { url: image } }],
    ...m.extra,
  };
  const r = await fetch(OR_BASE + "/images", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + key,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://photo.duetplay.app",
      "X-Title": "Photo Effects",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
  });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* не JSON */ }
  if (!r.ok) {
    const code = r.status === 429 || r.status === 503 ? "busy"
      : r.status === 400 && /safety|moderat|policy|refus|blocked/i.test(text) ? "refused"
      : r.status === 408 || r.status === 504 ? "timeout"
      : "upstream";
    const err = new Error("openrouter " + r.status);
    err.code = code;
    err.detail = String(data?.error?.message || text).slice(0, 300);
    throw err;
  }
  const item = data?.data?.[0];
  let out = null;
  if (item?.b64_json) out = `data:${item.media_type || "image/png"};base64,${item.b64_json}`;
  else if (item?.url) out = item.url;
  if (!out) {
    const err = new Error("openrouter empty");
    err.code = "refused";
    throw err;
  }
  return { image: out, cost: data?.usage?.cost ?? null };
}

// ---------- обработчик ----------
export async function photoHandler(req, info) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const lang = langOf(req, null);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });

  if (req.method === "GET" && path === "/photo/health") {
    return json(req, { ok: true, key: !!env("OPENROUTER_API_KEY"), models: MODELS.map((m) => m.id) });
  }

  if (req.method === "GET" && path === "/photo/models") {
    return json(req, {
      default: MODELS[0].id,
      models: MODELS.map(({ id, name_ru, name_en, vendor, price }) => ({ id, name_ru, name_en, vendor, price })),
    });
  }

  if (req.method === "GET" && path === "/photo/quota") {
    return json(req, { left: await quota(clientIp(req, info)), limit: IP_DAILY_LIMIT });
  }

  if (req.method === "POST" && path === "/photo/edit") {
    const len = +(req.headers.get("content-length") || 0);
    if (len > MAX_BODY_CHARS) return fail(req, "too_large", 413, lang);
    let body;
    try {
      const raw = await req.text();
      if (raw.length > MAX_BODY_CHARS) return fail(req, "too_large", 413, lang);
      body = JSON.parse(raw);
      if (!body || typeof body !== "object") throw 0;
    } catch {
      return fail(req, "bad_json", 400, lang);
    }
    const L = langOf(req, body);

    const model = body.model || MODELS[0].id;
    if (!MODEL_IDS.has(model)) return fail(req, "bad_model", 400, L);

    const image = typeof body.image === "string" ? body.image : "";
    const mm = /^data:image\/(jpeg|jpg|png|webp);base64,/.exec(image);
    if (!mm) return fail(req, "bad_image", 400, L);
    const b64len = image.length - mm[0].length;
    const bytes = Math.floor(b64len * 3 / 4);
    if (bytes > MAX_IMAGE_BYTES) return fail(req, "too_large", 413, L);
    if (bytes < 100 || /[^A-Za-z0-9+/=]/.test(image.slice(mm[0].length, mm[0].length + 4096))) {
      return fail(req, "bad_image", 400, L);
    }

    let prompt = "";
    if (body.effectId) {
      let cat;
      try { cat = await loadEffects(); } catch { return fail(req, "catalog", 503, L); }
      const eff = cat.effects.find((e) => e.id === String(body.effectId));
      if (!eff || !eff.prompt) return fail(req, "bad_effect", 404, L);
      prompt = String(eff.prompt);
    } else {
      prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) return fail(req, "no_prompt", 400, L);
    }
    if (prompt.length > MAX_PROMPT) return fail(req, "long_prompt", 400, L);

    const key = env("OPENROUTER_API_KEY");
    if (!key) return fail(req, "no_key", 503, L);

    // резервируем одну обработку: сначала общий лимит, потом лимит IP
    const ip = clientIp(req, info);
    const d = today();
    const kTotal = ["photo", d, "total"];
    const kIp = ["photo", d, "ip", ip];
    if (await bump(kTotal, 1, TOTAL_DAILY_LIMIT) < 0) return fail(req, "total_limit", 429, L, { left: 0 });
    if (await bump(kIp, 1, IP_DAILY_LIMIT) < 0) {
      await bump(kTotal, -1, TOTAL_DAILY_LIMIT);
      return fail(req, "ip_limit", 429, L, { left: 0 });
    }

    try {
      const res = await callOpenRouter(model, prompt, image, key);
      return json(req, { image: res.image, model, left: await quota(ip) });
    } catch (e) {
      const code = e?.name === "TimeoutError" ? "timeout" : e?.code || "upstream";
      // сбой сети или модели не съедает бесплатную попытку; отказ модели (мог быть оплачен) съедает
      if (code !== "refused") {
        await bump(kIp, -1, IP_DAILY_LIMIT);
        await bump(kTotal, -1, TOTAL_DAILY_LIMIT);
      }
      console.error("[photo] edit failed:", model, e?.message, e?.detail || "");
      return fail(req, code, code === "busy" ? 503 : 502, L, { left: await quota(ip) });
    }
  }

  return fail(req, "not_found", 404, lang);
}

export default photoHandler;
