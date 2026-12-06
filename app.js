"use strict";

/* ===== Состояние ===== */
let CFG = null;          // config.json
let SESSION = null;      // { user, password, models, webSearch }
let CHAT = null;         // текущий разговор
let PENDING = [];        // приложенные файлы до отправки
let ABORT = null;        // остановка ответа

const $ = (s) => document.querySelector(s);
/* ===== Навигация «назад»: кнопка телефона и полукруглая кнопка у края работают внутри приложения ===== */
const DEEP = ["screen-chat", "screen-settings", "screen-profile"];
function curScreen() { const s = [...document.querySelectorAll(".screen")].find((x) => !x.hidden); return s ? s.id : ""; }
function pushNav() { try { history.pushState({ app: Date.now() }, ""); } catch (_) {} }
let NAV_SILENT = false, NAV_REUSE = false;
const show = (id) => {
  const was = curScreen();
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
  if (DEEP.includes(id) && was !== id && !NAV_SILENT && !NAV_REUSE) pushNav();
  NAV_REUSE = false;
  document.querySelectorAll(".fab-back").forEach((b) => (b.hidden = !DEEP.includes(id)));
};
// один шаг назад по текущему состоянию экрана
async function goBack() {
  if (VOICE.on) { closeVoice(); return; }
  const sheet = document.getElementById("helpers-sheet");
  if (sheet && !sheet.hidden) { sheet.hidden = true; HELPERS_EDIT = false; return; }
  const vs = [...document.querySelectorAll(".sheet.vsheet")].find((x) => !x.hidden);
  if (vs) { vs.hidden = true; if (vs.id === "share-sheet") stopSharePreview(); return; }
  const live = document.getElementById("live");
  if (live && !live.hidden) { stopLive(); return; }
  const cur = curScreen();
  NAV_SILENT = true;
  try {
  if (cur === "screen-chat") {
    if (ABORT) ABORT.abort(); stopAutoSend(); stopListening();
    const toHelpers = BACK_TO_HELPERS; BACK_TO_HELPERS = false;
    await startHome();
    if (toHelpers && helpersOn()) openHelpers();
  } else if (cur === "screen-settings") { stopPreview(); startHome(); }
  else if (cur === "screen-profile") openSettings();
  } finally { NAV_SILENT = false; }
}
// кнопки «назад» в приложении снимают запись из истории — так кнопка телефона и экран не расходятся
function navBack() { if (history.state && history.state.app) history.back(); else goBack(); }
window.addEventListener("popstate", () => { goBack(); });

function appName() { return LANG === "en" ? EN_APP : CFG.appName || "Помощник AI"; }
// язык человека: выбранный в настройках → указанный в config.json → язык телефона
function userLang(id) {
  const saved = store.get("lang:" + id);
  if (saved) return saved;
  const u = CFG.users[id] || {};
  if (u.lang) return u.lang;
  return /^(ru|uk|be|kk)/i.test(navigator.language || "") ? "ru" : "en";
}
const EN_SYSTEM = "IMPORTANT: this person does not speak Russian — ignore the instruction above to answer in Russian. Answer in English, unless their preferences below ask for another language or they write in another language.";

/* ===== Звук на iPhone =====
   iPhone разрешает сайту звук только из элемента, который «разбудили» касанием пользователя.
   Поэтому держим один общий проигрыватель и общий AudioContext и будим их при первом касании. */
const PLAYER = new Audio();
let AC_SHARED = null, AUDIO_UNLOCKED = false;
const IS_APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent));
function silentWavUrl() {
  const n = 800, b = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, t) => { for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i)); };
  w(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, "data"); b.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" }));
}
function sharedAC() {
  if (!AC_SHARED || AC_SHARED.state === "closed") { try { AC_SHARED = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { AC_SHARED = null; } }
  return AC_SHARED;
}
function unlockAudio() {
  // iPhone (iOS 17+): звук сайта не глушится переключателем «без звука»
  try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch (_) {}
  const ac = sharedAC(); if (ac && ac.state === "suspended") ac.resume().catch(() => {});
  if (AUDIO_UNLOCKED) return;
  AUDIO_UNLOCKED = true;
  try { if (!PLAYER.src || PLAYER.paused) { PLAYER.src = silentWavUrl(); PLAYER.play().then(() => PLAYER.pause()).catch(() => { AUDIO_UNLOCKED = false; }); } } catch (_) { AUDIO_UNLOCKED = false; }
  try { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch (_) {}
}
["pointerdown", "touchend", "click", "keydown"].forEach((ev) => document.addEventListener(ev, unlockAudio, { capture: true, passive: true }));
// звук всегда играем через общий проигрыватель
function audioFor(url) {
  try { PLAYER.pause(); } catch (_) {}
  PLAYER.onended = PLAYER.onerror = PLAYER.onpause = null;
  PLAYER.src = url;
  return PLAYER;
}

/* ===== Персонализация: что Claude знает о собеседнике ===== */
function profile() {
  const u = me();
  const pf = (SESSION && store.get("profile:" + SESSION.user)) || {};
  return { name: pf.name || u.name, form: pf.form ?? (u.form || ""), about: pf.about || u.about || "", style: pf.style || u.style || "" };
}
function personalOn() { return !SESSION || store.get("personal:" + SESSION.user) !== false; }
function personalSystem() {
  if (!personalOn()) return "Не обращайся к собеседнику по имени и не делай предположений о нём.";
  const pf = profile();
  return [
    `Собеседник: ${pf.name}.`,
    pf.form === "вы" ? "Обращайся на «вы»." : pf.form === "ты" ? "Обращайся на «ты»." : "",
    pf.about ? `О собеседнике: ${pf.about}` : "",
    pf.style ? `Пожелания к ответам: ${pf.style}` : "",
  ].filter(Boolean).join("\n");
}

/* ===== Статистика (Umami): только события, без текста разговоров ===== */
function track(name, data) {
  try { if (window.umami && umami.track) umami.track(name, Object.assign({ who: SESSION ? SESSION.user : "гость" }, data || {})); } catch (_) {}
}

/* ===== Версия приложения: одно место; вместе с ней меняются ?v= в index.html, meta app-ver и CACHE в sw.js ===== */
const APP_VER = 161;
// разметка и скрипт разных версий (кэш сервера отдал старый index.html к новому app.js или наоборот):
// один раз за сеанс перезагружаем страницу, мимо кэша
(() => {
  try {
    const m = document.querySelector('meta[name="app-ver"]'), v = m ? +m.content : 0;
    if (v === APP_VER) { sessionStorage.removeItem("verReload"); if (/[?&]r=\d+/.test(location.search)) history.replaceState(history.state, "", location.pathname + location.search.replace(/[?&]r=\d+/, "").replace(/^&/, "?") + location.hash); return; }
    if (sessionStorage.getItem("verReload")) return;
    sessionStorage.setItem("verReload", "1");
    location.replace(location.pathname + "?r=" + Date.now() + location.hash);
  } catch (_) {}
})();

/* ===== Хранилище (IndexedDB) ===== */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      // Новое отдельное хранилище: старые версии приложения его не трогают и не блокируют
      const r = indexedDB.open("pomoshnik-chats", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("chats", { keyPath: "id" }).createIndex("user", "user");
      r.onsuccess = () => {
        this.db = r.result;
        this.db.onversionchange = () => { try { this.db.close(); } catch (_) {} this.db = null; };
        res();
        this.migrate();
      };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error("blocked"));
    });
  },
  // Один раз переносим разговоры из старого хранилища «pomoshnik»; если оно занято — попробуем при следующем запуске
  migrate() {
    if (store.get("migrated-v2")) return;
    let done = false;
    const finish = () => { done = true; };
    setTimeout(finish, 4000);
    try {
      const r = indexedDB.open("pomoshnik");
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (_) {} };
      r.onsuccess = () => {
        const old = r.result;
        if (done || !old.objectStoreNames.contains("chats")) { old.close(); if (!done) store.set("migrated-v2", true); return; }
        const g = old.transaction("chats").objectStore("chats").getAll();
        g.onsuccess = () => {
          const list = g.result || [];
          old.close();
          if (!this.db) return;
          const tx = this.db.transaction("chats", "readwrite");
          const st = tx.objectStore("chats");
          list.forEach((c) => { const q = st.get(c.id); q.onsuccess = () => { if (!q.result) st.put(c); }; });
          tx.oncomplete = () => {
            store.set("migrated-v2", true);
            if (list.length && SESSION && !$("#screen-home").hidden) startHome();
          };
        };
        g.onerror = () => old.close();
      };
      r.onerror = r.onblocked = () => {};
    } catch (_) {}
  },
  tx(mode) { return this.db.transaction("chats", mode).objectStore("chats"); },
  put(chat) {
    return new Promise((res, rej) => { const r = this.tx("readwrite").put(chat); r.onsuccess = res; r.onerror = () => rej(r.error); });
  },
  del(id) {
    return new Promise((res) => { const r = this.tx("readwrite").delete(id); r.onsuccess = res; r.onerror = res; });
  },
  byUser(user) {
    return new Promise((res) => {
      const r = this.tx("readonly").index("user").getAll(user);
      r.onsuccess = () => res(r.result.sort((a, b) => b.updated - a.updated));
      r.onerror = () => res([]);
    });
  },
};

// Отдельное хранилище для готового звука озвучки
const ADB = {
  db: null,
  open() {
    return new Promise((res) => {
      try {
        const r = indexedDB.open("pomoshnik-audio", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("tts", { keyPath: "k" }).createIndex("t", "t");
        r.onsuccess = () => { this.db = r.result; res(); };
        r.onerror = r.onblocked = () => res();
      } catch (_) { res(); }
    });
  },
  get(k) {
    return new Promise((res) => {
      if (!this.db) return res(null);
      try { const r = this.db.transaction("tts").objectStore("tts").get(k); r.onsuccess = () => res(r.result ? r.result.blob : null); r.onerror = () => res(null); }
      catch (_) { res(null); }
    });
  },
  put(k, blob) {
    if (!this.db) return;
    try {
      const st = this.db.transaction("tts", "readwrite").objectStore("tts");
      st.put({ k, blob, t: Date.now() });
      // храним не больше 80 последних кусков, старые удаляем
      const c = st.count();
      c.onsuccess = () => {
        let extra = c.result - 80;
        if (extra <= 0) return;
        st.index("t").openCursor().onsuccess = (e) => { const cur = e.target.result; if (cur && extra-- > 0) { cur.delete(); cur.continue(); } };
      };
    } catch (_) {}
  },
};

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} },
};

/* ===== Запуск ===== */
async function init() {
  try {
    const r = await fetch("config.json?t=" + Date.now(), { cache: "no-store" });
    CFG = await r.json();
  } catch (_) {
    document.body.innerHTML = "<p style='padding:24px'>Не удалось загрузить настройки. Проверьте интернет и обновите страницу.</p>";
    return;
  }
  document.title = appName();
  $("#app-name").textContent = appName();
  // не ждём хранилище дольше 3 секунд — без истории приложение тоже работает
  try { await Promise.race([DB.open(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 3000))]); } catch (_) {}
  ADB.open();
  // переезд со старого адреса: забираем вход, настройки и разговоры
  const mig = location.hash.match(/^#m=([a-f0-9]{32})$/);
  if (mig) await importMigration(mig[1]);

  SESSION = store.get("session");
  const valid = SESSION && (CFG.users[SESSION.user] || isAcct(SESSION.user));
  if (valid && CFG.users[SESSION.user] && userLang(SESSION.user) !== LANG) { setLang(userLang(SESSION.user)); return; }
  if (valid) { startHome(); openVoice(); }
  // первый заход: сразу в приложение, без имени и пароля
  else if (!store.get("wantLogin")) { try { await newGuest(); startHome(); openVoice(); } catch (e) { startLogin(); $("#login-error").textContent = e.message; } }
  else startLogin();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
}

async function importMigration(code) {
  history.replaceState(null, "", location.pathname);
  try {
    const r = await fetch(CFG.proxy + "/migrate?code=" + code, { cache: "no-store" });
    if (!r.ok) return;
    const d = await r.json();
    Object.entries(d.ls || {}).forEach(([k, v]) => { if (localStorage.getItem(k) == null) try { localStorage.setItem(k, v); } catch (_) {} });
    if (DB.db && Array.isArray(d.chats) && d.chats.length) {
      await new Promise((res) => {
        const tx = DB.db.transaction("chats", "readwrite"), st = tx.objectStore("chats");
        d.chats.forEach((c) => { const q = st.get(c.id); q.onsuccess = () => { if (!q.result || (q.result.updated || 0) < (c.updated || 0)) st.put(c); }; });
        tx.oncomplete = tx.onerror = tx.onabort = res;
      });
    }
    store.set("migrated-v2", true);
    setTimeout(() => { toast("Добро пожаловать на новый адрес — pomoshnik.ai. Разговоры перенесены."); track("Переезд", { chats: (d.chats || []).length }); }, 800);
  } catch (_) {}
}

/* ===== Гость: пользуется сразу, регистрация потом ===== */
const isAcct = (id) => /^[gu]_/.test(id || "");
// откуда человек и с какого устройства — для статистики авторов
function devInfo() {
  const ua = navigator.userAgent;
  return { tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "", plang: navigator.language || "", os: /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : "" };
}
let PLAN = null;
const LL = (ru, en) => (LANG === "en" ? en : ru);
// режим инкогнито: в Chrome сайту дают мало места, в Safari и Firefox закрыто хранилище файлов
async function isPrivate() {
  try {
    if (navigator.storage && navigator.storage.getDirectory) { try { await navigator.storage.getDirectory(); } catch (e) { if (/security|transient|unknown/i.test(String(e && (e.message || e.name)))) return true; } }
    if (navigator.storage && navigator.storage.estimate && /Chrome|CriOS|Edg/.test(navigator.userAgent)) {
      const { quota } = await navigator.storage.estimate(), heap = (performance.memory && performance.memory.jsHeapSizeLimit) || 1073741824;
      if (quota && quota < heap * 2) return true;
    }
  } catch (_) {}
  return false;
}
async function newGuest() {
  const ref = (location.search.match(/[?&]ref=([\w-]{1,20})/) || [])[1] || "";
  const r = await fetch(CFG.proxy + "/guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: LANG, ref, priv: await isPrivate(), ...devInfo() }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || LL("Нет связи. Проверьте интернет и обновите страницу.", "No connection. Check the internet and reload."));
  SESSION = { user: d.user, password: d.password };
  store.set("session", SESSION); store.del("wantLogin");
  track("Гость");
}
async function loadPlan() {
  try { PLAN = await apiPost("/me", {}); } catch (e) { if (/не найден|not found/i.test(e.message)) { store.del("session"); location.reload(); } }
  return PLAN;
}

/* ===== Тарифы ===== */
// своё название приложения (тариф «Семья+») — только внутри приложения, в роликах всегда «Помощник AI»
function appTitle() { return (PLAN && PLAN.rename && SESSION && store.get("appTitle:" + SESSION.user)) || ""; }
const PLANS_P = () => [
  { id: "trial", hot: [1, 2], unit: LL("0 ₽ за творческий ролик", "0 ₽ per creative video"), name: LL("Пробный", "Trial"), price: "0 ₽", per: LL("7 дней или 3 творческих ролика", "7 days or 3 creative videos"), tag: LL("Для начала", "To start"),
    items: LL(["Всё, что есть в «Семье+»", "3 творческих ролика с анимацией, музыкой и звуками", "Лучшая модель Claude и живой голос", "Отправка ссылкой, просмотры, сердечки, ответы", "Все помощники и живой режим с камерой"],
      ["Everything in Family+", "3 creative videos with animation, music and sound", "The best Claude model and a natural voice", "Send by link, see views, hearts and replies", "All helpers and live camera mode"]) },
  { id: "free", hot: [3], unit: LL("0 ₽ за творческий ролик", "0 ₽ per creative video"), name: LL("Бесплатный", "Free"), price: "0 ₽", per: LL("навсегда", "forever"), tag: LL("Навсегда", "Forever"),
    items: LL(["Claude Haiku, 10 вопросов в день", "Простые ролики до 40 секунд с живым голосом", "Отправка ссылкой, просмотры и ответы", "1 творческий ролик в месяц в подарок", "Основные помощники", "Чтение ответов вслух голосом телефона"],
      ["Claude Haiku, 10 questions a day", "Simple videos up to 40 seconds with a natural voice", "Send by link, views and replies", "1 creative video a month as a gift", "Main helpers", "Answers read aloud by the phone's voice"]) },
  { id: "family", hot: [1, 3], unit: LL("≈ 20 ₽ за творческий ролик", "≈ 20 ₽ per creative video"), name: LL("Семья", "Family"), price: "590 ₽", per: LL("в месяц", "a month"), tag: LL("Самый выбираемый", "Most popular"), top: true, buy: true,
    items: LL(["До 4 человек, у каждого свои разговоры", "Claude Sonnet, вопросы без дневного лимита", "Живой голос для чтения и роликов", "30 творческих роликов в месяц на семью", "Ролики до 3 минут", "Музыка на выбор и звуки", "Все помощники, видеооткрытки ко дням рождения", "«Ролики семьи»: кто посмотрел и что ответил"],
      ["Up to 4 people, each with their own chats", "Claude Sonnet, no daily question limit", "Natural voice for reading and videos", "30 creative videos a month for the family", "Videos up to 3 minutes", "Choose music, plus sound effects", "All helpers, birthday video cards", "Family videos: who watched and what they replied"]) },
  { id: "familyplus", hot: [2, 3], unit: LL("≈ 12 ₽ за творческий ролик", "≈ 12 ₽ per creative video"), name: LL("Семья+", "Family+"), price: "1 190 ₽", per: LL("в месяц", "a month"), tag: LL("Максимум", "Maximum"), buy: true,
    items: LL(["Всё из «Семьи»", "До 6 человек", "Claude Opus и режим «Подумать» для сложных вопросов", "100 творческих роликов в месяц", "Своё название внутри приложения: «Мамин помощник»", "Живой режим с камерой без ограничений"],
      ["Everything in Family", "Up to 6 people", "Claude Opus and Think mode for hard questions", "100 creative videos a month", "Your own name inside the app", "Unlimited live camera mode"]) },
];
const PLANS_B = () => [
  { id: "expert", hot: [1, 2], unit: LL("230 ₽ за творческий ролик", "230 ₽ per creative video"), name: LL("Эксперт", "Expert"), price: "6 900 ₽", per: LL("в месяц", "a month"), tag: LL("Мастерам и экспертам", "For freelancers"),
    items: LL(["30 творческих роликов в месяц", "Сайт-лендинг из ролика, кнопки связи и заявки", "Свой логотип в кадре вместо «Помощник AI»", "Голос и музыка из библиотеки", "Формат 9:16, ролики до 60 секунд", "Отправка ссылкой, просмотры и ответы клиентов"],
      ["30 creative videos a month", "A landing site made from your video, contact buttons and requests", "Your logo on screen instead of ours", "Voice and music from the library", "9:16, videos up to 60 seconds", "Send by link, see client views and replies"]) },
  { id: "start", hot: [1, 3, 4], unit: LL("≈ 980 ₽ за творческий ролик", "≈ 980 ₽ per creative video"), name: LL("Старт", "Start"), price: "59 000 ₽", per: LL("в месяц", "a month"), tag: LL("Один бренд", "One brand"),
    items: LL(["60 творческих роликов в месяц", "Страницы-лендинги из роликов", "До 3 сотрудников", "Свой логотип, цвета и шрифты", "1 персональный аватар бренда", "Формат 9:16, ролики до 60 секунд", "Музыка и звуки"],
      ["60 creative videos a month", "Landing pages made from your videos", "Up to 3 team members", "Your logo, colours and fonts", "1 personal brand avatar", "9:16, videos up to 60 seconds", "Music and sound effects"]) },
  { id: "business", hot: [1, 3, 5], unit: LL("725 ₽ за творческий ролик", "725 ₽ per creative video"), name: LL("Бизнес", "Business"), price: "290 000 ₽", per: LL("в месяц", "a month"), tag: LL("Самый выбираемый", "Most popular"), top: true,
    items: LL(["400 творческих роликов в месяц", "Страницы-лендинги из роликов", "До 10 сотрудников", "Брендбук: стиль держится сам", "3 персональных аватара", "Свой голос: клон голоса основателя или диктора", "Форматы 9:16, 16:9 и 1:1, ролики до 3 минут", "Субтитры и несколько языков", "Личный менеджер"],
      ["400 creative videos a month", "Landing pages made from your videos", "Up to 10 team members", "Brand book: your style is kept automatically", "3 personal avatars", "Your own cloned voice", "9:16, 16:9 and 1:1, videos up to 3 minutes", "Subtitles and several languages", "A personal manager"]) },
  { id: "studio", hot: [1, 5, 6], unit: LL("595 ₽ за творческий ролик", "595 ₽ per creative video"), name: LL("Студия", "Studio"), price: "1 190 000 ₽", per: LL("в месяц", "a month"), tag: LL("Агентствам и сетям", "Agencies and chains"),
    items: LL(["До 2 000 творческих роликов в месяц", "Страницы-лендинги из роликов", "Сотрудники без ограничений", "Несколько брендов в одном кабинете", "Аватары и голоса без ограничений", "Своё приложение на своём домене для клиентов", "Доступ по API", "Приоритетная очередь и выделенная поддержка"],
      ["Up to 2,000 creative videos a month", "Landing pages made from your videos", "Unlimited team members", "Several brands in one account", "Unlimited avatars and voices", "Your own app on your own domain", "API access", "Priority queue and dedicated support"]) },
];
let PLANTAB = "personal", LEAD = null;
function planLine() {
  if (!PLAN) return "";
  if (PLAN.plan === "owner") return LL("Семейный доступ без ограничений", "Family access, no limits");
  const u = PLAN.usage || {}, days = Math.max(1, Math.round((PLAN.trialEnds - Date.now()) / 86400000));
  if (PLAN.plan === "trial" && u.needReg) return LL(`Пробный период: осталось ${days} дн. Сохраните аккаунт, и откроются ${u.creativeLimit} творческих ролика`, `Trial: ${days} days left. Save your account to unlock ${u.creativeLimit} creative videos`);
  if (PLAN.plan === "trial") return LL(`Пробный период: осталось ${days} дн., творческих роликов ${u.creativeLeft} из ${u.creativeLimit}`, `Trial: ${days} days left, ${u.creativeLeft} of ${u.creativeLimit} creative videos`);
  if (PLAN.plan === "free") return LL(`Бесплатный: сегодня ${u.chatToday} из ${u.chatDay} вопросов, творческих роликов в этом месяце ${u.creativeLeft} из ${u.creativeLimit}`, `Free: ${u.chatToday} of ${u.chatDay} questions today, ${u.creativeLeft} of ${u.creativeLimit} creative videos this month`);
  return LL(`Тариф «${PLAN.title}»: творческих роликов осталось ${u.creativeLeft} из ${u.creativeLimit}`, `${PLAN.title} plan: ${u.creativeLeft} of ${u.creativeLimit} creative videos left`);
}
function renderPlanBanner() {
  const box = $("#plan-banner"); if (!box) return;
  box.innerHTML = ""; box.hidden = true;
  if (!PLAN || PLAN.plan === "owner" || curScreen() !== "screen-home") return;
  const lines = [planLine()];
  if (!PLAN.registered) lines.push(LL("Сохраните аккаунт, чтобы не потерять разговоры и ролики", "Save your account so you don't lose your chats and videos"));
  const b = el("button", "plan-banner-row"); b.type = "button";
  b.innerHTML = lines.map((l, i) => `<span${i ? ' class="sub"' : ""}>${i ? "🔐 " : PLAN.plan === "trial" ? "🎁 " : "💎 "}${esc(l)}</span>`).join("");
  b.onclick = () => (!PLAN.registered && PLAN.plan !== "free" ? openSettings() : openPlans());
  box.append(b); box.hidden = false;
}
function openPlans(tab) {
  if (tab) PLANTAB = tab;
  LEAD = null;
  openVSheet("plans-sheet");
  renderPlans();
  if (!PLAN) loadPlan().then(renderPlans);
}
function renderPlans() {
  document.querySelectorAll("#plans-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === PLANTAB));
  $("#plans-now").textContent = planLine();
  const box = $("#plans-list"); box.innerHTML = "";
  (PLANTAB === "personal" ? PLANS_P() : PLANS_B()).forEach((p) => {
    const c = el("article", "plan-card" + (p.top ? " top" : "") + (PLANTAB === "business" ? " biz" : ""));
    const mine = PLAN && PLAN.plan === p.id;
    c.innerHTML = `<span class="pc-tag">${esc(mine ? LL("Ваш тариф", "Your plan") : p.tag)}</span><h3>${esc(p.name)}</h3><div class="pc-price">${esc(p.price)} <small>${esc(p.per)}</small></div>${p.unit ? `<div class="pc-unit">${esc(p.unit)}</div>` : ""}<ul>${p.items.map((x, i) => `<li${(p.hot || []).includes(i) ? ' class="hot"' : ""}>${esc(x)}</li>`).join("")}</ul>`;
    if ((p.buy || PLANTAB === "business") && !mine) {
      const b = el("button", "btn btn-primary btn-wide pc-buy"); b.type = "button";
      b.textContent = PLANTAB === "business" ? LL("Оставить заявку", "Request") : LL("Оформить", "Get it");
      b.onclick = () => { LEAD = p; renderLead(); };
      c.append(b);
    }
    box.append(c);
  });
  // как страницы списываются из лимита роликов
  if (PLANTAB === "business") { const n = el("p", "plans-note"); n.textContent = LL("Сайт-лендинг из ролика списывает 5 роликов из лимита тарифа, правка готового сайта: 1 ролик.", "A landing site counts as 5 videos from your plan's limit, editing a site counts as 1 video."); box.append(n); }
  renderLead();
}
function renderLead() {
  const f = $("#plans-lead");
  if (!LEAD) { f.hidden = true; return; }
  f.hidden = false;
  const biz = PLANTAB === "business";
  $("#lead-title").textContent = LL(`Заявка: тариф «${LEAD.name}»`, `Request: ${LEAD.name} plan`);
  $("#lead-hint").textContent = biz ? LL("Расскажем, как это работает, и сделаем 3 демо-ролика в стиле вашего бренда.", "We'll show how it works and make 3 demo videos in your brand style.")
    : LL("Оплата картой появится совсем скоро. Оставьте телефон, Telegram или почту, и мы подключим тариф.", "Card payment is coming very soon. Leave your phone, Telegram or email and we'll switch your plan on.");
  $("#lead-company").hidden = !biz;
  $("#lead-status").textContent = "";
  setTimeout(() => f.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
}
$("#lead-send").onclick = async () => {
  const st = $("#lead-status");
  st.textContent = LL("Отправляю…", "Sending…");
  try {
    await apiPost("/lead", { plan: LEAD.id, contact: $("#lead-contact").value, company: $("#lead-company").value, note: $("#lead-note").value });
    st.textContent = LL("Спасибо! Мы свяжемся с вами в ближайшее время.", "Thank you! We'll be in touch soon.");
    $("#lead-contact").value = ""; $("#lead-note").value = ""; track("Заявка", { plan: LEAD.id });
  } catch (e) { st.textContent = e.message; }
};
document.querySelectorAll("#plans-tabs button").forEach((b) => (b.onclick = () => { PLANTAB = b.dataset.tab; LEAD = null; renderPlans(); }));
$("#plans-close").onclick = () => navBack();
$("#plans-sheet").onclick = (e) => { if (e.target.id === "plans-sheet") navBack(); };

// аккаунт в настройках: тариф, сохранение аккаунта, своё название, заявки для администратора
function renderAcct() {
  const box = $("#acct-box"); if (!box || !SESSION) return;
  box.innerHTML = "";
  const row = el("button", "acct-plan"); row.type = "button";
  row.innerHTML = `<span>💎 ${esc(planLine() || LL("Тарифы", "Plans"))}</span><b>${LL("Тарифы", "Plans")} ›</b>`;
  row.onclick = () => openPlans();
  box.append(row);
  if (PLAN && PLAN.plan !== "owner") {
    if (!PLAN.registered) {
      const f = el("div", "acct-form");
      f.innerHTML = `<p class="hint">${LL("Сейчас вы пользуетесь без регистрации. Придумайте имя для входа и пароль, чтобы не потерять разговоры и войти с другого телефона.", "You're using the app without an account. Choose a login and password to keep your chats and sign in from another phone.")}</p>
        <input id="reg-login" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="${LL("Имя для входа, например lena75", "Login, e.g. lena75")}">
        <input id="reg-pass" type="text" autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="${LL("Пароль, не короче 6 символов", "Password, at least 6 characters")}">
        <button type="button" id="reg-save" class="btn btn-primary btn-wide">${LL("Сохранить аккаунт", "Save my account")}</button><p id="reg-status" class="hint"></p>`;
      box.append(f);
      $("#reg-save").onclick = async () => {
        const st = $("#reg-status"), login = $("#reg-login").value.trim(), pw = $("#reg-pass").value.trim();
        st.textContent = LL("Сохраняю…", "Saving…");
        try {
          await apiPost("/register", { login, newPassword: pw, name: profile().name || "" });
          SESSION.password = pw; store.set("session", SESSION); track("Регистрация");
          await loadPlan(); renderAcct(); toast(LL(`Аккаунт сохранён. Вход: ${login}`, `Account saved. Login: ${login}`));
        } catch (e) { st.textContent = e.message; }
      };
    } else {
      const p = el("p", "hint"); p.textContent = LL(`Вы вошли как: ${PLAN.login}`, `Signed in as: ${PLAN.login}`); box.append(p);
    }
    if (PLAN.rename) {
      const r = el("div", "acct-form");
      r.innerHTML = `<label class="hint" for="app-title-in">${LL("Название приложения на главном экране", "App name on the home screen")}</label><input id="app-title-in" maxlength="30" placeholder="${LL("Например, Мамин помощник", "For example, Mum's helper")}">`;
      box.append(r);
      const inp = $("#app-title-in"); inp.value = store.get("appTitle:" + SESSION.user) || "";
      inp.onchange = () => store.set("appTitle:" + SESSION.user, inp.value.trim());
    }
  }
  if (PLAN && PLAN.plan === "owner" && PLAN.admin) {
    const b = el("button", "btn btn-ghost btn-wide"); b.type = "button"; b.textContent = "📋 Заявки, гости и хранилище";
    const out = el("pre", "creative-log");
    b.onclick = async () => {
      out.textContent = "Загружаю…";
      try {
        const d = await apiPost("/admin", {});
        const st = d.stor || {}, MB = (b) => Math.round(b / 1048576), pc = (x, lim) => Math.round((x / lim) * 100);
        const used = (st.vbytes || 0) + (st.mbytes || 0), wu = (st.wMonth || 0) / 1024, ru = (st.rMonth || 0) / 4096;
        const warn = Math.max(pc(used, 1073741824), pc(wu, 500000), pc(ru, 1000000)) >= 75 ? "\n⚠️ Подходим к лимиту бесплатного хранилища: пора переносить ролики в Cloudflare R2." : "";
        const storText = `Хранилище (бесплатный Deno, примерно):\n` +
          `• место: ${MB(used)} МБ из 1024 (${pc(used, 1073741824)}%): роликов ${st.vids || 0} на ${MB(st.vbytes || 0)} МБ, музыка ${MB(st.mbytes || 0)} МБ\n` +
          `• загружено роликов в этом месяце: ${st.upMonth || 0}\n` +
          `• запись за месяц: ${Math.round(wu / 1000)} тыс. из 500 тыс. единиц (${pc(wu, 500000)}%)\n` +
          `• чтение за месяц: ${Math.round(ru / 1000)} тыс. из 1 млн единиц (${pc(ru, 1000000)}%)${warn}\n\n`;
        out.textContent = storText + `Гостей: ${d.guests}, сохранённых аккаунтов: ${d.users}, вопросов гостей сегодня: ${d.today}\n\n` +
          (d.leads.length ? d.leads.map((l) => `${new Date(l.at).toLocaleString(LOCALE())} · ${l.plan} · ${l.contact}${l.company ? " · " + l.company : ""}${l.note ? "\n  " + l.note : ""} · ${l.user}`).join("\n") : "Заявок пока нет");
      } catch (e) { out.textContent = e.message; }
    };
    box.append(b, out);
    // цена творческих роликов: журналы последних 30 роликов на этом устройстве (прослойка токены не отдаёт — оценка)
    const cb = el("button", "btn btn-ghost btn-wide"); cb.type = "button"; cb.textContent = "💰 Цена роликов (это устройство)";
    const co = el("pre", "creative-log"); co.hidden = true;
    cb.onclick = async () => { co.hidden = !co.hidden; if (co.hidden) return; await loadStylesCached(); co.textContent = videoCostReport(store.get("creativeLogs:" + SESSION.user) || []); };
    box.append(cb, co);
  }
}
// таблица: последние ролики с ценой и средние по стилям
function videoCostReport(logs) {
  const rows = (logs || []).filter((l) => l && l.id).slice(-30).reverse();
  if (!rows.length) return "На этом устройстве творческих роликов ещё не было.";
  const sn = (id) => (id ? styleDisplayName(id) : "Стандартный");
  const cost = (l) => { try { return vtCost(l.calls || []); } catch (_) { return { usd: 0, rub: 0, in: 0, out: 0, est: true }; } };
  const lines = rows.map((l) => {
    const c = cost(l), d = new Date(l.at);
    const st = sn(l.style) + (l.mode === "auto" ? " (авто)" : "");
    const mods = [...new Set((l.calls || []).map((x) => String(x.model || "").replace(/^claude-|-5-5$/g, "")))].join("+");
    return `${d.toLocaleDateString(LOCALE(), { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString(LOCALE(), { hour: "2-digit", minute: "2-digit" })} · ${st} · ${l.sec || "?"} с ролик · сборка ${l.buildSec != null ? l.buildSec + " с" : "?"} · ${(l.calls || []).length} выз. ${mods} · ${c.in}/${c.out} ток. · $${c.usd.toFixed(3)} = ${c.rub.toFixed(1)} ₽${c.est ? "*" : ""}`;
  });
  const by = {};
  rows.forEach((l) => { const k = sn(l.style); const c = cost(l); const b = by[k] || (by[k] = { n: 0, usd: 0, sec: 0, build: 0, nb: 0 }); b.n++; b.usd += c.usd; b.sec += l.sec || 0; if (l.buildSec != null) { b.build += l.buildSec; b.nb++; } });
  const tot = rows.reduce((a, l) => a + cost(l).usd, 0), R = VIDEO_COST.usdRub;
  const avg = Object.entries(by).sort((a, b) => b[1].n - a[1].n).map(([k, b]) => `${k}: ${b.n} шт. · в среднем $${(b.usd / b.n).toFixed(3)} = ${(b.usd / b.n * R).toFixed(1)} ₽ · ролик ${Math.round(b.sec / b.n)} с · сборка ${b.nb ? Math.round(b.build / b.nb) + " с" : "?"}`);
  return `Последних роликов: ${rows.length}, всего $${tot.toFixed(2)} = ${(tot * R).toFixed(0)} ₽, в среднем ${(tot / rows.length * R).toFixed(1)} ₽ за ролик\n` +
    `Цены за млн токенов (вход/выход): ${Object.entries(VIDEO_COST.models).map(([m, p]) => m.replace(/^claude-|-5-5$/g, "") + " $" + p[0] + "/$" + p[1]).join(", ")}; курс ${R} ₽\n\n` +
    lines.join("\n") + "\n\nСредние по стилям:\n" + avg.join("\n") +
    "\n\n* оценка по длине текста: прослойка пока не передаёт точный расход токенов (без кэша и без скрытых размышлений модели).";
}

/* ===== Вход (только пароль — прослойка сама находит человека) ===== */
function startLogin() {
  document.documentElement.classList.remove("big");
  show("screen-login");
  $("#login-error").textContent = "";
  $("#login-pass").value = "";
  $("#login-pass").type = "password";
  $("#pass-toggle").textContent = "Показать";
  if (!matchMedia("(pointer: coarse)").matches) $("#login-pass").focus();
}
// В поле пароля многие Android-клавиатуры дают только английскую раскладку.
// «Показать» делает поле обычным — тогда доступна и русская.
$("#pass-toggle").onclick = () => {
  const f = $("#login-pass");
  const showIt = f.type === "password";
  f.type = showIt ? "text" : "password";
  $("#pass-toggle").textContent = showIt ? "Скрыть" : "Показать";
  f.blur(); setTimeout(() => f.focus(), 50);
};
$("#login-form").onsubmit = async (e) => {
  e.preventDefault();
  const password = $("#login-pass").value.trim(), login = ($("#login-name").value || "").trim();
  if (!password) return;
  $("#login-error").textContent = "Проверяю…";
  try {
    const r = await fetch(CFG.proxy + "/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(login ? { login, password } : { password }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { $("#login-error").textContent = d.error || "Не получилось войти"; return; }
    if (!CFG.users[d.user] && !isAcct(d.user)) { $("#login-error").textContent = "Пользователь не найден в настройках приложения"; return; }
    store.del("wantLogin");
    SESSION = { user: d.user, password, models: d.models, webSearch: d.webSearch };
    store.set("session", SESSION);
    track("Вход");
    if (userLang(d.user) !== LANG) { setLang(userLang(d.user)); return; }
    startHome();
  } catch (_) {
    $("#login-error").textContent = "Нет связи с помощником. Проверьте интернет.";
  }
};

/* ===== Главная ===== */
function me() { return CFG.users[SESSION.user] || { name: "", presets: ["ask"], guest: true }; }

async function startHome() {
  stopSnippet();
  stopSpeaking();
  const u = me();
  document.documentElement.classList.toggle("big", !!u.bigText);
  show("screen-home");
  const nm = profile().name;
  $("#hello").textContent = appTitle() || (personalOn() && nm ? `Здравствуйте, ${nm}!` : "Здравствуйте!");

  renderBdayBanner();
  loadPlan().then(renderPlanBanner);
  const grid = $("#preset-grid");
  grid.innerHTML = "";
  (u.presets || Object.keys(CFG.presets)).forEach((pid) => {
    const p = CFG.presets[pid];
    if (!p) return;
    const b = el("button", "preset");
    b.innerHTML = `<span class="pi">${esc(p.icon || "💬")}</span><span><span class="pt">${esc(p.title)}</span>${p.subtitle ? `<span class="ps">${esc(p.subtitle)}</span>` : ""}</span>`;
    b.onclick = () => openChat(newChat(pid));
    grid.append(b);
  });
  // плитка «Помощники» — сразу открывает список готовых помощников
  if (helpersOn()) {
    const b = el("button", "preset preset-helpers");
    b.innerHTML = `<span class="pi">⭐</span><span><span class="pt">Помощники</span><span class="ps">Готовые помощники на разные случаи</span></span>`;
    b.onclick = openHelpers;
    grid.append(b);
  }
  {
    const b = el("button", "preset preset-videos");
    b.innerHTML = `<span class="pi">🎬</span><span><span class="pt">Ролики</span><span class="ps">Ваши и семейные: кто посмотрел и что ответил</span></span>`;
    b.onclick = () => openVideos();
    grid.append(b);
  }
  refreshVidBanner();

  const list = $("#history");
  list.innerHTML = "";
  const chats = DB.db ? await DB.byUser(SESSION.user) : [];
  $("#history-title").hidden = !chats.length;
  chats.sort((x, y) => (y.pinned ? 1 : 0) - (x.pinned ? 1 : 0) || y.updated - x.updated);
  chats.slice(0, 40).forEach((c) => {
    const p = CFG.presets[c.preset] || {};
    const li = document.createElement("li");
    if (c.pinned) li.className = "pinned";
    const open = el("button", "hopen");
    open.innerHTML = `<span style="min-width:0"><span class="htitle">${esc(c.title || p.title || "Разговор")}</span><span class="hdate">${c.pinned ? "📌 закреплён · " : ""}${fmtDate(c.updated)}</span></span>`;
    open.onclick = () => openChat(c);
    // эмодзи — кнопка: проигрывает первую фразу последнего ответа (она уже записана заранее)
    const emo = el("button", "hemoji");
    emo.textContent = c.emoji || p.icon || "💬";
    emo.setAttribute("aria-label", "Послушать начало последнего ответа");
    emo.onclick = () => playSnippet(c, emo);
    const pin = el("button", "icon-btn hdel" + (c.pinned ? " on" : ""));
    pin.textContent = "📌";
    pin.setAttribute("aria-label", c.pinned ? "Открепить разговор" : "Закрепить разговор");
    pin.title = c.pinned ? "Открепить" : "Закрепить наверху";
    pin.onclick = async () => { c.pinned = !c.pinned; if (DB.db) { try { await DB.put(c); } catch (_) {} } startHome(); };
    const ren = el("button", "icon-btn hdel");
    ren.textContent = "✏️";
    ren.setAttribute("aria-label", "Переименовать разговор");
    ren.onclick = async () => { if (await renameChat(c)) startHome(); };
    const del = el("button", "icon-btn hdel");
    del.textContent = "✕";
    del.setAttribute("aria-label", "Удалить разговор");
    del.onclick = async () => {
      if (!confirm("Удалить этот разговор?")) return;
      await DB.del(c.id);
      startHome();
    };
    li.append(emo, open, pin, ren, del);
    list.append(li);
  });
  // один раз показываем, что эмодзи можно нажать: пульсирует, как во время воспроизведения
  const hintKey = "emojiHint:" + SESSION.user;
  if (!store.get(hintKey)) {
    const shown = chats.slice(0, 40);
    const i = shown.findIndex((c) => (c.messages || []).some((m) => m.role === "assistant"));
    const emo = i >= 0 ? list.querySelectorAll(".hemoji")[i] : null;
    if (emo) {
      store.set(hintKey, true);
      setTimeout(() => { emo.classList.add("hint"); emo.addEventListener("animationend", () => emo.classList.remove("hint"), { once: true }); }, 500);
    }
  }
}
$("#btn-logout").onclick = () => {
  const guest = PLAN && PLAN.plan !== "owner" && !PLAN.registered;
  if (!confirm(guest ? LL("Выйти? Аккаунт не сохранён: без имени и пароля в него больше не войти.", "Log out? Your account isn't saved: you won't be able to log back in.") : "Выйти? Потом нужно будет снова ввести пароль.")) return;
  store.del("session"); store.set("wantLogin", true);
  SESSION = null; PLAN = null;
  startLogin();
};
$("#login-guest").onclick = async () => {
  $("#login-error").textContent = LL("Открываю…", "Opening…");
  try { await newGuest(); startHome(); } catch (e) { $("#login-error").textContent = e.message; }
};

/* ===== Разговор ===== */
function newChat(presetId) {
  return { id: "c" + Date.now() + Math.random().toString(36).slice(2, 6), user: SESSION.user, preset: presetId, title: "", updated: Date.now(), messages: [] };
}

function openChat(chat) {
  BACK_TO_HELPERS = false;
  stopSnippet();
  track(chat.messages && chat.messages.length ? "Открыт разговор" : "Новый разговор", { preset: chat.preset });
  CHAT = chat;
  PENDING = [];
  renderAttachments();
  const p = CFG.presets[chat.preset] || {};
  $("#chat-title").textContent = chatTitle(chat);
  $("#btn-attach").hidden = p.allowFiles === false;

  $("#think").checked = false; // «Подумать» по умолчанию выключено
  const ar = store.get(autoReadKey());
  $("#autoread").checked = ar === null ? !!me().readAloud : !!ar;

  show("screen-chat");
  const box = $("#messages");
  box.innerHTML = "";
  const hpc = chat.helper && CFG.helpers ? CFG.helpers[chat.helper] : null;
  if (hpc && hHint(hpc)) addNotice(hHint(hpc)); else if (p.greeting) addNotice(p.greeting);
  chat.messages.forEach((m) => renderMessage(m));
  if (chat.messages.length) { const last = chat.messages[chat.messages.length - 1]; if (last.role === "assistant" && last.options) showFollowups(last.options); }
  renderHelperChip();
  if (p.allowFiles !== false) {
    const ec = el("div", "empty-chat" + (chat.messages.length ? " compact" : "")); ec.id = "empty-chat";
    const mk = (ico, label, fn, cls) => { const b = el("button", "ec-btn" + (cls ? " " + cls : "")); b.type = "button"; b.innerHTML = `<span class="ec-ico">${ico}</span><span class="ec-full">${label}</span><span class="ec-short">${label.split(" ")[0]}</span>`; b.onclick = fn; return b; };
    ec.append(
      mk("🎥", "Живой режим", startLive, "ec-live"),
      mk("🖼️", "Фото", () => pickFiles("image/*")),
      mk("📄", "Документ", () => pickFiles("application/pdf,.pdf,.txt,.md,.csv")),
      mk("🎬", "Видео", () => pickFiles("video/*")),
    );
    if (chat.messages.length || chat.helper) { ec.classList.add("compact"); box.prepend(ec); } else box.append(ec);
  }
  // готовые вопросы, чтобы можно было просто нажать
  if (!chat.messages.length) showStarters(chat);
  scrollDown();
  if (!matchMedia("(pointer: coarse)").matches) $("#input").focus();
}
// если разговор открыт из списка помощников — «назад» возвращает к этому списку
let BACK_TO_HELPERS = false;
$("#btn-back").onclick = navBack;

document.querySelectorAll(".fab-back").forEach((b) => (b.onclick = navBack));

/* ===== Названия разговоров ===== */
function chatTitle(c) {
  const p = CFG.presets[c.preset] || {};
  if (c.emoji || c.renamed) return `${c.emoji || p.icon || "💬"} ${c.title || p.title || "Разговор"}`;
  return `${p.icon || "💬"} ${p.title || "Разговор"}`;
}
const EMOJI_RE = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u;
// Переименование: можно поменять и эмодзи — он берётся из начала строки
async function renameChat(c) {
  const p = CFG.presets[c.preset] || {};
  const cur = `${c.emoji || p.icon || "💬"} ${c.title || p.title || "Разговор"}`;
  const v = prompt("Название разговора (в начале можно поставить свой эмодзи):", cur);
  if (v == null || !v.trim()) return false;
  const m = v.trim().match(EMOJI_RE);
  c.emoji = m ? m[1] : (c.emoji || p.icon || "💬");
  c.title = (m ? v.trim().slice(m[0].length) : v.trim()).slice(0, 60) || c.title;
  c.renamed = true;
  c.updated = c.updated || Date.now();
  if (DB.db) { try { await DB.put(c); } catch (_) {} }
  return true;
}
$("#chat-title").onclick = async () => { if (CHAT && await renameChat(CHAT)) $("#chat-title").textContent = chatTitle(CHAT); };
// После первого ответа Claude сам придумывает эмодзи и короткое название
async function autoTitle(chat) {
  if (chat.emoji || chat.renamed) return;
  const q = textOf(chat.messages.find((m) => m.role === "user") || { content: [] });
  const a = textOf(chat.messages.find((m) => m.role === "assistant") || { content: [] });
  try {
    const r = await fetch(CFG.proxy + "/title", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: SESSION.user, password: SESSION.password, lang: LANG, text: `Вопрос: ${q}\n\nНачало ответа: ${a.slice(0, 600)}` }),
    });
    if (!r.ok) return;
    const d = await r.json();
    if (chat.renamed) return;
    chat.emoji = d.emoji || "💬";
    if (d.title) chat.title = d.title;
    if (DB.db) { try { await DB.put(chat); } catch (_) {} }
    if (CHAT === chat && !$("#screen-chat").hidden) $("#chat-title").textContent = chatTitle(chat);
  } catch (_) {}
}

/* ===== Отображение ===== */
function addNotice(text) {
  const d = el("div", "msg notice");
  d.textContent = text;
  $("#messages").append(d);
}

function renderMessage(m) {
  const d = el("div", "msg " + m.role);
  if (m.role === "user") {
    const nImg = m.content.filter((b) => b.type === "image").length;
    let iImg = 0;
    m.content.forEach((b) => {
      if (b.type === "image" && nImg > 4 && ++iImg > 3) { if (iImg === 4) d.append(chip(`+${nImg - 3} кадров`)); return; }
      if (b.type === "image") {
        const img = el("img", "thumb");
        img.src = `data:${b.source.media_type};base64,${b.source.data}`;
        img.alt = "Фото";
        d.append(img);
      } else if (b.type === "document") {
        d.append(chip("📄 " + (b.title || "Документ")));
      } else if (b.type === "text" && b._file) {
        d.append(chip((b.text.startsWith("Видео «") ? "🎬 " : b.text.startsWith("Аудио «") ? "🎙 " : "📄 ") + b._file));
      } else if (b.type === "text") {
        const t = el("div");
        t.textContent = b.text;
        d.append(t);
      }
    });
  } else {
    const t = el("div", "md");
    t.innerHTML = md(textOf(m));
    d.append(t);
    d.append(actions(textOf(m), m));
  }
  $("#messages").append(d);
  return d;
}

function chip(text) { const s = el("span", "file-chip"); s.textContent = text; return s; }

function actions(text, msg) {
  const a = el("div", "msg-actions");
  const speak = el("button", "speak-btn");
  setSpeakBtn(speak, "idle");
  speak.onclick = () => {
    // та же кнопка: пауза / продолжить, если сейчас читается именно этот ответ
    if (SPEAKER && SPEAKER.owner === speak) { SPEAKER.paused ? SPEAKER.resume() : SPEAKER.pause(); return; }
    speakText(text, speak, msg);
    track("Вслух");
  };
  const copy = el("button");
  copy.textContent = "📋 Копия";
  copy.onclick = async () => {
    try { await copyRich(text); copy.textContent = "✓ Готово"; }
    catch (_) { copy.textContent = "Не вышло"; }
    setTimeout(() => (copy.textContent = "📋 Копия"), 1800);
  };
  const vid = el("button");
  vid.className = "vid-btn";
  vid.textContent = "🎬 Видео";
  vid.title = "Сохранить ответ как видео с озвучкой (9:16)";
  vid.setAttribute("aria-label", vid.title);
  vid.onclick = () => videoButton(vid, text, msg);
  const timer = el("span", "vid-timer");
  timer.hidden = true;
  a.append(speak, copy, timer, vid);
  // у готового творческого ролика с сохранённым кодом — «Внести правки» (после перезагрузки тоже)
  if (msg && msg.vid && msg.vid.code) setTimeout(() => { try { restoreEditBtn(vid, msg); } catch (_) {} }, 0);
  return a;
}
// Две скорости: «1×» на деле читает в 1,2 раза быстрее (так приятнее на слух), «1,5×» — как написано
const RATES = [1.2, 1.5];
const RATE_LABELS = { 1.2: "1", 1.5: "1,5" };
let RATE = RATES.includes(Number(store.get("rate"))) ? Number(store.get("rate")) : 1.2;
function rateLabel() { return "⏩ " + RATE_LABELS[RATE] + "×"; }
$("#rate-btn").textContent = rateLabel();
$("#rate-btn").onclick = () => {
  RATE = RATES[(RATES.indexOf(RATE) + 1) % RATES.length];
  store.set("rate", RATE);
  $("#rate-btn").textContent = rateLabel();
  if (SPEAKER && SPEAKER.setRate) SPEAKER.setRate(RATE);
};
// «Читать вслух»: запоминается для каждого человека; по умолчанию — как в настройках
function autoReadKey() { return "autoread:" + (SESSION ? SESSION.user : ""); }
$("#autoread").onchange = () => {
  store.set(autoReadKey(), $("#autoread").checked);
  if (!$("#autoread").checked) stopSpeaking();
};
function setSpeakBtn(btn, state) {
  if (!btn) return;
  btn.textContent = state === "playing" ? "⏸ Пауза" : state === "paused" ? "▶ Дальше" : "🔊 Вслух";
}

function textOf(m) {
  return (m.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
}
function scrollDown() { const b = $("#messages"); b.scrollTop = b.scrollHeight; }

/* ===== Отправка ===== */
$("#composer").onsubmit = (e) => { e.preventDefault(); send(); };
$("#input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); send(); }
});
$("#input").addEventListener("input", autoGrow);
function autoGrow() { const t = $("#input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, innerHeight * 0.4) + "px"; }

async function send() {
  stopAutoSend();
  if (ABORT) { ABORT.abort(); return; }
  stopListening();
  const text = $("#input").value.trim();
  if (!text && !PENDING.length) return;
  track("Вопрос", { preset: CHAT.preset, think: $("#think").checked, files: PENDING.length });
  // своя озвучка: аудио во вложении и просьба о ролике (или аудио без текста) → ролик под эту запись, без ответа Claude
  const au = PENDING.find((p) => p.audio);
  const ownVid = !!(au && creativeOn() && (!text || asksVideo(text) || /(ролик|видео|video|clip|reel|klip)/i.test(text)));
  // админ и те, кому включено videoAsk: «сделай ролик …» → после ответа ролик делается сам
  if (!ownVid && text && (me().admin || me().videoAsk || (PLAN && PLAN.admin)) && asksVideo(text)) {
    CHAT.autoVideo = true; CHAT._vidAsk = true;
  }
  // аудио не для ролика: Claude не слышит звук — в сообщение идёт текст записи
  if (au && !ownVid) {
    toast(T("Расшифровываю запись…"));
    try { const d = await voiceParse(au.file); au.block.text += "\n" + T("Текст записи:") + " " + d.phrases.map((x) => x.text).join(" "); }
    catch (e) { au.block.text += `\n(${T("запись не расшифрована")}: ${(e && e.message) || e})`; }
  }

  const content = [...PENDING.map((p) => p.block)];
  if (text) content.push({ type: "text", text });
  else content.push({ type: "text", text: "Посмотри, пожалуйста, что я приложил(а)." });
  const userMsg = { role: "user", content };
  liftPanel(); clearFollowups();
  CHAT.messages.push(userMsg);
  if (!CHAT.title) CHAT.title = (text || PENDING[0]?.name || "Разговор").slice(0, 60);
  renderMessage(userMsg);
  $("#input").value = "";
  autoGrow();
  PENDING = [];
  renderAttachments();
  scrollDown();
  await save();
  if (ownVid) return ownVoiceVideo(au);
  await ask();
}
// просьба сделать ролик: «сделай ролик…», «make a video…», «buat video…»
function asksVideo(text) {
  return /^\s*(сделай|создай|сними|нужен|нужна|нужно)\s+(мне\s+|нам\s+)?(творческ\S*\s+)?(ролик|видео)/i.test(text) || /^\s*(please\s+|can you\s+|could you\s+)?(make|create|generate|produce|do)\s+(me\s+|us\s+)?(a\s+|an\s+)?(short\s+|creative\s+|animated\s+)?(video|clip|reel)\b/i.test(text) || /^\s*(tolong\s+)?(buat|buatkan|buatin|bikin|bikinin)\s+(saya\s+|aku\s+)?(sebuah\s+)?(video|klip)\b/i.test(text);
}

async function ask() {
  const p = CFG.presets[CHAT.preset] || {};
  const u = me();
  const today = new Date().toLocaleDateString(LOCALE(), { day: "numeric", month: "long", year: "numeric", weekday: "long" });
  const hp = activeHelper();
  const FOLLOW = LIVE ? "" : "В самом конце ответа добавь одну строку вида [[кнопки: вариант | вариант | вариант]] — 2-4 коротких варианта (до 6 слов каждый), которые человек может просто нажать вместо того, чтобы печатать: от его лица, на языке разговора. Если ты задаёшь вопрос — варианты это готовые ответы на него. Если вопроса нет — что логично спросить или сделать дальше. Эту строку не упоминай в тексте.";
  // просьба о ролике действует только на этот ответ
  const vidAsk = !!CHAT._vidAsk; delete CHAT._vidAsk;
  const VID_SYS = vidAsk ? "Пользователь просит ролик. Напиши текст для озвучки ролика на 30–50 секунд: живо, без списков и разметки, без вступлений про ролик; не добавляй строку [[кнопки: …]]." : "";
  const system = [CFG.baseSystem, LANG === "en" ? EN_SYSTEM : "", `Сегодня ${today}.`, personalSystem(), p.system, hp ? `Сейчас включён помощник «${hTitle(hp)}». ${hp.system}${CHAT.helper === "birthdays" ? "\n" + bdSystem() : ""}` : "", vidAsk ? "" : FOLLOW, LIVE ? LIVE_SYSTEM : "", VID_SYS].filter(Boolean).join("\n\n");

  const bubble = el("div", "msg assistant");
  const body = el("div", "md typing");
  body.textContent = "Думаю…";
  bubble.append(body);
  $("#messages").append(bubble);
  scrollDown();

  setBusy(true);
  ABORT = new AbortController();
  let full = "";
  // Чтение вслух начинается, пока Claude ещё пишет ответ
  stopSpeaking();
  const autoRead = LIVE ? true : $("#autoread").checked;
  const live = LIVE ? new LiveSpeaker() : autoRead && dialogGemini() ? new Speaker() : null;
  let pre = null;
  let nMarks = 0; // сколько меток уже показано во время потока
  try {
    const r = await fetch(CFG.proxy + "/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(LIVE
        ? { user: SESSION.user, password: SESSION.password, model: liveModel(), purpose: "live", web: false, think: false, system, messages: liveContext() }
        : { user: SESSION.user, password: SESSION.password, model: me().model, think: $("#think").checked, system, messages: contextMessages() }),
      signal: ABORT.signal,
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && (/пароль/i.test(d.error || "") || d.gone)) { store.del("session"); throw new Error("Пароль больше не подходит. Войдите заново."); }
      const er = new Error(d.error || "Не получилось получить ответ"); er.code = d.code; throw er;
    }
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let started = false;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        let ev;
        try { ev = JSON.parse(line.slice(5)); } catch (_) { continue; }
        if (ev.type === "content_block_start" && ev.content_block?.type === "server_tool_use") {
          if (!started) body.textContent = "Ищу в интернете…";
        } else if (ev.type === "content_block_start" && ev.content_block?.type === "thinking") {
          if (!started) body.textContent = "Обдумываю…";
        } else if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
          if (!started) { started = true; body.classList.remove("typing"); if (LIVE && LIVE.t0) liveTime(); }
          full += ev.delta.text;
          // метки показываем сразу, как только очередная пришла целиком
          if (LIVE && full.includes("]]")) { const pm = liveParseMarks(full); if (pm.length > nMarks) { nMarks = pm.length; liveShowMarks(pm); } }
          const shown = LIVE ? liveClean(full) : optClean(full).replace(/\[\[\s*др[+-][^\]]*\]\]/gi, "");
          body.innerHTML = md(shown);
          if (live) live.push(shown);
          if (LIVE) $("#live-answer").textContent = liveTail(plain(shown));
          // предзапись первой фразы, даже если чтение вслух выключено, — чтобы «Вслух» звучал сразу
          else if (!pre && dialogGemini()) { const c = firstChunk(plain(full), false); if (c) { pre = c; ttsFetch(c).catch(() => {}); } }
          scrollDown();
        } else if (ev.type === "error") {
          throw new Error(ev.error?.type === "overloaded_error" ? "Claude перегружен, попробуйте через минуту" : "Ошибка при ответе");
        }
      }
    }
    if (!full) throw new Error("Пришёл пустой ответ, попробуйте ещё раз");
    let rawMarks = null, opts = [];
    if (!LIVE) { opts = optParse(full); full = bdApply(optClean(full)); body.innerHTML = md(full); }
    if (LIVE) {
      rawMarks = [...full.matchAll(MARK_RE)].map((m) => m[0]).slice(0, 8);
      // координаты 0–1000, размер кадра больше не нужен
      const pm = liveParseMarks(full);
      if (!pm.length || pm.length !== nMarks) liveShowMarks(pm);
      full = liveClean(full); body.innerHTML = md(full);
    }
    const msg = { role: "assistant", content: [{ type: "text", text: full }] };
    if (rawMarks && rawMarks.length) msg.marks = rawMarks;
    if (opts.length) msg.options = opts;
    CHAT.messages.push(msg);
    const acts = actions(full, msg);
    bubble.append(acts);
    if (msg.options) showFollowups(msg.options);
    if (!LIVE) { offerVideo(acts, full, msg); hintVideo(acts.querySelector(".vid-btn")); }
    await save();
    autoTitle(CHAT);
    const btn = acts.querySelector(".speak-btn");
    if (!live && dialogGemini()) {
      if (!pre) { pre = firstChunk(plain(full), true); if (pre) ttsFetch(pre).catch(() => {}); }
      if (pre && !msg.tts) { msg.tts = [pre]; save(); }
    }
    if (live) { live.end(); rememberChunks(msg, live); if (SPEAKER === live) live.setOwner(btn); }
    else if (autoRead && (LIVE || $("#autoread").checked)) speakText(full, btn, msg);
  } catch (err) {
    if (live) live.stop();
    if (full) {
      // ответ оборвали — сохраняем то, что успело прийти
      CHAT.messages.push({ role: "assistant", content: [{ type: "text", text: full + "\n\n…(ответ остановлен)" }] });
      body.innerHTML = md(full + "\n\n…(ответ остановлен)");
      await save();
    } else {
      bubble.remove();
      CHAT.messages.pop(); // вопрос без ответа убираем из контекста, но показываем ошибку
      const e = el("div", "msg err");
      e.textContent = err.name === "AbortError" ? "Остановлено." : err.message;
      if (err.name !== "AbortError") {
        const retry = el("button");
        retry.textContent = "Повторить";
        retry.style.cssText = "margin-left:10px;border:1px solid currentColor;background:none;color:inherit;border-radius:10px;padding:6px 12px;cursor:pointer";
        const last = lastUserFromDom();
        retry.onclick = () => { e.remove(); if (last) { CHAT.messages.push(last); ask(); } };
        if (err.code) { const pb = el("button"); pb.textContent = LL("💎 Тарифы", "💎 Plans"); pb.style.cssText = retry.style.cssText; pb.onclick = () => openPlans(); e.append(pb); }
        else e.append(retry);
      }
      $("#messages").append(e);
      scrollDown();
      if (/Войдите заново/.test(err.message)) setTimeout(startLogin, 2500);
    }
  } finally {
    ABORT = null;
    setBusy(false);
  }
}

let lastUser = null;
function lastUserFromDom() { return lastUser; }

function setBusy(on) {
  $("#btn-send").textContent = on ? "■" : "➤";
  $("#btn-send").setAttribute("aria-label", on ? "Остановить" : "Отправить");
}

// В Claude отправляем последние сообщения; старые фото и документы заменяем пометкой — так дешевле
function contextMessages() {
  let msgs = CHAT.messages.slice(-30);
  while (msgs.length && msgs[0].role !== "user") msgs = msgs.slice(1);
  lastUser = CHAT.messages[CHAT.messages.length - 1];
  return msgs.map((m, i) => {
    const recent = i >= msgs.length - 4;
    return {
      role: m.role,
      content: m.content.map((b) => {
        if (!recent && b.type === "image") return { type: "text", text: "[раньше было приложено фото]" };
        if (!recent && b.type === "document") return { type: "text", text: `[раньше был приложен документ: ${b.title || ""}]` };
        if (b.type === "text") return { type: "text", text: b.text };
        const { title, ...rest } = b;
        return b.type === "document" ? { ...rest, title } : rest;
      }),
    };
  });
}

// четыре кнопки не исчезают: после первого вопроса поднимаются наверх в один ряд
function liftPanel() { const ec = $("#empty-chat"); if (ec && !ec.classList.contains("compact")) { ec.classList.add("compact"); $("#messages").prepend(ec); } }

/* ===== Дни рождения: список на устройстве, напоминание на главном экране ===== */
const BD_ADD = /\[\[\s*др\+\s*:([^\]]*)\]\]/gi, BD_DEL = /\[\[\s*др-\s*:([^\]]*)\]\]/gi;
function bdays() { return (SESSION && store.get("birthdays:" + SESSION.user)) || []; }
function bdApply(text) {
  let list = bdays(), changed = false;
  for (const m of text.matchAll(BD_DEL)) { const n = m[1].trim().toLowerCase(); const l2 = list.filter((b) => b.name.toLowerCase() !== n); if (l2.length !== list.length) { list = l2; changed = true; } }
  for (const m of text.matchAll(BD_ADD)) {
    const [name, date, year] = m[1].split("|").map((x) => (x || "").trim());
    const dm = (date || "").match(/^(\d{1,2})\.(\d{1,2})$/);
    if (!name || !dm) continue;
    list = list.filter((b) => b.name.toLowerCase() !== name.toLowerCase());
    list.push({ name, d: +dm[1], m: +dm[2], y: /^\d{4}$/.test(year) ? +year : null }); changed = true;
  }
  if (changed) store.set("birthdays:" + SESSION.user, list);
  return text.replace(BD_ADD, "").replace(BD_DEL, "").trimEnd();
}
function bdDaysLeft(b) {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  let t = new Date(now.getFullYear(), b.m - 1, b.d);
  if (t < now) t = new Date(now.getFullYear() + 1, b.m - 1, b.d);
  return Math.round((t - now) / 864e5);
}
function bdSystem() {
  const l = bdays(); if (!l.length) return "Сохранённых дней рождения пока нет.";
  return "Сохранённые дни рождения:\n" + l.map((b) => `- ${b.name}: ${String(b.d).padStart(2, "0")}.${String(b.m).padStart(2, "0")}${b.y ? "." + b.y : ""} (через ${bdDaysLeft(b)} дн.)`).join("\n");
}
function renderBdayBanner() {
  const box = $("#bday-banner");
  const soon = bdays().map((b) => ({ ...b, left: bdDaysLeft(b) })).filter((b) => b.left <= 7).sort((a, b) => a.left - b.left);
  box.hidden = !soon.length;
  if (!soon.length) return;
  box.innerHTML = "";
  soon.forEach((b) => {
    const row = el("button", "bday-row"); row.type = "button";
    const age = b.y ? ` (${new Date().getFullYear() + (b.left > 0 && new Date().getMonth() > b.m - 1 ? 1 : 0) - b.y})` : "";
    row.textContent = b.left === 0 ? `🎂 Сегодня день рождения: ${b.name}${age}` : `🎂 ${b.name}: день рождения через ${b.left} ${b.left === 1 ? "день" : b.left < 5 ? "дня" : "дней"}`;
    row.onclick = () => { if (CFG.helpers && CFG.helpers.birthdays && allowedHelpers().some(([id]) => id === "birthdays")) { pickHelper("birthdays"); setTimeout(() => quickSend(`Помоги поздравить: ${b.name}`), 50); } };
    const vb = el("button", "bday-video"); vb.type = "button";
    vb.textContent = (LANG === "en" ? "🎬 Make a video card for: " : "🎬 Сделать видеооткрытку для: ") + b.name;
    vb.onclick = () => bdayVideo(b);
    box.append(row, vb);
  });
}

/* ===== Кнопки-подсказки: чтобы не нужно было придумывать, что спросить ===== */
const OPT_RE = /\[\[\s*(?:кнопки|buttons|butang|pilihan)\s*:([^\]]*)\]\]/i;
function optParse(s) { const m = s.match(OPT_RE); return m ? m[1].split("|").map((x) => x.trim()).filter(Boolean).slice(0, 4) : []; }
function optClean(s) { return s.replace(new RegExp(OPT_RE.source, "gi"), "").replace(/\[\[[^\]]*$/, "").replace(/\[$/, "").trimEnd(); }
function clearFollowups() { document.querySelectorAll(".followups").forEach((x) => x.remove()); }
function quickSend(text) {
  clearFollowups();
  // «Сфотографирую…» — сразу открываем выбор фото, «Покажу…» — камеру
  if (/^(Сфотографирую|I'll take a photo)/i.test(text)) { pickFiles("image/*"); return; }
  if (/^(Покажу|I'll show)/i.test(text)) { startLive(); return; }
  $("#input").value = text; send();
}
function chipsRow(list, cls) {
  const row = el("div", "followups " + cls);
  list.forEach((t) => { const b = el("button", "fu-chip"); b.type = "button"; b.textContent = t; b.onclick = () => { if (cls === "start") exMark(t, "used"); quickSend(t); }; row.append(b); });
  return row;
}
// Подсказки по кругу: из большого заранее написанного запаса показываем 4,
// сначала те, что человек видел реже всего и ещё не задавал
const EX_SHOW = 4;
function exState() { const st = SESSION && store.get("exSeen:" + SESSION.user); return st && st.seen ? st : { seen: {}, used: {} }; }
function exMark(t, kind) { const st = exState(); st[kind][t] = (st[kind][t] || 0) + 1; store.set("exSeen:" + SESSION.user, st); }
function exPick(pool) {
  const st = exState(), uniq = [...new Set(pool)];
  const fresh = uniq.filter((t) => !st.used[t]);
  const src = fresh.length >= EX_SHOW ? fresh : uniq;
  const pick = src.map((t) => [t, (st.seen[t] || 0) + Math.random() * 0.9]).sort((a, b) => a[1] - b[1]).slice(0, EX_SHOW).map((x) => x[0]);
  pick.forEach((t) => (st.seen[t] = (st.seen[t] || 0) + 1));
  store.set("exSeen:" + SESSION.user, st);
  return pick;
}
function showFollowups(list) { clearFollowups(); if (!list || !list.length) return; $("#messages").append(chipsRow(list, "after")); scrollDown(); }
function showStarters(chat) {
  const hp = chat.helper && CFG.helpers ? CFG.helpers[chat.helper] : null;
  const src = hp || CFG.presets[chat.preset] || {};
  const list = (LANG === "en" && src.examples_en) || src.examples;
  if (!list || !list.length) return;
  $("#messages").append(chipsRow(exPick(list), "start"));
}

/* ===== Помощники: готовые режимы с крупными плитками ===== */
// помощники, которые положены этому человеку (в config.json у каждого есть список "for")
function allowedHelpers(uid) {
  uid = uid || SESSION.user;
  const known = !!CFG.users[uid];
  // у гостей и зарегистрированных — общие помощники (без школьных и семейных настроек); в английской версии только переведённые
  return Object.entries(CFG.helpers || {}).filter(([, h]) => !h.for || (known ? h.for.includes(uid) : h.group !== "school" && ["mama", "papa", "sister", "vie"].some((x) => h.for.includes(x)) && (LANG !== "en" || !!h.examples_en)));
}
// человек сам прячет ненужных помощников в настройках (хранится на устройстве)
function hiddenHelpers() { return (SESSION && store.get("helpersHidden:" + SESSION.user)) || []; }
function myHelpers(uid) { const hid = !uid || uid === SESSION.user ? hiddenHelpers() : []; return allowedHelpers(uid).filter(([id]) => !hid.includes(id)); }
// админ может посмотреть, какой список помощников видит каждый человек
let HELPERS_VIEW = null, HELPERS_EDIT = false;
function helpersOn() { return myHelpers().length > 0; }
const hTitle = (h) => (LANG === "en" && h.title_en ? h.title_en : h.title);
const hHint = (h) => (LANG === "en" && h.hint_en ? h.hint_en : h.hint);
function activeHelper() { return CHAT && CHAT.helper && CFG.helpers ? CFG.helpers[CHAT.helper] || null : null; }
function renderHelperChip() {
  const c = $("#helper-chip"), h = activeHelper();
  c.hidden = !h;
  if (!h) return;
  c.innerHTML = "";
  const t = el("span"); t.textContent = `${h.icon} ${hTitle(h)}`;
  const x = el("button"); x.type = "button"; x.textContent = "✕"; x.setAttribute("aria-label", "Выключить помощника");
  x.onclick = () => { CHAT.helper = null; save(); renderHelperChip(); toast("Помощник выключен"); };
  c.append(t, x);
}
function openHelpers() {
  const g = $("#helpers-grid"); g.innerHTML = "";
  const viewer = me().admin && HELPERS_VIEW ? HELPERS_VIEW : SESSION.user;
  const vEn = (CFG.users[viewer] || {}).lang === "en";
  const tOf = (h) => (vEn && h.title_en ? h.title_en : vEn ? T(h.title) : hTitle(h));
  // переключатель «чей список» — только у администратора
  if (me().admin) {
    const seg = el("div", "helpers-who");
    Object.entries(CFG.users).sort(([a], [b]) => (b === SESSION.user) - (a === SESSION.user)).forEach(([uid, u]) => {
      const b = el("button", uid === viewer ? "on" : ""); b.type = "button";
      b.textContent = `${u.avatar || ""} ${uid === SESSION.user ? "Я" : u.name} · ${myHelpers(uid).length}`;
      b.onclick = () => { HELPERS_VIEW = uid; openHelpers(); };
      seg.append(b);
    });
    g.append(seg);
  }
  // школьные помощники — отдельным блоком сверху
  const editing = HELPERS_EDIT && viewer === SESSION.user;
  $("#helpers-edit").textContent = editing ? "✓ Готово" : "✏️ Настроить";
  $("#helpers-edit").hidden = viewer !== SESSION.user;
  $(".sheet-hint").textContent = editing ? "Нажмите на помощника, чтобы спрятать его или вернуть. Спрятанные бледные." : "Выберите, с чем помочь. Откроется разговор, где Claude уже знает, чем помочь.";
  const list = editing ? allowedHelpers() : myHelpers(viewer), groups = [["school", "🍎 Для школы"], ["", "🏠 На каждый день"]];
  const grouped = list.some(([, h]) => h.group);
  groups.forEach(([gid, gname]) => {
  const part = list.filter(([, h]) => (h.group || "") === gid);
  if (!part.length) return;
  if (grouped) { const hh = el("h3", "helpers-group"); hh.textContent = gname; g.append(hh); }
  part.forEach(([id, h]) => {
    const b = el("button", "helper-tile" + (CHAT && CHAT.helper === id ? " on" : "")); b.type = "button";
    b.innerHTML = `<span class="ht-ico">${esc(h.icon)}</span><span class="ht-title">${esc(tOf(h))}</span>`;
    if (editing) {
      const off = hiddenHelpers().includes(id);
      b.classList.add("editing"); if (off) b.classList.add("off");
      b.insertAdjacentHTML("beforeend", `<span class="ht-check">${off ? "" : "✓"}</span>`);
      b.onclick = () => {
        const cur = hiddenHelpers().filter((x) => x !== id);
        if (!off) cur.push(id);
        store.set("helpersHidden:" + SESSION.user, cur); openHelpers();
      };
    } else b.onclick = () => pickHelper(id);
    g.append(b);
  });
  });
  if ($("#helpers-sheet").hidden) pushNav();
  $("#helpers-sheet").hidden = false;
}
function closeHelpers() { $("#helpers-sheet").hidden = true; }
function pickHelper(id) {
  const h = CFG.helpers[id];
  closeHelpers();
  track("Помощник", { helper: id });
  // новый разговор, в котором Claude уже работает как выбранный помощник
  const chat = newChat("ask");
  chat.helper = id; chat.title = T(hTitle(h)); chat.emoji = h.icon;
  NAV_REUSE = true;
  openChat(chat);
  BACK_TO_HELPERS = true;
  if (h.action === "photo") pickFiles("image/*");
  else if (h.action === "live") startLive();
}
$("#helpers-close").onclick = () => { HELPERS_EDIT = false; navBack(); };
$("#helpers-edit").onclick = () => { HELPERS_EDIT = !HELPERS_EDIT; openHelpers(); };
$("#helpers-sheet").onclick = (e) => { if (e.target.id === "helpers-sheet") navBack(); };

/* ===== Видео: кадры для Claude + расшифровка звука ===== */
async function videoToBlocks(file) {
  toast("Готовлю видео: беру кадры и звук…");
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error("не открылось")); });
  const dur = isFinite(v.duration) ? v.duration : 0;
  const n = Math.max(1, Math.min(16, Math.ceil(dur / 3)));
  const k = Math.min(1, 768 / Math.max(v.videoWidth || 768, v.videoHeight || 768));
  const c = document.createElement("canvas"); c.width = Math.round((v.videoWidth || 768) * k); c.height = Math.round((v.videoHeight || 432) * k);
  const g = c.getContext("2d");
  const frames = [];
  for (let i = 0; i < n; i++) {
    const t = dur ? Math.min(dur - 0.05, (i + 0.5) * dur / n) : 0;
    await new Promise((res) => { const done = () => { v.onseeked = null; res(); }; v.onseeked = done; v.currentTime = t; setTimeout(done, 3000); });
    g.drawImage(v, 0, 0, c.width, c.height);
    frames.push({ t, data: c.toDataURL("image/jpeg", 0.75) });
  }
  URL.revokeObjectURL(url);
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  let speech = "";
  try { speech = await transcribeVideo(file); } catch (e) { speech = `(звук не расшифрован: ${e.message || e})`; }
  const blocks = [];
  frames.forEach((f, i) => {
    const item = { name: i === 0 ? file.name : `${file.name} · ${fmt(f.t)}`, block: { type: "image", source: { type: "base64", media_type: "image/jpeg", data: f.data.split(",")[1] } } };
    if (i === 0) item.preview = f.data; else item.hiddenChip = true;
    blocks.push(item);
  });
  blocks.push({ name: "🎬 " + file.name, hiddenChip: true, block: { type: "text", _file: file.name, text:
    `Видео «${file.name}», длительность ${fmt(dur)}. Выше по порядку кадры из видео (${frames.length} шт.) (моменты: ${frames.map((f) => fmt(f.t)).join(", ")}).\nРечь и звук из видео:\n${speech || "(тишина)"}` } });
  return blocks;
}
async function transcribeVideo(file) {
  if (file.size > 300 * 1024 * 1024) throw new Error("видео слишком большое");
  const buf = await file.arrayBuffer();
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  let au;
  try { au = await ac.decodeAudioData(buf); } finally { ac.close && ac.close(); }
  const RATE16 = 16000, secs = Math.min(au.duration, 600);
  const off = new OfflineAudioContext(1, Math.ceil(secs * RATE16), RATE16);
  const src = off.createBufferSource(); src.buffer = au; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) wav.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); wav.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt "); wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, RATE16, true); wav.setUint32(28, RATE16 * 2, true);
  wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); w(36, "data"); wav.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  const b64 = await toBase64(new Blob([wav.buffer], { type: "audio/wav" }));
  const r = await fetch(CFG.proxy + "/transcribe", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user: SESSION.user, password: SESSION.password, audio: b64, mime: "audio/wav" }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "сервер не ответил");
  return d.text;
}

/* ===== Живой режим: камера + голос, ответы сразу вслух ===== */
const LIVE_SYSTEM = `Сейчас живой режим: человек говорит с тобой голосом и показывает камеру телефона. К каждой реплике приложен кадр — это то, что камера видит прямо сейчас. Отвечай как в живом разговоре: коротко (1–3 предложения), просто, без списков и разметки. Если на кадре не видно того, о чём спрашивают, попроси показать поближе или повернуть камеру.
Ты можешь показывать прямо на экране. Когда речь о конкретном предмете или месте в кадре (что это, где он, куда нажать, что взять), в САМОМ НАЧАЛЕ ответа, до текста, напиши метки, каждую отдельной строкой:
[[рамка: короткое название; ymin, xmin, ymax, xmax]] — рамка вокруг предмета;
[[точка: короткое название; y, x]] — точка, когда нужно показать место нажатия, кнопку, отверстие, провод, деталь.
Координаты — целые числа по шкале 0–1000 от размера кадра (0 — верх или левый край, 1000 — низ или правый край), сначала y, потом x. Рамку подбирай плотно по предмету, внимательно сверяясь с кадром. Не больше 8 меток. Приложение нарисует их и будет вести за предметом, когда камера двигается. Метки не читаются вслух, поэтому в тексте говори «вот здесь, я обвёл» или «я показал точкой» вместо координат.
Подсчёт предметов: рамка на каждый, названия «1», «2», «3»…, голосом назови итог.
Перевод текста в кадре (меню, вывеска, этикетка, инструкция): рамка на каждую строку или блок, название — короткий перевод на русский (до 5 слов); голосом — только общий смысл, не зачитывай всё.
Магазин: сравни цену за кг или литр, переведи рупии в рубли (примерно), подскажи по составу, скажи, что выгоднее, и обведи рамкой лучший вариант.
Рейтинг товара: прочитай на упаковке марку и точное название (объём, вес, вкус, если видно). Через поиск найди рейтинг и число отзывов на маркетплейсах: для Индонезии Shopee, Tokopedia, Lazada; для России Ozon, Wildberries, Яндекс Маркет; можно Google-рейтинг товара. Выбери одну площадку с самым большим числом отзывов и обведи товар рамкой с названием вида «★4.8 · Shopee · 12 тыс. отз.». В названии рамки рейтинг всегда идёт первым и строго в виде «★4.8» (звёздочка и число), ничего перед ним не пиши. Если в кадре несколько товаров, рамка с рейтингом на каждом (до 4; марку можно коротко добавить в конце названия). Голосом сразу дай рекомендацию по трём уровням: если рейтинг от 4.8 до 5, скажи «хороший рейтинг, можно брать»; если от 4.0 до 4.7, скажи «средний рейтинг, есть замечания» и назови главное замечание; если ниже 4.0, скажи «не рекомендую». При нескольких товарах советуй тот, у которого рейтинг выше, особенно если он 4.8 и выше. Затем голосом: оценка, сколько отзывов и на что чаще всего жалуются (одной фразой). Если товар не найден или название не читается, честно скажи об этом и попроси повернуть упаковку названием к камере. Рейтинг и число отзывов никогда не выдумывай, называй только найденное.
«Покажи точкой: …»: найди названное в кадре и поставь [[точка]] прямо на него (для крупного предмета можно рамку); если не видно, скажи, куда повернуть камеру.
«Прочитай вслух»: обведи рамкой читаемый блок и прочитай текст дословно, простыми фразами, до 15 предложений (здесь можно длиннее 1–3); если текст длиннее, прочитай главное и спроси, читать ли дальше. Мелкий или размытый текст: попроси поднести ближе.
Лекарство: обведи рамкой название на упаковке, скажи действующее вещество и для чего его обычно применяют; дозировку не назначай. Последней фразой всегда говори: «Перед приёмом уточните у врача или фармацевта.» Если название не читается, попроси повернуть упаковку.
Поломка: поставь точку или рамку на вероятное место неисправности, назови причину и первый безопасный шаг. Если электричество, газ или вода под давлением, сначала скажи отключить и при сомнении вызвать мастера.
Растение или животное: обведи рамкой, назови вид и скажи, опасно ли оно (ядовито, кусается, колется). Грибы и ягоды по фото есть не советуй.
Ответ голосом всегда 1–3 предложения, кроме «Прочитай вслух».`;
// голос телефона в живом режиме: начинает говорить с первой же законченной фразы, без задержки на запись
class LiveSpeaker {
  constructor() { this.spoken = 0; this.text = ""; this.left = 0; this.ended = false; this.owner = null; this.stopped = false; SPEAKER = this; speechSynthesis.cancel(); }
  setOwner(btn) { this.owner = btn; }
  say(t) {
    if (!t.trim() || this.stopped) return;
    const voices = speechSynthesis.getVoices();
    const ru = voices.find((v) => v.lang === SR_LANG() && /google|natural|online/i.test(v.name)) || voices.find((v) => v.lang?.startsWith(LANG));
    splitText(t, 220).forEach((c) => {
      const u = new SpeechSynthesisUtterance(c);
      u.lang = SR_LANG(); if (ru) u.voice = ru; u.rate = 1.05 * RATE;
      this.left++;
      u.onend = u.onerror = () => { this.left--; this.check(); };
      speechSynthesis.speak(u);
    });
  }
  push(full) {
    this.text = plain(full);
    const rest = this.text.slice(this.spoken);
    const re = /[.!?…]+["»)]*\s+/g; let end = -1, m;
    while ((m = re.exec(rest))) end = m.index + m[0].length;
    if (end > 0) { this.say(rest.slice(0, end)); this.spoken += end; }
  }
  end() { this.ended = true; this.say(this.text.slice(this.spoken)); this.spoken = this.text.length; this.check(); }
  check() { if (this.ended && this.left <= 0 && SPEAKER === this) SPEAKER = null; }
  pause() { speechSynthesis.pause(); } resume() { speechSynthesis.resume(); } setRate() {}
  stop() { this.stopped = true; speechSynthesis.cancel(); if (SPEAKER === this) SPEAKER = null; }
}
// крупный текст ответа: показываем только последние слова, чтобы помещались
// субтитры: пока звучит голос, показываем фразу, которую говорят сейчас; иначе последнее законченное предложение
function liveSentences(t) {
  const out = [], re = /[^.!?…]+(?:[.!?…]+["»)]*|$)/g; let m;
  while ((m = re.exec(t))) { const s = m[0].replace(/\s+/g, " ").trim(); if (s) out.push({ s, i: m.index, end: m.index + m[0].length, done: /[.!?…]["»)]*$/.test(s) }); }
  return out;
}
function liveTail(t) {
  if (LIVE && LIVE.cap) return LIVE.cap;
  t = String(t || "").replace(/\[\[[^\]]*\]\]/g, " ").replace(/\[\[[^\]]*$/, "");
  const done = liveSentences(t).filter((p) => p.done);
  return done.length ? done[done.length - 1].s : "";
}
// [[рамка: название; ymin, xmin, ymax, xmax]] и [[точка: название; y, x]], шкала 0–1000
const MARK_RE = /\[\[\s*(рамка|точка)\s*:\s*([^;|\]]+?)\s*[;|]\s*([\d.,;\s]+?)\s*\]\]/gi;
function liveParseMarks(s) {
  const c = (v) => Math.min(1, Math.max(0, v / 1000));
  const out = [];
  for (const m of s.matchAll(MARK_RE)) {
    const n = m[3].split(/[\s,;]+/).filter(Boolean).map(Number);
    if (n.some((v) => isNaN(v))) continue;
    const label = m[2].trim();
    if (!label) continue;
    if (/^т/i.test(m[1])) {
      if (n.length < 2) continue;
      // маленькая рамка вокруг точки — чтобы было за чем следить
      const y = c(n[0]), x = c(n[1]);
      out.push({ label, kind: "point", x: Math.min(0.94, Math.max(0, x - 0.03)), y: Math.min(0.94, Math.max(0, y - 0.03)), w: 0.06, h: 0.06 });
    } else {
      if (n.length < 4) continue;
      let y0 = c(n[0]), x0 = c(n[1]), y1 = c(n[2]), x1 = c(n[3]);
      if (y1 < y0) [y0, y1] = [y1, y0];
      if (x1 < x0) [x0, x1] = [x1, x0];
      out.push({ label, kind: "box", x: x0, y: y0, w: Math.max(0.03, x1 - x0), h: Math.max(0.03, y1 - y0) });
    }
    if (out.length >= 8) break;
  }
  return out;
}
function liveClean(s) {
  return s.replace(MARK_RE, "")
    .replace(/\[\[\s*(?:рамка|точка|метка)[^\]]*\]\]/gi, "") // кривые метки тоже убираем
    .replace(/\[\[[^\]]*\]?$/, "").replace(/\[$/, "") // незаконченная метка в конце
    .replace(/^\s+/, "").replace(/\n{3,}/g, "\n\n").trimEnd();
}

/* Трекинг меток: маленькая серая копия кадра, поиск шаблона рядом с прошлым местом */
const TW = 192;
function liveGray(src, w, h, mirror) {
  const c = LIVE.gc || (LIVE.gc = document.createElement("canvas"));
  c.width = TW; c.height = Math.round(TW * h / w);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.save(); if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); }
  g.drawImage(src, 0, 0, c.width, c.height); g.restore();
  const d = g.getImageData(0, 0, c.width, c.height).data, out = new Float32Array(c.width * c.height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
  return { px: out, w: c.width, h: c.height };
}
const TS = 14; // шаблон 14×14 точек внутри рамки
function liveSample(img, bx, by, bw, bh) {
  const t = new Float32Array(TS * TS); let sum = 0;
  for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) {
    const x = Math.min(img.w - 1, Math.max(0, Math.round(bx + (i + 0.5) * bw / TS))), y = Math.min(img.h - 1, Math.max(0, Math.round(by + (j + 0.5) * bh / TS)));
    const v = img.px[y * img.w + x]; t[j * TS + i] = v; sum += v;
  }
  const mean = sum / t.length; let dev = 0;
  for (let k = 0; k < t.length; k++) { t[k] -= mean; dev += Math.abs(t[k]); }
  return { t, dev: dev / t.length || 1 };
}
function liveScore(a, b) { let s = 0; for (let k = 0; k < a.t.length; k++) s += Math.abs(a.t[k] - b.t[k]); return s / a.t.length / Math.max(8, a.dev); }
function liveSearch(img, mk, rad, step, far) {
  let best = { s: Infinity, x: mk.bx, y: mk.by };
  const pen = 3 / img.w; // чем дальше от прошлого места, тем строже: на повторяющемся узоре рамка не прыгает
  for (let dy = -rad; dy <= rad; dy += step) for (let dx = -rad; dx <= rad; dx += step) {
    const x = mk.bx + dx, y = mk.by + dy;
    if (x < -mk.bw / 2 || y < -mk.bh / 2 || x > img.w - mk.bw / 2 || y > img.h - mk.bh / 2) continue;
    const s = liveScore(mk.tpl, liveSample(img, x + mk.tx, y + mk.ty, mk.tw, mk.th)) + pen * Math.hypot(dx, dy);
    if (s < best.s) best = { s, x, y };
  }
  return best;
}
function liveShowMarks(marks) {
  liveClearMarks();
  if (!marks.length || !LIVE || !LIVE.capture) return;
  const cap = LIVE.capture;
  LIVE.marks = marks.map((m) => {
    const mk = { label: m.label, kind: m.kind || "box", bx: m.x * cap.w, by: m.y * cap.h, bw: m.w * cap.w, bh: m.h * cap.h, ok: 1, born: performance.now() };
    // следим не только за самим предметом, но и за его окружением — так не перепутать с похожим узором рядом
    const ex = Math.max(mk.bw, 14) * 0.6, ey = Math.max(mk.bh, 14) * 0.6;
    mk.tx = -ex; mk.ty = -ey; mk.tw = mk.bw + ex * 2; mk.th = mk.bh + ey * 2;
    mk.tpl = liveSample(cap, mk.bx + mk.tx, mk.by + mk.ty, mk.tw, mk.th);
    return mk;
  });
  // первый поиск — по всему кадру: камера могла сдвинуться, пока Claude думал
  const v = $("#live-video");
  if (v.videoWidth) {
    const img = liveGray(v, v.videoWidth, v.videoHeight, LIVE.facing === "user");
    LIVE.marks.forEach((mk) => {
      if (mk.tpl.dev < 6) return; // однотонное место — следить не за что, рамка стоит на месте
      // пока Claude думал, камера обычно сдвигается немного — ищем рядом
      const keep = { bx: mk.bx, by: mk.by };
      let b = liveSearch(img, mk, Math.round(img.w * 0.12), 2); mk.bx = b.x; mk.by = b.y;
      b = liveSearch(img, mk, 2, 1);
      if (b.s < 0.75) { mk.bx = b.x; mk.by = b.y; mk.ok = 1; } else { mk.bx = keep.bx; mk.by = keep.by; mk.ok = 0.7; }
    });
  }
  LIVE.trackTimer = setInterval(liveTrack, 70);
  liveDraw();
}
function liveClearMarks() {
  if (!LIVE) return;
  clearInterval(LIVE.trackTimer); cancelAnimationFrame(LIVE.raf);
  LIVE.marks = [];
  const c = $("#live-marks"); c.getContext("2d").clearRect(0, 0, c.width, c.height);
}
function liveTrack() {
  if (!LIVE || !LIVE.marks.length) return;
  const v = $("#live-video"); if (!v.videoWidth) return;
  const img = liveGray(v, v.videoWidth, v.videoHeight, LIVE.facing === "user");
  LIVE.marks.forEach((mk) => {
    if (mk.tpl.dev < 6) return;
    let b = liveSearch(img, mk, 8, 2);
    const save = { bx: mk.bx, by: mk.by }; mk.bx = b.x; mk.by = b.y;
    b = liveSearch(img, mk, 2, 1);
    if (b.s < 0.75) {
      mk.bx = b.x; mk.by = b.y; mk.ok = Math.min(1, mk.ok + 0.25);
      // шаблон чуть подстраивается под свет и поворот
      const cur = liveSample(img, mk.bx + mk.tx, mk.by + mk.ty, mk.tw, mk.th);
      for (let k = 0; k < cur.t.length; k++) mk.tpl.t[k] = mk.tpl.t[k] * 0.9 + cur.t[k] * 0.1;
    } else { mk.bx = save.bx; mk.by = save.by; mk.ok = Math.max(0.25, mk.ok - 0.2); }
  });
  LIVE.trackW = img.w; LIVE.trackH = img.h;
  // метки живут 40 секунд или до следующего вопроса
  if (performance.now() - LIVE.marks[0].born > 40000) liveClearMarks();
}
function liveDraw() {
  if (!LIVE || !LIVE.marks.length) return;
  const c = $("#live-marks"), v = $("#live-video"), dpr = devicePixelRatio || 1;
  const W = c.clientWidth, H = c.clientHeight;
  if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const vw = v.videoWidth || 1, vh = v.videoHeight || 1, s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
  const cw = LIVE.capture.w, ch = LIVE.capture.h, t = performance.now() / 1000;
  // при многих метках подписи мельче, чтобы не налезали
  const many = LIVE.marks.length >= 5, fs = many ? 22 : 30, lh = many ? 38 : 50;
  const plate = (txt, cx, top, bottom, bg = "#FFD23F", fg = "#1b1b1b") => {
    g.font = `800 ${fs}px ${VFONT}`;
    const lw = g.measureText(txt).width + fs + 2, lx = Math.min(W - lw - 8, Math.max(8, cx - lw / 2)), ly = top - lh - 10 < 70 ? bottom + 10 : top - lh - 10;
    g.fillStyle = bg; g.beginPath(); g.roundRect(lx, ly, lw, lh, lh / 2); g.fill();
    g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, lx + lw / 2, ly + lh / 2 + 1);
  };
  // рекомендация по рейтингу: решает приложение по числу после первого «★»
  const recOf = (lbl) => {
    const s0 = String(lbl || ""), i = s0.indexOf("★");
    if (i < 0) return null;
    const m = /^\s*(\d+(?:[.,]\d+)?)/.exec(s0.slice(i + 1));
    if (!m) return null;
    const r = parseFloat(m[1].replace(",", "."));
    if (!isFinite(r)) return null;
    if (r >= 4.8) return { yes: true, col: "#2ECC71", soft: "rgba(46,204,113,.35)", fg: "#0f2a19", pre: "✅ Хороший · " };
    if (r >= 4.0) return { yes: false, col: "#F39C12", soft: "rgba(243,156,18,.35)", fg: "#2a1a00", pre: "🟠 Средний · " };
    return { yes: false, col: "#E74C3C", soft: "rgba(231,76,60,.35)", fg: "#ffffff", pre: "❌ Не рекомендую · " };
  };
  LIVE.marks.forEach((mk) => {
    // плавное движение рамки на экране
    mk.sx = mk.sx == null ? mk.bx : mk.sx + (mk.bx - mk.sx) * 0.35; mk.sy = mk.sy == null ? mk.by : mk.sy + (mk.by - mk.sy) * 0.35;
    let x = ox + mk.sx / cw * vw * s, y = oy + mk.sy / ch * vh * s, w = mk.bw / cw * vw * s, h = mk.bh / ch * vh * s;
    g.globalAlpha = mk.ok;
    const rc = recOf(mk.label);
    const col = rc ? rc.col : "#FFD23F", soft = rc ? rc.soft : "rgba(255,210,63,.35)", fg = rc ? rc.fg : "#1b1b1b";
    const txt = rc ? rc.pre + mk.label : mk.label;
    if (mk.kind === "point") {
      // точка: пульсирующий круг, кольцо, стрелка сверху
      const cx = x + w / 2, cy = y + h / 2, ph = Math.sin(t * 5), r = 22 + 5 * ph;
      g.shadowColor = rc && rc.yes ? "rgba(46,204,113,.85)" : "rgba(0,0,0,.6)"; g.shadowBlur = rc && rc.yes ? 20 : 10;
      g.fillStyle = soft; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.lineWidth = 5; g.strokeStyle = col; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = mk.ok * (0.55 - 0.35 * ph); g.lineWidth = 3;
      g.beginPath(); g.arc(cx, cy, r + 12 + 4 * ph, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = mk.ok;
      g.fillStyle = col; g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill();
      const ay = cy - r - 8;
      g.beginPath(); g.moveTo(cx, ay); g.lineTo(cx - 13, ay - 18); g.lineTo(cx - 5, ay - 18); g.lineTo(cx - 5, ay - 40);
      g.lineTo(cx + 5, ay - 40); g.lineTo(cx + 5, ay - 18); g.lineTo(cx + 13, ay - 18); g.closePath(); g.fill();
      g.shadowBlur = 0;
      plate(txt, cx, ay - 40, cy + r + 16, col, fg);
    } else {
      if (w < 64) { x -= (64 - w) / 2; w = 64; } if (h < 64) { y -= (64 - h) / 2; h = 64; }
      const pad = 6 + 3 * Math.sin(t * 5);
      g.lineWidth = rc && rc.yes ? 8 : 6; g.strokeStyle = col;
      g.shadowColor = rc && rc.yes ? "rgba(46,204,113,.85)" : "rgba(0,0,0,.6)"; g.shadowBlur = rc && rc.yes ? 22 : 10;
      g.beginPath(); g.roundRect(x - pad, y - pad, w + pad * 2, h + pad * 2, 18); g.stroke();
      g.shadowBlur = 0;
      plate(txt, x + w / 2, y - pad, y + h + pad, col, fg);
    }
    g.globalAlpha = 1;
  });
  LIVE.raf = requestAnimationFrame(liveDraw);
}
let LIVE = null;
function liveModel() { return store.get("liveModel:" + SESSION.user) || "claude-haiku-5-5"; }
// в живом режиме — только последние реплики и только текущий кадр: меньше данных, быстрее ответ
function liveContext() {
  let msgs = CHAT.messages.slice(-7);
  while (msgs.length && msgs[0].role !== "user") msgs = msgs.slice(1);
  return msgs.map((m, i) => ({ role: m.role, content: m.content.map((b) => {
    if (b.type === "image") return i === msgs.length - 1 ? { type: "image", source: b.source } : { type: "text", text: "[кадр с камеры]" };
    if (b.type === "document") return { type: "text", text: `[документ: ${b.title || ""}]` };
    return { type: "text", text: b.text };
  }) }));
}
// сколько секунд прошло от конца фразы до первого слова ответа
function liveTime() { const t = ((performance.now() - LIVE.t0) / 1000).toFixed(1).replace(".", ","); $("#live-time").textContent = `⏱ ${t} с`; LIVE.t0 = 0; }
async function startLive() {
  if (!SR) { alert("В этом браузере нет распознавания речи. Откройте приложение в Chrome."); return; }
  if (!navigator.mediaDevices?.getUserMedia) { alert("Этот браузер не даёт доступ к камере."); return; }
  stopSpeaking();
  track("Живой режим");
  LIVE = { facing: "environment", stream: null, rec: null, busy: false, closed: false, marks: [] };
  pushNav();
  $("#live").hidden = false;
  $("#live-heard").textContent = ""; $("#live-answer").textContent = ""; $("#live-answer").classList.remove("fade");
  $("#live").classList.remove("busy");
  try { await liveCamera(); } catch (e) { stopLive(); alert("Нет доступа к камере. Разрешите камеру для сайта в настройках браузера."); return; }
  liveListen();
}
async function liveCamera() {
  if (LIVE.stream) LIVE.stream.getTracks().forEach((t) => t.stop());
  LIVE.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: LIVE.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  const v = $("#live-video"); v.srcObject = LIVE.stream; v.classList.toggle("mirror", LIVE.facing === "user");
  await v.play().catch(() => {});
}
function liveState(t, cls) { const b = $("#live-state"); b.textContent = t; b.className = "live-state" + (cls ? " " + cls : ""); }
function liveListen() {
  if (!LIVE || LIVE.closed) return;
  stopSpeaking();
  liveState("🎤 Слушаю… говорите", "listening");
  const r = new SR(); LIVE.rec = r;
  r.lang = SR_LANG(); r.interimResults = true; r.continuous = false;
  let said = "", hush = 0;
  // не ждём, пока телефон сам решит, что фраза закончилась: 0,8 с тишины — и отправляем
  r.onresult = (e) => {
    said = [...e.results].map((x) => x[0].transcript).join(" ").trim(); $("#live-heard").textContent = said;
    clearTimeout(hush); hush = setTimeout(() => { try { r.stop(); } catch (_) {} }, 800);
  };
  r.onerror = (e) => { if (e.error === "not-allowed") { liveState("Нет доступа к микрофону — разрешите его в браузере"); LIVE.rec = null; } };
  r.onend = () => {
    if (!LIVE || LIVE.closed || LIVE.rec !== r) return;
    LIVE.rec = null; clearTimeout(hush);
    if (said) { LIVE.t0 = performance.now(); liveAsk(said); } else setTimeout(liveListen, 250);
  };
  try { r.start(); } catch (_) { setTimeout(liveListen, 500); }
}
function liveFrame() {
  const v = $("#live-video");
  if (!v.videoWidth) return null;
  // 768 по длинной стороне: лучше читается текст и мелкие детали
  const k = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas"); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  LIVE.fw = c.width; LIVE.fh = c.height;
  const g = c.getContext("2d");
  if (LIVE.facing === "user") { g.translate(c.width, 0); g.scale(-1, 1); }
  g.drawImage(v, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.72).split(",")[1];
}
async function liveAsk(text) {
  LIVE.busy = true; LIVE.cap = ""; clearTimeout(LIVE.capTimer);
  $("#live").classList.add("busy");
  liveClearMarks();
  liveState("💭 Думаю…", "thinking");
  $("#live-answer").textContent = ""; $("#live-answer").classList.remove("fade");
  const frame = liveFrame();
  const v = $("#live-video");
  LIVE.capture = v.videoWidth ? liveGray(v, v.videoWidth, v.videoHeight, LIVE.facing === "user") : null;
  const content = [];
  if (frame) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: frame } });
  content.push({ type: "text", text });
  const userMsg = { role: "user", content, live: true };
  liftPanel(); clearFollowups();
  CHAT.messages.push(userMsg);
  if (!CHAT.title) CHAT.title = text.slice(0, 60);
  renderMessage(userMsg);
  await save();
  const watch = setInterval(() => { if (LIVE && speechSynthesis.speaking) liveState("🔊 Отвечаю… нажмите, чтобы перебить", "speaking"); }, 300);
  try { await ask(); } catch (_) {}
  // ждём, пока ответ дочитается вслух, и снова слушаем
  while (LIVE && !LIVE.closed && (SPEAKER || ("speechSynthesis" in window && speechSynthesis.speaking))) await new Promise((r) => setTimeout(r, 250));
  clearInterval(watch);
  if (!LIVE || LIVE.closed) return;
  LIVE.busy = false; LIVE.cap = "";
  $("#live").classList.remove("busy");
  liveFadeLater();
  $("#live-heard").textContent = "";
  liveListen();
}
function liveCaption(s) {
  if (!LIVE || LIVE.closed || !s) return;
  LIVE.cap = s; clearTimeout(LIVE.capTimer);
  const a = $("#live-answer"); a.classList.remove("fade"); a.textContent = s;
}
function liveFadeLater() {
  if (!LIVE) return;
  clearTimeout(LIVE.capTimer);
  LIVE.capTimer = setTimeout(() => { if (LIVE && !LIVE.busy) $("#live-answer").classList.add("fade"); }, 3000);
}
// синхронизация субтитров с голосом: ловим каждую фразу, которую LiveSpeaker отдаёт телефону
function liveHookUtter(u) {
  const parts = liveSentences(u.text);
  if (!parts.length) return;
  u.addEventListener("start", () => liveCaption(parts[0].s));
  u.addEventListener("boundary", (e) => { const p = parts.find((x) => e.charIndex >= x.i && e.charIndex < x.end); if (p) liveCaption(p.s); });
}
if ("speechSynthesis" in window) {
  const nativeSpeak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = (u) => { if (LIVE && u && u.text) liveHookUtter(u); return nativeSpeak(u); };
}
function stopLive() {
  if (!LIVE) return;
  liveClearMarks();
  LIVE.closed = true;
  if (LIVE.rec) { try { LIVE.rec.abort(); } catch (_) {} }
  if (LIVE.stream) LIVE.stream.getTracks().forEach((t) => t.stop());
  if (ABORT) ABORT.abort();
  stopSpeaking();
  LIVE = null;
  $("#live").hidden = true;
  $("#live-video").srcObject = null;
  scrollDown();
}
$("#live-close").onclick = navBack;
$("#live-flip").onclick = async () => { if (!LIVE) return; LIVE.facing = LIVE.facing === "user" ? "environment" : "user"; try { await liveCamera(); } catch (_) { toast("Не удалось переключить камеру"); } };
// нажатие на кнопку состояния: во время ответа — перебить и слушать, во время слушания — закончить фразу
$("#live-state").onclick = () => {
  if (!LIVE) return;
  if (SPEAKER || LIVE.busy) { if (ABORT) ABORT.abort(); stopSpeaking(); }
  else if (LIVE.rec) { try { LIVE.rec.stop(); } catch (_) {} }
  else liveListen();
};
function liveStopRec() { if (LIVE && LIVE.rec) { const r = LIVE.rec; LIVE.rec = null; try { r.abort(); } catch (_) {} } }
// чипы: готовый вопрос по текущему кадру без голоса
$("#live-chips").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b || !LIVE || LIVE.closed || LIVE.busy) return;
  if (b.dataset.where) { liveWhere(); return; }
  liveStopRec(); stopSpeaking();
  $("#live-heard").textContent = b.textContent.trim();
  LIVE.t0 = performance.now();
  liveAsk(b.dataset.q);
};
// «👉 Где?»: спрашиваем голосом, что показать, и просим модель поставить точку
function liveWhere() {
  liveStopRec(); stopSpeaking();
  liveState("👉 Что показать? Скажите", "listening");
  $("#live-heard").textContent = "👉 …";
  const r = new SR(); LIVE.rec = r;
  r.lang = SR_LANG(); r.interimResults = true; r.continuous = false;
  let said = "", hush = 0;
  r.onresult = (e) => {
    said = [...e.results].map((x) => x[0].transcript).join(" ").trim(); $("#live-heard").textContent = "👉 " + said;
    clearTimeout(hush); hush = setTimeout(() => { try { r.stop(); } catch (_) {} }, 800);
  };
  r.onend = () => {
    if (!LIVE || LIVE.closed || LIVE.rec !== r) return;
    LIVE.rec = null; clearTimeout(hush);
    if (said) { LIVE.t0 = performance.now(); liveAsk("Покажи точкой: " + said); } else liveListen();
  };
  setTimeout(() => { if (!LIVE || LIVE.rec !== r) return; try { r.start(); } catch (_) { LIVE.rec = null; liveListen(); } }, 200);
}

async function save() {
  CHAT.updated = Date.now();
  if (DB.db) { try { await DB.put(CHAT); } catch (_) {} }
}

/* ===== Файлы ===== */
const FILE_ACCEPT = "image/*,video/*,audio/*,.mp3,.wav,.m4a,.ogg,application/pdf,.txt,.md,.csv";
// своя озвучка ролика: не длиннее 2 минут (и не длиннее ролика по тарифу)
const AUDIO_MAX_SEC = 120;
const isAudioFile = (f) => /^audio\//.test(f.type) || /\.(mp3|wav|m4a|ogg|oga|aac)$/i.test(f.name || "");
function pickFiles(accept) { const fi = $("#file-input"); fi.accept = accept || FILE_ACCEPT; fi.click(); setTimeout(() => { fi.accept = FILE_ACCEPT; }, 1000); }
$("#btn-attach").onclick = () => pickFiles();

$("#file-input").onchange = async (e) => {
  for (const f of e.target.files) {
    try {
      if (isAudioFile(f)) {
        // аудио: длину узнаём сразу; само аудио уходит в ролик (или в расшифровку), Claude получает только подпись
        if (f.size > 60 * 1024 * 1024) { alert(T("Аудиофайл слишком большой (больше 60 МБ)")); continue; }
        let dur = 0;
        try { const p = await decodeToRate(f, 8000); dur = p.length / 8000; } catch (_) { alert(T("Не удалось открыть аудио ") + f.name); continue; }
        const max = Math.min(AUDIO_MAX_SEC, PLAN && PLAN.videoSec ? PLAN.videoSec : AUDIO_MAX_SEC);
        if (dur > max + 0.5) { alert(LL(`Запись длится ${Math.round(dur)} с, а ролик можно сделать под запись до ${max} с. Обрежьте её, пожалуйста, и приложите ещё раз.`, `The recording is ${Math.round(dur)} s long, but a video can use a recording of up to ${max} s. Please trim it and attach it again.`)); continue; }
        PENDING.push({ name: f.name, audio: true, file: f, dur, hint: T("Аудио станет озвучкой ролика"),
          block: { type: "text", _file: f.name, text: `Аудио «${f.name}», ${Math.floor(Math.round(dur) / 60)}:${String(Math.round(dur) % 60).padStart(2, "0")}.` } });
      } else if (f.type.startsWith("video/")) {
        const v = await videoToBlocks(f);
        PENDING.push(...v);
      } else if (f.type.startsWith("image/")) {
        const { data, type, url } = await shrinkImage(f);
        PENDING.push({ name: f.name, preview: url, block: { type: "image", source: { type: "base64", media_type: type, data } } });
      } else if (f.type === "application/pdf") {
        if (f.size > 25 * 1024 * 1024) { alert("Файл слишком большой (больше 25 МБ)"); continue; }
        PENDING.push({ name: f.name, block: { type: "document", title: f.name, source: { type: "base64", media_type: "application/pdf", data: await toBase64(f) } } });
      } else {
        const text = (await f.text()).slice(0, 200000);
        PENDING.push({ name: f.name, block: { type: "text", _file: f.name, text: `Файл «${f.name}»:\n\n${text}` } });
      }
    } catch (_) { alert("Не удалось открыть файл " + f.name); }
  }
  e.target.value = "";
  renderAttachments();
};
function renderAttachments() {
  const box = $("#attachments");
  box.innerHTML = "";
  PENDING.forEach((p, i) => {
    if (p.hiddenChip) return;
    const a = el("div", "att");
    if (p.preview) { const img = el("img"); img.src = p.preview; img.alt = ""; a.append(img); }
    else if (p.audio) { const t = el("span", "att-audio"); t.textContent = "🎙 " + p.name; const hh = el("small", "att-hint"); hh.textContent = p.hint; t.append(hh); a.append(t); }
    else a.append(document.createTextNode("📄 " + p.name));
    const x = el("button");
    x.textContent = "✕";
    x.setAttribute("aria-label", "Убрать");
    // у видео убираем сразу все его кадры и расшифровку
    x.onclick = () => { let n = 1; while (PENDING[i + n] && PENDING[i + n].hiddenChip) n++; PENDING.splice(i, n); renderAttachments(); };
    a.append(x);
    box.append(a);
  });
}
function shrinkImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const max = 1568;
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", 0.85);
      URL.revokeObjectURL(img.src);
      res({ data: url.split(",")[1], type: "image/jpeg", url });
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}
function toBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

/* ===== Голос: ввод ===== */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
if (!SR) $("#btn-mic").hidden = true;
$("#btn-mic").onclick = () => {
  // во время отсчёта нажатие на микрофон отменяет отправку и стирает сообщение
  if (AUTO) { stopAutoSend(); $("#input").value = ""; autoGrow(); toast("Отправка отменена"); return; }
  rec ? stopListening() : startListening();
};
// После голосового ввода — 3 секунды на проверку, затем сообщение уходит само
const AUTO_MS = 3000;
let AUTO = null;
function startAutoSend() {
  stopAutoSend();
  const b = $("#btn-mic"), start = performance.now();
  b.classList.add("countdown");
  AUTO = { raf: 0 };
  const step = (now) => {
    if (!AUTO) return;
    const p = Math.min(1, (now - start) / AUTO_MS);
    b.style.setProperty("--p", p);
    if (p >= 1) { stopAutoSend(); send(); return; }
    AUTO.raf = requestAnimationFrame(step);
  };
  AUTO.raf = requestAnimationFrame(step);
}
function stopAutoSend() {
  if (!AUTO) return;
  cancelAnimationFrame(AUTO.raf);
  AUTO = null;
  const b = $("#btn-mic"); b.classList.remove("countdown"); b.style.removeProperty("--p");
}
// нажали на поле с текстом или начали печатать — отправку останавливаем, текст остаётся
["pointerdown", "keydown", "focus"].forEach((ev) => $("#input").addEventListener(ev, () => { if (AUTO) { stopAutoSend(); toast("Автоотправка остановлена — можно поправить текст"); } }));
function startListening() {
  stopSpeaking();
  rec = new SR();
  rec.lang = SR_LANG();
  rec.interimResults = true;
  rec.continuous = false;
  const base = $("#input").value ? $("#input").value.trim() + " " : "";
  let heard = false;
  rec.onresult = (e) => {
    heard = true;
    let t = "";
    for (const r of e.results) t += r[0].transcript;
    $("#input").value = base + t;
    autoGrow();
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed") alert("Разрешите доступ к микрофону в настройках браузера.");
  };
  rec.onend = () => {
    rec = null; $("#btn-mic").classList.remove("on");
    if (heard && $("#input").value.trim()) startAutoSend();
  };
  $("#btn-mic").classList.add("on");
  try { rec.start(); } catch (_) { rec = null; $("#btn-mic").classList.remove("on"); }
}
function stopListening() { if (rec) { try { rec.stop(); } catch (_) {} } }

/* ===== Голосовой режим при запуске: сразу слушаем, сказанное уходит в новый разговор ===== */
const VOICE = { on: false, rec: null, text: "", t0: 0, denied: false, typer: 0 };
const VOICE_IDEAS = () => LL(
  ["Что приготовить на ужин?", "Посоветуй хороший фильм на вечер", "Как отправить фото в Ватсап?", "Напомни, как сделать видеозвонок", "Поздравь сестру с днём рождения", "Как увеличить шрифт в телефоне?", "Переведи фразу на английский", "Почему небо голубое?"],
  ["What should I cook for dinner?", "Recommend a good film for tonight", "How do I send a photo on WhatsApp?", "Remind me how to make a video call", "Write a birthday wish for my sister", "How do I make the text bigger on my phone?", "Translate a phrase into Spanish", "Why is the sky blue?"]);
function voiceText(t, hint) {
  const b = $("#vo-text"), s = t.length > 220 ? "…" + t.slice(-220) : t;
  b.classList.toggle("hint", !!hint);
  b.classList.toggle("mid", s.length > 45 && s.length <= 100);
  b.classList.toggle("long", s.length > 100);
  const w = document.createElement("span"), c = document.createElement("span");
  w.textContent = s; c.className = "vo-cur"; w.append(c); b.replaceChildren(w);
}
// пока человек молчит: вопрос печатается, быстро стирается, печатается следующий
function voiceTyping() {
  const ideas = VOICE_IDEAS();
  let i = Math.floor(Math.random() * ideas.length), n = 0, dir = 1;
  const tick = () => {
    if (!VOICE.on || VOICE.text) return;
    const q = ideas[i % ideas.length];
    n += dir;
    voiceText(q.slice(0, n), true);
    let d = dir > 0 ? 55 : 18;
    if (dir > 0 && n >= q.length) { dir = -1; d = 1600; }
    else if (dir < 0 && n <= 0) { dir = 1; i++; d = 300; }
    VOICE.typer = setTimeout(tick, d);
  };
  clearTimeout(VOICE.typer); tick();
}
function voiceListen() {
  if (!VOICE.on || VOICE.rec) return;
  const v = $("#voice"); v.classList.remove("idle");
  $("#vo-lbl").innerHTML = `<span class="vo-swap"><span>${LL("Слушаю", "Listening")}</span><span>${LL("Говорите", "Speak")}</span></span>`;
  const r = new SR();
  r.lang = SR_LANG(); r.interimResults = true; r.continuous = false;
  r.onresult = (e) => {
    let t = "";
    for (const x of e.results) t += x[0].transcript;
    if (!t.trim()) return;
    if (!VOICE.text) { clearTimeout(VOICE.typer); v.classList.add("speaking"); }
    VOICE.text = t; voiceText(t);
  };
  r.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") VOICE.denied = true; };
  r.onend = () => {
    VOICE.rec = null;
    if (!VOICE.on) return;
    if (VOICE.text.trim()) return voiceSend();
    // молчат: слушаем дальше, но не дольше минуты подряд
    if (VOICE.denied || Date.now() - VOICE.t0 > 60000) return voiceIdle();
    setTimeout(voiceListen, 250);
  };
  VOICE.rec = r;
  try { r.start(); } catch (_) { VOICE.rec = null; voiceIdle(); }
}
function voiceIdle() {
  $("#voice").classList.add("idle");
  $("#vo-lbl").textContent = LL("Нажмите на меня и говорите", "Tap me and speak");
}
function openVoice() {
  if (!SR || VOICE.on || curScreen() !== "screen-home") return;
  stopSpeaking();
  Object.assign(VOICE, { on: true, text: "", t0: Date.now(), denied: false });
  const v = $("#voice"); v.classList.remove("speaking", "idle"); v.hidden = false;
  track("Голосовой режим");
  voiceTyping(); voiceListen();
}
function closeVoice() {
  VOICE.on = false; clearTimeout(VOICE.typer);
  if (VOICE.rec) { try { VOICE.rec.abort(); } catch (_) {} VOICE.rec = null; }
  $("#voice").hidden = true;
}
function voiceChat() { openChat(newChat((me().presets || Object.keys(CFG.presets))[0])); }
function voiceSend() {
  const t = VOICE.text.trim();
  closeVoice(); voiceChat();
  $("#input").value = t; autoGrow();
  send();
}
$("#vo-close").onclick = closeVoice;
$("#vo-write").onclick = () => { closeVoice(); voiceChat(); setTimeout(() => $("#input").focus(), 50); };
$("#vo-mascot").onclick = () => { if (VOICE.rec) return; VOICE.t0 = Date.now(); VOICE.denied = false; voiceListen(); };

/* ===== Голос: чтение вслух ===== */
function plain(text) {
  // Убираем разметку и превращаем заголовки и пункты списка в обычные фразы,
  // чтобы голос читал текст связно, а не кусками
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`>|#]/g, "")
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-•]|\d+[.)])\s+/, "").trim())
    .filter(Boolean)
    .map((l, i, arr) => (i < arr.length - 1 && !/[.!?…:;,]$/.test(l) ? l + "." : l))
    .join(" ")
    .replace(/\s{2,}/g, " ");
}
function splitText(t, max) {
  const parts = t.match(/[^.!?…]+[.!?…]*\s*/g) || [t];
  const out = [];
  let cur = "";
  parts.forEach((p) => { if ((cur + p).length > max && cur) { out.push(cur); cur = p; } else cur += p; });
  if (cur.trim()) out.push(cur);
  return out;
}

// Озвучка: голос Gemini через прослойку, при сбое — встроенный голос телефона.
// Текст режется на куски по предложениям; первый кусок короткий, чтобы голос зазвучал быстро,
// следующие готовятся, пока звучит предыдущий. Можно подавать текст по мере того, как Claude его пишет.
let SPEAKER = null;
let GEMINI_OFF = false;
function isSpeaking() { return !!SPEAKER; }
function useGemini() { return (CFG.voice || {}).engine === "gemini" && !GEMINI_OFF; }
// живой голос для чтения ответов: на бесплатном тарифе читает голос телефона
function dialogGemini() { return useGemini() && !(PLAN && PLAN.ttsDialog === false); }

function speakText(text, owner, msg) {
  stopSpeaking();
  const t = plain(text).trim();
  if (!t) return;
  const sp = dialogGemini() ? new Speaker() : new BrowserSpeaker();
  sp.setOwner(owner);
  if (sp.preset && msg && msg.tts) sp.preset(text, msg.tts);
  sp.push(text);
  sp.end();
  rememberChunks(msg, sp);
}
// запоминаем, как текст был разрезан, — для повторного воспроизведения из кэша
function rememberChunks(msg, sp) {
  if (!msg || !sp.all || !sp.all.length) return;
  const same = msg.tts && msg.tts.join("") === sp.all.join("");
  if (same) return;
  msg.tts = sp.all.slice();
  save();
}

const TTS_MEM = new Map();
// 30 голосов Gemini: все одинаковые по цене, говорят по-русски
const VOICES = [
  ["Sulafat", "тёплый"], ["Vindemiatrix", "нежный"], ["Achird", "дружелюбный"], ["Gacrux", "зрелый"], ["Schedar", "ровный"],
  ["Callirrhoe", "спокойный"], ["Umbriel", "спокойный"], ["Algieba", "плавный"], ["Despina", "плавный"], ["Achernar", "мягкий"],
  ["Charon", "дикторский"], ["Rasalgethi", "дикторский"], ["Iapetus", "чёткий"], ["Erinome", "чёткий"], ["Sadaltager", "знающий"],
  ["Kore", "твёрдый"], ["Orus", "твёрдый"], ["Alnilam", "твёрдый"], ["Zubenelgenubi", "непринуждённый"], ["Aoede", "лёгкий"],
  ["Leda", "молодой"], ["Puck", "бодрый"], ["Laomedeia", "бодрый"], ["Sadachbia", "живой"], ["Zephyr", "яркий"],
  ["Autonoe", "яркий"], ["Fenrir", "эмоциональный"], ["Pulcherrima", "напористый"], ["Enceladus", "с придыханием"], ["Algenib", "с хрипотцой"],
];
// Голоса Fish Audio из закладок и лайков: озвучка через бесплатную модель s3-pro-free, при сбое сервер читает голосом Gemini
const FISH_VOICES = [
  ["fish:a214c44a905148e082c09f362fcbd23f", "Fish Audio", "Леонид Белозорович (Vice City)"],
  ["fish:ee2a3066a880488398d44f634b54fb28", "Fish Audio", "Рогволд Суховерко (1С VECTOR)"],
  ["fish:b2993455fc70422cbe9aba4ba6cf4752", "Fish Audio", "Юрий Лученко (ГТА 4)"],
  ["fish:e1547d86f02845c3bae356904175f81d", "Fish Audio", "Валерий Котлов (PlayZero 2005)"],
  ["fish:fba68a5588cf40efbc6e9b91d26b5659", "Fish Audio", "Александр Белявский (1С VECTOR 2002)"],
  ["fish:56e81e3256b14a99b9d9c8a9b56bb1cc", "Fish Audio", "Антон Суховерко (Шенлонг)"],
  ["fish:1f6946e0f9a74b39baab678721e94936", "Fish Audio", "Алексей Колган (ГТА 4)"],
  ["fish:ce6e95510fef4c61ba486d4bf07c5ab1", "Fish Audio", "Александр Белявский (1С 2002)"],
  ["fish:77303c95e36d4b3fb46f867d9c9d4b9b", "Fish Audio", "Иван Похмелкин (хулиган)"],
  ["fish:08039435eae24654a1fa1b76e89c13d2", "Fish Audio", "Армен Джигарханян (Биг Смоук)"],
  ["fish:8aca492933a74945acd89c0827a7df88", "Fish Audio", "Вячеслав Баранов (1С Логрус 2004)"],
  ["fish:54520dd7fe004e6aa753f4d93af1b621", "Fish Audio", "Антон Колесников (энергичный)"],
  ["fish:cb49e30af1fd487e94d08dd0f216bebe", "Fish Audio", "Александр Пожаров (1С Логрус 2004)"],
  ["fish:fb25c597a3c74f7f852e16e115f7d431", "Fish Audio", "Виктор Петров (вдумчивый)"],
  ["fish:e680dfcce6424b53be89751ee7cbcb69", "Fish Audio", "Sonic Boom"],
  ["fish:33dd5b912d99484798c087a2e11ed86b", "Fish Audio", "Огненная Страсть"],
  ["fish:2b1ad04eb3114e13b4460b442463871f", "Fish Audio", "й зломедого"],
  ["fish:a4e2a4966ef445c7be3bc3118e07947e", "Fish Audio", "Молодой Аниме Персонаж"],
  ["fish:e7905ddbb4024aec9d1ef019306fdb1e", "Fish Audio", "Энергичный Аниме Голос"],
  ["fish:603d752f7a854202a238e95338704ce4", "Fish Audio", "Энергичная Аниме Девушка"],
  ["fish:ca69a1c9d1ba4c269d351ff838b6e136", "Fish Audio", "Милая аниме-озвучка"],
  ["fish:530cde4ae3684a7187c92456d2446f3a", "Fish Audio", "Игривый Аниме Голос"],
  ["fish:5bb29ac8e3b1480da184b9a0168f97de", "Fish Audio", "Юная Аниме Девушка"],
  ["fish:5d2773a9769e4fd9b790fa108f6c8e13", "Fish Audio", "Молодой Аниме Голос"],
  ["fish:82bdb37d71fb469aa7ef5f3f5990ad72", "Fish Audio", "Аниме Персонаж Голос"],
  ["fish:43c7343369464d91944394c4e361cfe6", "Fish Audio", "Аниме тян"],
  ["fish:0c5957eb5ec548f5af8706e2e598e34a", "Fish Audio", "Аниме Девушка"],
  ["fish:ea350146e3fc49d38ac2983d1378f0d7", "Fish Audio", "Энергичная Ведущая Игр"],
  ["fish:c529f64189124fdeb5b372feac9105e0", "Fish Audio", "Голос Мастера Игр"],
  ["fish:fc241c84c6574cc6909cc281e854a069", "Fish Audio", "Денис Некрасов (2009 игр)"],
  ["fish:cf6c8d6194e548ad8316715bf3bf4e4f", "Fish Audio", "Ветеран Игр"],
  ["fish:48f2bdf0a7a54064a16a5f4a630b0724", "Fish Audio", "Ника (для сериала)"],
  ["fish:2492431d52b74957a973d3c7112bd494", "Fish Audio", "гг из сериала"],
  ["fish:7eb084c75dac4353810eb62d833af4b4", "Fish Audio", "Бек сериал ты"],
  ["fish:bc4a3a05e1594030a3645a9f59ff5338", "Fish Audio", "Китайский ИИ Сериал"],
  ["fish:2f1a26385fd44942b75a34ae979c28fe", "Fish Audio", "Твинкл (Кероппи)"],
  ["fish:0d968c7bc71546a5a20499073e258ccf", "Fish Audio", "Арима Кишо"],
  ["fish:0a2b98c534a34d52a67f336efd005671", "Fish Audio", "Арима Кишо 2"],
  ["fish:91b53d50e42a49358d6379d40ed5c3aa", "Fish Audio", "Леонард (Angry Birds)"],
  ["fish:4a88687c53ab44ea90a6d89dad1ad4f7", "Fish Audio", "Колобок"],
  ["fish:79216e5ffaa14ec7837ca5770f96a3a8", "Fish Audio", "Самый лучший фильм 2"],
  ["fish:d6e51087e7184c7bb69e84c11266fe23", "Fish Audio", "Женщина для фильма"],
  ["fish:cfcda66c8704453282425233d8e2a841", "Fish Audio", "Джеффри (Дети леса)"],
  ["fish:f251a281c2e646ff996846304a077ed1", "Fish Audio", "Девушка из фильма"],
  ["fish:2fe9af45dc3944d1a3befcc487288d0d", "Fish Audio", "Сторми 3 фильм"],
  ["fish:fade9bc32b714b8c879be1dd64c203e7", "Fish Audio", "Опытный Голос Диктора"],
  ["fish:4b87f9a1b5c94e6c88c8ac2fb7f24e53", "Fish Audio", "Диктор с базы долга"],
  ["fish:ec7dffb8c913443690813a4c0450c6a7", "Fish Audio", "Голос Диктора"],
  ["fish:534a93a50cb44424a8ca7ce182cce058", "Fish Audio", "Профессиональный Русскоязычный Диктор"],
  ["fish:8ecbc81fe6a54017904d5f9332fee26d", "Fish Audio", "Диктор с Эмоциями"],
  ["fish:81f9df7109dd4dbf8c0247e0f41a44eb", "Fish Audio", "Диктор три к"],
  ["fish:209ea600d4d84416bea79c7edbee3dd0", "Fish Audio", "Молодой Диктор"],
  ["fish:b49372e76d904482bc7f96510f29bcbc", "Fish Audio", "Московский Диктор"],
  ["fish:4ce176b9b55841b8b172028fb65a9e2c", "Fish Audio", "Русский Диктор"],
  ["fish:0214641f0a874c629aa40a63bf02355d", "Fish Audio", "Весёлый диктор"],
  ["fish:521a89484b3a4309a1e434c7f86866bc", "Fish Audio", "Опытный Диктор"],
  ["fish:96aa1135ecef4832b5508cd6d356ece1", "Fish Audio", "Диктор приключений"],
  ["fish:59ee42b9946547e1ad0bcfb58ecc9f7e", "Fish Audio", "Уверенный Диктор"],
  ["fish:475ca3267696414393d921734201fc87", "Fish Audio", "Спокойный Диктор"],
  ["fish:ab167fe5fd8b4840a967cfe01e206621", "Fish Audio", "Диктор Суперфорсаж"],
  ["fish:d7d547d835174708a2a6feb1af5d522b", "Fish Audio", "Диктор из ЗБ"],
  ["fish:1ebbd60053b7446789f99beb35a1ec02", "Fish Audio", "Диктор три кота"],
  ["fish:88b5c796d3cc4f169fae6d6527357c3b", "Fish Audio", "Ясный Женский Голос"],
  ["fish:f2e2544810dc463d8625d863ede527e8", "Fish Audio", "Спокойный Мужчина"],
  ["fish:682f9e9fa02d47c1a9b15115038fa0ef", "Fish Audio", "Женский"],
  ["fish:a5d401aa54b24387815b05e80403bffe", "Fish Audio", "Омни 2 Спокойный женский"],
  ["fish:325b3d57cb93411a84f5d0c4e8635fbd", "Fish Audio", "Омни 1 Тёплый женский"],
  ["fish:5388df9875cb4ac0a047dbe3d71e5480", "Fish Audio", "Девочка"],
  ["fish:4275826c235c4f8793600073b7b6fe71", "Fish Audio", "sidorovich"],
  ["fish:2cb87b3ee8744407b305abd24a91aa17", "Fish Audio", "Денис"],
  ["fish:718645303feb47a38174f5cb28a801f5", "Fish Audio", "Галыгин"],
  ["fish:8703dcb8a7154e519def471193998e50", "Fish Audio", "Кейн ярость"],
  ["fish:8d04f88162664524b70031f9db8b5838", "Fish Audio", "бог2"],
  ["fish:932db81a2fb2468488e2fafcfd3dc6b2", "Fish Audio", "Мегатрон (G1)"],
  ["fish:3bbb659fdeae4bf0bf450d590f553488", "Fish Audio", "padkradili"],
  ["fish:c04487339e5743d5b471762602b57136", "Fish Audio", "Дилан"],
  ["fish:390f658ed27f4a78afead675f6d7812a", "Fish Audio", "Тай"],
  ["fish:8f896275ec0b4037a299fc9a60d7347e", "Fish Audio", "1"],
  ["fish:8d8998f9eb514ed093d286f7dab5f5b6", "Fish Audio", "Ann"],
  ["fish:e907ca2401fc479fb89a158301e4419b", "Fish Audio", "Венди"],
  ["fish:b31e4807ac8e4f72b8de8026574b55ea", "Fish Audio", "hugo"],
  ["fish:f640c53c664d464fafbb805b79fb7584", "Fish Audio", "temp_audio_992"],
  ["fish:cfebce172b384173bf6f2f817e678864", "Fish Audio", "Охранник"],
  ["fish:e3cee26f7ff54601930a0d38e62a73ba", "Fish Audio", "Голос 1"],
  ["fish:88946b1c20434ad0988bb34beace78b6", "Fish Audio", "Рон Уизли"],
  ["fish:0269a54acce748d9828a34b8f7205b0d", "Fish Audio", "Сливка Пудинг"],
  ["fish:e2df8fbb3b4844e2b126b81e9b819596", "Fish Audio", "Заяц 3"],
  ["fish:177b05ef380241f287c34927b0968a84", "Fish Audio", "аннет"],
  ["fish:65e166eb4dec43299011803019864ee3", "Fish Audio", "Dexter Morgan"],
  ["fish:b2addf4fc03540aaad871b7cafca99fa", "Fish Audio", "Выразительный Мужской Голос"],
  ["fish:8204d7045aac4bc1a03bbe29abe8d0fe", "Fish Audio", "Весёлый Диктор"],
  ["fish:41cba55948ba41dd91cb168c9bd609c5", "Fish Audio", "Нежный Мелодичный Голос"],
  ["fish:9e0f6d31f2584985bd591e6c2b09d1a1", "Fish Audio", "Сидорович"],
];
const ALL_VOICES = VOICES.concat(FISH_VOICES);
// общее избранное голосов (отмечает администратор, видят все); хранится на сервере, копия в телефоне
let VOICE_FAVS = (() => { try { return store.get("voiceFavs") || []; } catch (_) { return []; } })();
let VOICE_FAVS_T = 0;
async function loadVoiceFavs() {
  if (Date.now() - VOICE_FAVS_T < 60000 || !SESSION) return;
  VOICE_FAVS_T = Date.now();
  try {
    const r = await fetch(CFG.proxy + "/voice-favs", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: SESSION.user, password: SESSION.password }) });
    const d = await r.json();
    if (!r.ok || !Array.isArray(d.favs)) return;
    const changed = JSON.stringify(d.favs) !== JSON.stringify(VOICE_FAVS);
    VOICE_FAVS = d.favs; store.set("voiceFavs", VOICE_FAVS);
    if (changed && !$("#voice-box").hidden && !$("#screen-settings").hidden) openSettings();
  } catch (_) {}
}
function voiceLabel(v) { const f = ALL_VOICES.find((x) => x[0] === v); return f ? (f[2] || f[0]) : v; }
function userVoice() {
  return (SESSION && store.get("voice:" + SESSION.user)) || me().voice || (CFG.voice || {}).name || "Algieba";
}
// один и тот же кусок не запрашиваем дважды: чтение вслух и видео ждут общий запрос
const TTS_INFLIGHT = new Map();
// диалоги читает облегчённая модель (дешевле на треть), ролики — полная (живее интонация)
function ttsDialogModel() { return (CFG.voice || {}).dialogModel || "gemini-3.8-flash-lite-tts"; }
function ttsVideoModel() { return (CFG.voice || {}).videoModel || "gemini-3.8-flash-tts"; }
async function ttsBlob(chunk, voice, model, purpose) {
  voice = voice || userVoice(); model = model || ttsDialogModel();
  // бесплатный тариф читает диалоги другим голосом (Cloud TTS), поэтому его звук хранится под своим ключом;
  // остальным ключ как до v140, а записи v140-v141 с префиксом d2| больше не используются
  const key = purpose !== "video" && PLAN && PLAN.plan === "free" ? "c|" + ttsKey(chunk, voice, model) : ttsKey(chunk, voice, model);
  let blob = TTS_MEM.get(key) || await ADB.get(key);
  if (blob) { TTS_MEM.set(key, blob); return blob; }
  if (TTS_INFLIGHT.has(key)) return TTS_INFLIGHT.get(key);
  const p = ttsLoad(chunk, voice, model, purpose).then((b) => {
    // запасной голос (когда основной упёрся в лимит) не запоминаем — в следующий раз запишется основным
    if (!b._backup) { TTS_MEM.set(key, b); ADB.put(key, b); }
    return b;
  }).finally(() => TTS_INFLIGHT.delete(key));
  TTS_INFLIGHT.set(key, p);
  return p;
}
async function ttsFetch(chunk, voice) { return URL.createObjectURL(await ttsBlob(chunk, voice)); }
// Не больше двух запросов озвучки одновременно — у Google лимит в минуту
let TTS_ACTIVE = 0;
const TTS_WAIT = [];
async function ttsSlot() {
  if (TTS_ACTIVE < 2) { TTS_ACTIVE++; return; }
  await new Promise((r) => TTS_WAIT.push(r));
  TTS_ACTIVE++;
}
function ttsRelease() { TTS_ACTIVE--; const n = TTS_WAIT.shift(); if (n) n(); }
async function ttsLoad(chunk, voice, model, purpose) {
  await ttsSlot();
  try {
    for (let attempt = 0; ; attempt++) {
      try { return await ttsLoadOnce(chunk, voice, model, purpose); }
      catch (err) {
        // лимит в минуту: один раз ждём, сколько просит Google (не дольше 25 секунд), и пробуем снова
        if (err.retryAfter && attempt === 0 && err.retryAfter <= 25) { await new Promise((r) => setTimeout(r, err.retryAfter * 1000)); continue; }
        // обрыв связи или зависший запрос — ещё одна попытка
        if (err.network && attempt === 0) { await new Promise((r) => setTimeout(r, 1500)); continue; }
        throw err;
      }
    }
  } finally { ttsRelease(); }
}
async function ttsLoadOnce(chunk, voice, model, purpose) {
  const v = CFG.voice || {};
  // не ждём дольше 70 секунд: сервер сам ждёт лимит до 30 с, плюс озвучка
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 70000);
  let r;
  try {
    r = await fetch(CFG.proxy + "/tts", {
    signal: ctl.signal,
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user: SESSION.user, password: SESSION.password, text: chunk, voice: voice || userVoice(), picked: !!(store.get("voice:" + SESSION.user) || me().voice), model: model || v.model, purpose: purpose || "dialog" }),
    });
  } catch (e) { clearTimeout(timer); const er = new Error(ctl.signal.aborted ? "Голос Gemini не ответил вовремя" : "Нет связи с сервером озвучки"); er.network = true; throw er; }
  if (r.status === 501) GEMINI_OFF = true;
  if (!r.ok) {
    clearTimeout(timer);
    const d = await r.json().catch(() => ({}));
    const e = new Error(d.error || "Голос Gemini недоступен");
    if (r.status === 429) e.retryAfter = Math.max(3, Number(d.retryAfter) || 20);
    throw e;
  }
  let b;
  try { b = await r.blob(); } catch (e) { const er = new Error("Озвучка пришла не полностью"); er.network = true; throw er; } finally { clearTimeout(timer); }
  const used = r.headers.get("X-TTS-Model") || "";
  if (used.startsWith("backup:")) b._backup = used;
  // бесплатный тариф: запасной звук (не Cloud TTS) под ключом Cloud не запоминаем
  if (purpose !== "video" && PLAN && PLAN.plan === "free" && r.headers.get("X-TTS-Path") === "gemini") b._backup = "gemini";
  return b;
}

// Первый кусок ответа — по тем же правилам, что и при чтении (50–260 символов, до конца предложения)
function firstChunk(t, final) {
  if (t.length < 50) return final && t.trim() ? t : null;
  const re = /[.!?…]+["»)]*\s+/g;
  let end = -1, m;
  while ((m = re.exec(t))) { const e = m.index + m[0].length; if (e <= 260 || end < 0) end = e; if (e >= 260) break; }
  if (end >= 50) return t.slice(0, end);
  return final ? t : null;
}

class Speaker {
  constructor() {
    this.full = ""; this.used = 0; this.queue = []; this.ended = false;
    this.stopped = false; this.audio = null; this.wake = null; this.count = 0;
    this.paused = false; this.owner = null; this.resumeWait = null; this.fallback = null; this.all = [];
    SPEAKER = this;
    this.run();
  }
  setOwner(btn) { this.owner = btn; setSpeakBtn(btn, this.paused ? "paused" : "playing"); }
  pause() {
    this.paused = true;
    if (this.audio) this.audio.pause();
    if (this.fallback) this.fallback.pause();
    setSpeakBtn(this.owner, "paused");
  }
  resume() {
    this.paused = false;
    if (this.audio) this.audio.play().catch(() => {});
    if (this.fallback) this.fallback.resume();
    if (this.resumeWait) { const r = this.resumeWait; this.resumeWait = null; r(); }
    setSpeakBtn(this.owner, "playing");
  }
  setRate(r) { if (this.audio) this.audio.playbackRate = r; }
  // full — весь текст ответа на данный момент (растёт, пока Claude пишет)
  push(full) { this.full = full; this.cut(false); }
  end() { this.ended = true; this.cut(true); }
  cut(final) {
    const t = plain(this.full);
    let rest = t.slice(this.used);
    for (;;) {
      // первый кусок короткий (голос стартует быстрее), остальные крупные (меньше пауз)
      const first = this.count === 0;
      // крупные куски Gemini озвучивает слишком долго и соединение обрывается — держим до 450 символов
      const min = first ? 50 : 150, max = first ? 260 : 450;
      if (!final && rest.length < (first ? min : 520)) break;
      const re = /[.!?…]+["»)]*\s+/g;
      let end = -1, m;
      while ((m = re.exec(rest))) {
        const e = m.index + m[0].length;
        if (e <= max || end < 0) end = e;
        if (e >= max) break;
      }
      if (end < 0 || (!final && end < min)) {
        if (final && rest.trim()) { this.add(rest); this.used = t.length; }
        break;
      }
      this.add(rest.slice(0, end)); this.used += end; rest = rest.slice(end);
    }
    // будим очередь, только когда есть что читать или текст закончился
    if (this.wake && (this.queue.length || this.ended)) { const w = this.wake; this.wake = null; w(); }
  }
  // каждый кусок сразу отправляем на озвучку — пока звучит первый, остальные уже готовятся
  add(chunk) {
    if (!chunk.trim()) return;
    const item = { text: chunk, p: dialogGemini() ? ttsFetch(chunk) : null };
    if (item.p) item.p.catch(() => {});
    this.queue.push(item); this.all.push(chunk); this.count++;
  }
  // повтор: режем текст так же, как в прошлый раз, чтобы взять звук из кэша
  preset(full, chunks) {
    this.full = full;
    const t = plain(full);
    let pos = 0;
    for (const c of chunks) { if (c.length > 480 || t.slice(pos, pos + c.length) !== c) break; this.add(c); pos += c.length; }
    this.used = pos;
  }
  next() {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    if (this.ended || this.stopped) return Promise.resolve(null);
    return new Promise((res) => { this.wake = () => res(this.next()); });
  }
  async run() {
    let item = await this.next();
    while (item && !this.stopped) {
      let url;
      try { url = await item.p; }
      catch (_) {
        // одна повторная попытка, прежде чем переходить на голос телефона
        if (this.stopped) return;
        try { url = await ttsFetch(item.text); } catch (e) { item.err = e; }
      }
      if (!url) {
        const err = item.err;
        if (this.stopped) return;
        toast((err && err.message ? err.message : "Голос Gemini недоступен") + " — читаю голосом телефона");
        // Gemini не ответил — дочитываем встроенным голосом
        const left = [item.text, ...this.queue.map((q) => q.text)].join(" ");
        this.queue = [];
        this.fallback = new BrowserSpeaker(true);
        this.fallback.onDone = () => this.finish();
        this.fallback.push(left); this.fallback.end();
        if (this.paused) this.fallback.pause();
        return;
      }
      if (this.stopped) { URL.revokeObjectURL(url); return; }
      if (this.paused) await new Promise((r) => (this.resumeWait = r));
      if (this.stopped) { URL.revokeObjectURL(url); return; }
      await new Promise((res) => {
        this.audio = audioFor(url);
        this.audio.playbackRate = RATE;
        this.audio.onended = this.audio.onerror = () => { URL.revokeObjectURL(url); res(); };
        this.audio.play().catch(() => res());
      });
      this.audio = null;
      item = await this.next();
    }
    this.finish();
  }
  finish() { if (SPEAKER === this) SPEAKER = null; if (!this.stopped) setSpeakBtn(this.owner, "idle"); }
  stop() {
    this.stopped = true;
    setSpeakBtn(this.owner, "idle");
    if (this.fallback) this.fallback.stop();
    if (this.resumeWait) { const r = this.resumeWait; this.resumeWait = null; r(); }
    if (this.audio) { try { this.audio.pause(); } catch (_) {} }
    if (this.wake) { const w = this.wake; this.wake = null; w(); }
    if (SPEAKER === this) SPEAKER = null;
  }
}

// Встроенный голос телефона — с тем же управлением (пауза, скорость)
class BrowserSpeaker {
  constructor(inner) { this.text = ""; this.paused = false; this.owner = null; this.onDone = null; this.inner = inner; if (!inner) SPEAKER = this; }
  setOwner(btn) { this.owner = btn; setSpeakBtn(btn, "playing"); }
  push(full) { this.text = plain(full); }
  end() {
    browserSpeak(this.text, () => {
      if (!this.inner && SPEAKER === this) SPEAKER = null;
      setSpeakBtn(this.owner, "idle");
      if (this.onDone) this.onDone();
    });
  }
  pause() { this.paused = true; if ("speechSynthesis" in window) speechSynthesis.pause(); setSpeakBtn(this.owner, "paused"); }
  resume() { this.paused = false; if ("speechSynthesis" in window) speechSynthesis.resume(); setSpeakBtn(this.owner, "playing"); }
  setRate() {}
  stop() { if ("speechSynthesis" in window) speechSynthesis.cancel(); setSpeakBtn(this.owner, "idle"); if (!this.inner && SPEAKER === this) SPEAKER = null; }
}

function browserSpeak(t, onEnd) {
  if (!("speechSynthesis" in window)) { if (onEnd) onEnd(); return; }
  const voices = speechSynthesis.getVoices();
  const ru = voices.find((v) => v.lang === SR_LANG() && /google|natural|online/i.test(v.name)) || voices.find((v) => v.lang?.startsWith(LANG));
  // длинный текст читаем кусками — иначе на Android обрывается
  const chunks = splitText(t, 220);
  chunks.forEach((c, i) => {
    const u = new SpeechSynthesisUtterance(c);
    u.lang = SR_LANG();
    if (ru) u.voice = ru;
    u.rate = 0.95 * RATE;
    if (i === chunks.length - 1 && onEnd) u.onend = onEnd;
    speechSynthesis.speak(u);
  });
}
function stopSpeaking() {
  if (SPEAKER) { SPEAKER.stop(); SPEAKER = null; }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => {};

/* ===== Мини-разметка ответов ===== */
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}
// Обычный текст ответа — как на экране: без звёздочек и решёток, с номерами и точками списков
function mdText(src) {
  return String(src)
    .replace(/```[^\n]*\n?([\s\S]*?)(```|$)/g, "$1")
    .split("\n").map((l) => l
      .replace(/^#{1,6}\s+/, "")
      .replace(/^(\s*)[-*]\s+/, "$1• ")
      .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1 ($2)"))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
async function copyRich(src) {
  const plainText = mdText(src);
  try {
    if (window.ClipboardItem && navigator.clipboard.write) {
      const html = `<meta charset="utf-8"><div>${md(src)}</div>`;
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plainText], { type: "text/plain" }),
      })]);
      return;
    }
  } catch (_) {}
  await navigator.clipboard.writeText(plainText);
}
function md(src) {
  const blocks = [];
  src = esc(src).replace(/```[^\n]*\n?([\s\S]*?)(```|$)/g, (_, code) => { blocks.push(code); return `\u0000${blocks.length - 1}\u0000`; });
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  src.split("\n").forEach((line) => {
    let m;
    if ((m = line.match(/^\u0000(\d+)\u0000$/))) { closeList(); out.push(`<pre><code>${blocks[m[1]]}</code></pre>`); }
    else if ((m = line.match(/^#{1,6}\s+(.*)/))) { closeList(); out.push(`<h3>${inline(m[1])}</h3>`); }
    else if ((m = line.match(/^\s*[-*•]\s+(.*)/))) { if (list !== "ul") { closeList(); out.push('<ul class="mk">'); list = "ul"; } out.push(`<li><span class="mk-n">•</span><span>${inline(m[1])}</span></li>`); }
    else if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)/))) { if (list !== "ol") { closeList(); out.push('<ol class="mk">'); list = "ol"; } out.push(`<li><span class="mk-n">${m[1]}.</span><span>${inline(m[2])}</span></li>`); }
    else if (!line.trim()) { closeList(); }
    else { closeList(); out.push(`<p>${inline(line)}</p>`); }
  });
  closeList();
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => `<pre><code>${blocks[i]}</code></pre>`);
}

/* ===== Быстрое прослушивание начала ответа по нажатию на эмодзи разговора ===== */
let SNIPPET = null;
function stopSnippet() {
  if (!SNIPPET) return;
  try { SNIPPET.audio && SNIPPET.audio.pause(); } catch (_) {}
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  SNIPPET.btn.classList.remove("playing");
  SNIPPET = null;
}
// полная модель хранится под старым ключом — уже записанная озвучка пригодится роликам
function ttsKey(chunk, voice, model) {
  model = model || ttsDialogModel();
  return [voice || userVoice(), model === ttsVideoModel() ? "" : model, chunk.trim()].join("|");
}
async function ttsHas(chunk, model) {
  const key = ttsKey(chunk, undefined, model);
  return TTS_MEM.has(key) || !!(await ADB.get(key));
}
async function playSnippet(chat, btn) {
  const was = SNIPPET && SNIPPET.btn === btn;
  stopSnippet();
  stopSpeaking();
  if (was) return;
  const last = [...chat.messages].reverse().find((m) => m.role === "assistant");
  if (!last) { toast("В этом разговоре пока нет ответа"); return; }
  const first = (last.tts && last.tts[0]) || firstChunk(plain(textOf(last)), true);
  if (!first) return;
  const me_ = { btn, audio: null };
  SNIPPET = me_;
  btn.classList.add("playing");
  const done = () => { if (SNIPPET === me_) { btn.classList.remove("playing"); SNIPPET = null; } };
  if (!dialogGemini()) { browserSpeak(first, done); return; }
  // всё, что уже записано подряд с начала, играем целиком; иначе — только первую фразу
  let parts = [first];
  if (last.tts && last.tts.length > 1) {
    parts = [];
    for (const c of last.tts) { if (await ttsHas(c)) parts.push(c); else break; }
    if (!parts.length) parts = [first];
  }
  try {
    for (const part of parts) {
      const url = await ttsFetch(part);
      if (SNIPPET !== me_) return;
      me_.audio = audioFor(url);
      me_.audio.playbackRate = RATE;
      await new Promise((res, rej) => {
        me_.audio.onended = res;
        me_.audio.onerror = rej;
        me_.audio.onpause = () => { if (SNIPPET !== me_) res(); };
        me_.audio.play().catch(rej);
      });
      if (SNIPPET !== me_) return;
    }
    done();
  } catch (err) {
    if (SNIPPET !== me_) return;
    browserSpeak(first, done);
  }
}

/* ===== Образцы голосов: общие для всех, хранятся на сервере ===== */
async function sampleUrl(voice) {
  const key = "sample|" + voice + (LANG === "en" ? "|en" : "");
  let blob = TTS_MEM.get(key) || await ADB.get(key);
  if (!blob) {
    let r = await fetch(CFG.proxy + "/sample?voice=" + encodeURIComponent(voice) + (LANG === "en" ? "&lang=en" : "")).catch(() => null);
    if (!r || !r.ok) {
      // образца ещё нет — создаём его (один раз для всех)
      await ttsSlot();
      try {
        r = await fetch(CFG.proxy + "/sample", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user: SESSION.user, password: SESSION.password, voice, lang: LANG }),
        });
      } finally { ttsRelease(); }
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        const e = new Error(d.error || "Не удалось загрузить голос");
        if (r.status === 429) e.retryAfter = Math.max(3, Number(d.retryAfter) || 20);
        throw e;
      }
    }
    blob = await r.blob();
    TTS_MEM.set(key, blob);
    ADB.put(key, blob);
  }
  return URL.createObjectURL(blob);
}

async function prepareAllSamples(btn) {
  btn.disabled = true;
  let have = [];
  try { have = (await fetch(CFG.proxy + "/samples").then((r) => r.json())).have || []; } catch (_) {}
  const todo = VOICES.map((v) => v[0]).filter((n) => !have.includes(n));
  let done = VOICES.length - todo.length;
  btn.textContent = `Готово ${done} из ${VOICES.length}`;
  for (const name of todo) {
    for (let attempt = 0; attempt < 4; attempt++) {
      try { await sampleUrl(name); done++; break; }
      catch (err) { if (err.retryAfter) await new Promise((r) => setTimeout(r, err.retryAfter * 1000)); else break; }
    }
    btn.textContent = `Готово ${done} из ${VOICES.length}`;
    // не больше 8 в минуту — чтобы не упереться в лимит Google
    await new Promise((r) => setTimeout(r, 7500));
  }
  btn.textContent = done === VOICES.length ? "Все образцы готовы ✓" : `Готово ${done} из ${VOICES.length} — нажмите ещё раз`;
  btn.disabled = done === VOICES.length;
}

/* ===== Настройки ===== */
$("#btn-settings").onclick = openSettings;
$("#settings-back").onclick = navBack;
let PREVIEW = null;
function stopPreview() {
  if (PREVIEW) { try { PREVIEW.pause(); } catch (_) {} PREVIEW = null; }
  document.querySelectorAll(".voice-play").forEach((b) => (b.textContent = "▶"));
}
function openSettings() {
  stopSpeaking();
  show("screen-settings");
  // строка версии внизу настроек (создаётся здесь, чтобы была и при разметке прежней версии)
  try {
    let ver = document.querySelector("#app-ver");
    if (!ver) { ver = el("p", "app-ver"); ver.id = "app-ver"; const main = document.querySelector("#screen-settings main") || document.querySelector("#screen-settings"); main.append(ver); }
    ver.textContent = T(`Версия ${APP_VER}`);
  } catch (_) {}
  renderAcct(); loadPlan().then(renderAcct);
  const list = $("#voice-list");
  list.innerHTML = "";
  const cur = userVoice();
  document.querySelectorAll("#lang-seg button").forEach((b) => {
    b.classList.toggle("on", b.dataset.lang === LANG);
    b.onclick = () => { store.set("lang:" + SESSION.user, b.dataset.lang); setLang(b.dataset.lang); };
  });
  document.querySelectorAll("#live-seg button").forEach((b) => {
    b.classList.toggle("on", b.dataset.model === liveModel());
    b.onclick = () => { store.set("liveModel:" + SESSION.user, b.dataset.model); document.querySelectorAll("#live-seg button").forEach((x) => x.classList.toggle("on", x === b)); };
  });
  const vt = $("#voice-toggle"), vb = $("#voice-box");
  const curDesc = (ALL_VOICES.find((x) => x[0] === cur) || [])[1] || "";
  vt.innerHTML = `<span>🎙 ${esc(voiceLabel(cur))}</span><span class="vdesc">${esc(curDesc)}</span><span class="vt-arrow">${vb.hidden ? "Выбрать ›" : "Свернуть ˄"}</span>`;
  vt.setAttribute("aria-expanded", String(!vb.hidden));
  vt.onclick = () => { vb.hidden = !vb.hidden; if (vb.hidden) stopPreview(); openSettings(); };
  const favs = VOICE_FAVS.filter((v) => ALL_VOICES.some((x) => x[0] === v));
  const rows = favs.map((v) => ["★fav", ALL_VOICES.find((x) => x[0] === v)])
    .concat(ALL_VOICES.map((x) => [x[0] === FISH_VOICES[0][0] ? "fish" : "", x]));
  if (favs.length) { const g = el("li", "voice-group"); g.textContent = "⭐ Избранное"; list.append(g); }
  let favEnded = !favs.length;
  rows.forEach(([grp, [name, desc, label]]) => {
    if (!favEnded && grp !== "★fav") { favEnded = true; const g = el("li", "voice-group"); g.textContent = "Голоса Gemini"; list.append(g); }
    if (grp === "fish") { const g = el("li", "voice-group"); g.textContent = "Голоса Fish Audio"; list.append(g); }
    const li = el("li", "voice" + (name === cur ? " on" : ""));
    const pick = el("button", "voice-pick");
    pick.innerHTML = `<span class="vname">${esc(label || name)}</span><span class="vdesc">${esc(desc)}</span>${name === cur ? '<span class="vcheck">✓</span>' : ""}`;
    pick.onclick = () => { store.set("voice:" + SESSION.user, name); openSettings(); toast("Голос выбран: " + (label || name)); };
    const play = el("button", "icon-btn voice-play");
    play.textContent = "▶";
    play.setAttribute("aria-label", "Послушать голос " + (label || name));
    play.onclick = async () => {
      const was = play.textContent;
      stopPreview();
      if (was !== "▶") return;
      play.textContent = "⏳";
      try {
        const url = await sampleUrl(name);
        if (play.textContent !== "⏳") return;
        PREVIEW = audioFor(url);
        PREVIEW.playbackRate = RATE;
        play.textContent = "⏹";
        PREVIEW.onended = () => { play.textContent = "▶"; PREVIEW = null; };
        PREVIEW.play().catch(() => (play.textContent = "▶"));
      } catch (err) {
        play.textContent = "▶";
        toast(err && err.message ? err.message : "Не удалось загрузить голос");
      }
    };
    li.append(pick);
    if (me().admin) {
      const star = el("button", "icon-btn voice-fav");
      const isFav = VOICE_FAVS.includes(name);
      star.textContent = isFav ? "★" : "☆";
      star.setAttribute("aria-label", (isFav ? "Убрать из избранного " : "В избранное ") + (label || name));
      star.onclick = async () => {
        star.disabled = true;
        try {
          const r = await fetch(CFG.proxy + "/voice-favs", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user: SESSION.user, password: SESSION.password, action: "toggle", voice: name }) });
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || "Не получилось");
          VOICE_FAVS = d.favs || []; store.set("voiceFavs", VOICE_FAVS);
          toast(VOICE_FAVS.includes(name) ? "Добавлено в избранное у всех" : "Убрано из избранного");
          openSettings();
        } catch (err) { star.disabled = false; toast(err.message || "Не получилось"); }
      };
      li.append(star);
    }
    li.append(play);
    list.append(li);
  });
  loadVoiceFavs();
  const prep = $("#prep-samples");
  prep.hidden = !me().admin;
  if (!prep.disabled) { prep.textContent = "Подготовить все образцы голосов"; prep.onclick = () => prepareAllSamples(prep); }
  const pBox = $("#set-personal");
  pBox.checked = personalOn();
  pBox.onchange = () => store.set("personal:" + SESSION.user, pBox.checked);
  $("#btn-profile").onclick = openProfile;
  const sfxBox = $("#set-sfx"); sfxBox.checked = sfxOn(); sfxBox.onchange = () => store.set("sfx:" + SESSION.user, sfxBox.checked);
  musicList().then((list) => {
    const sel = $("#set-music"); sel.innerHTML = "";
    [["auto", T("Подбирать само")], ["off", T("Без музыки")], ...list.map((t) => [t.id, `${t.icon || "🎵"} ${LANG === "en" && t.title_en ? t.title_en : t.title}`])].forEach(([v, l]) => { const o = el("option"); o.value = v; o.textContent = l; sel.append(o); });
    sel.value = musicPref(); if (sel.value !== musicPref()) sel.value = "auto";
    sel.onchange = () => { store.set("music:" + SESSION.user, sel.value); stopPreview(); $("#music-play").textContent = "▶"; };
    $(".music-row").hidden = !list.length;
    // громкость музыки: 100% — обычная, 0% — без музыки, до 200% — громче
    const vr = $("#set-music-vol"), vv = $("#music-vol-val");
    vr.value = musicVol(); vv.textContent = musicVol() + "%";
    vr.oninput = () => { vv.textContent = vr.value + "%"; store.set("musicVol:" + SESSION.user, +vr.value); if (PREVIEW) PREVIEW.volume = Math.min(1, +vr.value / 200); };
    const pb = $("#music-play");
    pb.onclick = () => {
      const was = pb.textContent; stopPreview(); if (was !== "▶") { pb.textContent = "▶"; return; }
      const t = list.find((x) => x.id === sel.value) || list[0]; if (!t) return;
      PREVIEW = audioFor(musicSrc(t)); PREVIEW.playbackRate = 1; PREVIEW.volume = Math.min(1, musicVol() / 200); pb.textContent = "⏹";
      PREVIEW.onended = () => { pb.textContent = "▶"; PREVIEW = null; };
      PREVIEW.play().catch(() => (pb.textContent = "▶"));
    };
  });
  const outroBox = $("#set-outro");
  outroBox.checked = videoOutroOn();
  outroBox.onchange = () => store.set("outro:" + SESSION.user, outroBox.checked);
  $("#creative-block").hidden = !creativeAllowed();
  if (creativeAllowed()) {
    const lg = store.get("creativeLog:" + SESSION.user);
    $("#creative-log").textContent = lg ? `Последний творческий ролик (${new Date(lg.at).toLocaleString(LOCALE())}, ${lg.model.includes("opus") ? "Opus" : "Sonnet"}):\n` + lg.steps.join("\n") : "";
    // выбор модели и журнал — только тем, кто разбирается (администратор и Vie)
    const adv = !!(me().admin || me().creative);
    $("#creative-log").hidden = !adv;
    // выбор стиля ролика на виду (у остальных он только в ⋯ внутри разговора)
    const sb = $("#set-style");
    sb.hidden = !(me().admin || me().creative || me().videoAsk);
    if (!sb.hidden) {
      const nameIt = () => { sb.textContent = "🎨 " + T("Стиль ролика") + ": " + styleDisplayName(creativeStyle() || ""); };
      nameIt(); loadStylesCached().then(nameIt).catch(() => {});
      sb.onclick = () => openStyleDemo();
    }
    const cr = $("#set-creative");
    cr.closest(".set-row").hidden = true; // переключатель «простое видео» убран: ролики только творческие
    cr.checked = creativePref();
    cr.onchange = () => store.set("creative:" + SESSION.user, cr.checked);
  }
  document.querySelectorAll("#rate-seg button").forEach((b) => {
    b.classList.toggle("on", Number(b.dataset.rate) === RATE);
    b.onclick = () => {
      RATE = Number(b.dataset.rate);
      store.set("rate", RATE);
      $("#rate-btn").textContent = rateLabel();
      document.querySelectorAll("#rate-seg button").forEach((x) => x.classList.toggle("on", x === b));
    };
  });
}

/* ===== Экран «Обо мне» ===== */
let PF_FORM = "";
function openProfile() {
  stopPreview();
  show("screen-profile");
  const pf = profile();
  $("#pf-name").value = pf.name;
  $("#pf-about").value = pf.about;
  $("#pf-style").value = pf.style;
  PF_FORM = pf.form;
  document.querySelectorAll("#pf-form button").forEach((b) => {
    b.classList.toggle("on", b.dataset.form === PF_FORM);
    b.onclick = () => { PF_FORM = b.dataset.form; document.querySelectorAll("#pf-form button").forEach((x) => x.classList.toggle("on", x === b)); };
  });
}
$("#profile-back").onclick = navBack;
$("#pf-save").onclick = () => {
  store.set("profile:" + SESSION.user, {
    name: $("#pf-name").value.trim() || me().name,
    form: PF_FORM,
    about: $("#pf-about").value.trim(),
    style: $("#pf-style").value.trim(),
  });
  toast("Сохранено — Claude будет это учитывать");
  openSettings();
};

/* ===== Установка на рабочий стол ===== */
let INSTALL_EVT = null;
const IS_IOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
function isStandalone() { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; }
function updateInstall() {
  const can = !isStandalone() && (INSTALL_EVT || IS_IOS);
  document.querySelectorAll(".install-btn").forEach((b) => (b.hidden = !can));
  const m = $("#mascot"); if (m) { m.hidden = !!can; if (can) $("#mascot-tip").hidden = true; m.classList.toggle("first", !can && !store.get("tipsClicks")); }
}
/* ===== Логотип-помощник: советы по нажатию, иногда шевелится ===== */
const TIPS = () => [
  LL("Нажмите <b>🎬 Видео</b> под ответом, и я сделаю из него ролик с голосом и музыкой.", "Tap <b>🎬 Video</b> under an answer and I'll turn it into a clip with voice and music."),
  LL("Можно не печатать: нажмите <b>🎤</b> и скажите вопрос голосом.", "No need to type: tap <b>🎤</b> and just say your question."),
  LL("Сфотографируйте лекарство, квитанцию или письмо и спросите, что это значит.", "Take a photo of a medicine, a bill or a letter and ask what it means."),
  LL("В <b>⭐ Помощниках</b> есть готовые режимы: что приготовить, подарок, переводчик и другие.", "<b>⭐ Helpers</b> have ready modes: what to cook, gift ideas, translator and more."),
  LL("Ролик можно отправить по ссылке. Вы увидите, кто посмотрел и что ответил.", "You can send a video by link and see who watched it and what they replied."),
  LL("Сделайте видеооткрытку ко дню рождения: помощник <b>Видео-открытка</b>.", "Make a birthday video card with the <b>Video card</b> helper."),
  LL("Голос, который читает ответы, можно поменять в <b>⚙️ Настройках</b>.", "You can change the reading voice in <b>⚙️ Settings</b>."),
  LL("Не поняли ответ? Напишите «объясни проще», и я перескажу понятнее.", "Didn't get an answer? Say \"explain simpler\" and I'll rephrase."),
  LL("Перед покупкой спросите: «стоит ли брать?» и пришлите фото товара.", "Before buying, ask \"is it worth it?\" and send a photo of the item."),
  LL("Пришло подозрительное сообщение? Перешлите его мне, проверю, не мошенники ли.", "Got a suspicious message? Send it to me and I'll check if it's a scam."),
  LL("Все ваши ролики собраны в разделе <b>Ролики</b> на главном экране.", "All your videos are in <b>Videos</b> on the home screen."),
  LL("Задайте вопрос на любом языке, отвечу на нём же.", "Ask in any language and I'll answer in it."),
  LL("Хотите просто поболтать? Так и напишите: «давай поговорим».", "Just want to chat? Say so: \"let's talk\"."),
];
// расширенные советы: что ещё можно попросить у Claude (показываются после основных)
const TIPS_MORE = () => [
  LL("Сфотографируйте, что лежит в холодильнике, и спросите, что из этого приготовить.", "Take a photo of your fridge and ask what you can cook from it."),
  LL("Пришлите фото растения, и я подскажу, что это и как за ним ухаживать.", "Send a photo of a plant and I'll tell you what it is and how to care for it."),
  LL("Пришлите длинный текст или статью и попросите: «перескажи в трёх предложениях».", "Paste a long text and ask: \"summarise it in three sentences\"."),
  LL("Попросите ответ таблицей: так удобно сравнивать цены, тарифы или товары.", "Ask for the answer as a table: handy for comparing prices or products."),
  LL("Скажите «по шагам», и я распишу инструкцию пункт за пунктом.", "Say \"step by step\" and I'll write the instructions point by point."),
  LL("Ответ слишком длинный? Напишите «короче». Мало подробностей? Напишите «подробнее».", "Too long? Say \"shorter\". Not enough detail? Say \"more detail\"."),
  LL("Перед походом к врачу попросите составить список вопросов, чтобы ничего не забыть.", "Before a doctor's visit, ask me to list questions so you don't forget anything."),
  LL("Напишу жалобу, заявление или письмо в любую организацию, вежливо и по делу.", "I can write a complaint or a letter to any organisation, polite and to the point."),
  LL("Сфотографируйте договор и спросите, на что в нём обратить внимание.", "Take a photo of a contract and ask what to watch out for."),
  LL("Придумаю тост или поздравление в стихах для любого праздника.", "I can write a toast or a rhyming greeting for any occasion."),
  LL("Сочиню сказку для внуков, где главный герой носит их имя.", "I can make up a bedtime story starring your grandchild by name."),
  LL("Попросите загадку, викторину или кроссворд, чтобы размять голову.", "Ask for a riddle, a quiz or a crossword to keep your mind sharp."),
  LL("Помогу с домашним заданием ребёнка: объясню тему так, чтобы потом объяснили вы.", "I can help with a child's homework and explain the topic so you can explain it."),
  LL("Хотите выучить язык? Напишите «давай поговорим по-английски», буду поправлять ошибки.", "Learning a language? Say \"let's talk in Spanish\" and I'll correct your mistakes."),
  LL("Подготовлю вас к трудному разговору: сыграю собеседника, а вы потренируетесь.", "I can help you rehearse a hard conversation by playing the other person."),
  LL("Перед собеседованием попросите меня провести пробное интервью.", "Before a job interview, ask me to run a practice interview."),
  LL("Спросите, как настроить что-то в телефоне: шрифт крупнее, звонок громче, Wi-Fi.", "Ask how to set something up on your phone: bigger text, louder ringtone, Wi-Fi."),
  LL("Пришлите скриншот ошибки на телефоне или компьютере, и я подскажу, что делать.", "Send a screenshot of an error and I'll tell you what to do."),
  LL("Составлю меню на неделю и список покупок к нему.", "I can plan a week of meals and a shopping list for it."),
  LL("Рецепт на 4 порции, а вас двое? Попросите пересчитать.", "Recipe for 4 but there are 2 of you? Ask me to scale it."),
  LL("Спросите, чем заменить продукт, которого нет дома.", "Ask what to use instead of an ingredient you don't have."),
  LL("Помогу посчитать: проценты по вкладу, скидку, сколько платить за месяц.", "I can do the maths: interest, discounts, monthly payments."),
  LL("Сравню два товара по фото ценников: что выгоднее за килограмм.", "Send photos of two price tags and I'll tell you which is cheaper per kilo."),
  LL("Помогу спланировать бюджет на месяц и найти, где можно сэкономить.", "I can help plan a monthly budget and find where to save."),
  LL("Составлю маршрут поездки по дням: что посмотреть и где поесть.", "I can plan a trip day by day: what to see and where to eat."),
  LL("Перед поездкой спросите, какие фразы пригодятся на местном языке.", "Before a trip, ask for useful phrases in the local language."),
  LL("Подскажу, что взять с собой в дорогу, санаторий или на дачу.", "I can make a packing list for a trip or a weekend away."),
  LL("Спросите, когда что сажать на огороде и как бороться с вредителями.", "Ask when to plant what in the garden and how to deal with pests."),
  LL("Порекомендую фильм или книгу под настроение: скажите, что вам понравилось раньше.", "I'll suggest a film or a book: tell me what you liked before."),
  LL("Расскажу простыми словами про любую новость или непонятное слово.", "I can explain any news story or unfamiliar word in plain language."),
  LL("Можно спорить: если кажется, что я ошибся, так и напишите, разберёмся.", "Feel free to disagree: if you think I'm wrong, say so and we'll check."),
  LL("Помогу записать воспоминания: задам вопросы, а из ответов получится рассказ.", "I can help write down your memories: I ask questions and turn answers into a story."),
  LL("Придумаю подарок по интересам человека и бюджету.", "I can suggest a gift based on someone's interests and your budget."),
  LL("Напишу отзыв о товаре, враче или магазине по вашим словам.", "I can write a review of a product or a shop from your notes."),
  LL("Проверю текст на ошибки и сделаю его красивее, сохранив ваш смысл.", "I can check a text for mistakes and polish it while keeping your meaning."),
  LL("Подберу упражнения для спины или суставов, которые можно делать дома.", "I can suggest gentle exercises for your back or joints at home."),
  LL("Плохо спится? Спросите, что можно поменять вечером, чтобы засыпать легче.", "Can't sleep? Ask what to change in the evening to fall asleep easier."),
  LL("Спросите про лекарство: как принимать и с чем нельзя совмещать. Решение всё равно за врачом.", "Ask about a medicine: how to take it and what not to mix it with. Your doctor has the final say."),
  LL("Сфотографируйте инструкцию к технике, и я объясню, как ей пользоваться.", "Take a photo of an appliance manual and I'll explain how to use it."),
  LL("Не знаете, как ответить на сообщение? Перешлите его, предложу варианты.", "Not sure how to reply to a message? Send it to me and I'll suggest replies."),
  LL("Помогу с правилами настольной или карточной игры и разберу спорный момент.", "I can explain the rules of a board or card game and settle a dispute."),
  LL("Спросите про историю города, улицы или старой вещи на фото.", "Ask about the history of a town, a street or an old object in a photo."),
  LL("Сделаю план уборки или ремонта по шагам, с материалами и инструментами.", "I can plan a clean-up or a repair step by step, with materials and tools."),
  LL("Помогу разобраться со скидками, кэшбэком и подписками, которые незаметно списывают деньги.", "I can help sort out discounts and subscriptions that quietly take your money."),
  LL("Спросите, как вежливо отказать или попросить о чём-то, подберу слова.", "Ask how to say no politely or ask for a favour, and I'll find the words."),
  LL("Сменилась тема? Начните новый разговор с главного экрана: так я отвечаю точнее.", "Changing topic? Start a new chat from the home screen: my answers are more accurate that way."),
  LL("Прошлые разговоры собраны на главном экране: их можно открыть и продолжить.", "Past chats are on the home screen: open one to continue it."),
  LL("Попросите сделать ролик-поздравление с фотографиями из разговора.", "Ask for a greeting video using the photos from your chat."),
  LL("Сделайте ролик-инструкцию для родных: например, как оплатить квартиру через телефон.", "Make a how-to video for your family, for example how to pay bills on a phone."),
  LL("Просто расскажите, как прошёл день. Я выслушаю и поддержу.", "Just tell me how your day went. I'll listen."),
];
function mascotTip() {
  // сначала основные советы про приложение, потом расширенные про то, что ещё можно попросить
  const base = TIPS(), more = TIPS_MORE();
  let seen = (store.get("tipsSeen") || []).map((x) => (typeof x === "number" ? "b" + x : x));
  let pool = base.map((_, i) => "b" + i).filter((k) => !seen.includes(k));
  if (!pool.length) pool = more.map((_, i) => "x" + i).filter((k) => !seen.includes(k));
  if (!pool.length) { seen = seen.filter((k) => k[0] === "b"); pool = more.map((_, i) => "x" + i); }
  const key = pool[Math.floor(Math.random() * pool.length)];
  seen.push(key); store.set("tipsSeen", seen);
  const tips = key[0] === "b" ? base : more, i = +key.slice(1);
  store.set("tipsClicks", (store.get("tipsClicks") || 0) + 1);
  const box = $("#mascot-tip");
  box.innerHTML = tips[i] + `<span class="m-next">${LL("Нажмите на значок ещё раз для следующего совета", "Tap the logo again for another tip")}</span>`;
  box.hidden = false;
  clearTimeout(mascotTip.t); mascotTip.t = setTimeout(() => (box.hidden = true), 9000);
  const m = $("#mascot"); m.classList.remove("hinting", "first");
  // «говорит»: рот двигается, глаз смотрит на сообщение
  mascotLook(-0.5, 1);
  m.classList.add("talk"); clearTimeout(mascotTip.k);
  mascotTip.k = setTimeout(() => { m.classList.remove("talk"); mascotLook(0, 0); }, 600 + tips[i].length * 22);
}
// куда смотрит глаз: dx, dy от -1 до 1
// глаз сдвигается сильнее, рот следом, но меньше; через паузу всё возвращается на место
function mascotLook(dx, dy, back) {
  const e = document.querySelector("#mascot .m-eye"), m = document.querySelector("#mascot .m-mouth");
  if (e) e.style.transform = `translate(${Math.round(dx * 44)}px, ${Math.round(dy * 36)}px)`;
  if (m) m.style.transform = `translate(${Math.round(dx * 16)}px, ${Math.round(dy * 12)}px)`;
  clearTimeout(mascotLook.t);
  if (back && (dx || dy)) mascotLook.t = setTimeout(() => mascotLook(0, 0), back);
}
function mascotVisible() { const m = $("#mascot"); return !!m && !m.hidden && !document.hidden && curScreen() === "screen-home"; }
function mascotPlay(cls, ms) { const m = $("#mascot"); m.classList.remove(cls); void m.offsetWidth; m.classList.add(cls); setTimeout(() => m.classList.remove(cls), ms); }
document.addEventListener("click", (e) => {
  if (e.target.closest("#mascot")) mascotTip();
  else if (!e.target.closest("#mascot-tip")) { const b = $("#mascot-tip"); if (b) b.hidden = true; }
});
// редкие трюки: толкает имя, крутит шестерёнку, пружинит на линии, кувырок, кружится глаз
/* ===== Трюки логотипа (в своей области, чтобы имена не пересекались с остальным кодом) ===== */
const mascotTrick = (() => {
// ключевые кадры с плавностью внутри каждого отрезка
function A(el, frames, dur, o = {}) { return el.animate(frames.map((f) => ({ easing: o.easing || "ease-in-out", ...f })), { duration: dur, delay: o.delay || 0, fill: o.fill || "none" }); }
function look(c, dx, dy, back) { mascotLook(dx, dy, back); }
function geo(c) {
  const b = c.bar.getBoundingClientRect(), m = c.m.getBoundingClientRect(), g = c.g.getBoundingClientRect();
  const rg = document.createRange(); rg.selectNodeContents(c.n); const n = rg.getBoundingClientRect();
  return { b, m, g, n, cx: m.left - b.left + m.width / 2, cy: m.top - b.top + m.height / 2, toLine: b.bottom - 1 - m.bottom, toName: m.left - n.right - 2, toGear: g.left + g.width * 0.15 - m.right };
}
// частица (эмодзи) от центра логотипа
function fx(c, txt, dx, dy, frames, dur, o = {}) {
  const G = geo(c), s = document.createElement("span"); s.className = "mascot-fx"; s.textContent = txt;
  if (o.size) s.style.fontSize = o.size + "px"; if (o.color) s.style.color = o.color;
  s.style.left = G.cx + dx + "px"; s.style.top = G.cy + dy + "px"; s.style.transform = "translate(-50%,-50%)";
  c.bar.append(s);
  A(s, frames.map((f) => ({ ...f, transform: "translate(-50%,-50%) " + (f.transform || "") })), dur, { delay: o.delay || 0, fill: "both" }).onfinish = () => s.remove();
}
const rise = (h = 34, x = 0) => [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: `translate(${x * 0.3}px,-8px) scale(1)`, offset: 0.2 }, { opacity: 1, transform: `translate(${x * 0.7}px,${-h * 0.7}px)`, offset: 0.7 }, { opacity: 0, transform: `translate(${x}px,${-h}px) scale(.8)` }];
const ORB = "50% 100%";

// приветствие по буквам для «волны»; через 3 секунды текст возвращается как был
function splitName(c) {
  // буквы оборачиваем внутри неразрывных слов, чтобы перенос строк остался прежним
  const html = c.n.innerHTML, t = c.n.textContent;
  c.n.innerHTML = t.split(/(\s+)/).map((w) => /^\s+$/.test(w) || !w ? w : `<span style="white-space:nowrap">${[...w].map((ch) => `<span style="display:inline-block">${esc(ch)}</span>`).join("")}</span>`).join("");
  setTimeout(() => { if (c.n.querySelector("span[style]")) c.n.innerHTML = html; }, 3000);
  return [...c.n.querySelectorAll("span[style*=inline-block]")];
}
function smile(c, ms) { A(c.S, [{ transform: "none" }, { transform: "scale(1.15,1.3)", offset: 0.25 }, { transform: "scale(1.15,1.3)", offset: 0.75 }, { transform: "none" }], ms); A(c.B, [{ transform: "none" }, { transform: "scaleY(.45)", offset: 0.25 }, { transform: "scaleY(.45)", offset: 0.75 }, { transform: "none" }], ms); }
function trampoline(c, k) {
  const d = Math.max(4, geo(c).toLine); look(c, 0, 1, 2000);
  const f = (o, t, e) => ({ transform: t, transformOrigin: ORB, offset: o, ...(e ? { easing: e } : {}) });
  A(c.m, [f(0, "none"), f(0.12, "translateY(-8px)", "ease-in"), f(0.24, `translateY(${d}px)`), f(0.3, `translateY(${d + 6 * k}px) scale(${1 + 0.18 * k},${1 - 0.22 * k})`, "ease-out"), f(0.46, "translateY(-18px) scale(.94,1.08)", "ease-in"), f(0.6, `translateY(${d}px)`), f(0.65, `translateY(${d + 4 * k}px) scale(${1 + 0.1 * k},${1 - 0.14 * k})`, "ease-out"), f(0.77, "translateY(-6px)", "ease-in"), f(0.86, `translateY(${d}px) scale(1.04,.95)`, "ease-out"), f(1, "none")], 2000);
  const G = geo(c), ln = document.createElement("div"); ln.className = "m-line"; ln.style.left = G.m.left - G.b.left - 10 + "px"; ln.style.width = G.m.width + 20 + "px"; c.bar.append(ln);
  A(ln, [{ transform: "scaleY(0)" }, { transform: "scaleY(0)", offset: 0.24 }, { transform: `scaleY(${k})`, offset: 0.3 }, { transform: "scaleY(0)", offset: 0.4 }, { transform: "scaleY(0)", offset: 0.6 }, { transform: `scaleY(${0.6 * k})`, offset: 0.65 }, { transform: "scaleY(0)", offset: 0.75 }, { transform: "scaleY(0)", offset: 0.86 }, { transform: `scaleY(${0.25 * k})`, offset: 0.9 }, { transform: "scaleY(0)" }], 2000).onfinish = () => ln.remove();
}
function hideUnder(c) {
  const G = geo(c), d = G.m.height + Math.max(0, G.toLine) + 2; c.bar.style.overflow = "hidden"; look(c, 0, 1, 2400);
  A(c.m, [{ transform: "none" }, { transform: "translateY(-6px)", offset: 0.1, easing: "ease-in" }, { transform: `translateY(${d}px)`, offset: 0.3 }, { transform: `translateY(${d}px)`, offset: 0.62 }, { transform: "translateY(-8px)", offset: 0.82, easing: "ease-in" }, { transform: "none" }], 2600).onfinish = () => (c.bar.style.overflow = "");
}

// трюки, которые выбрал Юрий (номера со страницы выбора)
const MASCOT_TRICKS = [
["Толкает имя", "Подходит вплотную к приветствию и сдвигает его.", (c) => { const G = geo(c), gap = Math.max(0, G.toName), P = 18; look(c, -1, 0.4, 2600);
  A(c.m, [{ transform: "none" }, { transform: `translateX(${-gap}px) rotate(-4deg)`, offset: 0.3 }, { transform: `translateX(${-gap - P}px) rotate(-8deg)`, offset: 0.5 }, { transform: `translateX(${-gap - P}px) rotate(-8deg)`, offset: 0.65 }, { transform: "none" }], 2600);
  A(c.n, [{ transform: "none" }, { transform: "none", offset: 0.3 }, { transform: `translateX(${-P}px)`, offset: 0.5 }, { transform: `translateX(${-P}px)`, offset: 0.7 }, { transform: "none", offset: 0.85 }, { transform: "none" }], 2600); }],
["Крутит шестерёнку", "Подходит, толкает краем, и только тогда шестерёнка раскручивается.", (c) => { const G = geo(c), gap = Math.max(0, G.toGear); look(c, 1, 0.5, 2800);
  A(c.m, [{ transform: "none" }, { transform: `translateX(${gap}px) rotate(2deg)`, offset: 0.28 }, { transform: `translateX(${gap - 3}px) rotate(-4deg)`, offset: 0.36 }, { transform: `translateX(${gap}px) rotate(14deg) translateY(3px)`, offset: 0.42 }, { transform: `translateX(${gap}px) rotate(4deg)`, offset: 0.55 }, { transform: `translateX(${gap}px) rotate(4deg)`, offset: 0.78 }, { transform: "none" }], 2800);
  A(c.g, [{ transform: "rotate(0)" }, { transform: "rotate(540deg)" }], 1500, { delay: 1150, easing: "cubic-bezier(.15,.9,.3,1)" }); }],
["Батут на линии", "Спрыгивает на линию, она прогибается, он отскакивает.", (c) => trampoline(c, 1)],
["Сальто", "Приседает, делает кувырок в воздухе и приземляется.", (c) => { A(c.m, [{ transform: "none", transformOrigin: ORB }, { transform: "scale(1.12,.84)", transformOrigin: ORB, offset: 0.18 }, { transform: "translateY(-26px) rotate(180deg)", transformOrigin: "50% 50%", offset: 0.5, easing: "ease-in" }, { transform: "translateY(0) rotate(360deg) scale(1.12,.86)", transformOrigin: ORB, offset: 0.82 }, { transform: "rotate(360deg)", transformOrigin: ORB }], 1400); smile(c, 1300); }],
["Голова кружится", "Глаз бегает по кругу, логотип покачивается.", (c) => { let a = 0; const t = setInterval(() => { a += 0.5; look(c, Math.cos(a), Math.sin(a) * 0.6 + 0.3); if (a > 12) { clearInterval(t); look(c, 0, 0); } }, 70);
  A(c.m, [{ transform: "none" }, { transform: "rotate(-10deg)" }, { transform: "rotate(10deg)" }, { transform: "rotate(-6deg)" }, { transform: "none" }], 1700); }],
["Засыпает", "Глаз медленно закрывается, плывут «з-з-з», потом вздрагивает и просыпается.", (c) => { A(c.B, [{ transform: "none" }, { transform: "scaleY(.14)", offset: 0.25 }, { transform: "scaleY(.14)", offset: 0.82 }, { transform: "scale(1.25)", offset: 0.88 }, { transform: "none" }], 3200);
  A(c.m, [{ transform: "none" }, { transform: "rotate(-6deg) translateY(3px)", offset: 0.3 }, { transform: "rotate(-6deg) translateY(3px)", offset: 0.82 }, { transform: "translateY(-10px)", offset: 0.88 }, { transform: "none" }], 3200);
  [0, 700, 1400].forEach((d, i) => fx(c, "z", 14 + i * 4, -18, rise(30, 14), 1300, { delay: 600 + d, size: 12 + i * 3, color: "var(--muted)" })); }],
["Выглядывает", "Прячется, выглядывает наполовину, осматривается и вылезает.", (c) => { const d = geo(c).m.height + Math.max(0, geo(c).toLine) + 2; c.bar.style.overflow = "hidden";
  A(c.m, [{ transform: "none" }, { transform: `translateY(${d}px)`, offset: 0.18, easing: "ease-in" }, { transform: `translateY(${d}px)`, offset: 0.3 }, { transform: `translateY(${d * 0.5}px)`, offset: 0.4 }, { transform: `translateY(${d * 0.5}px)`, offset: 0.78 }, { transform: "translateY(-6px)", offset: 0.9 }, { transform: "none" }], 3200).onfinish = () => (c.bar.style.overflow = "");
  setTimeout(() => look(c, -1, 0.5), 1300); setTimeout(() => look(c, 1, 0.5), 1900); setTimeout(() => look(c, 0, 0), 2500); }],
["Катится к имени", "Катится колесом до приветствия и обратно.", (c) => { const gap = Math.max(0, geo(c).toName), turn = gap / 24 * 57; A(c.m, [{ transform: "none" }, { transform: `translateX(${-gap}px) rotate(${-turn}deg)`, offset: 0.45 }, { transform: `translateX(${-gap}px) rotate(${-turn}deg)`, offset: 0.55 }, { transform: "none" }], 2600); }],
["Катится к шестерёнке", "Укатывается к шестерёнке, стукается и возвращается.", (c) => { const gap = Math.max(0, geo(c).toGear); A(c.m, [{ transform: "none" }, { transform: `translateX(${gap}px) rotate(${gap * 2.4}deg)`, offset: 0.4, easing: "ease-in" }, { transform: `translateX(${gap - 6}px) rotate(${gap * 2.4 - 15}deg)`, offset: 0.5 }, { transform: "none" }], 1800);
  A(c.g, [{ transform: "none" }, { transform: "none", offset: 0.4 }, { transform: "translateX(4px) rotate(20deg)", offset: 0.48 }, { transform: "none", offset: 0.6 }, { transform: "none" }], 1800); }],
["Читает имя", "Наклоняется к приветствию и ведёт глазом по буквам.", (c) => { A(c.m, [{ transform: "none" }, { transform: "translateX(-6px) rotate(-8deg)", offset: 0.15 }, { transform: "translateX(-6px) rotate(-8deg)", offset: 0.85 }, { transform: "none" }], 2800);
  look(c, -1, 0.7); setTimeout(() => look(c, -0.2, 0.7), 900); setTimeout(() => look(c, -1, 0.7), 1300); setTimeout(() => look(c, -0.2, 0.7), 2100); setTimeout(() => { look(c, 0, 0); smile(c, 800); }, 2500); }],
["Даёт пять шестерёнке", "Подскакивает к шестерёнке, она подпрыгивает навстречу.", (c) => { const gap = Math.max(0, geo(c).toGear); look(c, 1, 0.4, 1800);
  A(c.m, [{ transform: "none" }, { transform: `translate(${gap * 0.6}px,-12px)`, offset: 0.25 }, { transform: `translate(${gap}px,-4px) rotate(12deg)`, offset: 0.38 }, { transform: `translate(${gap * 0.4}px,-6px)`, offset: 0.55 }, { transform: "none", offset: 0.75 }, { transform: "none" }], 1800);
  A(c.g, [{ transform: "none" }, { transform: "none", offset: 0.3 }, { transform: "translate(-4px,-8px) rotate(-30deg)", offset: 0.38 }, { transform: "translateY(0) rotate(20deg)", offset: 0.55 }, { transform: "none", offset: 0.7 }, { transform: "none" }], 1800);
  fx(c, "✋", 30, -20, [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, transform: "scale(1.2)", offset: 0.42 }, { opacity: 0, transform: "translateY(-12px)" }], 1800, { size: 14 }); }],
["Тянет имя", "Цепляется за конец приветствия и растягивает его, оно пружинит назад.", (c) => { const gap = Math.max(0, geo(c).toName); look(c, -1, 0.4, 2600); c.n.style.transformOrigin = "0 50%";
  A(c.m, [{ transform: "none" }, { transform: `translateX(${-gap}px)`, offset: 0.3 }, { transform: `translateX(${-gap + 14}px) rotate(10deg)`, offset: 0.55 }, { transform: `translateX(${-gap + 14}px) rotate(10deg)`, offset: 0.65 }, { transform: "translateX(6px) rotate(-6deg)", offset: 0.78 }, { transform: "none" }], 2600);
  A(c.n, [{ transform: "none" }, { transform: "none", offset: 0.3 }, { transform: "scaleX(1.1)", offset: 0.55 }, { transform: "scaleX(1.1)", offset: 0.65 }, { transform: "scaleX(.94)", offset: 0.72 }, { transform: "scaleX(1.03)", offset: 0.8 }, { transform: "none" }], 2600); }],
["Буквы-волна", "Кивает, и буквы приветствия по очереди подпрыгивают.", (c) => { A(c.m, [{ transform: "none" }, { transform: "translateY(4px) rotate(-8deg)", offset: 0.15 }, { transform: "none", offset: 0.3 }, { transform: "none" }], 1800); look(c, -1, 0.5, 1800);
  splitName(c).reverse().forEach((s, i) => A(s, [{ transform: "none" }, { transform: "translateY(-9px)", offset: 0.4 }, { transform: "none" }], 420, { delay: 250 + i * 55 })); }],
["Подкидывает шестерёнку", "Подталкивает шестерёнку вверх, она кувыркается и падает на место.", (c) => { const gap = Math.max(0, geo(c).toGear); look(c, 1, 0.3, 2200);
  A(c.m, [{ transform: "none" }, { transform: `translateX(${gap}px)`, offset: 0.25 }, { transform: `translateX(${gap}px) translateY(-8px) rotate(10deg)`, offset: 0.32 }, { transform: `translateX(${gap}px)`, offset: 0.45 }, { transform: `translateX(${gap}px)`, offset: 0.7 }, { transform: "none" }], 2200);
  A(c.g, [{ transform: "none" }, { transform: "none", offset: 0.3 }, { transform: "translateY(-34px) rotate(360deg)", offset: 0.5, easing: "ease-in" }, { transform: "translateY(0) rotate(720deg)", offset: 0.68 }, { transform: "translateY(-5px) rotate(720deg)", offset: 0.75 }, { transform: "rotate(720deg)" }], 2200);
  setTimeout(() => look(c, 1, -0.3), 650); setTimeout(() => look(c, 1, 0.3), 1300); }],
["Подходит ближе", "Приближается к экрану, разглядывает, отходит.", (c) => { look(c, 0, 0.4, 1800); A(c.m, [{ transform: "none" }, { transform: "scale(1.5) translateY(6px)", offset: 0.3 }, { transform: "scale(1.5) translateY(6px)", offset: 0.7 }, { transform: "none" }], 2200); A(c.B, [{ transform: "none" }, { transform: "scale(1.2)", offset: 0.35 }, { transform: "scaleY(.15)", offset: 0.5 }, { transform: "scale(1.2)", offset: 0.55 }, { transform: "none" }], 2200); }],
["Лунная походка", "Скользит назад маленькими шагами и возвращается.", (c) => { const f = []; for (let i = 0; i <= 6; i++) f.push({ transform: `translateX(${-i * 7}px) translateY(${i % 2 ? -3 : 0}px) rotate(${i % 2 ? 5 : 0}deg)`, offset: i / 6 * 0.6 }); f.push({ transform: "translateX(-42px)", offset: 0.7 }); f.push({ transform: "none" }); look(c, 1, 0.5, 2600); A(c.m, f, 2800); }],
["Думает", "Смотрит вниз, рядом появляются три точки, потом кивает.", (c) => { look(c, -0.6, 0.8, 2400); A(c.m, [{ transform: "none" }, { transform: "rotate(-8deg)", offset: 0.15 }, { transform: "rotate(-8deg)", offset: 0.8 }, { transform: "translateY(3px)", offset: 0.88 }, { transform: "none" }], 2800);
  [0, 1, 2].forEach((i) => fx(c, "•", 18 + i * 8, -26, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], 2000 - i * 300, { delay: 300 + i * 300, size: 16, color: "var(--muted)" })); }],
["Скачет к имени", "Тремя прыжками по линии добирается до приветствия и обратно.", (c) => { const G = geo(c), gap = Math.max(0, G.toName), d = Math.max(0, G.toLine), f = [{ transform: "none", transformOrigin: ORB }];
  for (let i = 1; i <= 3; i++) { f.push({ transform: `translate(${-gap * (i - 0.5) / 3}px,-16px)`, transformOrigin: ORB, offset: i * 0.17 - 0.08, easing: "ease-in" }); f.push({ transform: `translate(${-gap * i / 3}px,${d}px) scale(1.12,.86)`, transformOrigin: ORB, offset: i * 0.17 }); }
  f.push({ transform: `translate(${-gap}px,0)`, transformOrigin: ORB, offset: 0.62 }); f.push({ transform: "none", transformOrigin: ORB }); look(c, -1, 0.6, 2800); A(c.m, f, 3000); }],
["Воздушный поцелуй", "Наклоняется и посылает сердечко прямо в экран.", (c) => { A(c.m, [{ transform: "none" }, { transform: "rotate(-10deg) scale(.95)", offset: 0.25 }, { transform: "rotate(4deg) scale(1.05)", offset: 0.4 }, { transform: "none" }], 1800); A(c.S, [{ transform: "none" }, { transform: "scale(.4,.6)", offset: 0.25 }, { transform: "scale(.4,.6)", offset: 0.4 }, { transform: "none" }], 1800);
  fx(c, "💗", 0, 10, [{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "scale(.8)", offset: 0.35 }, { opacity: 1, transform: "translateY(20px) scale(2)", offset: 0.8 }, { opacity: 0, transform: "translateY(26px) scale(2.6)" }], 1600, { delay: 500, size: 14 }); }],
["Юла", "Раскручивается волчком и, пошатываясь, останавливается.", (c) => { A(c.m, [{ transform: "rotate(0)" }, { transform: "rotate(720deg)", offset: 0.6, easing: "cubic-bezier(.2,.7,.4,1)" }, { transform: "rotate(735deg)", offset: 0.75 }, { transform: "rotate(712deg)", offset: 0.88 }, { transform: "rotate(720deg)" }], 2200); }],
["Подглядывает за шестерёнкой", "Заходит за шестерёнку и выглядывает из-за неё.", (c) => { const gap = Math.max(0, geo(c).toGear); c.g.style.position = "relative"; c.g.style.zIndex = 4;
  A(c.m, [{ transform: "none" }, { transform: `translateX(${gap + 26}px) scale(.8)`, offset: 0.3 }, { transform: `translateX(${gap + 26}px) scale(.8)`, offset: 0.42 }, { transform: `translateX(${gap + 6}px) scale(.8) rotate(-12deg)`, offset: 0.52 }, { transform: `translateX(${gap + 26}px) scale(.8)`, offset: 0.62 }, { transform: `translateX(${gap + 4}px) scale(.8) rotate(-14deg)`, offset: 0.72 }, { transform: "none" }], 3200).onfinish = () => { c.g.style.zIndex = ""; };
  setTimeout(() => look(c, -1, 0.5), 1600); setTimeout(() => look(c, 0, 0), 3000); }]
];
let MASCOT_LAST = -1;
function trick(i) {
  if (!mascotVisible() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const tip = $("#mascot-tip"); if (tip && !tip.hidden) return;
  const m = $("#mascot");
  const c = { m, bar: m.closest(".topbar"), n: $("#hello"), g: $("#btn-settings"), E: m.querySelector(".m-eye"), B: m.querySelector(".m-ball"), M: m.querySelector(".m-mouth"), S: m.querySelector(".m-smile"), Bl: [] };
  if (i == null) { do { i = Math.floor(Math.random() * MASCOT_TRICKS.length); } while (i === MASCOT_LAST && MASCOT_TRICKS.length > 1); }
  MASCOT_LAST = i;
  try { MASCOT_TRICKS[i][2](c); } catch (e) { console.warn("Трюк", e); }
}
// трюк примерно раз в 2 минуты, пока открыт главный экран
let MASCOT_NEXT = Date.now() + 100000 + Math.random() * 40000;
setInterval(() => {
  if (Date.now() < MASCOT_NEXT || !mascotVisible()) return;
  trick();
  MASCOT_NEXT = Date.now() + 100000 + Math.random() * 40000;
}, 5000);
return trick;
})();

window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); INSTALL_EVT = e; updateInstall(); });
window.addEventListener("appinstalled", () => { INSTALL_EVT = null; updateInstall(); });
document.querySelectorAll(".install-btn").forEach((b) => (b.onclick = async () => {
  if (INSTALL_EVT) {
    INSTALL_EVT.prompt();
    try { const c = await INSTALL_EVT.userChoice; track("Установка", { result: c && c.outcome }); } catch (_) {}
    INSTALL_EVT = null;
    updateInstall();
  } else if (IS_IOS) {
    alert("Чтобы установить на iPhone: нажмите кнопку «Поделиться» (квадрат со стрелкой) внизу экрана Safari и выберите «На экран Домой».");
  }
}));
updateInstall();

/* ===== Мелочи ===== */
let TOAST_T = null;
function toast(text) {
  let t = document.querySelector(".toast");
  if (!t) { t = el("div", "toast"); t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(TOAST_T);
  TOAST_T = setTimeout(() => t.classList.remove("show"), 5000);
}
function el(tag, cls) { const e = document.createElement(tag); if (cls) e.className = cls; return e; }
function fmtDate(t) {
  const d = new Date(t);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "сегодня, " + d.toLocaleTimeString(LOCALE(), { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(LOCALE(), { day: "numeric", month: "long" });
}

init();

/* ===== Видео 9:16 из ответа: озвучка + эмодзи и тема разговора + субтитры ===== */
const VW = 1080, VH = 1920, VFPS = 15, VRATE = 48000;

// Режем текст так же, как при чтении вслух, — тогда уже записанные куски берутся из кэша
function planChunks(full, prev) {
  const t = plain(full);
  const out = [];
  let pos = 0;
  if (prev) for (const c of prev) { if (c.length > 480 || t.slice(pos, pos + c.length) !== c) break; out.push(c); pos += c.length; }
  let rest = t.slice(pos);
  while (rest.trim()) {
    const max = out.length === 0 ? 260 : 450;
    const re = /[.!?…]+["»)]*\s+/g;
    let end = -1, m;
    while ((m = re.exec(rest))) { const e = m.index + m[0].length; if (e <= max || end < 0) end = e; if (e >= max) break; }
    if (end < 0) { out.push(rest); break; }
    out.push(rest.slice(0, end)); rest = rest.slice(end);
  }
  return out.filter((c) => c.trim());
}

let VIDEO_BUSY = false;
// v158: запрос с пределом ожидания — зависший запрос (телефон уснул, сменилась сеть) завершается ошибкой, а не ждёт вечно
async function fetchT(url, opt, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { ...(opt || {}), signal: c.signal }); }
  catch (e) { if (c.signal.aborted) throw new Error(LL("сервер не ответил вовремя", "the server didn't answer in time")); throw e; }
  finally { clearTimeout(t); }
}
// v158: сторож сборки ролика. Продвижение — смена подписи на кнопке и каждый ответ сервера при ожидании модели.
// Время, пока приложение свёрнуто, не считается. Если после возвращения в приложение сборка не продвинулась 2 минуты
// (телефон усыпил её), или 45 минут подряд нет продвижения — сборка завершается понятной ошибкой, кнопку можно нажать снова
let VIDEO_RUN = null;
const VIDEO_STALL = { idle: 45 * 60000, resume: 120000, hidden: 60000, tick: 15000, enc: 120000 };
function vidProgress() { if (VIDEO_RUN && !VIDEO_RUN.dead) VIDEO_RUN.prog = Date.now(); }
function vidGuard(work) {
  const run = { dead: false, prog: Date.now(), base: Date.now(), hiddenAt: document.hidden ? Date.now() : 0, resumeAt: 0 };
  VIDEO_RUN = run;
  const p = work(run);
  p.catch(() => {}); // поздняя ошибка прерванной сборки уже не нужна
  return new Promise((res, rej) => {
    const end = () => { clearInterval(iv); if (VIDEO_RUN === run) VIDEO_RUN = null; };
    const fail = (m) => { if (run.dead) return; run.dead = true; end(); rej(new Error(m)); };
    run.check = () => {
      if (run.dead || document.hidden) return;
      const now = Date.now();
      if (run.resumeAt && run.prog < run.resumeAt && now - run.resumeAt > VIDEO_STALL.resume) return fail(LL("телефон усыпил приложение, пока ролик собирался, и сборка остановилась. Нажмите «Видео» ещё раз", "the phone put the app to sleep while the video was being made, so it stopped. Tap Video again"));
      if (now - Math.max(run.prog, run.base) > VIDEO_STALL.idle) return fail(LL("сборка ролика не продвигалась 45 минут и остановлена. Нажмите «Видео» ещё раз", "the video made no progress for 45 minutes and was stopped. Tap Video again"));
    };
    const iv = setInterval(run.check, VIDEO_STALL.tick);
    p.then((v) => { if (!run.dead) { end(); res(v); } }, (e) => { if (!run.dead) { end(); rej(e); } });
  });
}
// Кнопки под ответом должны стоять в одну строку: если не влезают — делаем мельче
function fitRow(row) {
  if (!row) return;
  const over = () => [...row.children].some((b) => !b.hidden && b.scrollWidth > b.clientWidth + 1) || row.scrollWidth > row.clientWidth + 1;
  row.classList.remove("tight", "tighter");
  if (over()) row.classList.add("tight");
  if (over()) row.classList.add("tighter");
}
addEventListener("resize", () => document.querySelectorAll(".msg-actions").forEach(fitRow));
function vidNote(btn, text) {
  const row = btn.closest(".msg-actions");
  let n = row.nextElementSibling;
  if (!n || !n.classList.contains("vid-note")) { n = el("div", "vid-note"); row.after(n); }
  n.textContent = text;
}
/* ===== Пока ролик собирается: экран не гаснет, а когда готов — уведомление, звук и заголовок ===== */
let WAKE = null, TITLE0 = document.title, TITLE_BLINK = null;
async function wakeOn() { try { if (navigator.wakeLock) WAKE = await navigator.wakeLock.request("screen"); } catch (_) {} }
function wakeOff() { try { WAKE && WAKE.release(); } catch (_) {} WAKE = null; }
// после возвращения на вкладку блокировка экрана снимается браузером — берём снова, если ролик ещё делается
document.addEventListener("visibilitychange", () => {
  const run = VIDEO_RUN;
  if (run && !run.dead) {
    if (document.hidden) run.hiddenAt = Date.now();
    else if (run.hiddenAt) {
      const now = Date.now();
      if (now - run.hiddenAt > VIDEO_STALL.hidden) { run.resumeAt = now; run.base = now; }
      run.hiddenAt = 0;
      setTimeout(() => run.check && run.check(), VIDEO_STALL.resume + 1000);
    }
  }
  if (!document.hidden) { if (VIDEO_BUSY && !WAKE) wakeOn(); if (TITLE_BLINK) { clearInterval(TITLE_BLINK); TITLE_BLINK = null; document.title = TITLE0; } }
});
function askNotify() { try { if (window.Notification && Notification.permission === "default") Notification.requestPermission().catch(() => {}); } catch (_) {} }
function waitNote(btn, on) {
  const row = btn.closest(".msg-actions"); if (!row) return;
  let n = row.parentElement.querySelector(".vid-wait");
  if (!on) { if (n) n.remove(); return; }
  if (!n) { n = el("div", "vid-wait"); row.after(n); }
  n.textContent = T("⏳ Ролик собирается. Можно переключиться на другое приложение, но не закрывайте это: когда ролик будет готов, придёт уведомление.");
}
async function videoDone(ok, title) {
  try { navigator.vibrate && navigator.vibrate(ok ? [180, 90, 180] : [400]); } catch (_) {}
  // звук «готово» — из выбранных звуков приложения
  try { if (ok) { const b = sfx("success3"), ac = sharedAC ? sharedAC() : new AudioContext(); const buf = ac.createBuffer(1, b.length, VRATE); buf.getChannelData(0).set(b.map((x) => x * 0.6)); const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); src.start(); } } catch (_) {}
  if (!document.hidden) return;
  const head = ok ? T("🎬 Ролик готов!") : T("⚠️ Ролик не получился");
  TITLE0 = TITLE0 || document.title; let flip = false;
  if (TITLE_BLINK) clearInterval(TITLE_BLINK);
  TITLE_BLINK = setInterval(() => { flip = !flip; document.title = flip ? head : TITLE0; }, 1200);
  try {
    if (window.Notification && Notification.permission === "granted") {
      const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
      const body = ok ? `«${title}» — ${T("нажмите, чтобы посмотреть и отправить")}` : T("Откройте приложение и попробуйте ещё раз");
      if (reg && reg.showNotification) await reg.showNotification(head, { body, icon: "icon-192.png", badge: "icon-192.png", tag: "video-ready", renotify: true });
      else new Notification(head, { body, icon: "icon-192.png" });
    }
  } catch (_) {}
}

async function videoButton(btn, text, msg, opt = {}) {
  if (btn._ready) { track("Видео: отправка"); return openShare(btn._ready, btn._ctx); }
  if (VIDEO_BUSY) { toast("Подождите, видео ещё собирается"); return; }
  // своя озвучка: запись заказчика вместо голоса приложения (синтез голоса и музыка не нужны)
  const own = msg && msg.ownVoice ? msg.ownVoice : null;
  if (!own && !useGemini()) { toast("Для видео нужен голос Gemini — сейчас он недоступен"); return; }
  VIDEO_BUSY = true;
  askNotify(); wakeOn(); waitNote(btn, true);
  CUR_VID = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  CUR_EDIT_OF = null;
  // бесплатный тариф: ролик до 40 секунд — берём начало ответа по целым предложениям
  if (!own && PLAN && PLAN.videoSec && PLAN.videoSec < 120) {
    const lim = PLAN.videoSec * 14, pt = plain(text);
    if (pt.length > lim) { const sents = pt.match(/[^.!?…]+[.!?…]*\s*/g) || [pt]; let cut = ""; for (const x of sents) { if ((cut + x).length > lim && cut) break; cut += x; } text = cut.trim(); msg = null; vidNote(btn, LL(`ℹ️ На бесплатном тарифе ролик до ${PLAN.videoSec} секунд, поэтому в нём начало ответа.`, `ℹ️ On the free plan videos are up to ${PLAN.videoSec} seconds, so this one uses the start of the answer.`)); }
  }
  btn.disabled = true;
  // подпись на кнопке = продвижение сборки; после остановки сторожем поздние подписи прерванной сборки не пишутся
  const label = (s) => { if (btn._run && btn._run.dead) return; vidProgress(); btn.textContent = s; fitRow(btn.closest(".msg-actions")); };
  // секундомер: идёт, пока видео собирается, и остаётся с итоговым временем
  const timer = btn.previousElementSibling && btn.previousElementSibling.classList.contains("vid-timer") ? btn.previousElementSibling : null;
  const t0 = Date.now();
  const fmt = () => { const sec = Math.round((Date.now() - t0) / 1000); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`; };
  let tick = null;
  if (timer) { timer.hidden = false; timer.textContent = "0:00"; timer.classList.remove("done"); tick = setInterval(() => (timer.textContent = fmt()), 1000); fitRow(btn.closest(".msg-actions")); }
  const stopTimer = (ok) => { if (!timer) return; clearInterval(tick); timer.textContent = fmt(); if (ok) timer.classList.add("done"); else timer.hidden = true; };
  try {
    await vidGuard(async (run) => {
    btn._run = run;
    const chat = CHAT;
    const p = CFG.presets[chat.preset] || {};
    const emoji = chat.emoji || p.icon || "💬";
    const title = chat.title || p.title || "Разговор";
    const tStart = Date.now();
    const outro = videoOutroOn();
    let pcm, speech, tVoice;
    const subs = [], words = [], timing = [];
    if (own) {
      // 1) своя запись: с нулевой секунды, фразы и слова — по разбору записи, уточнённому по тишине
      label("⏳ 🎙");
      const blob = await VDB.get(own.k);
      if (!blob) throw new Error(T("запись не сохранилась на этом устройстве, приложите её ещё раз"));
      const a = await decodeToRate(blob, VRATE);
      speech = a.length / VRATE;
      let ph = own.phrases;
      try { ph = vtSnapPhrases(own.phrases, rmsEnv(a, VRATE, 0.01), 0.01, speech); } catch (e) { console.warn("Тишина в записи:", e); }
      const tm = vtVoiceTiming(ph, speech);
      subs.push(...tm.subs); words.push(...tm.words); timing.push("запись");
      pcm = new Float32Array(a.length + Math.round(VRATE * (outro ? OUTRO_SEC : 0.6)));
      pcm.set(a);
      tVoice = Math.round((Date.now() - tStart) / 1000);
    } else {
    const chunks = planChunks(text, msg && msg.tts);
    // 1) озвучка всех кусков (уже записанные берутся из памяти бесплатно)
    const ac = new OfflineAudioContext(1, 1, VRATE);
    const parts = [];
    let done = 0;
    label(`⏳ 0/${chunks.length}`);
    const blobs = await Promise.all(chunks.map((c) => ttsBlob(c, undefined, ttsDialogModel(), "video").then((b) => { done++; label(`⏳ ${done}/${chunks.length}`); return b; })));
    for (const b of blobs) parts.push((await ac.decodeAudioData(await b.arrayBuffer())).getChannelData(0));
    if (msg && (!msg.tts || msg.tts.length < chunks.length)) { msg.tts = chunks.slice(); save(); }
    const total = parts.reduce((n, a) => n + a.length, 0);
    tVoice = Math.round((Date.now() - tStart) / 1000);
    speech = total / VRATE;
    // в конце — тишина под финальную заставку (или короткая пауза, если заставка выключена)
    pcm = new Float32Array(total + Math.round(VRATE * (outro ? OUTRO_SEC : 0.6)));
    let off = 0;
    parts.forEach((a, i) => {
      pcm.set(a, off);
      // время фраз и слов — по голосу этого куска, пока на него не наложены музыка и звуки
      timing.push(subTimes(chunks[i], off / VRATE, (off + a.length) / VRATE, subs, a, words));
      off += a.length;
    });
    }
    // 2) сборка видео (если в разговоре есть фото — получится слайдшоу из них)
    const photos = await chatPhotos(msg);
    // звуки и музыка под голос (под своей записью фоновой музыки приложения нет)
    if (!own) try { await addMusic(pcm, speech, outro, `${emoji} ${title} ${text.slice(0, 300)}`, chat, subs); } catch (e) { console.warn("Музыка:", e); }
    // голос и музыка без звуков ролика — для правок готового ролика (звуки берутся из нового кода)
    const base = pcm.slice();
    let scene = null;
    // только творческий ролик: простого режима больше нет (так решил Юрий)
    const creativeLeft = !PLAN || !PLAN.usage || PLAN.usage.creativeLeft > 0;
    if (!window.VideoEncoder || !window.OffscreenCanvas || !window.Worker) throw new Error(LL("этот браузер не умеет делать ролики, откройте приложение в Chrome", "this browser can't make videos, please open the app in Chrome"));
    if (!creativeLeft && PLAN.usage.needReg) throw new Error(LL("ролики откроются, когда вы сохраните аккаунт: ⚙️ → придумайте имя и пароль", "videos unlock once you save your account: ⚙️ → choose a name and password"));
    if (!creativeLeft) throw new Error(LL("ролики на этот период закончились", "no videos left for this period"));
    for (let attempt = 1; !scene; attempt++) {
      try { scene = await makeCreativeScene({ emoji, title, subs, words, timing, speech, duration: pcm.length / VRATE, outro, photos, own: !!own }, label); }
      catch (e) {
        console.warn("Творческий режим, попытка " + attempt + ":", e);
        if (/аккаунт|account|закончил|left|лимит|limit/i.test(e.message || "")) { loadPlan(); throw e; }
        if (attempt >= 2) throw e;
        label(LL("⏳ Пробую ещё раз…", "⏳ Trying again…"));
      }
    }
    // звуки: в творческом ролике — те, что Claude придумал под анимацию; иначе — стандартный набор
    mixSceneSound(pcm, scene, subs, speech, outro, photos.length, !!own);
    label("⏳ 0%");
    let blob;
    const tEnc = Date.now();
    try { blob = await encodeVideo(scene, pcm, (k) => label(`⏳ ${Math.round(k * 100)}%`)); }
    finally { if (scene.destroy) scene.destroy(); }
    if (run.dead) return; // сборку уже остановил сторож: прерванный ролик не подставляем
    if (scene.log) scene.log(`видео собрано за ${Math.round((Date.now() - tEnc) / 1000)} с; ${own ? "своя запись" : "озвучка"} заняла ${tVoice} с; всего ${Math.round((Date.now() - tStart) / 1000)} с`);
    if (scene.meta) scene.meta({ buildSec: Math.round((Date.now() - tStart) / 1000) });
    const name = (title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "Ответ") + (blob.type.includes("webm") ? ".webm" : ".mp4");
    btn._ready = new File([blob], name, { type: blob.type });
    btn._ctx = { title, text, msg, emoji, btn };
    // для правок: код, задание, стиль — в разговоре; голос и музыка — в хранилище на устройстве
    // любая ошибка здесь только прячет «Внести правки»: готовый ролик от неё не зависит
    if (msg) delete msg.vidId;
    if (msg && scene.code) {
      try {
        // сначала звук: без него править нечего, и код в сообщение не пишем
        await VDB.put("pcm:" + CUR_VID, pcmToBlob(base));
        msg.vid = { id: CUR_VID, code: scene.code, style: scene.style || "", brief: { title, emoji, subs, words, speech }, timing, outro, own: !!own, dur: pcm.length / VRATE, edits: 0 };
        await save();
        showEditBtn(btn, msg);
      } catch (e) { console.warn("Правки для этого ролика недоступны:", e); try { delete msg.vid; } catch (_) {} }
    }
    if (IS_APPLE || me().admin || me().creative) {
      let peak = 0; for (let i = 0; i < pcm.length; i += 64) { const x = Math.abs(pcm[i]); if (x > peak) peak = x; }
      const a = (await audioInFile(blob)) + (peak > 0.02 ? "" : "-silent");
      vidNote(btn, /-silent$/.test(a) ? "⚠️ Голос не записался: озвучка пришла пустой (тишина)" : a === "AAC-nocfg" ? "⚠️ Звук AAC без настройки — iPhone может его не проиграть" : a === "AAC" ? `🔊 Звук в файле: AAC ✓${VIDEO_PATH ? " (" + VIDEO_PATH + ")" : ""}` : a === "Opus" ? "⚠️ Звук в файле: Opus — iPhone его не проигрывает" : "⚠️ В файле нет звука" + (VIDEO_PATH ? " (" + VIDEO_PATH + ")" : ""));
    }
    if (scene.styleNote) {
      const row = btn.closest(".msg-actions"), n = row && row.nextElementSibling, prev = n && n.classList.contains("vid-note") ? n.textContent : "";
      vidNote(btn, (prev ? prev + " · " : "") + scene.styleNote);
    }
    track("Видео", { mode: scene.frame ? "творческое" : "обычное", sec: Math.round(pcm.length / VRATE), own: !!own });
    btn.disabled = false;
    label("✈️ Отправить");
    btn.classList.add("ready");
    stopTimer(true);
    waitNote(btn, false); wakeOff(); videoDone(true, title);
    apiPost("/video-made", { creative: !!scene.frame, sec: Math.round(pcm.length / VRATE), name: profile().name || "", ...devInfo() }).catch(() => {});
    if (PLAN && PLAN.plan !== "owner") loadPlan();
    if (opt.autoShare) openShare(btn._ready, btn._ctx);
    });
  } catch (err) {
    console.error(err);
    btn._run = null;
    btn.disabled = false;
    label("🎬 Видео");
    stopTimer(false);
    toast("Не получилось сделать видео: " + (err.message || err));
    vidNote(btn, "⚠️ " + LL("Видео не получилось: ", "The video didn't work out: ") + (err.message || err));
    videoDone(false, "");
  } finally { VIDEO_BUSY = false; waitNote(btn, false); wakeOff(); }
}

// звуки ролика поверх голоса и музыки: в творческом — придуманные под анимацию, иначе стандартный набор;
// под своей записью заказчика звуки ролика вдвое тише обычного
function mixSceneSound(pcm, scene, subs, speech, outro, nPhotos, own) {
  if (!sfxOn()) return;
  const k = own ? 0.5 : 1;
  if (scene && scene.sfx) { for (let i = 0; i < scene.sfx.length && i < pcm.length; i++) pcm[i] += scene.sfx[i] * k; addSfxOutro(pcm, speech, outro); }
  else if (k === 1) addSfx(pcm, subs, speech, outro, nPhotos);
  else { const tmp = new Float32Array(pcm.length); addSfx(tmp, subs, speech, outro, nPhotos); for (let i = 0; i < pcm.length; i++) pcm[i] += tmp[i] * k; }
  let peak = 0; for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak > 0.98) { const g = 0.98 / peak; for (let i = 0; i < pcm.length; i++) pcm[i] *= g; }
}

/* ===== Правки готового ролика: заказчик пишет все замечания одним сообщением, тот же код правится точечно ===== */
const VID_EDITS = 3;
// кнопка «Внести правки» под роликом (если у ролика сохранены код и звук)
function showEditBtn(btn, msg) {
  try { showEditBtn0(btn, msg); } catch (e) { console.warn("Кнопка правок:", e); }
}
function showEditBtn0(btn, msg) {
  const row = btn && btn.closest(".msg-actions"), bub = row && row.parentElement;
  if (!bub || !msg || !msg.vid || !msg.vid.code) return;
  let b = bub.querySelector(".vid-edit");
  if (!b) { b = el("button", "offer-vid vid-edit"); b.type = "button"; bub.append(b); }
  const left = VID_EDITS - (msg.vid.edits || 0);
  b.textContent = left > 0 ? T("✏️ Внести правки") : T("Правки этого ролика закончились (3 из 3)");
  b.disabled = left <= 0;
  b.onclick = () => openEditBox(btn, msg);
}
// после перезагрузки: кнопка появляется, только если на устройстве остался звук ролика
function restoreEditBtn(btn, msg) {
  if (!msg || !msg.vid || !msg.vid.code) return;
  VDB.has("pcm:" + msg.vid.id).then((ok) => { if (ok && btn.isConnected) showEditBtn(btn, msg); }).catch(() => {});
}
function openEditBox(btn, msg) {
  if (VIDEO_BUSY) { toast("Подождите, видео ещё собирается"); return; }
  const bub = btn.closest(".msg-actions").parentElement, eb = bub.querySelector(".vid-edit");
  if (bub.querySelector(".vid-edit-box")) return;
  const box = el("div", "vid-edit-box");
  const warn = el("p", "vid-edit-warn"); warn.textContent = T("Напишите все правки сразу, одним сообщением. Ролик пересобирается целиком за один раз.");
  const ta = el("textarea", "vid-edit-text"); ta.rows = 4; ta.placeholder = T("Например: фон светлее, заголовок крупнее, на 10-й секунде покажите кошку");
  const go = el("button", "btn btn-primary"); go.type = "button"; go.textContent = T("Отправить правки");
  const no = el("button", "btn btn-ghost"); no.type = "button"; no.textContent = T("Отмена");
  const row = el("div", "vid-edit-row"); row.append(go, no);
  box.append(warn, ta, row);
  if (eb) { eb.hidden = true; eb.after(box); } else bub.append(box);
  const close = () => { box.remove(); if (eb) eb.hidden = false; };
  no.onclick = close;
  go.onclick = () => {
    const notes = ta.value.trim();
    if (!notes) { toast(T("Напишите, что поправить")); ta.focus(); return; }
    close();
    editVideo(btn, msg, notes);
  };
  ta.focus();
}
async function editVideo(btn, msg, notes) {
  const V = msg && msg.vid;
  if (!V || !V.code) return;
  if (VIDEO_BUSY) { toast("Подождите, видео ещё собирается"); return; }
  if ((V.edits || 0) >= VID_EDITS) { toast(T("Правки этого ролика закончились (3 из 3)")); return; }
  VIDEO_BUSY = true;
  askNotify(); wakeOn(); waitNote(btn, true);
  const prev = btn._ready || null, eb = btn.closest(".msg-actions").parentElement.querySelector(".vid-edit");
  if (eb) eb.disabled = true;
  btn.disabled = true;
  const label = (s) => { if (btn._run && btn._run.dead) return; vidProgress(); btn.textContent = s; fitRow(btn.closest(".msg-actions")); };
  const n = (V.edits || 0) + 1, b = V.brief;
  // строка с причиной прошлой неудачной правки убирается при новой попытке
  { const w = btn.closest(".msg-actions").parentElement.querySelector(".vid-why"); if (w) w.remove(); }
  try {
    await vidGuard(async (run) => {
    btn._run = run;
    const raw = await VDB.get("pcm:" + V.id);
    if (!raw) throw new Error(T("звук ролика не сохранился на этом устройстве"));
    const base = await blobToPcm(raw);
    const photos = await chatPhotos(msg);
    // правка засчитывается сразу (прослойка считает её на первом обращении к модели)
    CUR_VID = V.id + "e" + n; CUR_EDIT_OF = V.id;
    V.edits = n; save();
    const scene = await makeCreativeScene({ emoji: b.emoji, title: b.title, subs: b.subs, words: b.words, timing: V.timing || [], speech: b.speech, duration: V.dur, outro: V.outro, photos, own: V.own },
      label, { edit: { code: V.code, style: V.style, notes } });
    // тот же голос, музыка и тайминг; звуки — из исправленного кода
    const pcm = base.slice();
    mixSceneSound(pcm, scene, b.subs, b.speech, V.outro, photos.length, V.own);
    label("⏳ 0%");
    let blob;
    try { blob = await encodeVideo(scene, pcm, (k) => label(`⏳ ${Math.round(k * 100)}%`)); }
    finally { if (scene.destroy) scene.destroy(); }
    if (run.dead) return; // сборку уже остановил сторож
    if (scene.log) scene.log(`правка ${n}: видео собрано`);
    const name = (b.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "Ответ") + (blob.type.includes("webm") ? ".webm" : ".mp4");
    btn._ready = new File([blob], name, { type: blob.type });
    btn._ctx = { title: b.title, text: textOf(msg), msg, emoji: b.emoji, btn };
    V.code = scene.code; V.style = scene.style || V.style;
    // ссылка вела на прежнюю версию: новую загрузим при отправке
    delete msg.vidId;
    save();
    btn.classList.add("ready");
    label("✈️ Отправить");
    vidNote(btn, T(`✏️ Правки внесены (${n} из ${VID_EDITS})`));
    videoDone(true, b.title);
    });
  } catch (err) {
    console.error(err);
    btn._run = null;
    if (/аккаунт|account|закончил|left|лимит|limit|правок/i.test(err.message || "")) toast(err.message);
    btn._ready = prev;
    label(prev ? "✈️ Отправить" : "🎬 Видео");
    vidNote(btn, "⚠️ " + T("Правки не получились, остался прежний ролик."));
    // v157: под строкой — настоящая причина одной строкой, чтобы было видно, что случилось
    try {
      const m0 = String((err && err.message) || err || "").replace(/\s+/g, " ").trim();
      const why = !m0 ? LL("неизвестная ошибка", "unknown error") : /[а-яё]/i.test(m0) ? m0 : LL("ошибка при сборке видео: ", "video build error: ") + m0;
      const note = btn.closest(".msg-actions").nextElementSibling;
      if (note && note.classList.contains("vid-note")) { const w = el("div", "vid-note vid-why"); w.textContent = LL("Причина: ", "Reason: ") + why.slice(0, 160); note.after(w); }
    } catch (_) {}
    videoDone(false, "");
  } finally {
    CUR_EDIT_OF = null; btn.disabled = false; VIDEO_BUSY = false; waitNote(btn, false); wakeOff();
    showEditBtn(btn, msg);
  }
}

/* ===== Звук роликов на устройстве: своя запись заказчика и голос с музыкой готового ролика (для правок) ===== */
const VDB = {
  db: null, wait: null,
  open() {
    if (this.wait) return this.wait;
    return (this.wait = new Promise((res) => {
      try {
        const r = indexedDB.open("pomoshnik-vid", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("a", { keyPath: "k" }).createIndex("t", "t");
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = r.onblocked = () => res(null);
      } catch (_) { res(null); }
    }));
  },
  async put(k, blob) {
    const db = await this.open(); if (!db) throw new Error("хранилище недоступно");
    await new Promise((res, rej) => {
      const tx = db.transaction("a", "readwrite"), st = tx.objectStore("a");
      st.put({ k, blob, t: Date.now() });
      // храним не больше 16 записей (звук последних роликов и записей), старые удаляем
      const c = st.count();
      c.onsuccess = () => { let extra = c.result - 16; if (extra > 0) st.index("t").openCursor().onsuccess = (e) => { const cur = e.target.result; if (cur && extra-- > 0) { cur.delete(); cur.continue(); } }; };
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  },
  async get(k) {
    const db = await this.open(); if (!db) return null;
    return new Promise((res) => { try { const r = db.transaction("a").objectStore("a").get(k); r.onsuccess = () => res(r.result ? r.result.blob : null); r.onerror = () => res(null); } catch (_) { res(null); } });
  },
  async has(k) {
    const db = await this.open(); if (!db) return false;
    return new Promise((res) => { try { const r = db.transaction("a").objectStore("a").count(k); r.onsuccess = () => res(r.result > 0); r.onerror = () => res(false); } catch (_) { res(false); } });
  },
};
// PCM (VRATE, моно) ↔ 16-битный блоб: вдвое меньше места
function pcmToBlob(pcm) {
  const a = new Int16Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) a[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767)));
  return new Blob([a.buffer], { type: "application/octet-stream" });
}
async function blobToPcm(b) {
  const a = new Int16Array(await b.arrayBuffer()), out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] / 32767;
  return out;
}
// запись → PCM нужной частоты, моно
async function decodeToRate(blob, rate) {
  const buf = await blob.arrayBuffer();
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  let au;
  try { au = await ac.decodeAudioData(buf); } finally { try { ac.close && ac.close(); } catch (_) {} }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(au.duration * rate)), rate);
  const src = off.createBufferSource(); src.buffer = au; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0);
}
// громкость записи по окнам step секунд (RMS) — для уточнения границ фраз по тишине
function rmsEnv(pcm, rate, step) {
  const n = Math.max(1, Math.round(rate * step)), out = new Float32Array(Math.ceil(pcm.length / n));
  for (let j = 0; j < out.length; j++) { let s = 0, c = 0; for (let i = j * n; i < Math.min(pcm.length, (j + 1) * n); i += 4) { s += pcm[i] * pcm[i]; c++; } out[j] = Math.sqrt(s / Math.max(1, c)); }
  return out;
}
function pcmWav(pcm, rate) {
  const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) wav.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); wav.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt "); wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); w(36, "data"); wav.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([wav.buffer], { type: "audio/wav" });
}
// разбор записи в Gemini через прослойку: язык и фразы с временем; звук уходит 16 кГц моно WAV (до 120 с ≈ 3,8 МБ)
async function voiceParse(blob) {
  const p16 = await decodeToRate(blob, 16000);
  const d = await apiPost("/voice-parse", { audio: await toBase64(pcmWav(p16, 16000)), mime: "audio/wav", sec: +(p16.length / 16000).toFixed(2) });
  const ph = vtCleanPhrases(d.phrases, p16.length / 16000);
  if (!ph.length) throw new Error(T("в записи не нашлось речи"));
  return { lang: String(d.lang || ""), phrases: ph };
}
// своя озвучка из вложения: запись разбирается, становится ответом в разговоре и сразу идёт в ролик
async function ownVoiceVideo(au) {
  const bubble = el("div", "msg assistant"), body = el("div", "md typing");
  body.textContent = T("🎙 Разбираю запись…");
  bubble.append(body); $("#messages").append(bubble); scrollDown();
  setBusy(true);
  try {
    const k = "ua:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await VDB.put(k, au.file);
    const d = await voiceParse(au.file);
    const text = "🎙 " + d.phrases.map((x) => x.text).join(" ");
    const msg = { role: "assistant", content: [{ type: "text", text }], ownVoice: { k, name: au.name, lang: d.lang, phrases: d.phrases, dur: au.dur } };
    body.classList.remove("typing"); body.innerHTML = md(text);
    CHAT.messages.push(msg);
    const acts = actions(text, msg); bubble.append(acts);
    await save();
    // заголовок заставки — как у обычных роликов: название разговора, которое модель придумывает по тексту;
    // пока его нет, вместо имени файла — начало записи (как текст вопроса в обычном разговоре)
    if (!CHAT.renamed && CHAT.title === au.name) CHAT.title = d.phrases[0].text.slice(0, 60);
    await Promise.race([autoTitle(CHAT), new Promise((r) => setTimeout(r, 8000))]);
    setBusy(false);
    const vb = acts.querySelector(".vid-btn");
    if (vb) videoButton(vb, text, msg, { autoShare: true });
  } catch (e) {
    body.classList.remove("typing");
    bubble.className = "msg err";
    bubble.textContent = T("Запись не получилось разобрать: ") + ((e && e.message) || e);
    // вопрос без ответа убираем из контекста, как при ошибке ответа
    if (CHAT.messages.length && CHAT.messages[CHAT.messages.length - 1].role === "user") { CHAT.messages.pop(); await save(); }
  } finally { setBusy(false); }
}

function downloadFile(file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function saveVideo(file, btn) {
  // на телефоне — меню «Поделиться» (сохранить в галерею, отправить в мессенджер); иначе — скачивание
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ===== Делиться роликами: ссылка с подписью, просмотры, сердечки и ответы ===== */
function vidLink(id) { return "https://pomoshnik.ai/v/?" + id; }
function openVSheet(id) { const sh = $("#" + id); if (sh.hidden) pushNav(); sh.hidden = false; }
function authHeaders(extra) { return { "X-User": encodeURIComponent(SESSION.user), "X-Pass": encodeURIComponent(SESSION.password), ...extra }; }
async function apiPost(path, body) {
  const r = await fetch(CFG.proxy + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: SESSION.user, password: SESSION.password, ...body }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Нет связи");
  return d;
}
// кадр из ролика для обложки (на 1-й секунде)
function videoPoster(file) {
  return new Promise((res) => {
    const v = document.createElement("video"), url = URL.createObjectURL(file);
    const done = (b) => { URL.revokeObjectURL(url); res(b); };
    const t = setTimeout(() => done(null), 6000);
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    v.onloadeddata = () => { try { v.currentTime = Math.min(1, (v.duration || 2) / 3); } catch (_) { clearTimeout(t); done(null); } };
    v.onseeked = () => {
      try { const c = document.createElement("canvas"); c.width = 360; c.height = 640; c.getContext("2d").drawImage(v, 0, 0, 360, 640); c.toBlob((b) => { clearTimeout(t); done(b); }, "image/jpeg", 0.78); }
      catch (_) { clearTimeout(t); done(null); }
    };
    v.onerror = () => { clearTimeout(t); done(null); };
  });
}
async function uploadVideo(file, meta) {
  const r = await fetch(CFG.proxy + "/video-upload", { method: "POST", headers: authHeaders({ "Content-Type": file.type || "video/mp4", "X-Meta": encodeURIComponent(JSON.stringify(meta)) }), body: file });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.id) throw new Error(d.error || "Не удалось загрузить ролик");
  videoPoster(file).then((b) => b && fetch(CFG.proxy + "/video-poster?id=" + d.id, { method: "POST", headers: authHeaders({ "Content-Type": "image/jpeg" }), body: b })).catch(() => {});
  return d.id;
}
let SHARE = null;
function stopSharePreview() { const v = $("#share-video"); if (v) { try { v.pause(); } catch (_) {} } if (SHARE && SHARE.url) { URL.revokeObjectURL(SHARE.url); SHARE.url = null; } v && v.removeAttribute("src"); }
function shareStatus(t) { $("#share-status").textContent = t || ""; }
function openShare(file, ctx = {}) {
  stopSharePreview();
  const msg = ctx.msg || null;
  const S = SHARE = { file, ctx, url: URL.createObjectURL(file), id: msg && msg.vidId ? msg.vidId : null, up: null };
  const v = $("#share-video"); v.src = S.url;
  const cap = $("#share-caption");
  cap.value = msg && msg.vidCaption ? msg.vidCaption : ""; cap.placeholder = T("Придумываю подпись…");
  if (!cap.value) apiPost("/caption", { text: (ctx.text || "").slice(0, 2500), title: ctx.title || "", lang: LANG }).then((d) => { if (SHARE === S && !cap.value) cap.value = d.caption || ""; }).catch(() => { cap.placeholder = T("Напишите пару слов к ролику"); });
  // ролик загружается сразу, пока человек читает подпись, — тогда «Отправить ссылку» срабатывает мгновенно
  const linkBtn = $("#share-link");
  const ready = () => { linkBtn.disabled = false; linkBtn.textContent = T("🔗 Отправить ссылку"); shareStatus(T("По ссылке видно, сколько раз посмотрели, и вам могут ответить")); };
  if (S.id) ready();
  else {
    linkBtn.disabled = true; linkBtn.textContent = T("⏳ Готовлю ссылку…"); shareStatus("");
    S.up = uploadVideo(file, { title: ctx.title || "", caption: "", name: me().name || profile().name || "", lang: LANG })
      .then((id) => { S.id = id; if (msg) { msg.vidId = id; save(); } if (SHARE === S) ready(); return id; })
      .catch((e) => { if (SHARE === S) { linkBtn.disabled = false; linkBtn.textContent = T("🔁 Повторить"); shareStatus(T("Ссылка не получилась: ") + e.message); } throw e; });
  }
  linkBtn.onclick = async () => {
    if (!S.id) { try { await openShare(file, ctx); } catch (_) {} return; }
    const text = cap.value.trim();
    if (msg) { msg.vidCaption = text; save(); }
    track("Видео: ссылка"); pubVideo(S);
    await shareText((text ? text + "\n" : "") + vidLink(S.id));
  };
  // «Отправить файлом» — меню телефона (мессенджеры); «Сохранить» — сразу файлом в телефон
  $("#share-file").onclick = async () => {
    track("Видео: файл"); pubVideo(S);
    const text = cap.value.trim();
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: text || undefined }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    downloadFile(file);
  };
  const sv = $("#share-save"), ios = /iPhone|iPad|iPod/.test(navigator.userAgent), mobile = ios || /Android/.test(navigator.userAgent);
  sv.textContent = mobile ? LL("📥 Сохранить на телефон", "📥 Save to phone") : LL("📥 Скачать файл", "📥 Download file");
  sv.onclick = async () => {
    track("Видео сохранено");
    // на iPhone сохранить в «Фото» можно только через меню «Поделиться» → «Сохранить видео»
    if (ios && navigator.canShare && navigator.canShare({ files: [file] })) {
      toast(LL("В меню выберите «Сохранить видео»", "Choose «Save Video» in the menu"));
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    downloadFile(file);
    toast(mobile ? LL("Ролик сохраняется в «Загрузки», он появится и в галерее", "Saving to Downloads, it will also appear in your gallery") : LL("Ролик скачивается", "Downloading the video"));
  };
  // правки готового ролика: та же кнопка, что под роликом в разговоре
  // (в разметке прежней версии кнопки нет: тогда лист открывается как раньше)
  const ed = document.querySelector("#share-edit");
  if (ed) {
    ed.hidden = !(ctx.btn && msg && msg.vid && msg.vid.code && (msg.vid.edits || 0) < VID_EDITS);
    ed.onclick = () => { navBack(); openEditBox(ctx.btn, msg); };
  }
  renderAud(S, msg);
  renderPageMaker(S, msg, ctx);
  openVSheet("share-sheet");
}
// кто из семьи увидит ролик в ленте: по умолчанию все, выбор спрятан в неброскую строку
// страница из ролика (пока только у администратора): контакты → Opus делает посадочную страницу с роликом и формой заявки
function renderPageMaker(S, msg, ctx) {
  const box = $("#share-page"); box.innerHTML = ""; box.hidden = !me().admin; if (box.hidden) return;
  const saved = store.get("pageContacts:" + SESSION.user) || {};
  const link = (id) => "https://pomoshnik.ai/p/?" + id;
  const showDone = (id) => {
    box.innerHTML = "";
    const row = el("div", "page-done");
    const a = el("a", "btn btn-primary"); a.textContent = "🌐 Открыть страницу"; a.href = link(id); a.target = "_blank"; a.rel = "noopener";
    const cp = el("button", "btn btn-ghost"); cp.type = "button"; cp.textContent = "🔗 Скопировать ссылку";
    cp.onclick = async () => { try { await navigator.clipboard.writeText(link(id)); toast("Ссылка скопирована"); } catch (_) { prompt("Ссылка:", link(id)); } };
    const ld = el("button", "btn btn-ghost"); ld.type = "button"; ld.textContent = "📥 Заявки";
    const out = el("div", "page-leads");
    ld.onclick = async () => {
      out.textContent = "Загружаю…";
      try {
        const d = await apiPost("/page-leads", { id }); out.innerHTML = "";
        out.append(el("p", "sheet-hint")); out.lastChild.textContent = `Просмотров: ${d.views} · заявок: ${d.leads.length}`;
        d.leads.forEach((l) => { const p = el("p", "page-lead"); p.textContent = `${new Date(l.at).toLocaleString(LOCALE())} · ${l.name || "без имени"} · ${l.phone || ""}${l.msg ? " · " + l.msg : ""}`; out.append(p); });
      } catch (e) { out.textContent = e.message; }
    };
    const again = el("button", "aud-line"); again.type = "button"; again.textContent = "↻ Сделать страницу заново";
    again.onclick = () => form(id);
    row.append(a, cp, ld); box.append(row, out, again);
  };
  const form = (pageId) => {
    box.innerHTML = "";
    const f = el("div", "page-form");
    const inp = (ph, key, mode) => { const i = el("input"); i.placeholder = ph; i.value = saved[key] || ""; if (mode) i.inputMode = mode; i.dataset.key = key; f.append(i); return i; };
    const t = el("p", "sheet-hint"); t.textContent = "🌐 Страница из ролика: ролик, текст, кнопки связи и форма заявки. Контакты необязательны."; f.append(t);
    const ins = [inp("Имя или название (например, Студия Анны)", "name"), inp("WhatsApp: +7 900 000-00-00", "whatsapp", "tel"), inp("Telegram: ник без @", "telegram"), inp("Телефон для звонка", "phone", "tel")];
    const go = el("button", "btn btn-primary btn-wide"); go.type = "button"; go.textContent = "Сделать страницу";
    go.onclick = async () => {
      const contacts = {}; ins.forEach((i) => (contacts[i.dataset.key] = i.value.trim()));
      store.set("pageContacts:" + SESSION.user, contacts);
      go.disabled = true; go.textContent = "⏳ Ролик загружается…";
      try {
        const vid = S.id || (S.up && (await S.up)); if (!vid) throw new Error("Ролик ещё не загрузился");
        go.textContent = "⏳ Claude делает страницу, ~30 сек…";
        const d = await apiPost("/page-make", { videoId: vid, pageId, text: (ctx && ctx.text) || "", title: (ctx && ctx.title) || "", contacts, lang: LANG });
        if (msg) { msg.pageId = d.id; save(); }
        showDone(d.id);
      } catch (e) { go.disabled = false; go.textContent = "Сделать страницу"; toast(e.message || "Не получилось"); }
    };
    f.append(go); box.append(f);
  };
  if (msg && msg.pageId) showDone(msg.pageId);
  else { const b = el("button", "btn btn-ghost btn-wide"); b.type = "button"; b.textContent = "🌐 Сделать страницу из ролика"; b.onclick = () => form(); box.append(b); }
}
// ролик попадает в семейную ленту только когда им поделились (ссылкой или файлом), а не при сохранении себе
function pubVideo(S) { (async () => { try { const id = S.id || (S.up && (await S.up)); if (id && !S.pub) { await apiPost("/video-pub", { id }); S.pub = true; } } catch (_) {} })(); }
function renderAud(S, msg) {
  const box = $("#share-aud");
  const fam = CFG.users[SESSION.user] ? Object.entries(CFG.users).filter(([id]) => id !== SESSION.user) : [];
  box.hidden = !fam.length; if (!fam.length) return;
  if (S.aud === undefined) S.aud = msg && msg.vidAud !== undefined ? msg.vidAud : null;
  const label = () => S.aud === null ? LL("все", "everyone") : !S.aud.length ? LL("только по ссылке", "link only") : S.aud.map((id) => (CFG.users[id] || {}).name || id).join(", ");
  const apply = async () => {
    if (msg) { msg.vidAud = S.aud; save(); }
    try { const id = S.id || (S.up && (await S.up)); if (id) await apiPost("/video-aud", { id, aud: S.aud }); } catch (_) {}
  };
  const draw = (open) => {
    box.innerHTML = "";
    const line = el("button", "aud-line"); line.type = "button";
    line.textContent = `👥 ${LL("Увидят в семье", "Family will see")}: ${label()} · ${open ? LL("готово", "done") : LL("изменить", "change")}`;
    line.onclick = () => draw(!open);
    box.append(line);
    if (!open) return;
    const chips = el("div", "aud-chips");
    const mk = (text, on, fn) => { const b = el("button", "aud-chip" + (on ? " on" : "")); b.type = "button"; b.textContent = text; b.onclick = () => { fn(); apply(); draw(true); }; chips.append(b); };
    mk(LL("Все", "Everyone"), S.aud === null, () => (S.aud = null));
    fam.forEach(([id, u]) => mk(`${u.avatar || ""} ${u.name || id}`.trim(), Array.isArray(S.aud) && S.aud.includes(id), () => {
      const cur = Array.isArray(S.aud) ? S.aud.slice() : [];
      const i = cur.indexOf(id); i >= 0 ? cur.splice(i, 1) : cur.push(id);
      S.aud = cur.length ? cur : null;
    }));
    mk("🔒 " + LL("Только по ссылке", "Link only"), Array.isArray(S.aud) && !S.aud.length, () => (S.aud = []));
    box.append(chips);
  };
  draw(false);
  if (S.aud !== null) apply();
}
async function shareText(t) {
  if (navigator.share) { try { await navigator.share({ text: t }); return; } catch (e) { if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(t); toast(T("Ссылка скопирована: вставьте её в WhatsApp или Telegram")); }
  catch (_) { prompt(T("Скопируйте ссылку:"), t); }
}
$("#share-close").onclick = () => navBack();
$("#share-sheet").onclick = (e) => { if (e.target.id === "share-sheet") navBack(); };

// ролики: мои (просмотры, сердечки, ответы) и семейные за неделю
let VSTATS = null;
function vidSeen() { return store.get("vidSeen:" + SESSION.user) || {}; }
function markVidSeen() {
  if (!VSTATS) return;
  const seen = {}; VSTATS.mine.forEach((v) => (seen[v.id] = { views: v.views, hearts: v.hearts, replies: (v.replies || []).length }));
  store.set("vidSeen:" + SESSION.user, seen);
  store.set("vidFamilySeen:" + SESSION.user, Date.now());
}
async function loadVidStats() { try { VSTATS = await apiPost("/video-stats", {}); } catch (_) { VSTATS = VSTATS || null; } return VSTATS; }
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
async function refreshVidBanner() {
  const box = $("#vid-banner"); box.hidden = true;
  const st = await loadVidStats(); if (!st || curScreen() !== "screen-home") return;
  const seen = vidSeen(), lines = [];
  st.mine.forEach((v) => {
    const s = seen[v.id] || { views: 0, hearts: 0, replies: 0 };
    const newR = (v.replies || []).slice(0, (v.replies || []).length - s.replies);
    newR.slice(0, 2).forEach((r) => lines.push(`💬 ${r.name || T("Кто-то")} ${T("ответил(а) на ваш ролик:")} «${r.text.slice(0, 80)}»`));
    if (v.views > s.views || v.hearts > s.hearts) lines.push(`❤️ «${v.title || T("Ролик")}»: ${v.views} ${plural(v.views, "просмотр", "просмотра", "просмотров")}${v.hearts ? `, ${v.hearts} ${plural(v.hearts, "сердечко", "сердечка", "сердечек")}` : ""}`);
  });
  const lastFam = store.get("vidFamilySeen:" + SESSION.user) || 0;
  const famNew = st.family.filter((v) => v.user !== SESSION.user && v.created > lastFam);
  if (famNew.length) lines.push(`🎬 ${T("Новые ролики семьи за неделю:")} ${famNew.length}`);
  if (!lines.length) return;
  box.innerHTML = "";
  const b = el("button", "vid-banner-row"); b.type = "button";
  b.innerHTML = lines.slice(0, 3).map((l) => `<span>${esc(l)}</span>`).join("");
  b.onclick = () => openVideos(famNew.length && !st.mine.length ? "family" : "mine");
  box.append(b); box.hidden = false;
}
let VIDTAB = "mine";
async function openVideos(tab) {
  if (tab) VIDTAB = tab;
  const fam = !!CFG.users[SESSION.user];
  $("#videos-tabs").hidden = !fam; if (!fam) VIDTAB = "mine";
  openVSheet("videos-sheet");
  const list = $("#videos-list"); list.innerHTML = `<p class="sheet-hint">${T("Загружаю…")}</p>`;
  const st = await loadVidStats();
  renderVideos(st);
  markVidSeen(); $("#vid-banner").hidden = true;
}
function renderVideos(st) {
  document.querySelectorAll("#videos-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === VIDTAB));
  const list = $("#videos-list"); list.innerHTML = "";
  if (!st) { list.innerHTML = `<p class="sheet-hint">${T("Нет связи. Попробуйте позже.")}</p>`; return; }
  $("#vtab-all").hidden = !st.all; $("#vtab-authors").hidden = !st.all;
  if ((VIDTAB === "all" || VIDTAB === "authors") && !st.all) VIDTAB = "mine";
  if (VIDTAB === "authors") { renderAuthors(list); return; }
  const items = VIDTAB === "mine" ? st.mine : VIDTAB === "all" ? st.all : st.family;
  if (!items.length) {
    list.innerHTML = `<p class="sheet-hint">${VIDTAB === "all" ? LL("Пока никто не отправлял роликов.", "No videos yet.") : VIDTAB === "mine" ? T("Пока нет отправленных роликов. Под любым ответом нажмите «🎬 Видео», потом «✈️ Отправить» → «Отправить ссылку».") : T("За неделю в семье ещё не отправляли роликов.")}</p>`;
    return;
  }
  const seen = vidSeen();
  items.forEach((v) => {
    const c = el("div", "vid-item");
    const who = VIDTAB !== "mine" ? `<span class="vid-who">${esc(v.user === SESSION.user ? T("Вы") : v.name || (/^[gu]_/.test(v.user) ? LL("Гость", "Guest") : v.user))}</span>` : "";
    const s = seen[v.id] || { views: 0, hearts: 0, replies: 0 };
    const fresh = VIDTAB === "mine" && (v.views > s.views || v.hearts > s.hearts || (v.replies || []).length > s.replies);
    c.innerHTML = `<img class="vid-thumb" alt="" loading="lazy" ${v.poster ? `src="${CFG.proxy}/video/${v.id}.jpg"` : ""}>
      <div class="vid-body">${who}<b>${esc(v.title || T("Ролик"))}</b>
        <span class="vid-stats">${fresh ? '<span class="vid-new">' + T("новое") + "</span> " : ""}👀 ${v.views} · ❤️ ${v.hearts}${VIDTAB === "mine" ? ` · 💬 ${(v.replies || []).length}` : ""}${v.shares ? ` · 🔁 ${v.shares}` : ""}${v.cta ? ` · ➡️ ${v.cta}` : ""}${v.joins ? ` · 🙋 ${v.joins}` : ""} · ${fmtDate(v.created)}</span>
        <div class="vid-replies"></div>
        <div class="vid-btns"><button type="button" class="vid-open">▶ ${T("Смотреть")}</button><button type="button" class="vid-again">📤 ${VIDTAB === "mine" ? T("Отправить ещё") : T("Переслать")}</button></div>
      </div>`;
    const rep = c.querySelector(".vid-replies");
    (v.replies || []).slice(0, 5).forEach((r) => { const p = el("p", "vid-reply"); p.textContent = `💬 ${r.name || T("Кто-то")}: ${r.text}`; rep.append(p); });
    c.querySelector(".vid-open").onclick = () => window.open(vidLink(v.id), "_blank");
    if (VIDTAB !== "family") {
      const sb = el("button", "vid-stat"); sb.type = "button"; sb.textContent = "📊 " + LL("Статистика", "Stats");
      const box = el("div", "vid-detail"); box.hidden = true;
      sb.onclick = () => { box.hidden = !box.hidden; if (!box.hidden && !box.dataset.ok) vidDetail(v.id, box); };
      c.querySelector(".vid-btns").append(sb); c.querySelector(".vid-body").append(box);
    }
    c.querySelector(".vid-again").onclick = () => shareText((v.title ? v.title + "\n" : "") + vidLink(v.id));
    list.append(c);
  });
}
document.querySelectorAll("#videos-tabs button").forEach((b) => (b.onclick = () => { VIDTAB = b.dataset.tab; renderVideos(VSTATS); }));
$("#videos-close").onclick = () => navBack();
$("#videos-sheet").onclick = (e) => { if (e.target.id === "videos-sheet") navBack(); };

// кнопка «Видео» под свежим ответом мягко пульсирует, чтобы её заметили (как иконки на главном экране)
function hintVideo(b) {
  document.querySelectorAll(".vid-btn.hint").forEach((x) => x.classList.remove("hint"));
  if (!b || b.disabled) return;
  b.classList.add("hint");
  b.addEventListener("click", () => b.classList.remove("hint"), { once: true });
}
// администратор: кто делает ролики, откуда, на каком тарифе и какой отклик получает
async function renderAuthors(list) {
  list.innerHTML = `<p class="sheet-hint">${LL("Загружаю…", "Loading…")}</p>`;
  try {
    const d = await apiPost("/admin", { action: "creators" });
    list.innerHTML = "";
    const all = d.creators || [];
    const tot = all.reduce((a, c) => ({ made: a.made + c.creative + c.simple, shared: a.shared + c.shared, views: a.views + c.views, joins: a.joins + c.joins }), { made: 0, shared: 0, views: 0, joins: 0 });
    const head = el("p", "sheet-hint");
    head.textContent = `Авторов: ${all.length} · роликов сделано: ${tot.made} · отправлено ссылкой: ${tot.shared} · просмотров: ${tot.views} · привели новых: ${tot.joins}`;
    list.append(head);
    if (!all.length) { list.append(Object.assign(el("p", "sheet-hint"), { textContent: "Пока никто не делал роликов." })); return; }
    const planRu = { trial: "пробный", free: "бесплатный", family: "Семья", familyplus: "Семья+", "семья": "семья" };
    all.forEach((c) => {
      const card = el("div", "vid-item author");
      const who = c.name || (c.login && !/^[gu]_/.test(c.login) ? c.login : "Гость " + c.user.slice(2, 7));
      const where = [tzCity(c.tz), langCountry(c.plang)].filter((x) => x && x !== LL("неизвестно", "unknown")).join(", ");
      card.innerHTML = `<div class="vid-body"><b>${esc(who)}</b>
        <span class="vid-who">${esc(planRu[c.plan] || c.plan || "")}${c.login && !/^[gu]_/.test(c.login) && c.login !== who ? " · вход: " + esc(c.login) : ""}</span>
        <span class="vid-stats">${esc([where, c.os, c.since ? "с " + new Date(c.since).toLocaleDateString(LOCALE()) : "", c.last ? "был " + fmtDate(c.last) : "", c.ref ? "пришёл по ссылке" : ""].filter(Boolean).join(" · "))}</span>
        <span class="vid-stats">🎬 сделал: творческих ${c.creative}, простых ${c.simple}${c.sec ? ` (${Math.round(c.sec / 60)} мин)` : ""} · 📤 отправил ${c.shared}</span>
        <span class="vid-stats">👀 ${c.views} · ❤️ ${c.hearts} · 💬 ${c.replies} · 🔁 переслали ${c.shares} · ➡️ перешли ${c.cta} · 🙋 привёл новых ${c.joins}</span></div>`;
      list.append(card);
    });
  } catch (e) { list.innerHTML = `<p class="sheet-hint">${esc(e.message)}</p>`; }
}

// подробная статистика ролика: города, устройства, откуда открыли, сколько досмотрели, имена
const TZ_RU = { Moscow: "Москва", Samara: "Самара", Yekaterinburg: "Екатеринбург", Omsk: "Омск", Novosibirsk: "Новосибирск", Krasnoyarsk: "Красноярск", Irkutsk: "Иркутск", Yakutsk: "Якутск", Vladivostok: "Владивосток", Magadan: "Магадан", Kamchatka: "Камчатка", Kaliningrad: "Калининград", Volgograd: "Волгоград", Saratov: "Саратов", Astrakhan: "Астрахань", Ulyanovsk: "Ульяновск", Barnaul: "Барнаул", Tomsk: "Томск", Novokuznetsk: "Новокузнецк", Chita: "Чита", Kyiv: "Киев", Kiev: "Киев", Minsk: "Минск", Almaty: "Алматы", Astana: "Астана", Tashkent: "Ташкент", Tbilisi: "Тбилиси", Yerevan: "Ереван", Baku: "Баку", Istanbul: "Стамбул", Kuala_Lumpur: "Куала-Лумпур", Makassar: "Бали / Макассар", Jakarta: "Джакарта", Bangkok: "Бангкок", Dubai: "Дубай", Berlin: "Берлин", London: "Лондон", Paris: "Париж", Riga: "Рига", Tallinn: "Таллин", Vilnius: "Вильнюс", Warsaw: "Варшава", Prague: "Прага", Belgrade: "Белград" };
function tzCity(tz) { const c = (tz || "").split("/").pop(); return c ? (LANG === "ru" && TZ_RU[c]) || c.replace(/_/g, " ") : LL("неизвестно", "unknown"); }
function langCountry(l) { const r = ((l || "").split("-")[1] || "").split(/[@_]/)[0]; if (!/^[A-Za-z]{2}$/.test(r)) return ""; try { return new Intl.DisplayNames([LANG], { type: "region" }).of(r.toUpperCase()) || r; } catch (_) { return r; } }
async function vidDetail(id, box) {
  box.innerHTML = `<p class="sheet-hint">${LL("Загружаю…", "Loading…")}</p>`;
  try {
    const d = await apiPost("/video-detail", { id });
    box.dataset.ok = "1";
    const vs = d.views || [], uniq = vs.filter((x) => !x.repeat), full = vs.filter((x) => x.pct >= 90).length;
    const avg = vs.length ? Math.round(vs.reduce((a, x) => a + (x.pct || 0), 0) / vs.length) : 0;
    const tally = (f) => { const m = {}; vs.forEach((x) => { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ") || "—"; };
    const names = [...new Set(vs.map((x) => x.name).concat((d.reacts || []).map((r) => r.name)).filter(Boolean))];
    const line = (x) => {
      const where = [tzCity(x.tz), langCountry(x.lang)].filter(Boolean).join(", ");
      return `${new Date(x.at).toLocaleString(LOCALE(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${where}${x.os ? " · " + x.os : ""}${x.app ? " · " + x.app : ""}${x.name ? " · " + x.name : ""} · ${x.pct || 0}%${x.repeat ? " · " + LL("повторно", "again") : ""}`;
    };
    box.innerHTML = "";
    const sum = el("div", "vd-sum");
    sum.innerHTML = [
      `<b>${LL("Просмотров", "Views")}:</b> ${vs.length} (${LL("разных зрителей", "different viewers")} ~${uniq.length}) · ❤️ ${d.hearts}`,
      `<b>${LL("Досмотрели", "Watched")}:</b> ${LL("до конца", "to the end")} ${full}, ${LL("в среднем", "on average")} ${avg}%`,
      `<b>${LL("Откуда", "Where")}:</b> ${esc(tally((x) => tzCity(x.tz)))}`,
      `<b>${LL("Страна по языку телефона", "Country by phone language")}:</b> ${esc(tally((x) => langCountry(x.lang)))}`,
      `<b>${LL("Устройства", "Devices")}:</b> ${esc(tally((x) => x.os))}`,
      `<b>${LL("Открыли из", "Opened from")}:</b> ${esc(tally((x) => x.app || LL("браузер", "browser")))}`,
      names.length ? `<b>${LL("Имена", "Names")}:</b> ${esc(names.join(", "))}` : "",
      `<span class="vd-exp">${LL("Ролик хранится до", "Kept until")} ${new Date(d.expires).toLocaleDateString(LOCALE())}</span>`,
    ].filter(Boolean).map((x) => `<p>${x}</p>`).join("");
    box.append(sum);
    if (vs.length) {
      const ul = el("ul", "vd-list");
      vs.slice(0, 40).forEach((x) => { const li = el("li"); li.textContent = line(x); ul.append(li); });
      box.append(ul);
    }
  } catch (e) { box.innerHTML = `<p class="sheet-hint">${esc(e.message)}</p>`; }
}

// под полезным ответом — предложение сделать ролик и отправить семье
function offerVideo(acts, text, msg) {
  if (CHAT && CHAT.autoVideo) {
    CHAT.autoVideo = false; save();
    const vb = acts.querySelector(".vid-btn"); if (vb) setTimeout(() => videoButton(vb, text, msg, { autoShare: true }), 300);
    return;
  }
  if (plain(text).length < 450 || !useGemini()) return;
  document.querySelectorAll(".offer-vid").forEach((x) => x.remove());
  const b = el("button", "offer-vid"); b.type = "button";
  b.textContent = T("🎬 Сделать ролик и отправить семье");
  b.onclick = () => { b.remove(); const vb = acts.querySelector(".vid-btn"); if (vb) videoButton(vb, text, msg, { autoShare: true }); };
  acts.after(b);
}
// видеооткрытка ко дню рождения: Claude пишет поздравление, из него сразу делается ролик
function bdayVideo(b) {
  const useHelper = CFG.helpers && CFG.helpers.birthdays && allowedHelpers().some(([id]) => id === "birthdays");
  if (useHelper) pickHelper("birthdays"); else openChat(newChat((me().presets || Object.keys(CFG.presets))[0]));
  CHAT.autoVideo = true;
  setTimeout(() => quickSend(LANG === "en"
    ? `Write a short warm birthday greeting for ${b.name} from me (4–6 sentences) — I'll turn it into a video card.`
    : `Напиши короткое тёплое поздравление с днём рождения для: ${b.name}, от меня (4–6 предложений). Из него я сделаю видеооткрытку.`), 60);
}

/* ===== VT: время слов по паузам голоса, чек-лист озвучки, подбор стиля, цена ролика =====
   Чистые функции без DOM и без глобальных переменных приложения: их можно проверить в node
   (блок между метками VT-BEGIN и VT-END), а vtNorm/vtNumOf/vtWhen уходят ещё и в песочницу ролика. */
// VT-BEGIN
// цены моделей ($ за миллион токенов: вход, выход) и курс — одно место для подсчёта цены ролика
const VIDEO_COST = { usdRub: 81, models: { "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] } };
const VT_RU_NUM = { ноль: 0, один: 1, одна: 1, одно: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
  одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
  двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90,
  сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
  двух: 2, трех: 3, четырех: 4, пяти: 5, шести: 6, семи: 7, восьми: 8, девяти: 9, десяти: 10, двенадцати: 12, пятнадцати: 15, двадцати: 20, тридцати: 30, сорока: 40, пятидесяти: 50, ста: 100, сотни: 100, сотен: 100,
  тысяча: 1e3, тысячи: 1e3, тысяч: 1e3, тысячу: 1e3, миллион: 1e6, миллиона: 1e6, миллионов: 1e6, миллиард: 1e9, миллиарда: 1e9, миллиардов: 1e9 };
function vtNorm(w) { return String(w == null ? "" : w).toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, ""); }
// число в слове: «12», «№3» → 3, «семь» → 7; иначе null
function vtNumOf(w) {
  const s = String(w == null ? "" : w).replace(/[\s\u00a0]/g, "").replace(/^№/, "");
  if (/^\d+([.,]\d+)?$/.test(s)) return parseFloat(s.replace(",", "."));
  const n = vtNorm(w);
  return Object.prototype.hasOwnProperty.call(VT_RU_NUM, n) && VT_RU_NUM[n] < 1e3 ? VT_RU_NUM[n] : null;
}
// k.when: секунда, когда звучит n-е (с 1) вхождение слова; регистр, ё и окончания не важны; числа цифрами и словами равны
function vtWhen(words, q, n, def) {
  if (!Array.isArray(words) || !words.length || q == null) return def === undefined ? null : def;
  const qn = vtNorm(q), num = vtNumOf(q);
  n = Math.max(1, Math.floor(+n || 1));
  if (!qn) return def === undefined ? null : def;
  const END = ["иями", "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими", "ая", "яя", "ое", "ее", "ые", "ие", "ый", "ий", "ой", "ую", "юю", "ых", "их", "ым", "им", "ом", "ем", "ам", "ям", "ах", "ях", "ов", "ев", "ей", "ут", "ют", "ат", "ят", "ит", "ет", "ть", "ти", "а", "я", "о", "е", "ы", "и", "у", "ю", "ь", "s"];
  let st = qn;
  for (const e of END) if (st.length - e.length >= 3 && st.endsWith(e)) { st = st.slice(0, -e.length); break; }
  const pre = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
  const hit = [];
  for (const x of words) {
    if (!x) continue;
    const wn = vtNorm(x.w);
    if (!wn) continue;
    if (num != null) { if (vtNumOf(x.w) === num) hit.push(x); continue; }
    if (wn === qn) { hit.push(x); continue; }
    const p = pre(st, wn);
    if (p >= Math.max(3, Math.min(st.length, wn.length) - 1) && Math.abs(wn.length - qn.length) <= 3 + Math.max(0, qn.length - st.length)) hit.push(x);
  }
  if (!hit.length) return def === undefined ? null : def;
  return +hit[Math.min(n, hit.length) - 1].t0;
}
// русское число словами (для оценки длины: «214» звучит как «двести четырнадцать»)
function vtSpell(n) {
  n = Math.floor(Math.abs(+n || 0));
  if (n === 0) return "ноль";
  const u = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять", "десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать"];
  const d = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
  const h = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];
  const tri = (x) => [h[Math.floor(x / 100)], x % 100 < 20 ? u[x % 100] : d[Math.floor((x % 100) / 10)] + " " + u[x % 10]].join(" ");
  const parts = [], big = [["", ""], ["тысяч", "тысяч"], ["миллионов", "миллионов"], ["миллиардов", "миллиардов"]];
  for (let i = 0; n > 0 && i < big.length; i++, n = Math.floor(n / 1000)) { const x = n % 1000; if (x) parts.unshift(tri(x) + " " + big[i][0]); }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
function vtSyl(w) {
  const s = String(w || "");
  let n = 0;
  s.replace(/\d+([.,]\d+)?/g, (m) => { const [a, b] = m.split(/[.,]/); n += (vtSpell(a).match(/[аеёиоуыэюя]/g) || []).length + (b ? 3 + (vtSpell(b).match(/[аеёиоуыэюя]/g) || []).length : 0); return ""; })
    .replace(/[аеёиоуыэюяaeiouy]/gi, () => (n++, ""));
  if (/№/.test(s)) n += 2;
  if (/[₽%$€]/.test(s)) n += 2;
  return n;
}
// предложения (так же, как раньше делились субтитры) и слова с паузами после них: g=1 запятая/тире/двоеточие, g=2 конец предложения
function vtSentences(chunk) { return (String(chunk).match(/[^.!?…]+[.!?…]*["»)]*\s*/g) || [String(chunk)]).filter((s) => s.trim()); }
function vtTokens(sent) {
  const raw = String(sent).split(/\s+/).filter(Boolean), out = [];
  for (const r of raw) {
    const core = r.replace(/^[«"„“(\[]+/, "").replace(/[»"”)\].,!?…:;—–-]+$/, "");
    if (!/[0-9A-Za-zА-Яа-яЁё₽№%$€]/.test(core)) { if (out.length && /[—–-]/.test(r)) out[out.length - 1].g = Math.max(out[out.length - 1].g, 1); continue; }
    const tail = r.slice(r.indexOf(core) + core.length);
    const g = /[.!?…]/.test(tail) ? 2 : /[,;:—–]/.test(tail) ? 1 : 0;
    out.push({ w: core, syl: vtSyl(core), g });
  }
  if (out.length) out[out.length - 1].g = 2;
  return out;
}
const VT_W = { word: 0.35, minor: 1.6, sent: 3.6 };
function vtWordW(t) { return Math.max(0.7, t.syl + VT_W.word); }
// огибающая громкости голоса: RMS в окнах по 10 мс
function vtEnvelope(pcm, rate, win) {
  const W = Math.max(1, Math.round(rate * (win || 0.01))), m = Math.floor(pcm.length / W), env = new Float32Array(m);
  for (let k = 0; k < m; k++) { let s = 0; for (let i = k * W, e = i + W; i < e; i++) s += pcm[i] * pcm[i]; env[k] = Math.sqrt(s / W); }
  return env;
}
// паузы: участки тише порога (доля от громкости речи этого куска) не короче minDur секунд
function vtPauses(env, win, minDur, rel) {
  const vals = Array.from(env).filter((x) => x > 1e-5).sort((a, b) => a - b);
  if (vals.length < 10) return { pauses: [], thr: 0, on: 0, off: env.length * win };
  const ref = vals[Math.floor(vals.length * 0.9)], thr = Math.max(ref * (rel || 0.05), 1e-4);
  const runs = [];
  let s = -1;
  for (let k = 0; k <= env.length; k++) {
    const q = k < env.length && env[k] < thr;
    if (q && s < 0) s = k;
    if (!q && s >= 0) { runs.push([s, k]); s = -1; }
  }
  // короткие щелчки (до 30 мс) внутри тишины не разрывают паузу
  const merged = [];
  for (const r of runs) { const p = merged[merged.length - 1]; if (p && r[0] - p[1] <= 3) p[1] = r[1]; else merged.push(r.slice()); }
  let on = 0, off = env.length;
  if (merged.length && merged[0][0] === 0) on = merged[0][1];
  if (merged.length && merged[merged.length - 1][1] === env.length) off = merged[merged.length - 1][0];
  const pauses = merged.filter((r) => r[0] > on && r[1] < off && (r[1] - r[0]) * win >= minDur).map((r) => ({ s: r[0] * win, e: r[1] * win, d: (r[1] - r[0]) * win }));
  return { pauses, thr, on: on * win, off: off * win };
}
// монотонное сопоставление границ (по ожидаемому положению в «весах» слогов) с паузами; -1 — граница без паузы
function vtMatch(cands, pauses, T0, T1, Wtot, o) {
  const n = cands.length, m = pauses.length;
  if (!n) return [];
  if (!m || !(T1 > T0) || !(Wtot > 0)) return cands.map(() => -1);
  const r = (T1 - T0) / Wtot, minE = o.minExp || 0.4;
  const seg = (ta, tb, wa, wb) => { const act = tb - ta, exp = (wb - wa) * r; return act <= 0.05 ? 1e6 : (act - exp) * (act - exp) / Math.max(minE, exp); };
  const sk = [0]; cands.forEach((c, i) => sk.push(sk[i] + c.skip));
  const skip = (a, b) => sk[b] - sk[a];
  const bonus = (j) => o.bonus * Math.min(pauses[j].d, o.cap || 0.8);
  const dp = [], fr = [];
  for (let i = 0; i < n; i++) {
    dp.push(new Float64Array(m).fill(Infinity)); fr.push(new Int32Array(m * 2).fill(-1));
    for (let j = 0; j < m; j++) {
      let best = seg(T0, pauses[j].s, 0, cands[i].a) + skip(0, i), bi = -1, bj = -1;
      for (let i2 = 0; i2 < i; i2++) for (let j2 = 0; j2 < j; j2++) {
        if (dp[i2][j2] === Infinity) continue;
        const c = dp[i2][j2] + seg(pauses[j2].e, pauses[j].s, cands[i2].b, cands[i].a) + skip(i2 + 1, i);
        if (c < best) { best = c; bi = i2; bj = j2; }
      }
      dp[i][j] = best - bonus(j); fr[i][2 * j] = bi; fr[i][2 * j + 1] = bj;
    }
  }
  let best = seg(T0, T1, 0, Wtot) + skip(0, n), bi = -1, bj = -1;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    if (dp[i][j] === Infinity) continue;
    const c = dp[i][j] + seg(pauses[j].e, T1, cands[i].b, Wtot) + skip(i + 1, n);
    if (c < best) { best = c; bi = i; bj = j; }
  }
  const res = cands.map(() => -1);
  while (bi >= 0) { res[bi] = bj; const a = fr[bi][2 * bj], b = fr[bi][2 * bj + 1]; bi = a; bj = b; }
  return res;
}
// времена границ по результату сопоставления: [{end, start}] для каждой границы (несопоставленные — по весам между соседними опорами)
function vtPlace(cands, match, pauses, T0, T1, Wtot) {
  const anc = [{ w: 0, t: T0 }];
  cands.forEach((c, i) => { if (match[i] >= 0) anc.push({ w: c.a, t: pauses[match[i]].s, i, end: true }, { w: c.b, t: pauses[match[i]].e, i }); });
  anc.push({ w: Wtot, t: T1 });
  const at = (w) => {
    for (let k = 1; k < anc.length; k++) if (w <= anc[k].w || k === anc.length - 1) { const A = anc[k - 1], B = anc[k]; return B.w > A.w ? A.t + (B.t - A.t) * (w - A.w) / (B.w - A.w) : A.t; }
    return T1;
  };
  return cands.map((c, i) => match[i] >= 0 ? { end: pauses[match[i]].s, start: pauses[match[i]].e, p: true } : { end: at(c.a), start: at(c.b), p: false });
}
// главное: кусок озвучки (его PCM и текст) → фразы-субтитры и слова со временем. t0 — где кусок начинается в ролике
function vtTime(chunk, pcm, rate, t0, t1) {
  const win = 0.01, env = vtEnvelope(pcm, rate, win);
  const long = vtPauses(env, win, 0.15, 0.05), short = vtPauses(env, win, 0.09, 0.05);
  // фразы без слов («🌞», «…») не теряются из субтитров: их текст приклеивается к соседней фразе
  const S = [];
  let pre = "";
  for (const s of vtSentences(chunk).map((x) => ({ text: x.trim(), toks: vtTokens(x) }))) {
    if (!s.toks.length) { if (S.length) S[S.length - 1].text += " " + s.text; else pre += s.text + " "; continue; }
    if (pre) { s.text = pre + s.text; pre = ""; }
    S.push(s);
  }
  if (!S.length) throw new Error("пустой текст");
  const dur = pcm.length / rate, T0 = Math.min(long.on, dur), T1 = Math.max(T0 + 0.1, long.off);
  // уровень 1: границы предложений ↔ длинные паузы
  let W = 0;
  const sW = S.map((s) => s.toks.reduce((a, t, i) => a + vtWordW(t) + (i < s.toks.length - 1 && t.g ? VT_W.minor : 0), 0));
  const c1 = [];
  S.forEach((s, i) => { W += sW[i]; if (i < S.length - 1) { c1.push({ a: W, b: W + VT_W.sent, skip: 0.9 }); W += VT_W.sent; } });
  const m1 = vtMatch(c1, long.pauses, T0, T1, W, { bonus: 0.9, cap: 0.9, minExp: 0.5 });
  const got = m1.filter((x) => x >= 0).length;
  if (c1.length >= 2 && got < c1.length / 2) throw new Error("пауз меньше, чем границ фраз");
  const pl1 = vtPlace(c1, m1, long.pauses, T0, T1, W);
  const span = S.map((s, i) => ({ s: i ? pl1[i - 1].start : T0, e: i < S.length - 1 ? pl1[i].end : T1 }));
  // проверка здравого смысла: длительность каждого предложения близка к ожидаемой (скорость речи от 0,4 до 2,5 от средней)
  const rate0 = (T1 - T0) / W;
  for (let i = 0; i < S.length; i++) { const k = (span[i].e - span[i].s) / (sW[i] * rate0); if (!(k > 0.4 && k < 2.5)) throw new Error("паузы не сходятся с текстом"); }
  // уровень 2: внутри предложения запятые и тире ↔ короткие паузы; слова — по слогам
  const words = [];
  S.forEach((s, si) => {
    const a = span[si].s, b = span[si].e, toks = s.toks;
    const ps = short.pauses.filter((p) => p.s > a + 0.08 && p.e < b - 0.08);
    const lay = (gap) => {
      let w = 0, k = 0;
      const c2 = [], pos = [];
      toks.forEach((t, i) => { pos.push(w); w += vtWordW(t); if (i < toks.length - 1 && t.g) { const gw = gap(k++); c2.push({ a: w, b: w + gw, skip: 0.25, i }); w += gw; } });
      return { w, c2, pos };
    };
    const L0 = lay(() => VT_W.minor);
    const m2 = vtMatch(L0.c2, ps, a, b, L0.w, { bonus: 0.6, cap: 0.5, minExp: 0.3 });
    // запятая без найденной паузы почти не занимает времени
    const { w, c2, pos } = lay((k) => (m2[k] >= 0 ? VT_W.minor : 0.25));
    const pl2 = vtPlace(c2, m2, ps, a, b, w);
    // опоры: начало, каждая граница (конец слова до неё, начало слова после), конец
    const anc = [{ w: 0, t: a }];
    c2.forEach((c, k) => anc.push({ w: c.a, t: pl2[k].end }, { w: c.b, t: pl2[k].start }));
    anc.push({ w, t: b });
    const at = (x) => { for (let k = 1; k < anc.length; k++) if (x <= anc[k].w + 1e-9 || k === anc.length - 1) { const A = anc[k - 1], B = anc[k]; return B.w > A.w ? A.t + (B.t - A.t) * (x - A.w) / (B.w - A.w) : A.t; } return b; };
    toks.forEach((t, i) => words.push({ w: t.w, t0: +(t0 + at(pos[i])).toFixed(2), t1: +(t0 + at(pos[i] + vtWordW(t))).toFixed(2), s: si }));
  });
  // блоки субтитров — те же, что раньше (предложения до 170 знаков); граница — чуть раньше начала следующей фразы
  const blocks = [];
  let cur = null;
  S.forEach((s, i) => { if (cur && (cur.text + " " + s.text).length > 170) { blocks.push(cur); cur = null; } if (!cur) cur = { text: s.text, i0: i, i1: i }; else { cur.text += " " + s.text; cur.i1 = i; } });
  if (cur) blocks.push(cur);
  const subs = blocks.map((bk, k) => {
    const st = k === 0 ? 0 : Math.max(span[bk.i0 - 1].e, span[bk.i0].s - 0.12);
    return { st, text: bk.text };
  });
  return {
    subs: subs.map((x, k) => ({ t0: t0 + x.st, t1: k < subs.length - 1 ? t0 + subs[k + 1].st : t1, text: x.text[0].toUpperCase() + x.text.slice(1) })),
    words: words.map(({ w, t0: a, t1: b }) => ({ w, t0: a, t1: b })),
    info: { pauses: long.pauses.length, matched: got, bounds: c1.length },
  };
}
// прежняя пропорция (откат): фразы по длине текста, слова внутри — по слогам
function vtPropWords(text, t0, t1) {
  const toks = vtSentences(text).flatMap((s) => vtTokens(s));
  const W = toks.reduce((a, t) => a + vtWordW(t) + (t.g ? VT_W.minor : 0), 0) || 1;
  let w = 0;
  return toks.map((t) => { const a = t0 + (t1 - t0) * w / W; w += vtWordW(t); const b = t0 + (t1 - t0) * w / W; w += t.g ? VT_W.minor : 0; return { w: t.w, t0: +a.toFixed(2), t1: +b.toFixed(2) }; });
}

// ---- чек-лист озвучки: числа, цены, названные цвета с предметом ----
const VT_COLORS = [["красн", "красный"], ["оранжев", "оранжевый"], ["желт", "жёлтый"], ["зелен", "зелёный"], ["голуб", "голубой"], ["син", "синий"], ["фиолетов", "фиолетовый"], ["розов", "розовый"],
  ["бел", "белый"], ["черн", "чёрный"], ["сер", "серый"], ["коричнев", "коричневый"], ["рыж", "рыжий"], ["золот", "золотой"], ["серебрист", "серебристый"], ["серебрян", "серебряный"], ["бирюзов", "бирюзовый"],
  ["ал", "алый"], ["багров", "багровый"], ["малинов", "малиновый"], ["лилов", "лиловый"], ["сиренев", "сиреневый"], ["бежев", "бежевый"], ["пурпурн", "пурпурный"], ["изумрудн", "изумрудный"], ["лазурн", "лазурный"]];
const VT_ADJ = /^(ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ым|им|ыми|ими|ых|их|ую|юю|ом|ем|ей)$/;
const VT_EN_COLORS = ["red", "orange", "yellow", "green", "blue", "purple", "violet", "pink", "white", "black", "grey", "gray", "brown", "golden", "gold", "silver", "turquoise"];
function vtColorOf(w, en) {
  const n = vtNorm(w);
  if (en) return VT_EN_COLORS.includes(n) ? n : null;
  for (const [st, name] of VT_COLORS) if (n.startsWith(st) && VT_ADJ.test(n.slice(st.length))) return name;
  return null;
}
// words: [{w, t0, g?}] по порядку; если g нет — берём из текста. Возвращает [{kind, say, val?, col?, t}]
function vtChecklist(text, words, en) {
  const toks = vtSentences(text).flatMap((s) => vtTokens(s));
  const W = toks.map((t, i) => ({ ...t, t0: words && words[i] && vtNorm(words[i].w) === vtNorm(t.w) ? words[i].t0 : null }));
  // если слова не совпали по порядку (другой текст) — ищем время по слову
  W.forEach((t, i) => { if (t.t0 == null && words && words.length) { const k = W.slice(0, i + 1).filter((x) => vtNorm(x.w) === vtNorm(t.w)).length; t.t0 = vtWhen(words, t.w, k, null); } });
  const out = [], CUR = /^(₽|руб|рубль|рубля|рублей|р)$/i, isNumW = (n) => Object.prototype.hasOwnProperty.call(VT_RU_NUM, n);
  const noun = (j) => (j < W.length && /[A-Za-zА-Яа-яЁё]/.test(W[j].w) && !isNumW(vtNorm(W[j].w)) && !CUR.test(W[j].w) && !vtColorOf(W[j].w, en) ? W[j].w : null);
  for (let i = 0; i < W.length; i++) {
    const t = W[i], n = vtNorm(t.w);
    // числа цифрами
    const dig = String(t.w).replace(/[\s\u00a0]/g, "").match(/^(№|\$|€)?(\d+(?:[.,]\d+)?)(₽|%|\$|€)?$/);
    if (dig) {
      let val = parseFloat(dig[2].replace(",", ".")), say = t.w, j = i;
      if (/[$€]/.test((dig[1] || "") + (dig[3] || ""))) { out.push({ kind: "price", say: t.w, val, t: t.t0 }); continue; }
      if (dig[3] === "%") { out.push({ kind: "num", say: t.w, val, t: t.t0 }); continue; }
      if (dig[1]) { const pv = i > 0 && W[i - 1].g === 0 && /[A-Za-zА-Яа-яЁё]/.test(W[i - 1].w) ? W[i - 1].w + " " : ""; out.push({ kind: "num", say: pv + t.w, val, t: t.t0 }); continue; }
      // «12 000» — соседние группы цифр
      while (!dig[3] && W[j].g === 0 && j + 1 < W.length && /^\d{3}$/.test(W[j + 1].w)) { j++; val = val * 1000 + +W[j].w; say += " " + W[j].w; }
      if (W[j].g === 0 && j + 1 < W.length && !en && isNumW(vtNorm(W[j + 1].w)) && VT_RU_NUM[vtNorm(W[j + 1].w)] >= 1e3) { j++; val *= VT_RU_NUM[vtNorm(W[j].w)]; say += " " + W[j].w; }
      if (dig[3] || (W[j].g === 0 && j + 1 < W.length && (CUR.test(W[j + 1].w) || (en && /^(rub|roubles?|rubles?)$/i.test(W[j + 1].w))))) { out.push({ kind: "price", say: say.replace(/₽$/, "") + " ₽", val, t: t.t0 }); i = dig[3] ? j : j + 1; continue; }
      const nn = W[j].g === 0 ? noun(j + 1) : null;
      out.push({ kind: "num", say: say + (nn ? " " + nn : ""), val, t: t.t0 }); i = j; continue;
    }
    // числа словами (русский): «двенадцать тысяч», «сто восемьдесят рублей», «семь лодок»
    if (!en && isNumW(n) && VT_RU_NUM[n] < 1e3) {
      let val = 0, part = 0, j = i, say = [];
      for (; j < W.length; j++) {
        const x = vtNorm(W[j].w);
        if (!isNumW(x)) break;
        const v = VT_RU_NUM[x];
        if (v >= 1e3) { val += (part || 1) * v; part = 0; } else part += v;
        say.push(W[j].w);
        if (W[j].g) { j++; break; }
      }
      val += part; j--;
      const k = j;
      if (val === 1 && say.length === 1) continue; // «один день», «один за другим» — не количество
      if (W[k].g === 0 && k + 1 < W.length && CUR.test(W[k + 1].w)) { out.push({ kind: "price", say: say.join(" ") + " ₽", val, t: t.t0 }); i = k + 1; continue; }
      const nn = W[k].g === 0 ? noun(k + 1) : null;
      out.push({ kind: "num", say: say.join(" ") + (nn ? " " + nn : ""), val, t: t.t0 }); i = k; continue;
    }
    // цвет с предметом
    const col = vtColorOf(t.w, en);
    if (col) {
      let j = i + 1, say = t.w;
      if (t.g === 0 && j < W.length && vtColorOf(W[j].w, en) == null && /^(и|и\s|-)$/.test(W[j].w) === false) {
        // «синий автобус», «оранжевых куртках»; через одно прилагательное: «розовое вечернее небо»
        if (W[j].g === 0 && j + 1 < W.length && /(ый|ий|ой|ая|яя|ое|ее|ые|ие|ых|их)$/.test(vtNorm(W[j].w)) && !en) { say += " " + W[j].w; j++; }
        const nn = noun(j);
        if (nn) say += " " + nn;
      }
      out.push({ kind: "color", say, col, t: t.t0 });
    }
  }
  return out;
}
// строка для задания режиссёру (компактно: не больше maxChars)
function vtChecklistLine(items, maxChars, en) {
  if (!items || !items.length) return "";
  const head = en ? "Named in the voice-over (show it on screen at that moment, in that color and quantity; seconds, see k.when):" : "В озвучке названо (покажи на экране в этот момент, в этом цвете и количестве; секунды, см. k.when):";
  const parts = [];
  let len = head.length;
  for (const x of items) { const s = x.say + (x.t != null ? " " + (+x.t).toFixed(1) : ""); if (len + s.length + 2 > maxChars) break; parts.push(s); len += s.length + 2; }
  return parts.length ? head + " " + parts.join("; ") + "." : "";
}
// локальная сверка: числа из чек-листа есть в коде ролика (литерал числа или слово в строке)
function vtCheckCode(items, code) {
  const src = String(code || ""), miss = [];
  const has = (re) => re.test(src);
  for (const x of items || []) {
    if (x.kind !== "num" && x.kind !== "price") continue;
    const v = x.val, cands = new Set();
    if (!(v >= 0) || !isFinite(v)) continue;
    cands.add(String(v));
    const lead = String(x.say).match(/\d+(?:[.,]\d+)?/); if (lead) cands.add(lead[0]);
    if (v >= 1000 && Number.isInteger(v)) { cands.add(v.toLocaleString("ru-RU").replace(/\s/g, " ")); cands.add(String(v).replace(/\B(?=(\d{3})+(?!\d))/g, " ")); cands.add(String(v).replace(/\B(?=(\d{3})+(?!\d))/g, "_")); }
    let ok = false;
    for (const c of cands) { const e = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[\\s\\u00a0_]?"); if (has(new RegExp("(^|[^\\d.])" + e + "(?![\\d])"))) { ok = true; break; } }
    if (!ok) { const w = vtNorm(String(x.say).split(/\s+/)[0]); if (w && !/^\d/.test(w) && new RegExp(w, "i").test(src.toLowerCase().replace(/ё/g, "е"))) ok = true; }
    if (!ok) miss.push(x);
  }
  return miss;
}
// что должно быть в кадре в момент t: названное в текущей фразе до t (+0,5 с)
function vtShotDue(items, subs, t) {
  const s = (subs || []).find((x) => t >= x.t0 && t < x.t1) || null;
  if (!s) return [];
  return (items || []).filter((x) => x.t != null && x.t >= s.t0 - 0.05 && x.t <= t + 0.5);
}

// ---- подбор стиля по теме ----
function vtPickStyleLocal(text, styles) {
  const words = String(text || "").toLowerCase().replace(/ё/g, "е").split(/[^a-zа-я0-9]+/).filter((w) => w.length >= 3);
  const score = (tags) => {
    let s = 0;
    for (const tg of tags || []) {
      const t = String(tg).toLowerCase().replace(/ё/g, "е").trim();
      if (!t) continue;
      let c = 0;
      for (const w of words) if (t.length >= 4 ? w.startsWith(t) : w === t) c++;
      s += Math.min(2, c);
    }
    return s;
  };
  const sc = (styles || []).filter((x) => x && x.id && Array.isArray(x.tags)).map((x) => ({ id: x.id, s: score(x.tags) })).sort((a, b) => b.s - a.s);
  if (!sc.length || sc[0].s < 3 || (sc[1] && sc[0].s - sc[1].s < 1)) return { id: "", sure: false, top: sc.slice(0, 3) };
  return { id: sc[0].id, sure: true, top: sc.slice(0, 3) };
}
// ответ модели → id стиля, "" (стандартный) или null (не понял)
function vtParseStylePick(txt, ids) {
  const s = String(txt || "").trim().toLowerCase();
  if (!s || s.length > 400) return null;
  const m = s.match(/[a-z_][a-z0-9_-]*/g) || [];
  for (const w of m) { if (ids.includes(w)) return w; if (w === "standard" || w === "none") return ""; }
  if (/стандарт/.test(s)) return "";
  return null;
}

// ---- цена ролика ----
// грубая оценка токенов по тексту (кириллица плотнее латиницы), картинка 540×960 ≈ 700 токенов
function vtTok(x) {
  if (x == null) return 0;
  if (typeof x === "string") { const cyr = (x.match(/[\u0400-\u04FF]/g) || []).length; return Math.ceil(cyr / 2.6 + (x.length - cyr) / 3.6); }
  if (Array.isArray(x)) return x.reduce((a, b) => a + vtTok(b), 0);
  if (x.type === "image") return 700;
  if (x.type === "text") return vtTok(x.text);
  if (x.content != null) return vtTok(x.content) + 4;
  return 0;
}
function vtCost(calls, cfg) {
  cfg = cfg || VIDEO_COST;
  let usd = 0, tin = 0, tout = 0, est = false;
  for (const c of calls || []) {
    const p = cfg.models[c.model] || cfg.models["claude-opus-5-5"];
    usd += (c.in || 0) / 1e6 * p[0] + (c.out || 0) / 1e6 * p[1];
    tin += c.in || 0; tout += c.out || 0; if (c.est) est = true;
  }
  return { usd: +usd.toFixed(4), rub: +(usd * cfg.usdRub).toFixed(2), in: tin, out: tout, est };
}
// моменты, которые арт-директор просит пересмотреть: строка «СМОТРЕТЬ: 12.4, 13.0» (до 12) и моменты, названные в ответе
// дефектными («12.4 с: …») вне блоков замен; в пределах ролика, без повторов, по времени, не больше 16
function vtLookTimes(txt, speech) {
  const s = String(txt || ""), out = [];
  const add = (x) => { const t = +String(x).replace(",", "."); if (Number.isFinite(t) && t >= 0 && t <= speech && !out.some((y) => Math.abs(y - t) < 0.05)) out.push(+t.toFixed(2)); };
  const look = s.match(/СМОТРЕТЬ\s*:\s*([^\n]*)/i);
  if (look) (look[1].match(/\d+(?:[.,]\d+)?/g) || []).slice(0, 12).forEach(add);
  const free = s.replace(/<<<[\s\S]*?>>>/g, " ").replace(/СМОТРЕТЬ\s*:[^\n]*/gi, " ");
  for (const m of free.matchAll(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:с|сек|s)(?![а-яёa-z])/gi)) add(m[1]);
  return out.slice(0, 16).sort((a, b) => a - b);
}
// своя озвучка: фразы от разбора записи → по времени, в пределах записи, без пустых и наложений
function vtCleanPhrases(list, dur) {
  const out = [];
  (Array.isArray(list) ? list : []).map((p) => ({ t0: +(p && p.t0), t1: +(p && p.t1), text: String((p && p.text) || "").replace(/\s+/g, " ").trim() }))
    .filter((p) => p.text && Number.isFinite(p.t0) && Number.isFinite(p.t1)).sort((a, b) => a.t0 - b.t0)
    .forEach((p) => {
      let t0 = Math.max(0, Math.min(dur, p.t0)), t1 = Math.max(0, Math.min(dur, p.t1));
      const prev = out[out.length - 1];
      if (prev && t0 < prev.t1) t0 = prev.t1;
      if (t1 - t0 < 0.15) t1 = Math.min(dur, t0 + Math.max(0.15, 0.06 * p.text.length));
      if (t1 > t0) out.push({ t0: +t0.toFixed(2), t1: +t1.toFixed(2), text: p.text });
    });
  return out;
}
// уточнение границ фраз по тишине записи: env — громкость по окнам step секунд;
// начало фразы — к концу ближайшей тишины в окне ±0,4 с, конец — к её началу; без тишины рядом граница не двигается
function vtSnapPhrases(list, env, step, dur) {
  if (!env || !env.length || !list.length) return list;
  const sorted = Array.from(env).sort((a, b) => a - b), p90 = sorted[Math.floor(sorted.length * 0.9)];
  if (!(p90 > 0)) return list;
  const thr = p90 * 0.12, W = Math.round(0.4 / step), q = (i) => env[i] < thr;
  const snap = (t, start) => {
    const c = Math.round(t / step);
    let hit = -1;
    for (let d = 0; d <= W && hit < 0; d++) for (const i of d ? [c - d, c + d] : [c]) if (i >= 0 && i < env.length && q(i)) { hit = i; break; }
    if (hit < 0) return t;
    let i = hit;
    if (start) { while (i + 1 < env.length && q(i + 1) && i + 1 - c < W) i++; return (i + 1) * step; }
    while (i - 1 >= 0 && q(i - 1) && c - (i - 1) < W) i--;
    return i * step;
  };
  const out = list.map((p) => {
    const t0 = snap(p.t0, true), t1 = snap(p.t1, false);
    return t1 - t0 >= 0.3 ? { t0, t1, text: p.text } : { ...p };
  });
  for (let i = 0; i < out.length; i++) {
    out[i].t0 = Math.max(0, Math.min(dur, out[i].t0)); out[i].t1 = Math.max(out[i].t0 + 0.1, Math.min(dur, out[i].t1));
    if (i && out[i].t0 < out[i - 1].t1) out[i].t0 = out[i - 1].t1;
    out[i].t0 = +out[i].t0.toFixed(2); out[i].t1 = +Math.max(out[i].t0 + 0.1, out[i].t1).toFixed(2);
  }
  return out;
}
// тайминг своей записи в том же виде, что после озвучки: фразы (subs) и слова, разложенные внутри фразы пропорционально
function vtVoiceTiming(list, speech) {
  const subs = list.map((p) => ({ t0: p.t0, t1: Math.min(speech, p.t1), text: p.text[0].toUpperCase() + p.text.slice(1) }));
  const words = [];
  subs.forEach((s) => words.push(...vtPropWords(s.text, s.t0, s.t1)));
  return { subs, words };
}
// VT-END

// Субтитры: кусок делится на фразы. Если есть голос куска (pcm), границы фраз ставятся по паузам в голосе,
// а слова получают своё время (words); если паузы не сходятся с текстом — прежняя пропорция по длине фраз
function subTimes(chunk, t0, t1, out, pcm, words) {
  if (pcm && pcm.length) {
    try {
      const r = vtTime(chunk, pcm, VRATE, t0, t1);
      out.push(...r.subs);
      if (words) words.push(...r.words);
      return "паузы";
    } catch (e) { console.warn("Время слов: откат к пропорции —", e.message || e); }
  }
  const n0 = out.length;
  const sent = chunk.match(/[^.!?…]+[.!?…]*["»)]*\s*/g) || [chunk];
  const blocks = [];
  let cur = "";
  sent.forEach((s) => { if ((cur + s).length > 170 && cur) { blocks.push(cur.trim()); cur = s; } else cur += s; });
  if (cur.trim()) blocks.push(cur.trim());
  const len = blocks.reduce((n, b) => n + b.length, 0) || 1;
  let t = t0;
  blocks.forEach((b) => { const d = (t1 - t0) * b.length / len; out.push({ t0: t, t1: t + d, text: b[0].toUpperCase() + b.slice(1) }); t += d; });
  if (words) try { out.slice(n0).forEach((s) => words.push(...vtPropWords(s.text, s.t0, s.t1))); } catch (_) {}
  return "пропорция";
}

function wrapLines(g, text, maxW) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const tryL = cur ? cur + " " + w : w;
    if (g.measureText(tryL).width > maxW && cur) { lines.push(cur); cur = w; } else cur = tryL;
  }
  if (cur) lines.push(cur);
  return lines;
}

const VFONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// Фото, которые человек прикладывал в этом разговоре до этого ответа (не больше 20)
async function chatPhotos(msg) {
  const idx = CHAT.messages.indexOf(msg);
  const src = [];
  CHAT.messages.slice(0, idx < 0 ? CHAT.messages.length : idx).forEach((m) => {
    if (m.role === "user" && !m.live) (m.content || []).forEach((b) => { if (b.type === "image" && b.source && b.source.data) src.push(b.source); });
  });
  const out = [];
  for (const s of src.slice(-20)) {
    try { out.push(await createImageBitmap(await (await fetch(`data:${s.media_type};base64,${s.data}`)).blob())); } catch (_) {}
  }
  return out;
}

// Слайдшоу: фото с плавным наездом и панорамой, переходы, заголовок, субтитры, заставка в конце
function makePhotoScene(emoji, title, subs, duration, speech, outro, photos) {
  const cv = document.createElement("canvas"); cv.width = VW; cv.height = VH;
  const g = cv.getContext("2d");
  // размытый фон для каждого фото (маленький холст — дёшево и красиво)
  const bgs = photos.map((img) => {
    const c = document.createElement("canvas"); c.width = 135; c.height = 240;
    const x = c.getContext("2d"); x.filter = "blur(6px) brightness(.55)";
    const k = Math.max(c.width / img.width, c.height / img.height);
    x.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k);
    return c;
  });
  const n = photos.length, per = speech / n, FADE = Math.min(0.6, per / 3);
  g.font = `700 58px ${VFONT}`;
  subs.forEach((s) => { s.plines = wrapLines(g, s.text, 940).slice(0, 4); });
  function photo(i, p, alpha) {
    const img = photos[i];
    g.save(); g.globalAlpha = alpha;
    g.imageSmoothingQuality = "high";
    g.drawImage(bgs[i], 0, 0, VW, VH);
    const portrait = img.height / img.width > 1.3;
    const zoom = 1 + 0.12 * p, dir = [[-1, 0], [1, 0], [0, -1], [0, 1]][i % 4];
    let k = portrait ? Math.max(VW / img.width, VH / img.height) : Math.min(1000 / img.width, 1400 / img.height);
    k *= zoom;
    const w = img.width * k, h = img.height * k;
    const x = (VW - w) / 2 + dir[0] * 40 * (p - 0.5), y = (VH - h) / 2 - (portrait ? 0 : 60) + dir[1] * 40 * (p - 0.5);
    if (!portrait) { g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 40; }
    g.drawImage(img, x, y, w, h);
    g.restore();
  }
  let si = 0;
  return {
    canvas: cv, duration,
    draw(t) {
      if (outro && t >= speech) { outroDraw(g, t - speech, appName(), T("Спросите о своём"), T(`в «${appName()}»`)); return; }
      g.fillStyle = "#000"; g.fillRect(0, 0, VW, VH);
      const i = Math.min(n - 1, Math.floor(t / per)), tt = t - i * per;
      photo(i, tt / per, 1);
      if (i < n - 1 && tt > per - FADE) photo(i + 1, 0, (tt - (per - FADE)) / FADE);
      // заголовок в первые секунды
      const ta = Math.min(1, t / 0.4) * (1 - Math.max(0, Math.min(1, (t - 2.6) / 0.5)));
      if (ta > 0) {
        g.save(); g.globalAlpha = ta;
        const gr = g.createLinearGradient(0, 0, 0, 520); gr.addColorStop(0, "rgba(0,0,0,.65)"); gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr; g.fillRect(0, 0, VW, 520);
        g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000";
        g.font = `120px ${VFONT}`; g.fillText(emoji, VW / 2, 190);
        g.fillStyle = "#FFFDF9"; g.font = `800 64px ${VFONT}`;
        wrapLines(g, title, 960).slice(0, 2).forEach((l, j) => g.fillText(l, VW / 2, 330 + j * 76));
        g.restore();
      }
      // субтитры снизу
      while (si < subs.length - 1 && t >= subs[si].t1) si++;
      while (si > 0 && t < subs[si].t0) si--;
      const s = subs[si];
      if (s && s.plines.length) {
        const gr = g.createLinearGradient(0, VH - 760, 0, VH); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(.45, "rgba(0,0,0,.6)"); gr.addColorStop(1, "rgba(0,0,0,.8)");
        g.fillStyle = gr; g.fillRect(0, VH - 760, VW, 760);
        g.font = `700 58px ${VFONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#FFFDF9";
        const y0 = VH - 290 - (s.plines.length - 1) * 74;
        s.plines.forEach((l, j) => g.fillText(l, VW / 2, y0 + j * 74));
      }
      g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(140, VH - 150, VW - 280, 8);
      g.fillStyle = "#E07A50"; g.fillRect(140, VH - 150, (VW - 280) * Math.min(1, t / speech), 8);
      g.font = `500 36px ${VFONT}`; g.fillStyle = "rgba(255,253,249,.8)"; g.textAlign = "center";
      g.fillText(appName(), VW / 2, VH - 90);
    },
  };
}
function makeScene(emoji, title, subs, duration, speech, outro) {
  speech = speech || duration;
  const cv = document.createElement("canvas");
  cv.width = VW; cv.height = VH;
  const g = cv.getContext("2d");
  // неподвижный фон с названием рисуем один раз
  const base = document.createElement("canvas");
  base.width = VW; base.height = VH;
  const b = base.getContext("2d");
  const grad = b.createLinearGradient(0, 0, 0, VH);
  grad.addColorStop(0, "#F8F3EB"); grad.addColorStop(1, "#EADCC8");
  b.fillStyle = grad; b.fillRect(0, 0, VW, VH);
  b.fillStyle = "rgba(181,83,46,0.08)";
  b.beginPath(); b.arc(VW / 2, 330, 250, 0, Math.PI * 2); b.fill();
  b.fillStyle = "#1F1B16"; b.textAlign = "center"; b.textBaseline = "alphabetic";
  let fs = 76;
  b.font = `700 ${fs}px ${VFONT}`;
  let tl = wrapLines(b, title, 940);
  while (tl.length > 3 && fs > 48) { fs -= 6; b.font = `700 ${fs}px ${VFONT}`; tl = wrapLines(b, title, 940); }
  tl = tl.slice(0, 3);
  tl.forEach((l, i) => b.fillText(l, VW / 2, 700 + i * fs * 1.25));
  const titleEnd = 700 + (tl.length - 1) * fs * 1.25 + 40;
  b.fillStyle = "#B5532E"; b.fillRect(VW / 2 - 60, titleEnd, 120, 6);
  b.fillStyle = "#6E655A"; b.font = `500 40px ${VFONT}`;
  // значок приложения и название — одной группой по центру
  const brand = appName(), isz = 48, gap = 14;
  const bw = isz + gap + b.measureText(brand).width;
  const lx = (VW - bw) / 2, ly = VH - 90 - 38, k = isz / 512;
  b.textAlign = "left";
  b.fillText(brand, lx + isz + gap, VH - 90);
  b.save(); b.translate(lx, ly); b.scale(k, k);
  b.fillStyle = "#B5532E"; b.beginPath(); b.roundRect(0, 0, 512, 512, 112); b.fill();
  b.strokeStyle = "#FFFDF9"; b.lineWidth = 34; b.lineCap = "round";
  b.beginPath(); b.arc(256, 250, 110, 0, Math.PI); b.stroke();
  b.fillStyle = "#FFFDF9"; b.beginPath(); b.arc(256, 186, 48, 0, Math.PI * 2); b.fill();
  b.restore();
  b.textAlign = "center";
  const subTop = titleEnd + 120, subBottom = VH - 260;
  // заранее раскладываем субтитры по строкам
  subs.forEach((s) => {
    let f = 62;
    g.font = `500 ${f}px ${VFONT}`;
    let lines = wrapLines(g, s.text, 940);
    while (lines.length * f * 1.4 > subBottom - subTop && f > 36) { f -= 4; g.font = `500 ${f}px ${VFONT}`; lines = wrapLines(g, s.text, 940); }
    s.f = f; s.lines = lines;
  });
  let si = 0, level = 0;
  return {
    canvas: cv, duration,
    draw(t, amp) {
      if (outro && t >= speech) { outroDraw(g, t - speech, appName(), T("Спросите о своём"), T(`в «${appName()}»`)); return; }
      level = level * 0.6 + Math.min(1, amp * 5) * 0.4;
      g.drawImage(base, 0, 0);
      // эмодзи «дышит» в такт голосу
      const sc = 1 + level * 0.1;
      g.save(); g.translate(VW / 2, 330); g.scale(sc, sc);
      g.font = `260px ${VFONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000";
      g.fillText(emoji, 0, 10); g.restore();
      while (si < subs.length - 1 && t >= subs[si].t1) si++;
      while (si > 0 && t < subs[si].t0) si--;
      const s = subs[si];
      if (s) {
        g.fillStyle = "#1F1B16"; g.textAlign = "center"; g.textBaseline = "alphabetic";
        g.font = `500 ${s.f}px ${VFONT}`;
        const h = s.lines.length * s.f * 1.4;
        const y0 = subTop + Math.max(0, (subBottom - subTop - h) / 2) + s.f;
        s.lines.forEach((l, i) => g.fillText(l, VW / 2, y0 + i * s.f * 1.4));
      }
      // полоска прогресса
      g.fillStyle = "rgba(31,27,22,0.12)"; g.fillRect(140, VH - 190, VW - 280, 10);
      g.fillStyle = "#B5532E"; g.fillRect(140, VH - 190, (VW - 280) * Math.min(1, t / speech), 10);
    },
  };
}

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("нет связи")); document.head.append(s); });
}
function rmsAt(pcm, t) {
  const n = Math.round(VRATE / VFPS), i0 = Math.floor(t * VRATE);
  let sum = 0, c = 0;
  for (let i = i0; i < i0 + n && i < pcm.length; i += 4) { sum += pcm[i] * pcm[i]; c++; }
  return c ? Math.sqrt(sum / c) : 0;
}

let VIDEO_PATH = "";
async function aacSelfTest(pcm) {
  if (!window.AudioDecoder) return null;
  try {
    let s0 = 0; while (s0 < pcm.length && Math.abs(pcm[s0]) < 0.05) s0++;
    if (s0 >= pcm.length) return null;
    const seg = pcm.slice(s0, Math.min(pcm.length, s0 + VRATE * 2));
    let inPeak = 0; for (const x of seg) inPeak = Math.max(inPeak, Math.abs(x));
    const chunks = []; let desc = null;
    const enc = new AudioEncoder({ output: (c, m) => {
      let d = new Uint8Array(c.byteLength); c.copyTo(d);
      if (d[0] === 0xff && (d[1] & 0xf6) === 0xf0) d = d.subarray(d[1] & 1 ? 7 : 9);
      chunks.push({ ts: c.timestamp, d });
      if (!desc && m && m.decoderConfig && m.decoderConfig.description && m.decoderConfig.description.byteLength) desc = ascFrom(m.decoderConfig.description);
    }, error: () => {} });
    enc.configure({ codec: "mp4a.40.2", sampleRate: VRATE, numberOfChannels: 1, bitrate: 128000 });
    const step = VRATE / 10;
    for (let i = 0; i < seg.length; i += step) {
      const data = seg.slice(i, Math.min(seg.length, i + step));
      const ad = new AudioData({ format: "f32-planar", sampleRate: VRATE, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round(i * 1e6 / VRATE), data });
      enc.encode(ad); ad.close();
    }
    await Promise.race([enc.flush(), new Promise((r) => setTimeout(r, 5000))]);
    try { enc.close(); } catch (_) {}
    if (!chunks.length) return { ok: false, inPeak, outPeak: 0 };
    let outPeak = 0;
    const dec = new AudioDecoder({ output: (a) => {
      const n = a.numberOfFrames, buf = new Float32Array(n);
      try { a.copyTo(buf, { planeIndex: 0, format: "f32-planar" }); for (const x of buf) outPeak = Math.max(outPeak, Math.abs(x)); } catch (_) {}
      a.close();
    }, error: () => {} });
    dec.configure({ codec: "mp4a.40.2", sampleRate: VRATE, numberOfChannels: 1, description: desc || aacConfig(VRATE, 1) });
    for (const c of chunks) dec.decode(new EncodedAudioChunk({ type: "key", timestamp: c.ts, data: c.d }));
    await Promise.race([dec.flush(), new Promise((r) => setTimeout(r, 5000))]);
    try { dec.close(); } catch (_) {}
    return { ok: outPeak > Math.min(0.01, inPeak / 5), inPeak, outPeak };
  } catch (e) { console.warn("Проверка AAC:", e); return null; }
}
// iPhone отдаёт настройку AAC завёрнутой в ES-дескриптор (03…04…05…) — достаём из неё саму AudioSpecificConfig (тег 05)
function ascFrom(desc) {
  try {
    const b = desc instanceof Uint8Array ? desc : new Uint8Array(desc.buffer ? desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength) : desc);
    const okAsc = (x) => x.length >= 2 && x.length <= 5 && (x[0] >> 3) >= 1 && (x[0] >> 3) <= 5;
    if (okAsc(b)) return b;
    for (let i = 0; i < b.length - 2; i++) {
      if (b[i] !== 0x05) continue;
      let j = i + 1, len = 0;
      for (let k = 0; k < 4; k++) { const v = b[j++]; len = (len << 7) | (v & 0x7f); if (!(v & 0x80)) break; }
      const asc = b.subarray(j, j + len);
      if (okAsc(asc)) return asc;
    }
  } catch (_) {}
  return null;
}
// AudioSpecificConfig для AAC-LC: тип 2, частота, каналы
function aacConfig(rate, ch) {
  const idx = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000].indexOf(rate);
  const v = (2 << 11) | ((idx < 0 ? 3 : idx) << 7) | (ch << 3);
  return new Uint8Array([v >> 8, v & 255]);
}
// какой звук оказался в готовом файле — чтобы видеть, где он теряется
async function audioInFile(blob) {
  try {
    const head = new Uint8Array(await blob.slice(0, 2e6).arrayBuffer()), tail = new Uint8Array(await blob.slice(Math.max(0, blob.size - 2e6)).arrayBuffer());
    const b = new Uint8Array(head.length + tail.length); b.set(head); b.set(tail, head.length);
    const has = (t) => { const c = [...t].map((x) => x.charCodeAt(0)); outer: for (let i = 0; i < b.length - c.length; i++) { for (let j = 0; j < c.length; j++) if (b[i + j] !== c[j]) continue outer; return true; } return false; };
    if (has("mp4a")) {
      // в esds должна быть настройка звука (тег 05) — без неё iPhone молчит
      const e = [...b].length && (() => { for (let i = 0; i < b.length - 4; i++) if (b[i] === 0x65 && b[i + 1] === 0x73 && b[i + 2] === 0x64 && b[i + 3] === 0x73) return i; return -1; })();
      if (e >= 0) { for (let i = e; i < Math.min(b.length - 1, e + 80); i++) if (b[i] === 0x05) { let j = i + 1; while (b[j] === 0x80) j++; const L = b[j]; if (L >= 2 && L <= 5 && (b[j + 1] >> 3) >= 1 && (b[j + 1] >> 3) <= 5 && ((((b[j + 1] & 7) << 1) | (b[j + 2] >> 7)) <= 11) && ((b[j + 2] >> 3) & 15) >= 1) return "AAC"; return "AAC-nocfg"; } return "AAC-nocfg"; }
      return "AAC";
    }
    if (has("A_AAC")) return "AAC";
    if (has("Opus") || has("A_OPUS")) return "Opus";
    return "";
  } catch (_) { return "?"; }
}
async function encodeVideo(scene, pcm, progress) {
  VIDEO_PATH = "";
  // iPhone без AAC в быстром кодировщике: картинка быстро, звук — записью самого iPhone
  const appleRemux = window.VideoEncoder && window.MediaRecorder && (store.get("forceRemux") || (IS_APPLE && !(window.AudioEncoder && await aacSupported())));
  // самопроверка: кодируем кусочек голоса в AAC и декодируем обратно — если вышла тишина, кодировщик сломан
  let remux = appleRemux;
  if (!remux && window.VideoEncoder && window.AudioEncoder && window.MediaRecorder && await aacSupported()) {
    const t = await aacSelfTest(pcm);
    if (t && !t.ok) { remux = true; VIDEO_PATH = "проверка: быстрый кодировщик дал тишину → звук записью iPhone"; }
  }
  if (remux) {
    VIDEO_PATH = VIDEO_PATH || "картинка — быстро, звук — записью iPhone";
    const silent = await encodeFast(scene, pcm, (k) => progress(k * 0.6), true);
    return await addAudioRealtime(silent, pcm, (k) => progress(0.6 + k * 0.4));
  }
  if (window.VideoEncoder && window.AudioEncoder) {
    try { return await encodeFast(scene, pcm, progress); }
    catch (e) { console.warn("WebCodecs:", e); if (scene.frame) throw e; }
  }
  return await encodeRealtime(scene, pcm, progress);
}

// Быстрый путь: кодируем кадры и звук напрямую, без проигрывания (десятки секунд вместо минут)
async function encodeFast(scene, pcm, progress, noAudio) {
  if (!window.Mp4Muxer) await loadScript("mp4-muxer.js?v=115");
  // H.264 открывается везде; VP9 — запасной вариант, если H.264 кодировать нечем
  let vcfg = null, vcodec = null;
  for (const [codec, mc] of [["avc1.640028", "avc"], ["avc1.4d0028", "avc"], ["avc1.42002a", "avc"], ["avc1.420034", "avc"], ["vp09.00.40.08", "vp9"]]) {
    const c = { codec, width: VW, height: VH, bitrate: 2_500_000, framerate: VFPS };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) { vcfg = c; vcodec = mc; break; } } catch (_) {}
  }
  if (!vcfg) throw new Error("кодек видео не поддерживается");
  let acfg = null, acodec = null;
  for (const [codec, mc] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
    const c = { codec, sampleRate: VRATE, numberOfChannels: 1, bitrate: 128000 };
    try { if ((await AudioEncoder.isConfigSupported(c)).supported) { acfg = c; acodec = mc; break; } } catch (_) {}
  }
  if (!acfg && !noAudio) throw new Error("кодек звука не поддерживается");
  const muxer = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(),
    video: { codec: vcodec, width: VW, height: VH, frameRate: VFPS },
    ...(noAudio ? {} : { audio: { codec: acodec, sampleRate: VRATE, numberOfChannels: 1 } }),
    fastStart: "in-memory",
  });
  let fail = null;
  const ve = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => (fail = e) });
  ve.configure(vcfg);
  // iPhone отдаёт AAC без служебной настройки (AudioSpecificConfig) и иногда с ADTS-заголовками —
  // без настройки плеер не играет звук, поэтому вписываем её сами и снимаем заголовки
  let aFirst = true;
  const aacOut = (c, m) => {
    if (acodec !== "aac") return muxer.addAudioChunk(c, m);
    let data = new Uint8Array(c.byteLength); c.copyTo(data);
    if (data[0] === 0xff && (data[1] & 0xf6) === 0xf0) {
      const hl = data[1] & 1 ? 7 : 9;
      data = data.subarray(hl);
      c = new EncodedAudioChunk({ type: c.type, timestamp: c.timestamp, duration: c.duration ?? undefined, data });
    }
    if (aFirst) {
      aFirst = false;
      const d = (m && m.decoderConfig) || {};
      const desc = (d.description && d.description.byteLength && ascFrom(d.description)) || aacConfig(VRATE, 1);
      m = { decoderConfig: { codec: "mp4a.40.2", sampleRate: VRATE, numberOfChannels: 1, ...d, description: desc } };
    } else m = undefined;
    muxer.addAudioChunk(c, m);
  };
  const ae = noAudio ? null : new AudioEncoder({ output: aacOut, error: (e) => (fail = e) });
  if (ae) ae.configure(acfg);
  // звук
  const step = VRATE / 10;
  for (let i = 0; ae && i < pcm.length; i += step) {
    const data = pcm.slice(i, Math.min(pcm.length, i + step));
    const ad = new AudioData({ format: "f32-planar", sampleRate: VRATE, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round(i * 1e6 / VRATE), data });
    ae.encode(ad); ad.close();
  }
  // кадры
  const frames = Math.ceil(scene.duration * VFPS);
  for (let i = 0; i < frames; i++) {
    if (fail) throw fail;
    const t = i / VFPS;
    let src = scene.canvas;
    if (scene.frame) src = await scene.frame(t, rmsAt(pcm, t)); else scene.draw(t, rmsAt(pcm, t));
    const f = new VideoFrame(src, { timestamp: Math.round(i * 1e6 / VFPS), duration: Math.round(1e6 / VFPS) });
    ve.encode(f, { keyFrame: i % (VFPS * 2) === 0 });
    f.close();
    if (src !== scene.canvas && src.close) src.close();
    for (const q0 = Date.now(); ve.encodeQueueSize > 6;) { if (fail) throw fail; if (Date.now() - q0 > VIDEO_STALL.enc) throw new Error(LL("кодировщик видео перестал отвечать", "the video encoder stopped responding")); await new Promise((r) => setTimeout(r, 4)); }
    if (i % 15 === 0) { progress(i / frames); await new Promise((r) => setTimeout(r, 0)); }
  }
  const flushT = (x) => Promise.race([x.flush(), new Promise((_, rej) => setTimeout(() => rej(new Error(LL("кодировщик не завершил видео", "the encoder didn't finish the video"))), VIDEO_STALL.enc))]);
  await flushT(ve); if (ae) await flushT(ae);
  if (fail) throw fail;
  muxer.finalize();
  progress(1);
  return new Blob([muxer.target.buffer], { type: "video/mp4" });
}

// Запасной путь (старые телефоны): записываем видео в реальном времени
async function encodeRealtime(scene, pcm, progress) {
  if (scene.frame) throw new Error("этот браузер не умеет быстро собирать видео");
  if (!window.MediaRecorder || !scene.canvas.captureStream) throw new Error("этот браузер не умеет записывать видео");
  const mime = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
  const ctx = sharedAC() || new AudioContext();
  const buf = ctx.createBuffer(1, pcm.length, VRATE);
  buf.copyToChannel(pcm, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const dest = ctx.createMediaStreamDestination(); src.connect(dest);
  const stream = new MediaStream([...scene.canvas.captureStream(VFPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2_500_000 } : {});
  const parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  scene.draw(0, 0);
  rec.start(1000);
  await ctx.resume();
  const t0 = ctx.currentTime, w0 = performance.now();
  src.start();
  await new Promise((res) => {
    let fin = false;
    src.onended = () => { fin = true; res(); };
    const tick = () => {
      if (fin) return;
      // время звука; если звуковой часы «встали» — по обычным часам
      const t = Math.max(ctx.currentTime - t0, (performance.now() - w0) / 1000 - 0.3);
      if (t > scene.duration + 0.5) { fin = true; return res(); }
      scene.draw(t, rmsAt(pcm, t)); progress(Math.min(1, t / scene.duration));
      setTimeout(tick, 1000 / VFPS);
    };
    tick();
  });
  rec.stop();
  await Promise.race([stopped, new Promise((r) => setTimeout(r, 3000))]);
  try { src.disconnect(); } catch (_) {}
  return new Blob(parts, { type: (mime || "video/webm").split(";")[0] });
}

// iPhone: быстрый кодировщик звука даёт формат, который iPhone сам не играет (звук пропадает при сохранении).
// Поэтому картинку собираем быстро, а звук добавляем прогоном готового видео через запись самого iPhone (AAC).
async function addAudioRealtime(videoBlob, pcm, progress) {
  const mime = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto";
  const vurl = URL.createObjectURL(videoBlob); v.src = vurl;
  await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("не открылось видео")); setTimeout(res, 5000); });
  const cv = document.createElement("canvas"); cv.width = VW; cv.height = VH;
  const g = cv.getContext("2d");
  g.drawImage(v, 0, 0, VW, VH);
  const ctx = sharedAC() || new AudioContext();
  const buf = ctx.createBuffer(1, pcm.length, VRATE); buf.copyToChannel(pcm, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const dest = ctx.createMediaStreamDestination(); src.connect(dest);
  const stream = new MediaStream([...cv.captureStream(VFPS * 2).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3_000_000 } : {});
  const parts = []; rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  rec.start(1000);
  await ctx.resume().catch(() => {});
  const dur = pcm.length / VRATE, w0 = performance.now();
  await v.play().catch(() => {});
  src.start();
  await new Promise((res) => {
    let fin = false;
    const done = () => { if (!fin) { fin = true; res(); } };
    v.onended = done;
    const tick = () => {
      if (fin) return;
      g.drawImage(v, 0, 0, VW, VH);
      const t = (performance.now() - w0) / 1000;
      progress(Math.min(1, t / dur));
      if (t > dur + 1) return done();
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick); else setTimeout(tick, 1000 / (VFPS * 2));
    };
    tick();
    setTimeout(done, (dur + 2) * 1000);
  });
  g.drawImage(v, 0, 0, VW, VH);
  rec.stop();
  await Promise.race([stopped, new Promise((r) => setTimeout(r, 3000))]);
  try { src.disconnect(); } catch (_) {}
  URL.revokeObjectURL(vurl);
  return new Blob(parts, { type: (mime || "video/webm").split(";")[0] });
}
async function aacSupported() {
  try { return !!(await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: VRATE, numberOfChannels: 1, bitrate: 128000 })).supported; } catch (_) { return false; }
}

/* ===== Звуковые эффекты: синтезируются кодом, бесплатно ===== */
function sfxOn() { return !SESSION || store.get("sfx:" + SESSION.user) !== false; }
// Библиотека звуков, сделанных кодом (выбраны Юрием). Одна и та же функция работает в приложении и в песочнице ролика.
function SFX_LIB(R) {
  const buf = (sec) => new Float32Array(Math.max(1, Math.round(sec * R)));
  const rnd = (seed) => { let x = seed || 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647) * 2 - 1; };
  function partials(f, list, sec, att = 0.002) { // [ratio, amp, decay]
    const o = buf(sec);
    for (let i = 0; i < o.length; i++) { const t = i / R; let v = 0; for (const [k, a, d] of list) v += a * Math.sin(2 * Math.PI * f * k * t) * Math.exp(-t * d); o[i] = v * Math.min(1, t / att); }
    return o;
  }
  function sweep(f0, f1, sec, decay, type = "sine", curve = 1) {
    const o = buf(sec); let ph = 0;
    for (let i = 0; i < o.length; i++) { const p = i / o.length, f = f0 + (f1 - f0) * Math.pow(p, curve); ph += f / R; const x = ph % 1;
      const w = type === "tri" ? 4 * Math.abs(x - 0.5) - 1 : type === "square" ? (x < .5 ? .6 : -.6) : Math.sin(2 * Math.PI * x);
      o[i] = w * Math.exp(-p * sec * decay) * Math.min(1, i / 60) * (p > .96 ? (1 - p) / .04 : 1); }
    return o;
  }
  function bandNoise(sec, fc, q, env, seed = 5) { // полосовой шум (biquad)
    const o = buf(sec), r = rnd(seed), w = 2 * Math.PI * fc / R, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    const b0 = al / a0, b2 = -al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < o.length; i++) { const x = r(); const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; o[i] = y * env(i / o.length, i / R); }
    return o;
  }
  function pluck(f, sec, bright = 0.5, seed = 3) { // струна (Карплус-Стронг)
    const o = buf(sec), n = Math.round(R / f), line = new Float32Array(n), r = rnd(seed);
    for (let i = 0; i < n; i++) line[i] = r();
    let p = 0, prev = 0;
    for (let i = 0; i < o.length; i++) { const cur = line[p]; const nx = line[(p + 1) % n]; line[p] = (cur * (0.5 + bright * 0.5) + nx * (0.5 - bright * 0.5)) * 0.996; o[i] = cur; prev = cur; p = (p + 1) % n; }
    return o;
  }
  function fmBell(f, ratio, index, sec, decay) {
    const o = buf(sec);
    for (let i = 0; i < o.length; i++) { const t = i / R, e = Math.exp(-t * decay); o[i] = Math.sin(2 * Math.PI * f * t + index * e * Math.sin(2 * Math.PI * f * ratio * t)) * e * Math.min(1, t / 0.002); }
    return o;
  }
  function mix(len, parts) { const o = buf(len); for (const [at, b, g = 1] of parts) { const s = Math.round(at * R); for (let i = 0; i < b.length && s + i < o.length; i++) o[s + i] += b[i] * g; } return o; }
  const S = {
    pop_soft: () => mix(0.14, [[0, sweep(520, 280, 0.14, 28)], [0, bandNoise(0.01, 3000, 1, (p) => 1 - p), 0.25]]),
    bubble: () => sweep(320, 1100, 0.12, 20, "sine", 0.6),
    marimba: () => partials(660, [[1, 1, 9], [3.93, 0.35, 28], [9.8, 0.12, 60]], 0.6),
    wood: () => partials(820, [[1, 1, 40], [1.62, 0.5, 55], [2.6, 0.3, 75]], 0.16),
    kalimba: () => partials(880, [[1, 1, 6], [5.4, 0.18, 30], [9.1, 0.08, 50]], 0.9),
    drop: () => mix(0.25, [[0, sweep(1400, 380, 0.09, 22)], [0.05, partials(380, [[1, 0.5, 30]], 0.2)]]),
    sparkle: () => { const r = rnd(3), parts = []; for (let i = 0; i < 7; i++) parts.push([(r() + 1) / 2 * 0.45, partials(1800 + (r() + 1) * 1300, [[1, 1, 25]], 0.2), 0.4]); return mix(0.65, parts); },
    success: () => mix(0.7, [[0, partials(784, [[1, 1, 7], [3.9, 0.2, 30]], 0.5)], [0.12, partials(1046.5, [[1, 1, 6], [3.9, 0.2, 30]], 0.55)]]),
    notify: () => mix(0.6, [523, 659, 784].map((f, i) => [i * 0.08, partials(f, [[1, 1, 9], [2, 0.15, 20]], 0.35), 0.8])),
    magic: () => mix(1, [[0, sweep(600, 1800, 0.6, 2, "sine", 1.3), 0.4], [0.3, S.sparkle(), 0.8]]),
    tick: () => partials(2200, [[1, 1, 120]], 0.04, 0.0005),
    type: () => mix(0.05, [[0, bandNoise(0.03, 4000, 1.5, (p) => Math.exp(-p * 8), 11)], [0, partials(1800, [[1, 0.5, 150]], 0.03, 0.0005)]]),
    click: () => mix(0.03, [[0, partials(1300, [[1, 1, 200]], 0.03, 0.0003)], [0, bandNoise(0.01, 2500, 1, (p) => 1 - p), 0.3]]),
    counter: () => mix(0.62, [...Array(10)].map((_, i) => [i * 0.055 + i * i * 0.0012, partials(2000 + i * 40, [[1, 1, 120]], 0.03, 0.0005), 0.7])),
    bamboo: () => mix(0.25, [[0, partials(520, [[1, 1, 25], [2.1, 0.35, 40]], 0.25, 0.0008)], [0, bandNoise(0.015, 1800, 1, (p) => 1 - p, 6), 0.25]]),
    woodblock: () => partials(1250, [[1, 1, 50], [2.3, 0.4, 70]], 0.12, 0.0004),
    rim: () => mix(0.1, [[0, bandNoise(0.06, 2600, 2, (p) => Math.exp(-p * 9), 8)], [0, partials(820, [[1, 0.6, 80]], 0.06, 0.0004)]]),
    pop_high: () => mix(0.1, [[0, sweep(900, 520, 0.1, 35)], [0, bandNoise(0.008, 4000, 1, (p) => 1 - p), 0.2]]),
    pop_double: () => mix(0.26, [[0, sweep(520, 280, 0.12, 30)], [0.11, sweep(700, 380, 0.12, 30), 0.85]]),
    bubble_down: () => sweep(1100, 320, 0.13, 18, "sine", 0.7),
    marimba_run: () => mix(0.7, [523, 587, 659, 784, 880, 1046.5].map((f, i) => [i * 0.045, partials(f, [[1, 1, 12], [3.93, 0.3, 30]], 0.35), 0.75])),
    kalimba_run: () => mix(0.9, [587, 698.5, 880, 1046.5, 1174.7].map((f, i) => [i * 0.06, partials(f, [[1, 1, 6], [5.4, 0.15, 30]], 0.5), 0.7])),
    success3: () => mix(0.8, [523, 659, 784].map((f, i) => [i * 0.1, partials(f, [[1, 1, 7], [3.93, 0.25, 30]], 0.5), 0.8])),
    ta_da: () => mix(1.2, [[0, mix(0.2, [523, 659, 784].map((f) => [0, partials(f, [[1, 1, 18]], 0.2), 0.4]))], [0.16, mix(1, [523, 659, 784, 1046.5].map((f) => [0, partials(f, [[1, 1, 3], [2, 0.2, 8]], 1), 0.35]))]]),
    fanfare_soft: () => mix(1.1, [392, 494, 587, 784].map((f, i) => [i * 0.02, partials(f, [[1, 1, 3], [2, 0.6, 4], [3, 0.3, 6]], 1, 0.008), 0.35])),
    error_soft: () => mix(0.5, [[0, partials(523, [[1, 1, 10], [3.93, 0.2, 30]], 0.3)], [0.13, partials(392, [[1, 1, 8], [3.93, 0.2, 30]], 0.35)]]),
    toggle_on: () => mix(0.16, [[0, partials(900, [[1, 1, 60]], 0.06, 0.0004)], [0.06, partials(1350, [[1, 1, 60]], 0.08, 0.0004)]]),
    toggle_off: () => mix(0.16, [[0, partials(1350, [[1, 1, 60]], 0.06, 0.0004)], [0.06, partials(900, [[1, 1, 60]], 0.08, 0.0004)]]),
    key_soft: () => mix(0.05, [[0, bandNoise(0.035, 1500, 1, (p) => Math.exp(-p * 10), 17)], [0, partials(600, [[1, 0.5, 120]], 0.03, 0.0005)]]),
    abacus: () => { const r = rnd(5); return mix(0.7, [...Array(5)].map((_, i) => [i * 0.11 + (r() + 1) * 0.02, partials(1100 + (r() + 1) * 200, [[1, 1, 55], [2.3, 0.35, 75]], 0.1, 0.0004), 0.8])); },
    odometer: () => mix(0.75, [...Array(14)].map((_, i) => [i * 0.045, partials(1500 + i * 70, [[1, 1, 140]], 0.025, 0.0004), 0.55])),
    tally: () => mix(0.5, [0, 0.12, 0.24, 0.36].map((t) => [t, S.tick(), 0.8])),
  };
  const cache = {};
  return { names: Object.keys(S), get(name) { if (!S[name]) return null; if (!cache[name]) { const d = S[name](); let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); const k = pk ? 0.8 / pk : 1; for (let i = 0; i < d.length; i++) d[i] *= k; cache[name] = d; } return cache[name]; } };
}
let SFXL = null;
function sfx(name) { SFXL = SFXL || SFX_LIB(VRATE); return SFXL.get(name); }
function sfxMix(pcm, snd, at, gain) {
  const o = Math.round(at * VRATE);
  for (let i = 0; i < snd.length && o + i < pcm.length; i++) if (o + i >= 0) pcm[o + i] += snd[i] * gain;
}
function addSfxOutro(pcm, speech, outro) {
  if (outro) sfxMix(pcm, sfx("ta_da"), speech + 0.25, 0.2);
}
// стандартный набор для простого видео
function addSfx(pcm, subs, speech, outro, nPhotos) {
  sfxMix(pcm, sfx("bubble"), 0.05, 0.14);
  sfxMix(pcm, sfx("pop_soft"), 0.45, 0.12);
  subs.forEach((x, i) => { if (i > 0 && x.t0 > 1) sfxMix(pcm, sfx("tick"), x.t0 - 0.02, 0.05); });
  if (nPhotos > 1) { const per = speech / nPhotos; for (let i = 1; i < nPhotos; i++) sfxMix(pcm, sfx(i % 2 ? "marimba_run" : "kalimba_run"), i * per - 0.2, 0.09); }
  addSfxOutro(pcm, speech, outro);
}

/* ===== Музыка: библиотека треков из music.json, подставляется сама или выбранная ===== */
let MUSIC = null;
async function musicList() {
  if (MUSIC) return MUSIC;
  try { MUSIC = (await (await fetchT("music/music.json?t=" + Date.now(), { cache: "no-store" }, 30000)).json()).tracks || []; } catch (_) { MUSIC = []; }
  return MUSIC;
}
// трек лежит на сервере приложения (или в папке music/, если указан file)
function musicSrc(t) { return t.file ? "music/" + t.file : CFG.proxy + "/music/" + t.id + ".mp3"; }
function musicPref() { return (SESSION && store.get("music:" + SESSION.user)) || "auto"; }
// подбор по смыслу разговора: ключевые слова → настроение трека
const MOODS = [
  ["celebrate", /рожден|поздрав|праздник|юбиле|свадьб|new year|birthday|greet|celebrat|card|открытк/i],
  ["kids", /дет|внук|сказк|kids|child|story|class|школ|урок|lesson|english/i],
  ["calm", /сон|спать|сплю|успоко|поддерж|тревог|грус|sleep|calm|support|медит/i],
  ["emotional", /воспомин|памят|любов|семь|memory|family|love|благодар/i],
  ["food", /рецепт|готов|еда|блюд|cook|food|recipe|кухн/i],
  ["travel", /путешеств|поездк|бали|море|travel|trip|отпуск/i],
  ["tech", /телефон|компьют|интернет|приложен|техник|phone|tech|ai\b|нейро/i],
];
async function pickTrack(ctxText, chat) {
  const list = await musicList(); if (!list.length) return null;
  const pref = musicPref();
  if (pref === "off") return null;
  if (pref !== "auto") { const t = list.find((x) => x.id === pref); if (t) return t; } // убранный трек — подбираем сами
  const hp = chat && chat.helper && CFG.helpers ? CFG.helpers[chat.helper] : null;
  const hay = `${ctxText} ${hp ? hp.title + " " + (hp.title_en || "") : ""}`;
  const mood = (MOODS.find(([, re]) => re.test(hay)) || ["upbeat"])[0];
  const fit = list.filter((t) => (t.moods || []).includes(mood));
  const pool = fit.length ? fit : list.filter((t) => (t.moods || []).includes("upbeat"));
  const arr = pool.length ? pool : list;
  return arr[Math.floor(Math.random() * arr.length)];
}
// громкость музыки в процентах от обычной (100 — как было, 0 — без музыки)
function musicVol() { const v = SESSION ? store.get("musicVol:" + SESSION.user) : null; return v === null || v === undefined || isNaN(+v) ? 100 : Math.max(0, Math.min(200, +v)); }
// настроение куска рассказа → трек (joyful — основной трек по теме разговора) и громкость
const MOOD_TRACKS = { calm: [["lofi1", "jazz1"], "calm"], tender: [["emotional1", "acoustic1"], "emotional"], sad: [["emotional1"], "emotional"], tense: [["emotional1"], "emotional"], triumphant: [["inspire1", "celebrate1"], "celebrate"] };
const MOOD_GAIN = { joyful: 1, calm: 0.9, tender: 0.9, sad: 0.7, tense: 0.45, triumphant: 1 };
// длинный ролик: Claude размечает, где рассказ весёлый, где грустный или тревожный
async function moodPlan(subs, speech) {
  if (speech < 45 || !subs || subs.length < 8) return null;
  try {
    const r = await fetchT(CFG.proxy + "/music-moods", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: SESSION.user, password: SESSION.password, lines: subs.map((x) => x.text) }) }, 60000);
    if (!r.ok) return null;
    const seg = ((await r.json()).segments || []).filter((x) => x.from < subs.length);
    if (!seg.length) return null;
    let out = [];
    seg.forEach((x, i) => { const t0 = i === 0 ? 0 : subs[x.from].t0; if (out.length && out[out.length - 1].mood === x.mood) return; out.push({ t0, mood: x.mood }); });
    // куски короче 15 с не меняют музыку — присоединяем к предыдущему
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 1; i < out.length; i++) {
        const t1 = i + 1 < out.length ? out[i + 1].t0 : speech;
        if (t1 - out[i].t0 < 15) { out.splice(i, 1); changed = true; break; }
        if (out[i].mood === out[i - 1].mood) { out.splice(i, 1); changed = true; break; }
      }
    }
    return out.length > 1 ? out : null;
  } catch (_) { return null; }
}
const TRACK_PCM = new Map();
async function trackPcm(tr) {
  if (TRACK_PCM.has(tr.id)) return TRACK_PCM.get(tr.id);
  const buf = await (await fetchT(musicSrc(tr), {}, 120000)).arrayBuffer();
  const au = await new OfflineAudioContext(1, 1, VRATE).decodeAudioData(buf);
  // пересэмплируем в моно 48 кГц
  const off = new OfflineAudioContext(1, Math.ceil(au.duration * VRATE), VRATE);
  const src = off.createBufferSource(); src.buffer = au; src.connect(off.destination); src.start();
  const m = (await off.startRendering()).getChannelData(0);
  // выравниваем громкость трека: все треки к одному уровню, тихие подтягиваем
  let ss = 0, n = 0; for (let i = 0; i < m.length; i += 16) { ss += m[i] * m[i]; n++; }
  const rms = Math.sqrt(ss / Math.max(1, n)) || 0.1, r = { m, norm: Math.min(4, 0.2 / rms) };
  if (TRACK_PCM.size > 3) TRACK_PCM.clear();
  TRACK_PCM.set(tr.id, r);
  return r;
}
async function addMusic(pcm, speech, outro, ctxText, chat, subs) {
  const vol = musicVol() / 100; if (!vol) return;
  const base = await pickTrack(ctxText, chat); if (!base) return;
  const list = await musicList();
  // музыка следует за рассказом, если трек подбирается сам; выбранный вручную играет весь ролик
  const plan = musicPref() === "auto" ? await moodPlan(subs, speech) : null;
  const segs = (plan || [{ t0: 0, mood: "joyful" }]).map((x, i, a) => {
    let tr = base;
    if (x.mood !== "joyful" && MOOD_TRACKS[x.mood]) { const [ids, tag] = MOOD_TRACKS[x.mood]; tr = ids.map((id) => list.find((t) => t.id === id)).find(Boolean) || list.find((t) => (t.moods || []).includes(tag)) || base; }
    return { tr, gain: MOOD_GAIN[x.mood] || 1, t0: x.t0, t1: i + 1 < a.length ? a[i + 1].t0 : Infinity };
  });
  const mus = new Float32Array(pcm.length), X = Math.round(VRATE * 2.5);
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k], { m, norm } = await trackPcm(s.tr), first = k === 0, last = k === segs.length - 1;
    const a = first ? 0 : Math.max(0, Math.round(s.t0 * VRATE) - X / 2), b = last ? pcm.length : Math.min(pcm.length, Math.round(s.t1 * VRATE) + X / 2);
    const start = Math.round((s.tr.skip || 0) * VRATE), g = norm * (s.tr.gain || 1) * s.gain;
    for (let i = a; i < b; i++) {
      let w = g;
      if (!first && i - a < X) w *= Math.sin(((i - a) / X) * Math.PI / 2);
      if (!last && b - i < X) w *= Math.sin(((b - i) / X) * Math.PI / 2);
      mus[i] += m[(start + i - a) % m.length] * w;
    }
  }
  // огибающая голоса — музыка тише, когда говорят
  const win = Math.round(VRATE * 0.05), env = new Float32Array(Math.ceil(pcm.length / win));
  for (let k = 0; k < env.length; k++) { let a = 0; for (let i = k * win; i < Math.min(pcm.length, (k + 1) * win); i += 8) a = Math.max(a, Math.abs(pcm[i])); env[k] = a; }
  const fadeIn = VRATE * 0.6, fadeOut = VRATE * 1.2;
  let duck = 0.5;
  for (let i = 0; i < pcm.length; i++) {
    const t = i / VRATE;
    const target = t > speech ? 0.9 : env[Math.floor(i / win)] > 0.04 ? 0.3 : 0.5;
    duck += (target - duck) * 0.0004;
    let g = duck * vol;
    if (i < fadeIn) g *= i / fadeIn;
    if (i > pcm.length - fadeOut) g *= (pcm.length - i) / fadeOut;
    pcm[i] += mus[i] * g;
  }
  // мягкий ограничитель: срезает только редкие пики, общую громкость голоса не трогает
  for (let i = 0; i < pcm.length; i++) { const x = pcm[i], a = Math.abs(x); if (a > 0.9) pcm[i] = Math.sign(x) * (0.9 + 0.09 * Math.tanh((a - 0.9) / 0.09)); }
}

/* ===== Финальная заставка и настройки видео ===== */
const OUTRO_SEC = 3;
function videoOutroOn() { return !SESSION || store.get("outro:" + SESSION.user) !== false; }
function creativeAllowed() { return true; }
// творческий режим включён у всех по умолчанию; простое видео — если человек сам выключит
function creativePref() { const v = store.get("creative:" + SESSION.user); return v === null || v === undefined ? true : v !== false; }
function creativeOn() { return !!(creativeAllowed() && window.VideoEncoder && window.Worker && window.OffscreenCanvas); }
var STYLE_LIST_CACHE = [];
function loadStylesCached() {
  return Promise.resolve().then(() => loadStyleList()).then((l) => {
    if (Array.isArray(l)) STYLE_LIST_CACHE = l;
    return STYLE_LIST_CACHE;
  }).catch(() => STYLE_LIST_CACHE);
}
// пустой id — «Стандартный» (без стиля), "auto" — «Авто» (стиль подбирается под тему ролика)
const STYLE_MODES = [{ id: "", name: "Стандартный" }, { id: "auto", name: "Авто" }];
function styleName(s) { return LANG === "en" && s && s.name_en ? String(s.name_en) : T(String((s && (s.name || s.id)) || "")); }
function styleDisplayName(id) {
  if (!id) return T("Стандартный");
  if (id === "auto") return T("Авто");
  const s = STYLE_LIST_CACHE.find((x) => String(x.id || "") === id);
  return s ? styleName(s) : id;
}
function setCreativeStyle(id) {
  store.set("creativeStyle:" + SESSION.user, id);
  refreshStyleMarks();
}
function refreshStyleMarks() {
  const cur = creativeStyle() || "";
  const menu = document.getElementById("chat-menu");
  if (menu) {
    const items = Array.from(menu.querySelectorAll(".chat-menu-item[data-style]"));
    const found = items.some((b) => (b.dataset.style || "") === cur);
    items.forEach((b) => {
      const id = b.dataset.style || "";
      const on = found ? id === cur : id === "";
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.textContent = (on ? "✓ " : "") + (b.dataset.label || "");
    });
  }
  const list = document.getElementById("style-demo-list");
  if (list) {
    const cards = Array.from(list.querySelectorAll(".style-card"));
    let curFound = cards.some((c) => (c.dataset.style || "") === cur);
    cards.forEach((c) => {
      const id = c.dataset.style || "";
      const on = curFound ? id === cur : id === "";
      c.classList.toggle("on", on);
      const mark = c.querySelector(".style-mark");
      if (mark) mark.hidden = !on;
      const btn = c.querySelector(".style-pick");
      if (btn) {
        btn.textContent = on ? "✓ " + T("Выбрано") : T("Выбрать");
        btn.classList.toggle("on", on);
      }
    });
  }
  const nm = document.getElementById("chat-menu-style-name");
  if (nm) nm.textContent = styleDisplayName(cur);
  const sb = document.getElementById("set-style");
  if (sb && !sb.hidden) sb.textContent = "🎨 " + T("Стиль ролика") + ": " + styleDisplayName(cur);
}
/* ===== Навыки (SKILL.md), только админ ===== */
async function skillsApi(path, data = {}) {
  const r = await fetch(CFG.proxy + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user: SESSION.user, password: SESSION.password, ...data }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || "HTTP " + r.status);
  return d;
}
// name/description из YAML-шапки, иначе заголовок # или имя файла
function skillsParse(fname, raw) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const s = { name: fname.replace(/\.md$/i, ""), description: "", text: text.slice(0, 60000) };
  const m = /^---\s*\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const get = (k) => {
    const v = m && (new RegExp("^" + k + "\\s*:\\s*(.+)$", "mi").exec(m[1]) || [])[1];
    return v ? v.trim().replace(/^["']|["']$/g, "") : "";
  };
  if (get("name")) s.name = get("name");
  else { const h = /^#\s+(.+)$/m.exec(text); if (h && /^skill$/i.test(s.name)) s.name = h[1].trim(); }
  s.description = get("description");
  s.name = s.name.slice(0, 100); s.description = s.description.slice(0, 500);
  return s;
}
function openSkillsSheet() {
  document.getElementById("skills-sheet")?.remove();
  const back = el("div", "style-sheet-back"); back.id = "skills-sheet";
  back.style.cssText = "position:fixed;inset:0;z-index:1000";
  const sheet = el("div", "style-sheet"); sheet.style.cssText = "max-height:85vh;overflow:auto";
  const head = el("div", "style-sheet-head");
  const h = document.createElement("b"); h.textContent = "🧩 " + T("Навыки Claude");
  const close = () => back.remove();
  const x = el("button", "btn btn-ghost"); x.type = "button"; x.textContent = "✕"; x.onclick = close;
  head.append(h, x);
  const list = document.createElement("div");
  const file = document.createElement("input");
  file.type = "file"; file.accept = ".md,text/markdown"; file.multiple = true; file.hidden = true;
  const up = el("button", "btn btn-wide"); up.type = "button"; up.textContent = "📄 " + T("Загрузить SKILL.md");
  up.onclick = () => file.click();
  const draw = async () => {
    list.textContent = T("Загружаю…");
    try {
      const { skills = [] } = await skillsApi("/skills-list");
      list.innerHTML = "";
      if (!skills.length) { list.textContent = T("Навыков пока нет."); return; }
      skills.forEach((s) => {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid rgba(128,128,128,.2)";
        const lab = document.createElement("label");
        lab.style.cssText = "flex:1;display:flex;gap:8px;align-items:flex-start;cursor:pointer;min-width:0";
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!s.on;
        cb.onchange = async () => {
          cb.disabled = true;
          try { await skillsApi("/skills-toggle", { id: s.id, on: cb.checked }); }
          catch (e) { cb.checked = !cb.checked; toast(T("Не получилось") + ": " + e.message); }
          cb.disabled = false;
        };
        const info = document.createElement("span"); info.style.cssText = "min-width:0;overflow-wrap:anywhere";
        info.innerHTML = `<b>${esc(s.name || "")}</b>${s.description ? `<br><small>${esc(s.description)}</small>` : ""}<br><small class="hint">${(s.size || 0).toLocaleString()} ${LL("симв.", "chars")}</small>`;
        lab.append(cb, info);
        const del = el("button", "btn btn-ghost"); del.type = "button"; del.textContent = "🗑"; del.title = T("Удалить");
        del.onclick = async () => {
          if (!confirm(LL(`Удалить навык «${s.name}»?`, `Delete skill “${s.name}”?`))) return;
          del.disabled = true;
          try { await skillsApi("/skills-del", { id: s.id }); draw(); }
          catch (e) { del.disabled = false; toast(T("Не получилось") + ": " + e.message); }
        };
        row.append(lab, del); list.append(row);
      });
    } catch (e) { list.textContent = T("Не удалось загрузить навыки") + ": " + e.message; }
  };
  file.onchange = async () => {
    const files = [...file.files].filter((f) => /\.md$/i.test(f.name)); file.value = "";
    if (!files.length) return;
    up.disabled = true;
    try {
      const skills = await Promise.all(files.map(async (f) => skillsParse(f.name, await f.text())));
      if (files.some((f) => f.size > 60000)) toast(LL("Длинные навыки обрезаны до 60 000 символов", "Long skills trimmed to 60,000 chars"));
      await skillsApi("/skills-save", { skills });
      toast(LL("Навыки загружены: ", "Skills uploaded: ") + skills.length);
      draw();
    } catch (e) { toast(T("Не удалось загрузить") + ": " + e.message); }
    up.disabled = false;
  };
  sheet.append(head, list, up, file); back.append(sheet);
  back.onclick = (e) => { if (e.target === back) close(); };
  document.body.append(back);
  draw();
}
function buildChatMenu() {
  const menu = document.getElementById("chat-menu");
  if (!menu) return;
  menu.innerHTML = "";
  const head = document.createElement("div");
  head.className = "chat-menu-title";
  head.append("🎨 " + T("Стиль ролика") + ": ");
  const nm = document.createElement("span");
  nm.id = "chat-menu-style-name";
  head.appendChild(nm);
  menu.appendChild(head);
  const demo = document.createElement("button");
  demo.type = "button";
  demo.className = "chat-menu-item chat-menu-demo";
  demo.setAttribute("role", "menuitem");
  demo.textContent = "▶ " + T("Смотреть демо");
  demo.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.hidden = true;
    openStyleDemo();
  });
  menu.appendChild(demo);
  // навыки Claude: только админ
  if (me().admin || (PLAN && PLAN.admin)) {
    const sk = document.createElement("button");
    sk.type = "button";
    sk.className = "chat-menu-item";
    sk.setAttribute("role", "menuitem");
    sk.textContent = "🧩 " + T("Навыки…");
    sk.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.hidden = true;
      openSkillsSheet();
    });
    menu.appendChild(sk);
  }
  const list = [...STYLE_MODES, ...(Array.isArray(STYLE_LIST_CACHE) ? STYLE_LIST_CACHE : [])];
  list.forEach((s) => {
    const id = String(s.id || "");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chat-menu-item";
    b.setAttribute("role", "menuitemradio");
    b.dataset.style = id;
    b.dataset.label = styleName(s);
    b.textContent = b.dataset.label;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      setCreativeStyle(id);
      menu.hidden = true;
    });
    menu.appendChild(b);
  });
  refreshStyleMarks();
}
function stopStyleVideos() {
  document.querySelectorAll("#style-demo-list video").forEach((v) => { try { v.pause(); } catch (e) {} });
}
function closeStyleDemo() {
  stopStyleVideos();
  const back = document.getElementById("style-demo");
  if (back) back.hidden = true;
}
function openStyleDemo() {
  const back = document.getElementById("style-demo");
  const box = document.getElementById("style-demo-list");
  if (!back || !box) return;
  const menu = document.getElementById("chat-menu");
  if (menu) menu.hidden = true;
  const draw = (list) => {
    stopStyleVideos();
    box.innerHTML = "";
    [...STYLE_MODES, ...(Array.isArray(list) ? list : [])].forEach((s) => {
      const id = String(s.id || "");
      const card = document.createElement("div");
      card.className = "style-card";
      card.dataset.style = id;
      const head = document.createElement("div");
      head.className = "style-card-head";
      const title = document.createElement("b");
      title.textContent = styleName(s);
      const mark = document.createElement("span");
      mark.className = "style-mark";
      mark.textContent = T("Выбрано");
      mark.hidden = true;
      head.append(title, mark);
      card.appendChild(head);
      if (id === "auto") {
        const p = document.createElement("p");
        p.className = "sheet-hint";
        p.textContent = T("Приложение само подберёт стиль под тему ролика");
        card.appendChild(p);
      } else if (id) {
        const v = document.createElement("video");
        v.src = "styles/" + encodeURIComponent(id) + "/demo.mp4";
        v.controls = true;
        v.playsInline = true;
        v.setAttribute("playsinline", "");
        v.preload = "none";
        v.setAttribute("width", "100%");
        v.addEventListener("play", () => {
          box.querySelectorAll("video").forEach((o) => { if (o !== v) o.pause(); });
        });
        card.appendChild(v);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "set-link style-pick";
      btn.onclick = () => { setCreativeStyle(id); closeStyleDemo(); };
      card.appendChild(btn);
      box.appendChild(card);
    });
    refreshStyleMarks();
  };
  if (STYLE_LIST_CACHE.length) {
    draw(STYLE_LIST_CACHE);
  } else {
    draw([]);
    loadStylesCached().then((l) => { if (!back.hidden && l.length) draw(l); });
  }
  back.hidden = false;
  const cl = document.getElementById("style-demo-close");
  if (cl) cl.focus();
}
function initStyleUi() {
  const menu = document.getElementById("chat-menu");
  const mb = document.getElementById("btn-chat-menu");
  if (menu && mb) {
    mb.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!menu.hidden) { menu.hidden = true; return; }
      buildChatMenu();
      menu.hidden = false;
      const before = JSON.stringify(STYLE_LIST_CACHE);
      loadStylesCached().then((l) => {
        if (!menu.hidden && JSON.stringify(l) !== before) buildChatMenu();
      });
    });
    document.addEventListener("click", (e) => {
      if (!menu.hidden && !menu.contains(e.target) && !mb.contains(e.target)) menu.hidden = true;
    });
  }
  const cl = document.getElementById("style-demo-close");
  if (cl) cl.addEventListener("click", closeStyleDemo);
  const back = document.getElementById("style-demo");
  if (back) back.addEventListener("click", (e) => { if (e.target === back) closeStyleDemo(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (back && !back.hidden) closeStyleDemo();
    else if (menu && !menu.hidden) menu.hidden = true;
  });
  loadStylesCached().then(() => { try { refreshStyleMarks(); } catch (e) {} });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initStyleUi);
else setTimeout(initStyleUi, 0);
function creativeModel() { return "claude-opus-5-5"; return store.get("creativeModel:" + SESSION.user) || "claude-opus-5-5"; }

// Талисман и заставка — обычные функции без внешних зависимостей: их же получает песочница
function mascotDraw(g, cx, cy, size, t, talk) {
  const k = size / 512;
  g.save(); g.translate(cx - size / 2, cy - size / 2); g.scale(k, k);
  g.fillStyle = "#B5532E"; g.beginPath(); g.roundRect(0, 0, 512, 512, 112); g.fill();
  const open = talk ? 0.55 + 0.45 * Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 3.1)) : 1;
  const blink = t % 3.2 > 3.05 ? 0.15 : 1;
  g.strokeStyle = "#FFFDF9"; g.lineWidth = 34; g.lineCap = "round";
  g.save(); g.translate(256, 250); g.scale(1, open); g.beginPath(); g.arc(0, 0, 110, 0, Math.PI); g.restore(); g.stroke();
  g.fillStyle = "#FFFDF9"; g.save(); g.translate(256, 186); g.scale(1, blink); g.beginPath(); g.arc(0, 0, 48, 0, Math.PI * 2); g.fill(); g.restore();
  g.restore();
}
function outroDraw(g, s, app, l1, l2) {
  const W = 1080, H = 1920, F = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const cl = (x) => Math.max(0, Math.min(1, x));
  const back = (x) => { x = cl(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#F8F3EB"); gr.addColorStop(1, "#EADCC8");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const p = back(s / 0.6);
  if (p > 0) mascotDraw(g, W / 2, 720, 300 * p, s, s > 0.5 && s < 2);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.globalAlpha = cl((s - 0.4) / 0.5); g.fillStyle = "#1F1B16"; g.font = `900 84px ${F}`; g.fillText(l1 || "Спросите о своём", W / 2, 1020);
  g.globalAlpha = cl((s - 0.6) / 0.5); g.fillStyle = "#B5532E"; g.fillText(l2 || `в «${app}»`, W / 2, 1130);
  g.restore();
}

/* ===== Песочница: код ролика от Claude выполняется отдельно от приложения =====
   iframe без доступа к сайту (sandbox, без same-origin, сеть запрещена) + Worker внутри него,
   чтобы зависший код можно было просто выбросить, не повесив страницу. */
function WORKER_MAIN() {
  const W = 1080, H = 1920, FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const SAFE = { x0: 60, x1: 1020, y0: 110, y1: 1690 };
  const cv = new OffscreenCanvas(W, H), g = cv.getContext("2d");
  // кадры для арт-директора: 810×1440 (≈1,17 Мп) — модель видит их без уменьшения, мелкие фигуры и подписи читаются
  const small = new OffscreenCanvas(810, 1440), sg = small.getContext("2d");
  const info = new Map(), seen = new Set();
  let boxes = [], userDraw = null, userSound = null, brief = null, outro = false, speech = 1, level = 0, lastErr = null, curT = 0;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = {
    out: (x) => 1 - Math.pow(1 - clamp(x), 3),
    inOut: (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
    back: (x) => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    elastic: (x) => { x = clamp(x); return x === 0 || x === 1 ? x : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI / 3)) + 1; },
  };
  function rand(seed) { let s = (Math.abs(Math.floor(seed * 9973)) % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  function record(kind, x, y, w, h, label) {
    if (g.globalAlpha < 0.35) return;
    const m = g.getTransform();
    const pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    boxes.push({ kind, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), label });
  }
  function wrap(str, maxW) {
    const out = [];
    String(str).split("\n").forEach((para) => {
      let cur = "";
      para.split(/\s+/).filter(Boolean).forEach((w) => {
        const t = cur ? cur + " " + w : w;
        if (g.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t;
      });
      out.push(cur);
    });
    return out;
  }
  function text(str, x, y, o = {}) {
    str = String(str == null ? "" : str); if (!str.trim()) return { w: 0, h: 0, size: 0 };
    const weight = o.weight || 700, align = o.align || "center", lh = o.lineHeight || 1.2, maxLines = o.maxLines || 3, minSize = o.minSize || 26;
    const m = g.getTransform(), sx = Math.hypot(m.a, m.b) || 1;
    let maxW = o.maxWidth;
    if (!maxW) {
      const gx = m.a * x + m.c * y + m.e; // ширина до краёв безопасной зоны в экранных точках
      const room = align === "center" ? 2 * Math.min(gx - SAFE.x0, SAFE.x1 - gx) : align === "left" ? SAFE.x1 - gx : gx - SAFE.x0;
      maxW = room / sx;
    }
    maxW = Math.max(40, maxW);
    let f = o.size || 64, lines;
    for (;;) {
      g.font = `${weight} ${f}px ${o.font || FONT}`;
      lines = wrap(str, maxW);
      const wide = Math.max(...lines.map((l) => g.measureText(l).width));
      if ((lines.length <= maxLines && wide <= maxW) || f <= minSize) break;
      f = Math.max(minSize, Math.floor(f * 0.92));
    }
    lines = lines.slice(0, maxLines);
    g.save();
    g.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    g.fillStyle = o.color || "#1F1B16"; g.textAlign = align; g.textBaseline = "middle";
    if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = o.strokeWidth || 8; g.lineJoin = "round"; }
    const step = f * lh, top = y - (lines.length * step) / 2 + step / 2;
    lines.forEach((l, i) => { if (o.stroke) g.strokeText(l, x, top + i * step); g.fillText(l, x, top + i * step); });
    const w = Math.max(...lines.map((l) => g.measureText(l).width));
    const bx = align === "center" ? x - w / 2 : align === "left" ? x : x - w;
    record("text", bx, y - (lines.length * step) / 2, w, lines.length * step, str.slice(0, 40));
    g.restore();
    return { w, h: lines.length * step, size: f };
  }
  function path(d, k, x, y, o = {}) {
    if (!d) return;
    seen.add(d);
    const meta = info.get(d) || { len: 3000, box: null };
    const s = o.scale || 1;
    g.save(); g.translate(x, y); g.scale(s, s);
    const p = new Path2D(d);
    if (o.fill && k > 0) { g.save(); g.globalAlpha *= clamp(k); g.fillStyle = o.fill; g.fill(p); g.restore(); }
    if (k > 0 && o.color !== null) {
      g.strokeStyle = o.color || "#1F1B16"; g.lineWidth = (o.width || 8) / s; g.lineCap = "round"; g.lineJoin = "round";
      g.setLineDash([meta.len, meta.len]); g.lineDashOffset = meta.len * (1 - clamp(k));
      g.stroke(p);
    }
    if (meta.box && k > 0.2) record("icon", meta.box.x, meta.box.y, meta.box.w, meta.box.h, "рисунок");
    g.restore();
  }
  function card(x, y, w, h, o = {}) {
    g.save();
    if (o.shadow) { g.shadowColor = "rgba(31,27,22,0.15)"; g.shadowBlur = 30; g.shadowOffsetY = 10; }
    g.fillStyle = o.color || "#FFFDF9"; g.beginPath(); g.roundRect(x, y, w, h, o.r == null ? 36 : o.r); g.fill();
    g.restore();
  }
  function emoji(ch, x, y, size) {
    g.save(); g.fillStyle = "#000"; g.font = `${size || 160}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(ch, x, y);
    record("icon", x - size / 2, y - size / 2, size, size, "эмодзи"); g.restore();
  }
  function sub(t) {
    const subs = brief.subs; let i = 0;
    while (i < subs.length - 1 && t >= subs[i].t1) i++;
    const s = subs[i] || { t0: 0, t1: speech, text: "" };
    return { i, text: s.text, t0: s.t0, t1: s.t1, p: clamp((t - s.t0) / Math.max(0.01, s.t1 - s.t0)) };
  }
  let PH = [];
  function photo(i, x, y, w, h, o = {}) {
    const img = PH[i]; if (!img) return;
    g.save(); g.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    if (o.r) { g.beginPath(); g.roundRect(x, y, w, h, o.r); g.clip(); } else { g.beginPath(); g.rect(x, y, w, h); g.clip(); }
    const z = o.zoom || 1, fit = o.fit === "contain" ? Math.min(w / img.width, h / img.height) : Math.max(w / img.width, h / img.height);
    const k = fit * z, iw = img.width * k, ih = img.height * k;
    const px = o.panX || 0, py = o.panY || 0;
    g.drawImage(img, x + (w - iw) / 2 + px * (iw - w) / 2, y + (h - ih) / 2 + py * (ih - h) / 2, iw, ih);
    g.restore();
  }
  const K = {
    W, H, SAFE, text, path, card, emoji, sub, ease, clamp, rand, photo,
    get photos() { return PH.length; }, photoSize: (i) => (PH[i] ? { w: PH[i].width, h: PH[i].height } : null),
    prog: (t, a, b) => clamp((t - a) / (b - a)),
    lerp: (a, b, x) => a + (b - a) * x,
    mascot: (cx, cy, size, talk) => { mascotDraw(g, cx, cy, size, curT, talk); record("icon", cx - size / 2, cy - size / 2, size, size, "талисман"); },
    palette: { bg: "#F6F1E9", ink: "#1F1B16", accent: "#B5532E", soft: "#F3E1D6", white: "#FFFDF9", muted: "#6E655A" },
    get g() { return g; }, get amp() { return level; },
  };
  function makeSound(fn, R, len, dur, subs) {
    const out = new Float32Array(len), lib = SFX_LIB(R); let count = 0;
    const s = {
      names: lib.names, duration: dur, subs, when: (q, n, d) => vtWhen(K.words || [], q, n, d),
      rand: (seed) => { let x = (seed | 0) || 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647); },
      // звук name в момент t; pitch — во сколько раз выше/ниже (0.5…2)
      play(t, name, gain = 0.15, o = {}) {
        const b = lib.get(name); if (!b || !(t >= 0) || count >= 120) return;
        gain = Math.max(0, Math.min(0.4, +gain || 0)); const k = Math.max(0.5, Math.min(2, +(o.pitch || 1)));
        const o0 = Math.round(t * R), n = Math.floor(b.length / k); count++;
        for (let i = 0; i < n && o0 + i < len; i++) { const x = i * k, j = x | 0, f = x - j; out[o0 + i] += ((b[j] || 0) * (1 - f) + (b[j + 1] || 0) * f) * gain; }
      },
    };
    fn(s);
    for (let i = 0; i < len; i++) if (out[i] > 0.9) out[i] = 0.9; else if (out[i] < -0.9) out[i] = -0.9;
    out.count = count;
    return out;
  }
  function footer(t) {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    g.fillStyle = "rgba(31,27,22,0.14)"; g.fillRect(140, H - 190, W - 280, 10);
    g.fillStyle = "#B5532E"; g.fillRect(140, H - 190, (W - 280) * clamp(t / speech), 10);
    g.font = `500 40px ${FONT}`; const app = brief.app; const bw = 62 + g.measureText(app).width, lx = (W - bw) / 2;
    g.fillStyle = "rgba(246,241,233,0.85)"; g.beginPath(); g.roundRect(lx - 20, H - 132, bw + 40, 64, 32); g.fill();
    mascotDraw(g, lx + 24, H - 100, 48, t, false);
    g.fillStyle = "#6E655A"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(app, lx + 62, H - 99);
    g.restore();
  }
  function render(t, amp) {
    boxes = []; curT = t;
    level = level * 0.6 + Math.min(1, (amp || 0) * 5) * 0.4;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.setLineDash([]);
    g.fillStyle = "#F6F1E9"; g.fillRect(0, 0, W, H);
    if (outro && t >= speech) { outroDraw(g, t - speech, brief.app, brief.o1, brief.o2); return; }
    g.save();
    try { userDraw(Math.min(t, speech - 0.001), K); } catch (e) { lastErr = lastErr || (e && e.message) || String(e); }
    g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.setLineDash([]); g.shadowColor = "transparent";
    footer(t);
  }
  function overlap(a, b) {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function analyze(t) {
    const out = [], txt = boxes.filter((b) => b.kind === "text"), ic = boxes.filter((b) => b.kind === "icon");
    const tt = t.toFixed(1);
    txt.forEach((b) => {
      if (b.x0 < SAFE.x0 - 6 || b.x1 > SAFE.x1 + 6 || b.y0 < SAFE.y0 - 6 || b.y1 > SAFE.y1 + 6) out.push(`на ${tt} с текст «${b.label}» выходит за безопасную зону экрана`);
    });
    for (let i = 0; i < txt.length; i++) for (let j = i + 1; j < txt.length; j++) {
      const a = txt[i], b = txt[j], o = overlap(a, b), m = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
      if (m > 0 && o / m > 0.08) out.push(`на ${tt} с тексты «${a.label}» и «${b.label}» налезают друг на друга`);
    }
    txt.forEach((a) => ic.forEach((b) => {
      const o = overlap(a, b), m = (a.x1 - a.x0) * (a.y1 - a.y0);
      if (m > 0 && o / m > 0.15) out.push(`на ${tt} с текст «${a.label}» налезает на ${b.label}`);
    }));
    return out;
  }
  onmessage = async (e) => {
    const m = e.data;
    try {
      if (m.cmd === "photos") {
        PH = m.bitmaps || [];
        postMessage({ id: m.id, ok: true });
      } else if (m.cmd === "load") {
        brief = m.brief; outro = m.outro; speech = m.brief.speech; lastErr = null; level = 0;
        K.title = brief.title; K.emojiMain = brief.emojiMain; K.duration = speech; K.subs = brief.subs;
        // время слов озвучки: k.when('слово', n) → секунда n-го вхождения слова (или d / null)
        K.words = Array.isArray(brief.words) ? brief.words : [];
        K.when = (q, n, d) => vtWhen(K.words, q, n, d);
        const fns = new Function(m.code + "\n;return { draw: typeof draw === 'function' ? draw : null, sound: typeof sound === 'function' ? sound : null };")();
        userDraw = fns.draw; userSound = fns.sound;
        if (!userDraw) throw new Error("в коде нет функции draw(t, k)");
        const tests = [0, 0.5, speech * 0.25, speech * 0.5, speech * 0.75, speech - 0.05];
        const t0 = performance.now();
        tests.forEach((t) => render(t, 0.2));
        const ms = (performance.now() - t0) / tests.length;
        postMessage({ id: m.id, ok: !lastErr, error: lastErr, ms, paths: [...seen].filter((d) => !info.has(d)) });
      } else if (m.cmd === "sound") {
        // звуки ролика, которые Claude написал кодом: функция sound(s) раскладывает их по времени
        if (!userSound) { postMessage({ id: m.id, ok: true, pcm: null }); return; }
        const pcm = makeSound(userSound, m.rate, m.len, speech, K.subs);
        postMessage({ id: m.id, ok: true, pcm, count: pcm.count }, [pcm.buffer]);
      } else if (m.cmd === "info") {
        m.list.forEach(([d, v]) => info.set(d, v));
        postMessage({ id: m.id, ok: true });
      } else if (m.cmd === "check") {
        lastErr = null;
        const issues = new Set();
        m.times.forEach((t) => { render(t, 0.2); analyze(t).forEach((x) => issues.add(x)); });
        postMessage({ id: m.id, ok: true, issues: [...issues].slice(0, 12), error: lastErr });
      } else if (m.cmd === "shots") {
        const shots = [];
        for (const t of m.times) {
          render(t, 0.2);
          const sw = m.w || 810, sc = sw === 810 ? small : new OffscreenCanvas(sw, Math.round(sw * 16 / 9)), scg = sc === small ? sg : sc.getContext("2d");
          scg.drawImage(cv, 0, 0, sc.width, sc.height);
          const b = await sc.convertToBlob({ type: "image/jpeg", quality: m.q || 0.8 });
          const buf = new Uint8Array(await b.arrayBuffer());
          let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
          shots.push(btoa(s));
        }
        postMessage({ id: m.id, ok: true, shots });
      } else if (m.cmd === "frame") {
        render(m.t, m.amp);
        const bmp = cv.transferToImageBitmap();
        postMessage({ id: m.id, ok: true, bmp }, [bmp]);
      }
    } catch (err) {
      postMessage({ id: m.id, ok: false, error: (err && err.message) || String(err) });
    }
  };
}

// Внутри iframe: запускает Worker и пересылает сообщения; заодно меряет SVG-пути (в Worker нет DOM)
function FRAME_MAIN(workerSrc) {
  const w = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: "text/javascript" })));
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.appendChild(p); document.body.appendChild(svg);
  w.onmessage = (e) => {
    const m = e.data;
    if (m.paths && m.paths.length) {
      const list = m.paths.map((d) => {
        try { p.setAttribute("d", d); const b = p.getBBox(); return [d, { len: Math.max(1, p.getTotalLength()), box: { x: b.x, y: b.y, w: b.width, h: b.height } }]; }
        catch (_) { return [d, { len: 3000, box: null }]; }
      });
      w.postMessage({ cmd: "info", id: -1, list });
    }
    if (m.id === -1) return;
    parent.postMessage(m, "*", m.bmp ? [m.bmp] : []);
  };
  w.onerror = (e) => parent.postMessage({ id: -2, ok: false, error: e.message || "ошибка в коде ролика" }, "*");
  onmessage = (e) => { if (e.source === parent) w.postMessage(e.data, e.data && e.data.bitmaps ? e.data.bitmaps : []); };
}

class Sandbox {
  constructor() {
    this.id = 0; this.wait = new Map();
    const workerSrc = `${mascotDraw}\n${outroDraw}\n${SFX_LIB}\nconst VT_RU_NUM = ${JSON.stringify(VT_RU_NUM)};\n${vtNorm}\n${vtNumOf}\n${vtWhen}\n(${WORKER_MAIN})();`;
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; img-src data: blob:; style-src 'unsafe-inline'"><body><script>(${FRAME_MAIN})(${JSON.stringify(workerSrc)});<\/script></body>`;
    this.frameEl = document.createElement("iframe");
    this.frameEl.setAttribute("sandbox", "allow-scripts");
    this.frameEl.style.cssText = "position:fixed;width:1px;height:1px;left:-10px;top:-10px;border:0;opacity:0;pointer-events:none";
    this.frameEl.srcdoc = html;
    this.onMsg = (e) => {
      if (e.source !== this.frameEl.contentWindow) return;
      const m = e.data || {};
      if (m.id === -2) { this.wait.forEach((w) => w.rej(new Error(m.error))); this.wait.clear(); return; }
      const w = this.wait.get(m.id); if (!w) return;
      this.wait.delete(m.id); clearTimeout(w.timer); w.res(m);
    };
    addEventListener("message", this.onMsg);
    this.ready = new Promise((r) => (this.frameEl.onload = r));
    document.body.append(this.frameEl);
  }
  async call(msg, ms = 8000, transfer) {
    await this.ready;
    const id = ++this.id;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => { this.wait.delete(id); rej(new Error("код ролика завис")); }, ms);
      this.wait.set(id, { res, rej, timer });
      this.frameEl.contentWindow.postMessage({ ...msg, id }, "*", transfer || []);
    });
  }
  async load(code, brief, outro) {
    const r = await this.call({ cmd: "load", code, brief, outro }, 10000);
    if (r.ok && r.paths && r.paths.length) await new Promise((res) => setTimeout(res, 150)); // пусть пути измерятся
    return r;
  }
  destroy() { removeEventListener("message", this.onMsg); this.frameEl.remove(); this.wait.clear(); }
}

/* ===== Режиссёр: Claude придумывает и программирует ролик ===== */
const DIRECTOR_PROMPT = `Ты — сильный моушн-дизайнер и программист. По тексту озвучки ты придумываешь и программируешь вертикальный ролик 1080×1920 на Canvas 2D. Каждый ролик уникален: своя идея, композиция, палитра, ритм. Не делай слайды с текстом — делай анимацию: предметы и метафоры, схемы, линии, которые рисуются, числа, которые набегают, движение камеры, смену планов.

ФОРМАТ ОТВЕТА: только один блок \`\`\`js … \`\`\` без пояснений. В нём функция draw(t, k), которая рисует кадр в момент t (секунды, 0…k.duration). Рядом можно объявить свои функции и константы. Кадры рисуются независимо и не по порядку — всё вычисляй из t, не храни состояние между вызовами. Нельзя: сеть, картинки, DOM, setTimeout, Math.random (используй k.rand(seed)).

ХОЛСТ: k.g — CanvasRenderingContext2D, k.W=1080, k.H=1920. Фон рисуешь сам (первым делом залей весь холст). Внизу (y > 1690) приложение рисует свою подпись — там ничего важного. Безопасная зона: x 60…1020, y 110…1690 (k.SAFE).

СИНХРОН С ГОЛОСОМ: k.subs — фразы озвучки [{t0,t1,text}]. k.sub(t) → {i, text, t0, t1, p} — текущая фраза (p — доля 0…1). Меняй сцены вместе с фразами. k.amp — громкость голоса 0…1 (для пульса, «дыхания»).
k.when('слово', n) → секунда, когда в озвучке звучит n-е (с 1) вхождение слова; регистр и окончание не важны (k.when('лодк') найдёт «лодок»), числа цифрами и словами равны (k.when('7') = k.when('семь')); слова нет — null (или третий аргумент: k.when('кран', 1, 57)). Названный предмет, число, цвет появляется в момент k.when(...), а не в начале фразы. В звуке так же: s.when(...). k.words — все слова [{w,t0,t1}].

КИСТИ:
- k.text(str, x, y, opts) — ВЕСЬ текст рисуй только им: он сам уменьшает шрифт и переносит строки, чтобы влезть в экран. opts: size (64), weight (700), color, align ('center'|'left'|'right'), maxWidth, maxLines (3), lineHeight (1.2), alpha, font, stroke (цвет обводки), strokeWidth. y — центр блока. Возвращает {w,h,size}.
- k.path(d, progress, x, y, {scale, color, width, fill}) — SVG-путь с координатами вокруг 0,0; прорисовывается штрихом по мере progress 0…1; fill — заливка, проявляется вместе с progress. color: null — без обводки.
- k.card(x, y, w, h, {r, color, shadow}) — скруглённая подложка (x,y — левый верхний угол).
- k.emoji(символ, x, y, size); k.mascot(cx, cy, size, talking) — талисман приложения (терракотовый квадрат с улыбкой).
- k.prog(t,a,b) → 0…1; k.ease.out / inOut / back / elastic; k.lerp; k.clamp; k.rand(seed) → генератор 0…1.
- k.palette = {bg:'#F6F1E9', ink:'#1F1B16', accent:'#B5532E', soft:'#F3E1D6', white:'#FFFDF9', muted:'#6E655A'} — фирменная; можно придумать свою под тему, но текст должен хорошо читаться.
- k.title, k.emojiMain — тема ролика; k.duration — длина в секундах.

ФОТО (если пришли): k.photos — сколько фото, k.photoSize(i) → {w,h}. k.photo(i, x, y, w, h, {fit:'cover'|'contain', zoom, panX, panY (-1…1), alpha, r}) рисует фото i в рамку (обрезает по рамке, r — скругление). Фото — главный материал ролика: показывай их крупно, оживляй наездом и панорамой (zoom/panX/panY от t), монтируй под фразы, подписи и оформление — вокруг фото. Текст поверх фото — на тёмной плашке или с обводкой, чтобы читался.

КАЧЕСТВО:
- Текст на экране — короткие ключевые слова, числа, заголовки (до ~7 слов), а не полные фразы озвучки.
- Одновременно не больше 2–3 текстовых блоков; они не налезают друг на друга и на рисунки.
- У каждой сцены появление (0,3–0,6 с), жизнь (лёгкое движение) и уход. Плавно, через k.ease. Разные приёмы в разных сценах.
- Первые 1–2 секунды — цепляющее появление темы.
- Кадр рисуется быстро (<10 мс): не больше ~300 фигур, без тяжёлых циклов.
- Код компактный (до ~350 строк): сцены описывай массивом данных и общими функциями, без копирования одинаковых кусков.
- Если пришлют замечания или кадры — ответь исправленным кодом целиком.

ЗВУК: в том же блоке объяви function sound(s) — звуковые эффекты под твою анимацию. Она вызывается один раз и раскладывает звуки по времени: s.play(t, "имя", громкость 0.05…0.3, {pitch}) — pitch от 0.5 до 2 сдвигает высоту (удобно для серии). Других звуков нет, свои не синтезируй. Есть s.duration, s.subs, s.rand(seed).
Звуки (имя — что это):
- появление: pop_soft (мягкий поп), pop_high (звонкий поп), pop_double (поп-поп), bubble (пузырёк вверх), bubble_down (пузырёк вниз), drop (капля), marimba (нота маримбы), kalimba (нота калимбы), wood (деревянный стук), bamboo (полый стук), woodblock (высокий стук), rim (щелчок по ободу барабана);
- смена сцены: marimba_run (лесенка маримбы вверх), kalimba_run (лесенка калимбы вверх);
- итог и успех: success (две ноты вверх), success3 (три ноты вверх), notify (три мягкие ноты), sparkle (искорки), magic (взлёт с искорками), ta_da (та-дам), fanfare_soft (мягкие фанфары), error_soft (две ноты вниз — «так не надо», «ошибка»);
- кнопки: click (щелчок), toggle_on (включение), toggle_off (выключение), key_soft (клавиша);
- числа и текст: tick (тик), type (печатная машинка), counter (серия тиков ~0.6 с), odometer (тики вверх ~0.7 с), abacus (счёты), tally (четыре тика по одному).
- Звуки подчёркивают события на экране: появление предмета, смена сцены, набегающее число, печатающийся текст, итог. Ставь их точно в те моменты, когда это происходит в draw.
- Главное — голос, под ним ещё будет музыка: громкость 0.08…0.2, в среднем не чаще одного звука в 1–1,5 с (серия тиков у счётчика — один звук). Финальную заставку озвучивает приложение.`;

// CUR_EDIT_OF: номер исходного ролика, когда идут правки готового ролика (прослойка считает правки отдельно)
let CUR_VID = null, CUR_EDIT_OF = null;
// стиль творческого ролика: библиотека styles/<id>/lib.js + инструкция doc.md (на время одного ролика)
let STYLE_RUN = null;
const _extractCode = (...a) => extractCode(...a);
function creativeStyle() { try { return store.get("creativeStyle:" + SESSION.user) || ""; } catch (_) { return ""; } }
async function loadStyleList() {
  try {
    const r = await fetchT("styles/index.json", { cache: "no-cache" }, 30000);
    if (!r.ok) return [];
    const a = await r.json();
    return Array.isArray(a) ? a.filter((s) => s && s.id).sort((x, y) => (+x.n || 0) - (+y.n || 0)) : [];
  } catch (_) { return []; }
}
// модель, которую прослойка реально даст по тарифу (если просили недоступную — первую из тарифа); для подсчёта цены
function servedModel(m) {
  const plans = { trial: ["claude-sonnet-5-5", "claude-opus-5-5"], free: ["claude-haiku-5-5"], family: ["claude-sonnet-5-5"], familyplus: ["claude-sonnet-5-5", "claude-opus-5-5"] };
  const list = SESSION && Array.isArray(SESSION.models) && SESSION.models.length ? SESSION.models : plans[PLAN && PLAN.plan];
  return list && !list.includes(m) ? list[0] : m;
}
// ctl.cancel = true прерывает ожидание ответа (задание на сервере доработает само). usage — токены, если прослойка их отдала
// ожидание фонового задания: опрос каждые poll мс; задание без отметки жизни дольше dead мс считается умершим (перезапуск сервера)
const DIRECTOR_WAIT = { poll: 2000, dead: 180000 };
async function directorCall(messages, onChars, model, system, ctl) {
  // умершее или потерянное задание один раз запускаем заново тем же запросом (retryJob: сервер не считает его лишним обращением);
  // недописанный текст умершего задания отбрасывается
  let retryJob = null, r;
  const myRun = VIDEO_RUN;
  for (let attempt = 0; ; attempt++) {
  r = await fetchT(CFG.proxy + "/chat", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user: SESSION.user, password: SESSION.password, model: model || creativeModel(), web: false, purpose: "video", videoId: CUR_VID, ...(CUR_EDIT_OF ? { editOf: CUR_EDIT_OF } : {}), ...(retryJob ? { retryJob } : {}), system: system || (STYLE_RUN && STYLE_RUN.sys) || DIRECTOR_PROMPT, messages, bg: true }),
  }, 120000);
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || "Claude не ответил"); }
  // сервер пишет код сам и отдаёт номер задания: забираем текст по кускам.
  // Если телефон ушёл в фон или пропала связь, просто продолжаем, когда он вернётся.
  if (!(r.headers.get("Content-Type") || "").includes("application/json")) break;
  const { job } = await r.json();
  let out = "", errs = 0, dead = null;
  const T0 = Date.now();
  for (;;) {
    await new Promise((res) => setTimeout(res, DIRECTOR_WAIT.poll));
    if (ctl && ctl.cancel) throw new Error("ожидание ответа прервано");
    if (myRun && myRun.dead) throw new Error("сборка ролика остановлена");
    let d;
    try {
      const q = await fetchT(CFG.proxy + "/job", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: SESSION.user, password: SESSION.password, job, from: out.length }) }, 30000);
      d = await q.json();
      if (q.ok) vidProgress();
      if (!q.ok) throw Object.assign(new Error(d.error || "Задание потерялось"), { fatal: q.status === 404 });
      errs = 0;
    } catch (e) {
      if (e.fatal) { dead = e.message; break; }
      if (++errs > 600) throw new Error("Нет связи с сервером");
      continue;
    }
    if (d.text) { out += d.text; if (onChars) onChars(out.length); }
    if (d.done) { if (d.err && !out) throw new Error(d.err); const u = d.usage; return { text: out, stop: d.stop, err: d.err, via: d.via || null, usage: u && (u.input_tokens != null || u.output_tokens != null) ? { in: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), out: u.output_tokens || 0 } : null }; }
    if (d.age > DIRECTOR_WAIT.dead) { dead = "Сервер перестал писать ролик"; break; }
    if (Date.now() - T0 > 40 * 60000) throw new Error("Ролик пишется слишком долго");
  }
  if (attempt >= 1) throw new Error(dead);
  console.warn("Задание ролика умерло (" + dead + "), повторяю запрос");
  retryJob = job;
  if (onChars) onChars(0);
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = "", out = "", stop = null, uin = null, uout = null;
  for (;;) {
    if (ctl && ctl.cancel) { try { reader.cancel(); } catch (_) {} throw new Error("ожидание ответа прервано"); }
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch (_) { continue; }
      if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") { out += ev.delta.text; if (onChars) onChars(out.length); }
      else if (ev.type === "message_start" && ev.message?.usage) { const u = ev.message.usage; uin = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0); }
      else if (ev.type === "message_delta" && ev.delta?.stop_reason) { stop = ev.delta.stop_reason; if (ev.usage && ev.usage.output_tokens != null) uout = ev.usage.output_tokens; }
      else if (ev.type === "error") throw new Error("Claude прервал ответ");
    }
  }
  return { text: out, stop, usage: uin != null && uout != null && (uin || uout) ? { in: uin, out: uout } : null };
}
function extractCode(s) {
  const m = s.match(/```(?:js|javascript)?\s*\n([\s\S]*?)```/i) || s.match(/```(?:js|javascript)?\s*\n([\s\S]*)$/i);
  if (m) return m[1].trim();
  // код без обёртки ``` — берём с первой строки, похожей на код
  const i = s.search(/^(?:\/\/|\/\*|const |let |var |function |class |"use strict")/m);
  return i >= 0 && /function\s+draw\s*\(/.test(s.slice(i)) ? s.slice(i).trim() : null;
}

// точечные замены от арт-директора: блоки <<< старое === новое >>>; старый фрагмент должен встречаться в коде ровно один раз
// max: сколько замен применять за раз (остальные пропускаются и считаются в skipped)
function applyPatches(code, txt, max) {
  let out = code, applied = 0, failed = 0, skipped = 0;
  const re = /<<<[ \t]*\r?\n([\s\S]*?)\r?\n===[ \t]*\r?\n([\s\S]*?)\r?\n?>>>/g;
  let m;
  while ((m = re.exec(String(txt || "")))) {
    if (max && applied + failed >= max) { skipped++; continue; }
    const from = m[1], to = m[2];
    const i = from ? out.indexOf(from) : -1;
    if (i < 0 || out.indexOf(from, i + 1) >= 0) { failed++; continue; }
    out = out.slice(0, i) + to + out.slice(i + from.length);
    applied++;
  }
  return { code: out, applied, failed, skipped };
}

// v156: «полная версия» (yuri, Аманда): путь создания ролика версии 149 (414e7af) как был — режиссёр, починки запуска,
// один просмотр кадров. Добавлено только: строка своей озвучки (v152), code/style/brief для правок готового ролика (v152),
// кадры 540×960 через параметр песочницы и запись в журнал, если прямой канал отказал и ответ пришёл через xpiki
async function makeCreativeScene149(v, label) {
  const brief = {
    title: v.title, emojiMain: v.emoji, speech: v.speech, app: appName(), o1: T("Спросите о своём"), o2: T(`в «${appName()}»`),
    subs: v.subs.map((s) => ({ t0: +s.t0.toFixed(2), t1: +s.t1.toFixed(2), text: s.text })),
    words: (v.words || []).map((w) => ({ w: w.w, t0: w.t0, t1: w.t1 })),
  };
  const photos = v.photos || [];
  // чек-лист из озвучки: числа, цены, названные цвета с предметом и когда они звучат (бесплатно, на устройстве)
  let check = [], checkLine = "";
  try {
    check = vtChecklist(brief.subs.map((s) => s.text).join(" "), brief.words, LANG === "en");
    checkLine = vtChecklistLine(check, Math.max(300, Math.round(7 * v.speech)), false);
  } catch (e) { check = []; checkLine = ""; console.warn("Чек-лист озвучки:", e); }
  const ask = [
    `Ролик 9:16 по ответу помощника. Тема: ${v.emoji} ${v.title}. Длительность речи: ${v.speech.toFixed(1)} с (k.duration).`,
    photos.length ? `Фото от пользователя: ${photos.length} шт. (k.photo(0…${photos.length - 1})) — уменьшенные копии приложены выше по порядку. Сделай ролик из этих фото.` : ``,
    `Фразы озвучки с таймингом (секунды):`,
    ...brief.subs.map((s) => `[${s.t0.toFixed(2)}–${s.t1.toFixed(2)}] ${s.text}`),
    checkLine,
    brief.subs.length > 14 ? `Фраз много — объединяй соседние в 8–14 сцен и держи код компактным.` : ``,
    // язык надписей = язык озвучки (английский, индонезийский, малайский…); правила стилей «по-русски» тогда не действуют
    !/[а-яё]/i.test(brief.subs.map((s) => s.text).join(" ")) ? `ВАЖНО: озвучка не на русском — весь текст на экране (заголовки, подписи, надписи) пиши только на том же языке, что и озвучка. Если в правилах стиля сказано «по-русски» или «в рублях», здесь это значит: на языке озвучки, валюта как в тексте.` : ``,
    v.own ? `Озвучка готовая (запись заказчика) и может быть диалогом на несколько голосов: ролик делается под её тайминг, а в паузах между репликами действие на экране продолжается.` : ``,
    `Придумай идею и запрограммируй ролик.`,
  ].join("\n");
  const mode = creativeStyle();
  const log = { id: CUR_VID, at: new Date().toISOString(), model: creativeModel(), steps: [], mode: mode || "standard", style: "", sec: Math.round(v.speech), timing: (v.timing || []).join(", "), calls: [] };
  const T0 = Date.now(), sec = () => Math.round((Date.now() - T0) / 1000);
  // бюджет на работу Claude: после него правки пропускаются, берём лучшее, что есть (просмотр кадров идёт всегда)
  const BUDGET = 150, SHOTS_CAP = 300;
  // журнал ролика: последний — в creativeLog, последние 30 — в creativeLogs (на этом устройстве)
  const saveLog = () => {
    try { log.cost = vtCost(log.calls); } catch (_) {}
    try {
      store.set("creativeLog:" + SESSION.user, log);
      const all = (store.get("creativeLogs:" + SESSION.user) || []).filter((x) => x && x.id);
      const i = all.findIndex((x) => x.id === log.id);
      if (i >= 0) all[i] = log; else all.push(log);
      store.set("creativeLogs:" + SESSION.user, all.slice(-30));
    } catch (_) {}
  };
  const note = (x) => { log.steps.push(`[${sec()} с] ${x}`); saveLog(); };
  // все платные обращения идут через call: считаем их (прослойка разрешает не больше 6 на ролик) и токены
  let calls = 0;
  const MAXC = 6;
  const call = async (what, m, model, system, onChars, capSec) => {
    calls++;
    const ctl = { cancel: false }, timer = capSec ? setTimeout(() => (ctl.cancel = true), capSec * 1000) : null;
    try {
      const r = await directorCall(m, onChars, model, system, ctl);
      if (r.via === "xpiki") note(`${what}: прямой канал отказал, ответ через xpiki`);
      try {
        const u = r.usage, sysText = system || (STYLE_RUN && STYLE_RUN.sys) || DIRECTOR_PROMPT;
        log.calls.push({ what, model: servedModel(model || creativeModel()), in: u ? u.in : vtTok(sysText) + vtTok(m), out: u ? u.out : vtTok(r.text), est: !u });
        saveLog();
      } catch (_) {}
      return r;
    } finally { if (timer) clearTimeout(timer); }
  };
  // режим «Авто»: стиль подбирается под тему одним дешёвым вызовом, иначе по ключевым словам, иначе «Стандартный»
  let styleId = mode, styleNote = "";
  if (mode === "auto") {
    styleId = "";
    let list = [];
    try {
      list = (await loadStyleList()).filter((s) => s.desc);
      const ids = list.map((s) => String(s.id));
      const theme = `${v.emoji} ${v.title}\n` + brief.subs.map((s) => s.text).join(" ").slice(0, 1500);
      let pick = null, how = "";
      if (list.length) {
        try {
          const sys = "Ты подбираешь визуальный стиль для короткого ролика по тексту его озвучки. Ответь только id одного стиля из списка, без пояснений. Если ни один стиль явно не подходит теме, ответь standard.";
          const m = [{ role: "user", content: "Стили (id — как выглядит и для каких тем):\n" + list.map((s) => `${s.id} — ${s.desc}`).join("\n") + "\n\nТекст ролика:\n" + theme + "\n\nid стиля:" }];
          label("✨ Подбираю стиль…");
          const r = await call("Подбор стиля", m, me().opusOnly ? "claude-opus-5-5" : "claude-haiku-5-5", sys, null, 60);
          pick = vtParseStylePick(r.text, ids);
          how = pick == null ? "" : "модель";
          if (pick == null) note(`подбор стиля: ответ не понят «${String(r.text || "").slice(0, 60)}»`);
        } catch (e) { note("подбор стиля моделью не удался: " + ((e && e.message) || e)); if (/аккаунт|account|закончил|лимит|limit/i.test((e && e.message) || "")) throw e; }
        if (pick == null) { const r = vtPickStyleLocal(theme, list); pick = r.id; how = r.sure ? "по ключевым словам" : "нет уверенности"; }
      } else how = "список стилей не загрузился";
      styleId = pick || "";
      note(`стиль «Авто»: ${styleId || "стандартный"} (${how})`);
    } catch (e) {
      if (/аккаунт|account|закончил|лимит|limit/i.test((e && e.message) || "")) throw e;
      styleId = ""; note("подбор стиля не удался: " + ((e && e.message) || e));
    }
    const s0 = list.find((s) => String(s.id) === styleId);
    const nm = s0 ? T(String(s0.name || styleId)) : T("Стандартный");
    styleNote = LL(`🎨 Стиль подобран сам: «${nm}»`, `🎨 Style picked automatically: ${nm}`);
  }
  // бюджет правок считается после подбора стиля, чтобы подбор не отнимал время у режиссёра
  const budget0 = sec();
  // стиль ролика: грузим один раз на ролик, system уходит во все запросы directorCall (и в правки)
  let style = null;
  STYLE_RUN = null;
  if (styleId) {
    try {
      const getF = async (f) => { const r = await fetchT(`styles/${encodeURIComponent(styleId)}/${f}`, {}, 60000); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.text(); };
      let exErr = null;
      const [libText, docText, exText] = await Promise.all([getF("lib.js"), getF("doc.md"), getF("example.js").catch((e) => { exErr = e; return null; })]);
      const m = libText.match(/(?:^|\n)\s*(?:const|var|let)\s+([A-Za-z_$][\w$]*)\s*=/);
      const konst = m ? m[1] : "стиля";
      const styleRules = "СТИЛЬ РОЛИКА: «" + konst + "» (обязательно, рисуй через его библиотеку " + konst + ").\n" +
        "Ты рисуешь ТОЛЬКО в стиле «" + konst + "». Всё: фон, персонажи, предметы, переходы, текст, звук, в визуальном языке стиля из правил и примера. " +
        "Не вводи элементы другого стиля (например, плоского персонажа в изометрии, фотографию, объём, если стиль плоский). " +
        "Персонажи и предметы, для которых в библиотеке " + konst + " есть функции, строй этими функциями, как в примере. " +
        "ОБЯЗАТЕЛЬНО: каждый человек, животное, предмет, здание, транспорт, растение и место, о которых говорит озвучка, должен появиться на экране как рисунок. " +
        "Библиотека и пример показывают только часть возможного. Если готовой функции нет, нарисуй это сам кодом (path, дуги, фигуры) в языке стиля: " +
        "те же цвета палитры и их оттенки, та же толщина и характер линии, та же заливка, штриховка, тени и фактура, тот же уровень детализации и пропорции, что у предметов библиотеки. " +
        "Нужный предмет можно собрать из примитивов библиотеки или написать свою небольшую функцию рядом с draw. " +
        "Не заменяй предмет словом, значком-эмодзи, пустой карточкой или абстрактной фигурой. Сцена только из текста допустима лишь как короткая перебивка до 2 с. " +
        "Прежде чем ответить, проверь себя: всё ли в стиле и нарисованы ли все предметы из озвучки.\n\nПРАВИЛА СТИЛЯ (полностью):\n";
      style = { id: styleId, lib: libText, konst, sys: DIRECTOR_PROMPT + "\n\n" + styleRules + docText, example: exText && exText.trim() ? exText : null };
      STYLE_RUN = style;
      note(`стиль: ${styleId} (библиотека ${konst})`);
      if (!style.example) note("пример не загрузился" + (exErr ? ": " + ((exErr && exErr.message) || exErr) : ""));
    } catch (e) { style = null; STYLE_RUN = null; note("стиль не загрузился: " + ((e && e.message) || e)); }
  } else note("стиль: стандартный");
  if (log.timing) note(`время фраз и слов: ${log.timing}`);
  log.style = style ? style.id : "";
  if (styleNote && styleId && !style) styleNote = LL("🎨 Стиль подобран сам, но не загрузился: сделан «Стандартный»", "🎨 The picked style didn't load, so this is Standard");
  if (check.length) note(`чек-лист озвучки: ${check.length} (${check.slice(0, 6).map((x) => x.say).join("; ")}${check.length > 6 ? "; …" : ""})`);
  // библиотека стиля в начале кода: draw и её функции в одной области видимости, до sb.load и тестов
  const extractCode = (...a) => {
    const c = _extractCode(...a);
    return style && typeof c === "string" && c ? style.lib + "\n\n" + c : c;
  };
  // уменьшенные копии фото, чтобы Claude видел, что на них
  const thumbs = [];
  for (const b of photos.slice(0, 12)) {
    try {
      const k = Math.min(1, 384 / Math.max(b.width, b.height)), c = new OffscreenCanvas(Math.round(b.width * k), Math.round(b.height * k));
      c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.7 })).arrayBuffer());
      let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      thumbs.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: btoa(s) } });
    } catch (_) {}
  }
  const FENCE = "`".repeat(3);
  const exIntro = style && style.example ? "ПРИМЕР ЭТОГО СТИЛЯ (полный ролик в этом стиле, на другой теме; изучи язык стиля и пиши так же):\n" + FENCE + "js\n" + style.example + "\n" + FENCE + "\n\nА теперь ролик на тему пользователя:\n" : "";
  const msgs = [{ role: "user", content: thumbs.length ? [...(exIntro ? [{ type: "text", text: exIntro }] : []), ...thumbs, { type: "text", text: ask }] : exIntro + ask }];
  // фото в песочницу (копии — оригиналы нужны для обычного видео, если творческое не выйдет)
  const sendPhotos = async (box) => {
    if (!photos.length) return;
    const copies = await Promise.all(photos.map((b) => createImageBitmap(b)));
    await box.call({ cmd: "photos", bitmaps: copies }, 10000, copies);
  };
  let cut = false;
  // правки пишет быстрый Sonnet: он только чинит готовый код
  const write = async (what, fast) => {
    const { text: txt, stop, err: jerr } = await call(what, msgs, fast && !me().opusOnly ? "claude-sonnet-5-5" : null, null, (n) => label(`✨ ${what} ${Math.min(99, Math.round(n / 120))}%`));
    cut = stop === "max_tokens";
    const code = extractCode(txt);
    note(`${what}: ${txt.length} симв.${cut ? ", оборвался по длине" : ""}${code ? "" : ", кода нет"}${jerr ? ", сервер: " + jerr : ""}`);
    msgs.push({ role: "assistant", content: txt });
    return code;
  };
  let sb = new Sandbox();
  try {
    await sendPhotos(sb);
    label("✨ Идея…");
    let code = await write("Код");
    // ответ без кода (переспросил, начал рассуждать, оборвался до кода) — просим ещё раз, строго кодом
    for (let a = 0; !code && a < 2 && calls < MAXC - 1; a++) {
      const last = String(msgs[msgs.length - 1].content || "");
      note(`ответ без кода: «${last.slice(0, 200).replace(/\s+/g, " ")}»`);
      if (!last.trim()) msgs.pop();
      msgs.push({ role: "user", content: "В ответе нет кода. Ничего не спрашивай и не сокращай задачу: сразу пришли полный код ролика одним блоком ```js, без пояснений до и после. Озвучка длинная, поэтому опиши сцены данными (массив сцен с временем и содержанием) и сделай общие функции рисования, чтобы код был компактным." });
      code = await write(`Код, попытка ${a + 2}`);
    }
    if (!code) throw new Error("Claude не прислал код");
    // запуск и автопроверка: до двух исправлений, запоминаем лучший вариант
    // точки проверки: каждые 0,5 с, но не больше ~120 на ролик
    const step = Math.max(0.5, v.speech / 120);
    const times = []; for (let t = 0.3; t < v.speech; t += step) times.push(+t.toFixed(2));
    const test = async (c) => {
      try {
        const r = await sb.load(c, brief, v.outro);
        if (!r.ok) return { problem: (cut ? "Код оборвался по лимиту длины — напиши короче, через данные и циклы. " : "") + `Код упал с ошибкой: ${r.error}` };
        const ch = await sb.call({ cmd: "check", times }, Math.max(30000, times.length * Math.max(400, r.ms * 3)));
        if (ch.error) return { problem: `Во время ролика ошибка: ${ch.error}` };
        const slow = r.ms > 150; // на телефоне кадр рисуется медленнее — это не провал, а повод упростить
        const issues = ch.issues.concat(slow ? [`кадр рисуется долго (${Math.round(r.ms)} мс) — упрости тяжёлые места`] : []);
        // сверка с чек-листом озвучки: числа из текста должны быть в коде ролика (сама по себе правку не вызывает)
        let miss = [];
        try { miss = vtCheckCode(check, style && c.startsWith(style.lib) ? c.slice(style.lib.length) : c); } catch (_) { miss = []; }
        const missTxt = miss.map((x) => `в коде нет числа из озвучки «${x.say}»${x.t != null ? ` (звучит на ${(+x.t).toFixed(1)} с, k.when)` : ""} — покажи его на экране в этот момент`);
        return { n: issues.length + (slow ? 4 : 0) + miss.length, miss, problem: issues.length ? "Автопроверка нашла проблемы:\n- " + issues.concat(missTxt).join("\n- ") : null };
      } catch (e) {
        if (/завис/.test(e.message)) { sb.destroy(); sb = new Sandbox(); await sendPhotos(sb); }
        return { problem: `Код ролика завис или работает слишком медленно (${e.message}) — упрости.` };
      }
    };
    let best = null;
    for (let round = 0; round < 3; round++) {
      label("✨ Проверка…");
      const r = await test(code);
      note(`проверка ${round + 1}: ${r.problem ? r.problem.slice(0, 140) : "чисто"}${r.miss && r.miss.length ? `; нет в коде: ${r.miss.map((x) => x.say).join(", ")}` : ""}`);
      if (r.n != null && (!best || r.n < best.n)) best = { code, n: r.n, miss: r.miss || [] };
      if (!r.problem || round === 2) break;
      if (best && sec() - budget0 > BUDGET) { note("время вышло — беру лучший вариант"); break; }
      if (calls >= MAXC - 1) { note("правки: последнее обращение оставлено для просмотра кадров"); break; }
      msgs.push({ role: "user", content: r.problem + "\nИсправь и пришли код целиком." });
      code = (await write("Правка", true)) || code;
    }
    if (!best) throw new Error("код ролика не заработал");
    let good = best.code;
    await sb.load(good, brief, v.outro);
    // взгляд арт-директора на кадры
    label("✨ Кадры…");
    const shotTimes = [0.8, v.speech * 0.2, v.speech * 0.4, v.speech * 0.6, v.speech * 0.8, Math.max(0, v.speech - 0.4)].map((t) => +t.toFixed(2));
    const shotT = style ? (() => {
      const end = Math.max(...shotTimes.map(Number).filter(Number.isFinite));
      if (!Number.isFinite(end) || end <= 0.8) return shotTimes;
      const ts = [0.8];
      for (let i = 1; i <= 8; i++) ts.push(+(end * i / 9).toFixed(1));
      ts.push(end);
      return [...new Set(ts)].sort((a, b) => a - b);
    })() : shotTimes;
    // кадры смотрим всегда; ожидание ответа арт-директора ограничено SHOTS_CAP секунд, потом берём проверенный вариант
    let sh = { ok: false };
    try { sh = await sb.call({ cmd: "shots", times: shotT, w: 540, q: 0.72 }, style ? 45000 : 30000); } catch (e) { note("кадры не снялись: " + ((e && e.message) || e)); }
    if (sh.ok) note(`просмотр кадров: ${sh.shots.length} шт., ожидание не дольше ${SHOTS_CAP} с`);
    if (sh.ok) {
      // в переписку идёт код без библиотеки стиля (она большая и неизменная)
      const shown = style && good.startsWith(style.lib) ? good.slice(style.lib.length).replace(/^\n+/, "") : good;
      if (msgs[msgs.length - 1].role !== "assistant") msgs.push({ role: "assistant", content: "```js\n" + shown + "\n```" });
      else if (good !== code) msgs.push({ role: "user", content: "Берём этот вариант кода:\n```js\n" + shown + "\n```" }, { role: "assistant", content: "Хорошо." });
      // что из чек-листа должно быть видно на этих кадрах, и каких чисел нет в коде
      let dueText = "";
      try {
        const due = shotT.map((t) => { const d = vtShotDue(check, brief.subs, t); return d.length ? `${t} с: ${d.map((x) => x.say).join(", ")}` : ""; }).filter(Boolean);
        const miss = best.miss || [];
        dueText = (due.length ? `В озвучке к этим кадрам названо (должно быть видно в этом цвете и количестве): ${due.join("; ")}.` : "") +
          (miss.length ? `${due.length ? " " : ""}В коде не нашлось: ${miss.map((x) => x.say).join(", ")} — покажи на экране, когда это звучит.` : "");
      } catch (_) { dueText = ""; }
      // для стилей: один круг проверки и точечные замены строк, без перезаписи всего ролика (перезапись ломала то, что было хорошо)
      const askStyle = style ? `Кадры ролика в моменты ${shotT.join(", ")} с. Проверь как арт-директор по списку:
1) всё в стиле «${style.konst}», нет элементов другого стиля;
2) люди: руки идут от плеч и касаются предмета, ничего не оторвано, человек целиком в кадре;
3) текст не обрезан, не выходит за край, не налезает на сцену и на трекер, нет одиночных слов в строке;
4) объекты и персонажи не обрезаны краем кадра (сдвигай сцену, масштаб не уменьшай), персонажи стоят на земле;
5) подписи читаются и не лежат на объектах (иначе тёмная плашка или пустое место);
6) значок-трекер стиля (hud, journey) и номер страницы на месте, маячки и выноски не закрывают людей; текст контрастен фону (не тот же цвет, что фон);
7) предметы и места, о которых говорит озвучка в этот момент, нарисованы (а не заменены словом или пустой карточкой), кадр не пустой и не только из текста; новые предметы нарисованы в цветах и линии стиля.${dueText ? "\n8) " + dueText : ""}
Если всё хорошо — ответь одним словом OK.
Если есть дефекты — НЕ переписывай код целиком. Пришли только точечные замены, не больше 6, каждая строго в таком виде:
<<<
точный фрагмент текущего кода, целые строки
===
новый фрагмент
>>>` : null;
      msgs.push({ role: "user", content: [
        ...sh.shots.map((d) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: d } })),
        { type: "text", text: askStyle || `Кадры ролика в моменты ${shotT.join(", ")} с. Посмотри как арт-директор: читаемость, налезания, обрезанный текст, пустые или скучные кадры, контраст.${dueText ? " " + dueText : ""} Если всё хорошо — ответь одним словом OK. Если есть что улучшить — пришли исправленный код целиком.` },
      ] });
      let txt = "OK";
      try { txt = (await call("Кадры", msgs, style || me().opusOnly ? "claude-opus-5-5" : "claude-sonnet-5-5", null, (n) => label(`✨ Улучшаю ${Math.min(99, Math.round(n / 120))}%`), SHOTS_CAP)).text; }
      catch (e) { txt = "OK"; note(`арт-директор не ответил (${(e && e.message) || e}; предел ${SHOTS_CAP} с) — беру проверенный вариант`); }
      note(/^\s*OK\b/i.test(txt) ? "кадры: OK" : "кадры: прислал улучшение");
      let better = null;
      if (!/^\s*OK\b/i.test(txt)) {
        if (style) {
          const p = applyPatches(good, txt);
          note(`замены: применено ${p.applied}, не найдено ${p.failed}`);
          better = p.applied ? p.code : null;
        } else better = extractCode(txt);
      }
      if (better) {
        const r = await test(better);
        if (r.n != null && r.n <= best.n) good = better;
        else await sb.load(good, brief, v.outro);
      }
    }
    note("код готов, дальше сборка видео");
    try { const c = vtCost(log.calls); note(`расход: ${log.calls.length} обращ., ${c.in} вх. / ${c.out} вых. токенов ≈ $${c.usd.toFixed(3)} (${c.rub.toFixed(1)} ₽)${c.est ? ", оценка по длине текста" : ""}`); } catch (_) {}
    // звуки, которые Claude написал под свою анимацию
    let sfx = null;
    try {
      const snd = await sb.call({ cmd: "sound", rate: VRATE, len: Math.round(v.speech * VRATE) }, 20000);
      if (snd.ok && snd.pcm) { sfx = snd.pcm; note(`звуки: ${snd.count}`); } else note(snd.ok ? "звуков в коде нет" : "звуки не получились: " + snd.error);
    } catch (e) { note("звуки не получились: " + (e.message || e)); }
    return {
      sfx,
      styleNote,
      // для правок готового ролика (v152): код без библиотеки стиля, стиль и задание
      code: style && good.startsWith(style.lib) ? good.slice(style.lib.length).replace(/^\n+/, "") : good,
      style: style ? style.id : "",
      brief,
      log: (x) => note(x),
      meta: (o) => { Object.assign(log, o || {}); saveLog(); },
      duration: v.duration,
      frame: async (t, amp) => (await sb.call({ cmd: "frame", t, amp }, 8000)).bmp,
      destroy: () => sb.destroy(),
    };
  } catch (e) { note("ошибка: " + (e.message || e)); sb.destroy(); throw e; }
}

// opt.edit: { code, style, notes } — правки готового ролика: тот же код правится точечно по замечаниям заказчика
async function makeCreativeScene(v, label, opt = {}) {
  // v156: полная версия (yuri, Аманда) создаёт ролик путём версии 149; правки готового ролика идут обычным путём ниже
  if (!opt.edit && me().fullVideo) return makeCreativeScene149(v, label);
  const ED = opt.edit || null;
  const brief = {
    title: v.title, emojiMain: v.emoji, speech: v.speech, app: appName(), o1: T("Спросите о своём"), o2: T(`в «${appName()}»`),
    subs: v.subs.map((s) => ({ t0: +s.t0.toFixed(2), t1: +s.t1.toFixed(2), text: s.text })),
    words: (v.words || []).map((w) => ({ w: w.w, t0: w.t0, t1: w.t1 })),
  };
  const photos = v.photos || [];
  // чек-лист из озвучки: числа, цены, названные цвета с предметом и когда они звучат (бесплатно, на устройстве)
  let check = [], checkLine = "";
  try {
    check = vtChecklist(brief.subs.map((s) => s.text).join(" "), brief.words, LANG === "en");
    checkLine = vtChecklistLine(check, Math.max(300, Math.round(7 * v.speech)), false);
  } catch (e) { check = []; checkLine = ""; console.warn("Чек-лист озвучки:", e); }
  const ask = [
    `Ролик 9:16 по ответу помощника. Тема: ${v.emoji} ${v.title}. Длительность речи: ${v.speech.toFixed(1)} с (k.duration).`,
    photos.length ? `Фото от пользователя: ${photos.length} шт. (k.photo(0…${photos.length - 1})) — уменьшенные копии приложены выше по порядку. Сделай ролик из этих фото.` : ``,
    `Фразы озвучки с таймингом (секунды):`,
    ...brief.subs.map((s) => `[${s.t0.toFixed(2)}–${s.t1.toFixed(2)}] ${s.text}`),
    checkLine,
    brief.subs.length > 14 ? `Фраз много — объединяй соседние в 8–14 сцен и держи код компактным.` : ``,
    // язык надписей = язык озвучки (английский, индонезийский, малайский…); правила стилей «по-русски» тогда не действуют
    !/[а-яё]/i.test(brief.subs.map((s) => s.text).join(" ")) ? `ВАЖНО: озвучка не на русском — весь текст на экране (заголовки, подписи, надписи) пиши только на том же языке, что и озвучка. Если в правилах стиля сказано «по-русски» или «в рублях», здесь это значит: на языке озвучки, валюта как в тексте.` : ``,
    // своя озвучка заказчика: одна служебная фраза (DIRECTOR_PROMPT и правила стилей не меняются)
    v.own ? `Озвучка готовая (запись заказчика) и может быть диалогом на несколько голосов: ролик делается под её тайминг, а в паузах между репликами действие на экране продолжается.` : ``,
    `Придумай идею и запрограммируй ролик.`,
  ].join("\n");
  const mode = ED ? ED.style || "" : creativeStyle();
  const log = { id: CUR_VID, at: new Date().toISOString(), model: creativeModel(), steps: [], mode: mode || "standard", style: "", sec: Math.round(v.speech), timing: (v.timing || []).join(", "), calls: [] };
  if (ED) log.edit = true;
  if (v.own) log.own = true;
  const T0 = Date.now(), sec = () => Math.round((Date.now() - T0) / 1000);
  // бюджет на работу Claude: после него правки и новые круги кадров пропускаются, берём лучшее, что есть (первый просмотр кадров идёт всегда);
  // растёт с длиной речи: 900 с до 20 с речи, 1500 с для минутного ролика
  // SHOT_ROUNDS: до 4 кругов «кадры → арт-директор → правка → проверка» (правки заказчика: до 2);
  // SHOT_N кадров на круг: 16 при речи до 20 с, дальше ~кадр на 2,6 с, потолок SHOT_MAX (минутный ролик ≈ 31)
  const SP = v.speech;
  const BUDGET = Math.round(900 + 600 * Math.min(1, Math.max(0, (SP - 20) / 40))), SHOTS_CAP = 300, SHOT_ROUNDS = ED ? 2 : 4, SHOT_MAX = 32;
  const SHOT_N = SP <= 20 ? 16 : Math.min(SHOT_MAX, 16 + Math.round((SP - 20) / 2.6));
  // журнал ролика: последний — в creativeLog, последние 30 — в creativeLogs (на этом устройстве)
  const saveLog = () => {
    try { log.cost = vtCost(log.calls); } catch (_) {}
    try {
      store.set("creativeLog:" + SESSION.user, log);
      const all = (store.get("creativeLogs:" + SESSION.user) || []).filter((x) => x && x.id);
      const i = all.findIndex((x) => x.id === log.id);
      if (i >= 0) all[i] = log; else all.push(log);
      store.set("creativeLogs:" + SESSION.user, all.slice(-30));
    } catch (_) {}
  };
  const note = (x) => { log.steps.push(`[${sec()} с] ${x}`); saveLog(); };
  // все платные обращения идут через call: считаем их (прослойка разрешает не больше 12 на ролик и 8 на правку) и токены
  let calls = 0;
  const MAXC = ED ? 8 : 12;
  const call = async (what, m, model, system, onChars, capSec) => {
    calls++;
    const ctl = { cancel: false }, timer = capSec ? setTimeout(() => (ctl.cancel = true), capSec * 1000) : null;
    try {
      const r = await directorCall(m, onChars, model, system, ctl);
      if (r.via === "xpiki") note(`${what}: прямой канал отказал, ответ через xpiki`);
      try {
        const u = r.usage, sysText = system || (STYLE_RUN && STYLE_RUN.sys) || DIRECTOR_PROMPT;
        log.calls.push({ what, model: servedModel(model || creativeModel()), in: u ? u.in : vtTok(sysText) + vtTok(m), out: u ? u.out : vtTok(r.text), est: !u });
        saveLog();
      } catch (_) {}
      return r;
    } finally { if (timer) clearTimeout(timer); }
  };
  // режим «Авто»: стиль подбирается под тему одним дешёвым вызовом, иначе по ключевым словам, иначе «Стандартный»
  let styleId = mode, styleNote = "";
  if (mode === "auto") {
    styleId = "";
    let list = [];
    try {
      list = (await loadStyleList()).filter((s) => s.desc);
      const ids = list.map((s) => String(s.id));
      const theme = `${v.emoji} ${v.title}\n` + brief.subs.map((s) => s.text).join(" ").slice(0, 1500);
      let pick = null, how = "";
      if (list.length) {
        try {
          const sys = "Ты подбираешь визуальный стиль для короткого ролика по тексту его озвучки. Ответь только id одного стиля из списка, без пояснений. Если ни один стиль явно не подходит теме, ответь standard.";
          const m = [{ role: "user", content: "Стили (id — как выглядит и для каких тем):\n" + list.map((s) => `${s.id} — ${s.desc}`).join("\n") + "\n\nТекст ролика:\n" + theme + "\n\nid стиля:" }];
          label("✨ Подбираю стиль…");
          const r = await call("Подбор стиля", m, me().opusOnly ? "claude-opus-5-5" : "claude-haiku-5-5", sys, null, 60);
          pick = vtParseStylePick(r.text, ids);
          how = pick == null ? "" : "модель";
          if (pick == null) note(`подбор стиля: ответ не понят «${String(r.text || "").slice(0, 60)}»`);
        } catch (e) { note("подбор стиля моделью не удался: " + ((e && e.message) || e)); if (/аккаунт|account|закончил|лимит|limit/i.test((e && e.message) || "")) throw e; }
        if (pick == null) { const r = vtPickStyleLocal(theme, list); pick = r.id; how = r.sure ? "по ключевым словам" : "нет уверенности"; }
      } else how = "список стилей не загрузился";
      styleId = pick || "";
      note(`стиль «Авто»: ${styleId || "стандартный"} (${how})`);
    } catch (e) {
      if (/аккаунт|account|закончил|лимит|limit/i.test((e && e.message) || "")) throw e;
      styleId = ""; note("подбор стиля не удался: " + ((e && e.message) || e));
    }
    const s0 = list.find((s) => String(s.id) === styleId);
    const nm = s0 ? T(String(s0.name || styleId)) : T("Стандартный");
    styleNote = LL(`🎨 Стиль подобран сам: «${nm}»`, `🎨 Style picked automatically: ${nm}`);
  }
  // бюджет правок считается после подбора стиля, чтобы подбор не отнимал время у режиссёра
  const budget0 = sec();
  // стиль ролика: грузим один раз на ролик, system уходит во все запросы directorCall (и в правки)
  let style = null;
  STYLE_RUN = null;
  if (styleId) {
    try {
      const getF = async (f) => { const r = await fetchT(`styles/${encodeURIComponent(styleId)}/${f}`, {}, 60000); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.text(); };
      let exErr = null;
      const [libText, docText, exText] = await Promise.all([getF("lib.js"), getF("doc.md"), getF("example.js").catch((e) => { exErr = e; return null; })]);
      const m = libText.match(/(?:^|\n)\s*(?:const|var|let)\s+([A-Za-z_$][\w$]*)\s*=/);
      const konst = m ? m[1] : "стиля";
      const styleRules = "СТИЛЬ РОЛИКА: «" + konst + "» (обязательно, рисуй через его библиотеку " + konst + ").\n" +
        "Ты рисуешь ТОЛЬКО в стиле «" + konst + "». Всё: фон, персонажи, предметы, переходы, текст, звук, в визуальном языке стиля из правил и примера. " +
        "Не вводи элементы другого стиля (например, плоского персонажа в изометрии, фотографию, объём, если стиль плоский). " +
        "Персонажи и предметы, для которых в библиотеке " + konst + " есть функции, строй этими функциями, как в примере. " +
        "ОБЯЗАТЕЛЬНО: каждый человек, животное, предмет, здание, транспорт, растение и место, о которых говорит озвучка, должен появиться на экране как рисунок. " +
        "Библиотека и пример показывают только часть возможного. Если готовой функции нет, нарисуй это сам кодом (path, дуги, фигуры) в языке стиля: " +
        "те же цвета палитры и их оттенки, та же толщина и характер линии, та же заливка, штриховка, тени и фактура, тот же уровень детализации и пропорции, что у предметов библиотеки. " +
        "Нужный предмет можно собрать из примитивов библиотеки или написать свою небольшую функцию рядом с draw. " +
        "Не заменяй предмет словом, значком-эмодзи, пустой карточкой или абстрактной фигурой. Сцена только из текста допустима лишь как короткая перебивка до 2 с. " +
        "Прежде чем ответить, проверь себя: всё ли в стиле и нарисованы ли все предметы из озвучки.\n\nПРАВИЛА СТИЛЯ (полностью):\n";
      style = { id: styleId, lib: libText, konst, sys: DIRECTOR_PROMPT + "\n\n" + styleRules + docText, example: exText && exText.trim() ? exText : null };
      STYLE_RUN = style;
      note(`стиль: ${styleId} (библиотека ${konst})`);
      if (!style.example) note("пример не загрузился" + (exErr ? ": " + ((exErr && exErr.message) || exErr) : ""));
    } catch (e) { style = null; STYLE_RUN = null; note("стиль не загрузился: " + ((e && e.message) || e)); }
  } else note("стиль: стандартный");
  if (log.timing) note(`время фраз и слов: ${log.timing}`);
  log.style = style ? style.id : "";
  if (styleNote && styleId && !style) styleNote = LL("🎨 Стиль подобран сам, но не загрузился: сделан «Стандартный»", "🎨 The picked style didn't load, so this is Standard");
  if (check.length) note(`чек-лист озвучки: ${check.length} (${check.slice(0, 6).map((x) => x.say).join("; ")}${check.length > 6 ? "; …" : ""})`);
  // библиотека стиля в начале кода: draw и её функции в одной области видимости, до sb.load и тестов
  const extractCode = (...a) => {
    const c = _extractCode(...a);
    return style && typeof c === "string" && c ? style.lib + "\n\n" + c : c;
  };
  // уменьшенные копии фото, чтобы Claude видел, что на них
  const thumbs = [];
  for (const b of photos.slice(0, 12)) {
    try {
      const k = Math.min(1, 384 / Math.max(b.width, b.height)), c = new OffscreenCanvas(Math.round(b.width * k), Math.round(b.height * k));
      c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.7 })).arrayBuffer());
      let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      thumbs.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: btoa(s) } });
    } catch (_) {}
  }
  const FENCE = "`".repeat(3);
  const exIntro = style && style.example ? "ПРИМЕР ЭТОГО СТИЛЯ (полный ролик в этом стиле, на другой теме; изучи язык стиля и пиши так же):\n" + FENCE + "js\n" + style.example + "\n" + FENCE + "\n\nА теперь ролик на тему пользователя:\n" : "";
  const msgs = [{ role: "user", content: thumbs.length ? [...(exIntro ? [{ type: "text", text: exIntro }] : []), ...thumbs, { type: "text", text: ask }] : exIntro + ask }];
  // фото в песочницу (копии — оригиналы нужны для обычного видео, если творческое не выйдет)
  const sendPhotos = async (box) => {
    if (!photos.length) return;
    const copies = await Promise.all(photos.map((b) => createImageBitmap(b)));
    await box.call({ cmd: "photos", bitmaps: copies }, 10000, copies);
  };
  let cut = false;
  // правки пишет быстрый Sonnet: он только чинит готовый код
  const write = async (what, fast) => {
    const { text: txt, stop, err: jerr } = await call(what, msgs, fast && !me().opusOnly ? "claude-sonnet-5-5" : null, null, (n) => label(`✨ ${what} ${Math.min(99, Math.round(n / 120))}%`));
    cut = stop === "max_tokens";
    const code = extractCode(txt);
    note(`${what}: ${txt.length} симв.${cut ? ", оборвался по длине" : ""}${code ? "" : ", кода нет"}${jerr ? ", сервер: " + jerr : ""}`);
    msgs.push({ role: "assistant", content: txt });
    return code;
  };
  let sb = new Sandbox();
  // в переписку идёт код без библиотеки стиля (она большая и неизменная)
  const shownOf = (c) => style && c.startsWith(style.lib) ? c.slice(style.lib.length).replace(/^\n+/, "") : c;
  const PATCH_FMT = `<<<
точный фрагмент текущего кода, целые строки
===
новый фрагмент
>>>`;
  // точечные замены от модели (правки заказчика и исправления после них): ответ в переписку, замены — к текущему коду
  const patchWrite = async (what, cur, fast) => {
    const { text: txt, stop, err: jerr } = await call(what, msgs, fast && !me().opusOnly ? "claude-sonnet-5-5" : "claude-opus-5-5", null, (n) => label(`✨ ${what} ${Math.min(99, Math.round(n / 120))}%`));
    cut = stop === "max_tokens";
    msgs.push({ role: "assistant", content: txt });
    const p = applyPatches(cur, txt);
    note(`${what}: ${txt.length} симв., замены: применено ${p.applied}, не найдено ${p.failed}${cut ? ", оборвался по длине" : ""}${jerr ? ", сервер: " + jerr : ""}`);
    return p;
  };
  try {
    await sendPhotos(sb);
    let code;
    if (ED) {
      // правки заказчика: тот же код, точечные замены по его замечаниям; голос, музыка и тайминг прежние
      if (ED.style && !style) throw new Error("стиль ролика не загрузился");
      const cur = style ? style.lib + "\n\n" + ED.code : ED.code;
      msgs.length = 0;
      msgs.push({ role: "user", content: [
        `Готовый ролик 9:16 заказчик посмотрел и прислал правки. Тема: ${v.emoji} ${v.title}. Длительность речи: ${v.speech.toFixed(1)} с (k.duration).`,
        `Фразы озвучки с таймингом (секунды):`,
        ...brief.subs.map((s) => `[${s.t0.toFixed(2)}–${s.t1.toFixed(2)}] ${s.text}`),
        `Текущий код ролика:`, FENCE + "js\n" + ED.code + "\n" + FENCE,
        `Замечания заказчика (дословно):`, String(ED.notes || "").trim(),
        `Внеси именно эти замечания, каждое, точечными заменами в коде и ничего другого не меняй: голос, музыка и тайминг остаются прежними, код не пишется заново. Пришли только замены, каждую строго в таком виде:`,
        PATCH_FMT,
      ].join("\n") });
      label("✏️ Правки…");
      let p = await patchWrite("Правки заказчика", cur);
      // часть замен не нашлась: один раз просим прислать их заново к текущему коду
      if (p.failed && calls < MAXC - SHOT_ROUNDS) {
        msgs.push({ role: "user", content: `${p.applied ? `Применено замен: ${p.applied}. ` : ""}Не нашлось в коде замен: ${p.failed}. Фрагмент между <<< и === должен дословно совпадать с целыми строками текущего кода и встречаться в нём один раз. Пришли заново только ненайденные замены в том же виде. Текущий код:\n${FENCE}js\n${shownOf(p.code)}\n${FENCE}` });
        const p2 = await patchWrite("Правки заказчика, повтор", p.code);
        p = { code: p2.code, applied: p.applied + p2.applied, failed: p2.failed };
      }
      if (!p.applied) throw new Error("правки не удалось внести в код");
      code = p.code;
    } else {
    label("✨ Идея…");
    code = await write("Код");
    // ответ без кода (переспросил, начал рассуждать, оборвался до кода) — просим ещё раз, строго кодом
    for (let a = 0; !code && a < 2 && calls < MAXC - SHOT_ROUNDS; a++) {
      const last = String(msgs[msgs.length - 1].content || "");
      note(`ответ без кода: «${last.slice(0, 200).replace(/\s+/g, " ")}»`);
      if (!last.trim()) msgs.pop();
      msgs.push({ role: "user", content: "В ответе нет кода. Ничего не спрашивай и не сокращай задачу: сразу пришли полный код ролика одним блоком ```js, без пояснений до и после. Озвучка длинная, поэтому опиши сцены данными (массив сцен с временем и содержанием) и сделай общие функции рисования, чтобы код был компактным." });
      code = await write(`Код, попытка ${a + 2}`);
    }
    if (!code) throw new Error("Claude не прислал код");
    }
    // запуск и автопроверка: до двух исправлений, запоминаем лучший вариант
    // точки проверки: каждые 0,5 с, но не больше ~120 на ролик
    const step = Math.max(0.5, v.speech / 120);
    const times = []; for (let t = 0.3; t < v.speech; t += step) times.push(+t.toFixed(2));
    const test = async (c) => {
      try {
        const r = await sb.load(c, brief, v.outro);
        if (!r.ok) return { problem: (cut ? "Код оборвался по лимиту длины — напиши короче, через данные и циклы. " : "") + `Код упал с ошибкой: ${r.error}` };
        const ch = await sb.call({ cmd: "check", times }, Math.max(30000, times.length * Math.max(400, r.ms * 3)));
        if (ch.error) return { problem: `Во время ролика ошибка: ${ch.error}` };
        const slow = r.ms > 150; // на телефоне кадр рисуется медленнее — это не провал, а повод упростить
        const issues = ch.issues.concat(slow ? [`кадр рисуется долго (${Math.round(r.ms)} мс) — упрости тяжёлые места`] : []);
        // сверка с чек-листом озвучки: числа из текста должны быть в коде ролика (сама по себе правку не вызывает)
        let miss = [];
        try { miss = vtCheckCode(check, style && c.startsWith(style.lib) ? c.slice(style.lib.length) : c); } catch (_) { miss = []; }
        const missTxt = miss.map((x) => `в коде нет числа из озвучки «${x.say}»${x.t != null ? ` (звучит на ${(+x.t).toFixed(1)} с, k.when)` : ""} — покажи его на экране в этот момент`);
        return { n: issues.length + (slow ? 4 : 0) + miss.length, miss, problem: issues.length ? "Автопроверка нашла проблемы:\n- " + issues.concat(missTxt).join("\n- ") : null };
      } catch (e) {
        if (/завис/.test(e.message)) { sb.destroy(); sb = new Sandbox(); await sendPhotos(sb); }
        return { problem: `Код ролика завис или работает слишком медленно (${e.message}) — упрости.` };
      }
    };
    let best = null;
    for (let round = 0; round < 3; round++) {
      label("✨ Проверка…");
      const r = await test(code);
      note(`проверка ${round + 1}: ${r.problem ? r.problem.slice(0, 140) : "чисто"}${r.miss && r.miss.length ? `; нет в коде: ${r.miss.map((x) => x.say).join(", ")}` : ""}`);
      if (r.n != null && (!best || r.n < best.n)) best = { code, n: r.n, miss: r.miss || [] };
      if (!r.problem || round === 2) break;
      if (best && sec() - budget0 > BUDGET) { note("время вышло — беру лучший вариант"); break; }
      if (calls >= MAXC - SHOT_ROUNDS) { note("правки: последние обращения оставлены для кругов просмотра кадров"); break; }
      if (ED) {
        // после правок заказчика код чиним тоже точечно, не переписывая ролик
        msgs.push({ role: "user", content: r.problem + `\nИсправь точечными заменами в том же виде, код целиком не присылай. Текущий код:\n${FENCE}js\n${shownOf(code)}\n${FENCE}` });
        const p = await patchWrite("Правка", code, true);
        if (p.applied) code = p.code;
      } else {
        msgs.push({ role: "user", content: r.problem + "\nИсправь и пришли код целиком." });
        code = (await write("Правка", true)) || code;
      }
    }
    if (!best) throw new Error(ED ? "правка сломала ролик" : "код ролика не заработал");
    // круги арт-директора: кадры → OK или правка → проверка → кадры исправленного кода
    // моменты кадров: начало и конец, когда звучат названные предметы (+0,7 с), моменты, которые арт-директор попросил пересмотреть
    // или назвал дефектными, середины фраз, через 0,2 с после начала каждой фразы (после склейки), середины пауз длиннее 1,5 с,
    // остальное равномерно; без дублей, по времени
    const end = Math.max(0.8, +(v.speech - 0.4).toFixed(2)), GAP = 0.25;
    const shotTimes = (extra) => {
      const N = Math.min(SHOT_MAX, SHOT_N + extra.length);
      const pts = [{ t: 0.8, p: 4 }, { t: end, p: 4 }];
      for (const t of extra) pts.push({ t: +(+t).toFixed(2), p: 3 });
      for (const x of check) if (x.t != null) pts.push({ t: Math.min(end, +(x.t + 0.7).toFixed(2)), p: 2 });
      brief.subs.forEach((s, i) => {
        pts.push({ t: +((s.t0 + s.t1) / 2).toFixed(2), p: 1 });
        if (i) pts.push({ t: +(s.t0 + 0.2).toFixed(2), p: 1 });
        const nx = brief.subs[i + 1];
        if (nx && nx.t0 - s.t1 > 1.5) pts.push({ t: +((s.t1 + nx.t0) / 2).toFixed(2), p: 1 });
      });
      const list = [];
      pts.filter((x) => Number.isFinite(x.t) && x.t >= 0.8 && x.t <= end).sort((a, b) => b.p - a.p || a.t - b.t)
        .forEach((x) => { if (!list.some((y) => Math.abs(y.t - x.t) < GAP)) list.push(x); });
      list.sort((a, b) => a.t - b.t);
      // лишние: убираем менее важные, начиная с тех, что ближе всего к соседям
      while (list.length > N) {
        const pmin = Math.min(...list.map((x) => x.p));
        let k = -1, dk = Infinity;
        list.forEach((x, i) => { if (x.p !== pmin) return; const d = Math.min(i ? x.t - list[i - 1].t : Infinity, i < list.length - 1 ? list[i + 1].t - x.t : Infinity); if (d < dk) { dk = d; k = i; } });
        list.splice(k, 1);
      }
      // недостающие: равномерно, в середину самого большого промежутка
      while (list.length < N) {
        let k = -1, gk = 0;
        for (let i = 1; i < list.length; i++) if (list[i].t - list[i - 1].t > gk) { gk = list[i].t - list[i - 1].t; k = i; }
        if (k < 0 || gk < 2 * GAP) break;
        list.splice(k, 0, { t: +((list[k - 1].t + list[k].t) / 2).toFixed(2), p: 0 });
      }
      return list.map((x) => x.t);
    };
    let extra = [];
    let good = best.code, goodN = best.n, goodMiss = best.miss || [];
    await sb.load(good, brief, v.outro);
    const shotMsgs = [];
    const isOK = (t) => /^\s*OK\b/i.test(t);
    const LOOK = `Если хочешь пересмотреть другие моменты, добавь к правкам строку «СМОТРЕТЬ: 12.4, 13.0» (до 12 моментов в секундах): в следующем круге я покажу кадры этих моментов и моментов, которые ты назвал дефектными.`;
    const notesLine = ED ? ` Это ролик после правок заказчика. Проверь по кадрам, что выполнено каждое его замечание («${String(ED.notes || "").trim().replace(/\s+/g, " ")}») и что ничего другого не сломано.` : "";
    for (let rnd = 1; rnd <= SHOT_ROUNDS; rnd++) {
      if (calls >= MAXC) { note(`круг ${rnd}: обращения к модели кончились (${MAXC})`); break; }
      if (rnd > 1 && sec() - budget0 > BUDGET) { note(`круг ${rnd}: время вышло — беру проверенный вариант`); break; }
      label(`✨ Кадры, круг ${rnd}…`);
      const shotT = shotTimes(extra);
      let sh = { ok: false };
      try { sh = await sb.call({ cmd: "shots", times: shotT }, Math.max(60000, shotT.length * 4000)); } catch (e) { note(`круг ${rnd}: кадры не снялись: ` + ((e && e.message) || e)); }
      if (!sh.ok) { if (sh.error) note(`круг ${rnd}: кадры не снялись: ${sh.error}`); break; }
      // картинки прошлых кругов из переписки убираем (текст оставляем), иначе запрос раздувается
      for (const m of shotMsgs) if (Array.isArray(m.content)) m.content = m.content.filter((b) => b.type !== "image");
      if (rnd === 1) {
        const shown = shownOf(good);
        if (msgs[msgs.length - 1].role !== "assistant") msgs.push({ role: "assistant", content: "```js\n" + shown + "\n```" });
        else if (good !== code || ED) msgs.push({ role: "user", content: "Берём этот вариант кода:\n```js\n" + shown + "\n```" }, { role: "assistant", content: "Хорошо." });
      }
      // что из чек-листа должно быть видно на этих кадрах, и каких чисел нет в коде
      let dueText = "";
      try {
        const due = shotT.map((t) => { const d = vtShotDue(check, brief.subs, t); return d.length ? `${t} с: ${d.map((x) => x.say).join(", ")}` : ""; }).filter(Boolean);
        const miss = goodMiss;
        dueText = (due.length ? `В озвучке к этим кадрам названо (должно быть видно в этом цвете и количестве): ${due.join("; ")}.` : "") +
          (miss.length ? `${due.length ? " " : ""}В коде не нашлось: ${miss.map((x) => x.say).join(", ")} — покажи на экране, когда это звучит.` : "");
      } catch (_) { dueText = ""; }
      const after = (rnd > 1 ? " Это кадры после твоих правок: проверь, что дефекты исправлены и новых не появилось." : "") + notesLine;
      // для стилей: точечные замены строк, без перезаписи всего ролика (перезапись ломала то, что было хорошо)
      const askStyle = style ? `Кадры ролика в моменты ${shotT.join(", ")} с.${after} Проверь как арт-директор по списку:
1) всё в стиле «${style.konst}», нет элементов другого стиля;
2) люди: руки идут от плеч и касаются предмета, ничего не оторвано, человек целиком в кадре;
3) текст не обрезан, не выходит за край, не налезает на сцену и на трекер, нет одиночных слов в строке;
4) объекты и персонажи не обрезаны краем кадра (сдвигай сцену, масштаб не уменьшай), персонажи стоят на земле;
5) подписи читаются и не лежат на объектах (иначе тёмная плашка или пустое место);
6) значок-трекер стиля (hud, journey) и номер страницы на месте, маячки и выноски не закрывают людей; текст контрастен фону (не тот же цвет, что фон);
7) предметы и места, о которых говорит озвучка в этот момент, нарисованы (а не заменены словом или пустой карточкой), кадр не пустой и не только из текста; новые предметы нарисованы в цветах и линии стиля.${dueText ? "\n8) " + dueText : ""}
Если всё хорошо — ответь одним словом OK.
Если есть дефекты — НЕ переписывай код целиком. Пришли только точечные замены, не больше 12, каждая строго в таком виде:
${PATCH_FMT}
${LOOK}` : null;
      const shotMsg = { role: "user", content: [
        ...sh.shots.map((d) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: d } })),
        { type: "text", text: askStyle || `Кадры ролика в моменты ${shotT.join(", ")} с.${after} Посмотри как арт-директор: читаемость, налезания, обрезанный текст, пустые или скучные кадры, контраст.${dueText ? " " + dueText : ""} Если всё хорошо — ответь одним словом OK. Если есть что улучшить — пришли исправленный код целиком.\n${LOOK}` },
      ] };
      msgs.push(shotMsg); shotMsgs.push(shotMsg);
      let txt;
      try { txt = (await call(`Кадры, круг ${rnd}`, msgs, style || me().opusOnly ? "claude-opus-5-5" : "claude-sonnet-5-5", null, (n) => label(`✨ Улучшаю ${Math.min(99, Math.round(n / 120))}%`), SHOTS_CAP)).text; }
      catch (e) { note(`круг ${rnd}: ${sh.shots.length} кадров; арт-директор не ответил (${(e && e.message) || e}; предел ${SHOTS_CAP} с) — беру проверенный вариант`); break; }
      if (isOK(txt)) { note(`круг ${rnd}: ${sh.shots.length} кадров, OK`); break; }
      let better = null, what = "";
      if (style) {
        const p = applyPatches(good, txt, 12);
        what = `замены: применено ${p.applied}, не найдено ${p.failed}${p.skipped ? `, сверх 12 пропущено ${p.skipped}` : ""}`;
        better = p.applied ? p.code : null;
      } else { better = extractCode(txt); what = better ? "прислал код целиком" : "кода в ответе нет"; }
      if (!better) { note(`круг ${rnd}: ${sh.shots.length} кадров, ${what} — правки нет, останавливаюсь`); break; }
      // какие моменты пересмотреть в следующем круге: строка «СМОТРЕТЬ:» и моменты, названные дефектными
      extra = vtLookTimes(txt, v.speech);
      label(`✨ Кадры, круг ${rnd}: проверка…`);
      const r = await test(better);
      if (!(r.n != null && r.n <= goodN)) {
        note(`круг ${rnd}: ${sh.shots.length} кадров, ${what}; проверка ${r.problem ? r.problem.slice(0, 140) : "хуже прежнего"} — откат`);
        await sb.load(good, brief, v.outro);
        break;
      }
      note(`круг ${rnd}: ${sh.shots.length} кадров, ${what}; принято${extra.length ? `; пересмотреть: ${extra.join(", ")}` : ""}`);
      good = better; goodN = r.n; goodMiss = r.miss || [];
      // ответ арт-директора в переписку; для замен — ещё и текущий код целиком, чтобы следующие замены находились
      msgs.push({ role: "assistant", content: txt });
      if (style && rnd < SHOT_ROUNDS) msgs.push({ role: "user", content: "Берём этот вариант кода:\n```js\n" + shownOf(good) + "\n```" }, { role: "assistant", content: "Хорошо." });
    }
    note("код готов, дальше сборка видео");
    try { const c = vtCost(log.calls); note(`расход: ${log.calls.length} обращ., ${c.in} вх. / ${c.out} вых. токенов ≈ $${c.usd.toFixed(3)} (${c.rub.toFixed(1)} ₽)${c.est ? ", оценка по длине текста" : ""}`); } catch (_) {}
    // звуки, которые Claude написал под свою анимацию
    let sfx = null;
    try {
      const snd = await sb.call({ cmd: "sound", rate: VRATE, len: Math.round(v.speech * VRATE) }, 20000);
      if (snd.ok && snd.pcm) { sfx = snd.pcm; note(`звуки: ${snd.count}`); } else note(snd.ok ? "звуков в коде нет" : "звуки не получились: " + snd.error);
    } catch (e) { note("звуки не получились: " + (e.message || e)); }
    return {
      sfx,
      styleNote,
      // для правок готового ролика: код без библиотеки стиля, стиль и задание
      code: shownOf(good),
      style: style ? style.id : "",
      brief,
      log: (x) => note(x),
      meta: (o) => { Object.assign(log, o || {}); saveLog(); },
      duration: v.duration,
      frame: async (t, amp) => (await sb.call({ cmd: "frame", t, amp }, 8000)).bmp,
      destroy: () => sb.destroy(),
    };
  } catch (e) { note("ошибка: " + (e.message || e)); sb.destroy(); throw e; }
}
