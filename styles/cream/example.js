// Пример «Субботний рынок фермеров»: только CREAM и обычный canvas. 12 сцен за 34 с.
// Композиция каждой сцены: подпись y 320, крупное слово y 520 (вторая строка ≈ y 730), земля GY = 1600, картинка от y 780–900 до земли.
// Порядок в сцене: фон → C.stage (картинка, обрезана выше зоны текста) → текст последним → C.cut (переход 0,35 с в конце сцены).
// Сквозные герои из темы: фермер в оранжевой куртке и его зелёный фургон; часы сверху идут с 06:58 до 12:00 (время есть в теме).
const C = CREAM, P = C.P, GY = 1600;
const CUTS = [0, 2.8, 5.6, 8.4, 11.0, 13.6, 16.2, 18.8, 21.6, 24.4, 27.2, 30.2]; // начала фраз и ключевые слова
const FARMER = { top: P.orange, hat: 'cap', hatCol: P.ink, legs: P.mid };

// ---------- помощники ----------
const sp = (t, t0, k = C.SP.ui) => C.spring(t - t0, ...k);
function pop(g, x, y, s, fn) { if (s <= .002) return; g.save(); g.translate(x, y); g.scale(s, s); g.translate(-x, -y); fn(g); g.restore(); }
function head(g, t, lab, spec, o = {}) { // подпись серым + крупное слово; o.dark (на чёрном), o.org (на оранжевом), o.out (уход)
  const col = o.org ? P.ink : undefined, lc = o.org ? P.ink : o.dark ? P.greyD : P.grey;
  if (lab) C.words(g, t, lab, 64, 320, { size: 62, w: 600, fam: 'text', col: lc, out: o.out });
  return C.words(g, t, spec, 60, 520, Object.assign({ size: o.size || 210, dark: o.dark, col, out: o.out, dot: o.dot }, o.org ? { hl: P.orange, hlBox: P.ink } : {}));
}
function scales(g, x, y, w, p) { // рыночные весы на столе (y = столешница): чаша, корпус, циферблат; p 0…1 стрелка
  const bh = w * .42, r = w * .3, cy = y - bh * .55;
  g.fillStyle = P.ink; C.rr(g, x - w / 2, y - bh, w, bh, w * .06); g.fill();
  C.circle(g, x, cy, r, P.paper);
  g.strokeStyle = P.mid; g.lineWidth = 5; g.beginPath();
  for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.15 + i * .07), r1 = r * .78, r2 = r * (i % 5 ? .88 : .94); g.moveTo(x + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(x + Math.cos(a) * r2, cy + Math.sin(a) * r2); }
  g.stroke();
  const a = Math.PI * (1.15 + .7 * C.cl(p)); C.seg(g, x, cy, x + Math.cos(a) * r * .8, cy + Math.sin(a) * r * .8, 9, P.orange); C.circle(g, x, cy, 16, P.ink);
  C.seg(g, x, y - bh, x, y - bh - 40, 22, P.mid);
  g.fillStyle = P.mute; g.beginPath(); g.moveTo(x - w * .5, y - bh - 40); g.lineTo(x + w * .5, y - bh - 40); g.lineTo(x + w * .38, y - bh - 4 - 40 + 60); g.lineTo(x - w * .38, y - bh - 4 - 40 + 60); g.closePath(); g.fill();
  return y - bh - 40; // уровень чаши
}
function bee(g, x, y, s) { // пчела: тельце в полоску и крылья
  g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(x - s * .2, y - s * .55, s * .32, s * .2, -.5, 0, C.TAU); g.ellipse(x + s * .2, y - s * .55, s * .32, s * .2, .5, 0, C.TAU); g.fill();
  g.fillStyle = P.yellow; g.beginPath(); g.ellipse(x, y, s * .5, s * .34, 0, 0, C.TAU); g.fill();
  C.seg(g, x - s * .12, y - s * .3, x - s * .12, y + s * .3, s * .12, P.ink); C.seg(g, x + s * .16, y - s * .28, x + s * .16, y + s * .28, s * .12, P.ink);
}
function steam(g, x, y, t, a) { // запах: три волнистые струйки поднимаются
  g.save(); g.globalAlpha *= a; g.strokeStyle = P.mute; g.lineWidth = 9; g.lineCap = 'round';
  for (let i = -1; i <= 1; i++) { g.beginPath(); for (let k = 0; k <= 12; k++) { const u = k / 12, yy = y - u * 180 - ((t * 60) % 30); g[k ? 'lineTo' : 'moveTo'](x + i * 46 + Math.sin(u * 7 - t * 4 + i) * 14, yy); } g.stroke(); }
  g.restore();
}
function awning(g, y, col) { // край тента через весь кадр: «мы под навесом»
  const n = 8, sw = 1200 / n; g.fillStyle = P.ink; g.fillRect(-60, y - 60, 1200, 60);
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? P.white : col; const ax = -60 + i * sw; g.beginPath(); g.moveTo(ax, y); g.lineTo(ax + sw, y); g.lineTo(ax + sw, y + 50); g.arc(ax + sw / 2, y + 50, sw / 2, 0, Math.PI); g.closePath(); g.fill(); }
}
const smearIn = (t, a, b, dist) => { const q = C.pr(t, a, b); return { d: (1 - C.eo5(q)) * dist, v: dist * 5 * Math.pow(1 - q, 4) / (b - a) / 30 }; };

// ---------- сцены ----------
// 1. Хук: крупный прилавок с оранжевым тентом, товар выкладывается по одному, продавец машет
function s0(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    C.tree(g, 110, GY, 640, { kind: 'round', col: P.green });
    const n = i => Math.round(C.lerp(0, 7, C.pr(t, .15 + i * .25, .9 + i * .25)));
    const goods = [{ kind: 'tomato', n: n(0) }, { kind: 'apple', n: n(1) }, { kind: 'pear', n: n(2) }].filter(q => q.n > 0);
    C.stall(g, 540, GY, 760, { h: 800, sign: 'фермерский рынок', goods, seller: Object.assign({ h: 420, pose: t > 1.4 ? 'wave' : 'stand' }, FARMER) });
    pop(g, 190, GY, sp(t, .55), g => C.crate(g, 190, GY, 280, { kind: 'pumpkin' }));
    pop(g, 900, GY, sp(t, .75), g => C.crate(g, 900, GY, 280, { kind: 'cabbage' }));
  }, { lines: 1, size: 230, amp: .06, drift: sc.p });
  head(g, t, 'суббота@.1', '*рынок@.35', { size: 230 });
}

// 2. Фермер приезжает в семь: фургон въезжает с размытием, фермер выходит и идёт к рынку
function s1(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  const V = smearIn(t, 2.8, 3.7, 1100), vx = 430 - V.d;
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    C.lamp(g, 130, GY, 720, { on: 0 });
    C.tree(g, 900, GY, 720, { kind: 'oak', col: P.green });
    const bq = C.pr(t, 2.8, 4.6); if (bq < 1) C.person(g, C.lerp(760, 1180, bq), GY, 370, { pose: 'walk', dir: 1, item: 'basket', top: P.blue, skirt: P.mid, hairStyle: 'long', edge: P.cream });
    C.smear(g, V.v * 1.4, 0, V.v > 3 ? 4 : 0, g => C.van(g, vx, GY, 780, { sign: 'ферма', driver: t < 4.05 ? P.orange : null, roll: vx }));
    if (t > 4.05) { const q = C.pr(t, 4.05, 4.95), x = C.lerp(640, 850, C.eo(q));
      C.person(g, x, GY, 400, Object.assign({ pose: q < 1 ? 'walk' : t > 5.0 ? 'wave' : 'stand', dir: 1 }, FARMER)); }
  }, { lines: 1, size: 210, amp: .04, drift: sc.p });
  head(g, t, 'в@2.95 семь@3.05 утра@3.15', '*фермер@3.2');
  C.cut(g, t, 5.6, { kind: 'halftone', cx: 300, cy: 1350, col: P.night }); // переход 0,35 с, новая сцена сразу с картинкой
}

// 3. Крупно на чёрном: фермер держит ящик, рядом пирамида ящиков с яблоками
function s2(g, t, sc) {
  C.bg(g, P.night); C.field(g, t, { dark: true });
  C.stage(g, sc.lt, g => {
    C.ground(g, GY, { col: P.pillD, line: null });
    C.person(g, 760, GY, 840, Object.assign({ pose: 'hold', edge: P.night }, FARMER));
    pop(g, 760, 1150, sp(t, 5.75), g => C.crate(g, 760, 1175, 330, { kind: 'apple', n: 4 }));
    [[210, GY, 5.62], [500, GY, 5.72], [355, GY - 150, 5.85]].forEach(([x, y, t0]) =>
      pop(g, x, y, sp(t, t0, C.SP.bouncy), g => C.crate(g, x, y, 300, { kind: 'apple' })));
  }, { lines: 1, size: 210, amp: .05, drift: sc.p, zoom: .05 });
  head(g, t, 'полные@5.75 ящики@5.9', '*яблок@6.05', { dark: true });
  C.cut(g, t, 8.4, { cx: 355, cy: 1380, col: P.cream });
}

// 4. Пекарня: витрина с хлебом, пекарь выносит каравай, от хлеба идёт запах
function s3(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    const S = C.shop(g, 540, GY, 780, 720, { sign: 'пекарня', awning: P.yellow, lit: .6 });
    C.pile(g, S.win[0], S.win[1] + 120, 330, 'bread', 5, 110);
    g.fillStyle = P.brown; C.rr(g, 90, GY - 210, 300, 26, 8); g.fill(); C.seg(g, 120, GY - 190, 120, GY, 16, P.ink); C.seg(g, 360, GY - 190, 360, GY, 16, P.ink);
    pop(g, 240, GY - 210, sp(t, 8.7), g => { C.pile(g, 240, GY - 210, 260, 'bread', 3, 120); C.produce(g, 240, GY - 300, 230, 'baguette', null, -.12); });
    steam(g, 240, GY - 330, t, C.pr(t, 9.0, 9.4));
    C.person(g, 820, GY, 400, { pose: 'hold', item: 'bread', top: P.white, legs: P.mid, hat: 'cap', hatCol: P.white, edge: P.cream });
  }, { lines: 2, size: 190, amp: .04, drift: sc.p });
  head(g, t, 'пекарня@8.55', 'пахнет@8.8 / *хлебом@9.05', { size: 190 });
}

// 5. Первые покупатели: два прилавка, к ним идут бабушка с корзиной, мужчина с пакетом и ребёнок
function s4(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    C.stall(g, 290, GY, 470, { h: 740, awning: P.orange, goods: ['tomato', 'cucumber'], seller: Object.assign({ h: 380 }, FARMER) });
    C.stall(g, 790, GY, 470, { h: 740, awning: P.green, goods: ['apple', 'pear'], seller: { h: 380, top: P.blue, skirt: P.mid, hairStyle: 'long' } });
    const W = [[420, 0, { age: 'old', h: 360, skirt: P.mid, hat: 'scarf', hatCol: P.red, item: 'basket' }], [600, .15, { h: 390, top: P.blue, item: 'bag' }], [740, .3, { h: 240, age: 'kid', top: P.yellow, bag: P.orange }]];
    W.forEach(([x1, dt, o]) => { const q = C.pr(t, 11.05 + dt, 12.2 + dt), x = C.lerp(x1 + 520, x1, C.eo(q));
      C.person(g, x, GY, o.h, Object.assign({ pose: q < 1 ? 'walk' : 'stand', dir: -1, edge: P.cream }, o)); });
  }, { lines: 1, size: 190, amp: .04, drift: sc.p });
  head(g, t, 'первые@11.15', '*покупатели@11.4', { size: 190 });
  C.cut(g, t, 13.6, { cx: 740, cy: 1450, col: P.orange });
}

// 6. На оранжевом: велосипед с корзиной цветов въезжает, рядом бежит пёс
function s5(g, t, sc) {
  C.bg(g, P.orange);
  const V = smearIn(t, 13.6, 14.5, 1000), bx = 600 - V.d + (t - 13.6) * 20;
  C.stage(g, sc.lt, g => {
    C.ground(g, GY, { col: P.deep, line: null });
    C.smear(g, V.v * 1.3, 0, V.v > 3 ? 3 : 0, g => {
      C.dog(g, bx - 420, GY, 250, { pose: 'walk', col: P.ginger });
      C.bike(g, bx, GY, 720, { col: P.ink, basket: P.brown, load: 'flower', top: P.white, legs: P.ink, hairStyle: 'long', roll: bx });
    });
  }, { lines: 2, size: 190, amp: .05, drift: sc.p });
  head(g, t, 'на@13.75 велосипеде@13.85', 'с@14.05 *корзиной@14.2', { org: true, size: 190 });
  C.cut(g, t, 16.2, { cx: 200, cy: 1450, col: P.cream });
}

// 7. Крупно: рыжий пёс сидит у прилавка и ждёт, продавец протягивает ему хлеб
function s6(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    C.person(g, 830, GY, 860, Object.assign({ pose: t > 17.0 ? 'give' : 'stand', dir: -1, item: t > 17.0 ? 'bread' : null }, FARMER));
    g.fillStyle = P.brown; C.rr(g, 560, 1250, 560, 30, 10); g.fill(); g.fillStyle = P.ink; g.fillRect(580, 1280, 520, GY - 1280);
    C.pile(g, 900, 1250, 300, 'tomato', 5, 90);
    const s = sp(t, 16.3, C.SP.bouncy);
    pop(g, 380, GY, s, g => C.dog(g, 380, GY, 520, { pose: 'sit', col: P.ginger }));
  }, { lines: 1, size: 230, amp: .04, drift: sc.p, zoom: .05 });
  head(g, t, 'рыжий@16.35 пёс@16.5', '*ждёт@16.75', { size: 230 });
  C.cut(g, t, 18.8, { kind: 'halftone', cx: 420, cy: 1130, col: P.night });
}

// 8. На чёрном: пасечник за прилавком, банки мёда выезжают по одной, цена считается счётчиком
function s7(g, t, sc) {
  C.bg(g, P.night); C.field(g, t, { dark: true });
  C.stage(g, sc.lt, g => {
    C.ground(g, GY, { col: P.pillD, line: null });
    C.person(g, 540, GY, 820, { pose: 'stand', top: P.white, hat: 'cap', hatCol: P.yellow, legs: P.mid, edge: P.night });
    g.fillStyle = P.brown; C.rr(g, 40, 1300, 1000, 30, 10); g.fill(); g.fillStyle = P.mid; g.fillRect(60, 1330, 960, GY - 1330);
    [200, 420, 640, 860].forEach((x, i) => pop(g, x, 1300, sp(t, 18.85 + i * .1, C.SP.bouncy), g => C.produce(g, x, 1300, 200, 'jar')));
    [[0, 260, 1020], [1.7, 760, 980], [3.1, 900, 1150]].forEach(([ph, x, y]) => bee(g, x + Math.sin(t * 2 + ph) * 60, y + Math.sin(t * 5 + ph) * 25, 54));
  }, { lines: 1, size: 230, amp: .05, drift: sc.p });
  C.words(g, t, 'банка@19.0 мёда@19.15', 64, 320, { size: 62, w: 600, fam: 'text', col: P.greyD });
  const q = C.pr(t, 19.4, 20.1), o = C.odo(g, 350 * C.eo(q), 3, 60, 520, 230, { col: P.orange, a: C.pr(t, 19.35, 19.45) });
  C.text(g, '₽', 60 + o.w + 30, 520, 230, { col: P.cream, a: C.pr(t, 20.0, 20.15) });
  C.cut(g, t, 21.6, { cx: 640, cy: 1200, col: P.cream });
}

// 9. Весы: помидоры падают в чашу, стрелка доходит до 1 кг, покупательница ждёт с пакетом
function s8(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    awning(g, 800, P.red);
    C.person(g, 150, GY, 420, Object.assign({ pose: 'stand' }, FARMER));
    g.fillStyle = P.brown; C.rr(g, 220, 1360, 640, 30, 10); g.fill(); C.seg(g, 260, 1380, 260, GY, 18, P.ink); C.seg(g, 820, 1380, 820, GY, 18, P.ink);
    const k = [0, 1, 2, 3, 4, 5].filter(i => t > 21.9 + i * .22).length, pan = scales(g, 540, 1360, 560, k / 6 * (1 + .03 * Math.sin((t - 23.2) * 14) * Math.exp(-Math.max(0, t - 23.2) * 4)));
    for (let i = 0; i < 6; i++) { const t0 = 21.9 + i * .22; if (t < t0) continue;
      const row = i < 4 ? 0 : 1, x = 540 + (row ? (i - 4.5) * 84 : (i - 1.5) * 84), y = pan - 4 - row * 62, d = (1 - C.eo(C.pr(t, t0, t0 + .2))) * 180;
      C.produce(g, x, y - d, 92, 'tomato'); }
    C.person(g, 940, GY, 420, { pose: 'hold', item: 'bag', top: P.pink, skirt: P.mid, hairStyle: 'long', dir: -1, edge: P.cream });
  }, { lines: 1, size: 230, amp: .04, drift: sc.p });
  head(g, t, 'на@21.7 весах@21.8 ровно@21.95', '*1 кг@22.2', { size: 230 });
}

// 10. К обеду: синий автобус подъезжает, люди с полными сумками идут к остановке
function s9(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  const V = smearIn(t, 24.45, 25.3, -900), bx = 600 - V.d;
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    C.tower(g, 860, GY, 330, 760, { floors: 7, cols: 3, door: false });
    C.house(g, 210, GY, 360, 560, { floors: 2, col: P.paper, roof: P.ink });
    C.tree(g, 560, GY, 560, { kind: 'round', col: P.green });
    C.smear(g, V.v * 1.3, 0, Math.abs(V.v) > 3 ? 3 : 0, g => C.bus(g, bx, GY, 760, { col: P.blue, num: '7', people: true, dir: -1, roll: bx }));
    C.person(g, 380, GY, 390, { pose: 'walk', item: 'bag', top: P.green, dir: 1, edge: P.cream });
    C.person(g, 560, GY, 370, { pose: 'walk', item: 'basket', top: P.red, skirt: P.mid, hairStyle: 'long', dir: 1, ph: t * 7 + 2, edge: P.cream });
  }, { lines: 2, size: 190, amp: .04, drift: sc.p });
  head(g, t, 'к@24.5 обеду@24.6', 'полные@24.8 / *сумки@25.05', { size: 190 });
  C.cut(g, t, 27.2, { cx: 600, cy: 1450, col: P.orange });
}

// 11. На оранжевом: к полудню всё распродано, пустые ящики, фермер машет
function s10(g, t, sc) {
  C.bg(g, P.orange);
  C.stage(g, sc.lt, g => {
    C.ground(g, GY, { col: P.deep, line: null });
    C.stall(g, 560, GY, 700, { h: 760, awning: P.cream, awning2: P.ink, tag: 'распродано' });
    C.person(g, 420, GY, 400, Object.assign({ pose: t > 28.0 ? 'wave' : 'stand', edge: P.orange }, FARMER));
    [[760, GY, 27.5], [960, GY, 27.65], [860, GY - 115, 27.8]].forEach(([x, y, t0]) => pop(g, x, y, sp(t, t0, C.SP.bouncy), g => C.crate(g, x, y, 220, { kind: null })));
  }, { lines: 2, size: 190, amp: .05, drift: sc.p });
  head(g, t, 'к@27.35 полудню@27.45', 'всё@27.65 / *распродано@27.9', { org: true, size: 190 });
  C.cut(g, t, 30.2, { cx: 420, cy: 1250, col: P.cream });
}

// 12. Финал: весь рынок одним кадром, неподвижно последние 2 с
function s11(g, t, sc) {
  C.bg(g, P.cream); C.field(g, t);
  C.stage(g, sc.lt, g => {
    C.ground(g, GY);
    C.tree(g, 110, GY, 620, { kind: 'round', col: P.green });
    C.stall(g, 560, GY, 620, { h: 740, sign: 'фермерский рынок', goods: ['tomato', 'apple', 'pumpkin'], seller: Object.assign({ h: 390, pose: 'wave' }, FARMER) });
    C.crowd(g, 380, GY, [{ dx: 0, h: 370, age: 'old', skirt: P.mid, hat: 'scarf', hatCol: P.red, item: 'basket', dir: 1 },
      { dx: 150, h: 230, age: 'kid', top: P.yellow, item: 'flowers', dir: 1 }], { edge: P.cream });
    C.dog(g, 880, GY, 230, { pose: 'sit', col: P.ginger });
  }, { lines: 2, size: 200, amp: .05, drift: C.pr(t, 30.2, 32) });
  head(g, t, 'фермерский@30.3 рынок@30.45', 'до@30.6 *субботы@30.85', { size: 200, dot: true });
}

const SC = [s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11];
const MIN = [[0, 418], [3.5, 420], [8.4, 445], [13.6, 480], [18.8, 520], [24.4, 690], [27.2, 712], [28.2, 720], [34, 721]];
const DARK = [[5.45, 0], [5.6, 1], [8.2, 1], [8.4, 0], [18.65, 0], [18.8, 1], [21.4, 1], [21.6, 0]];

function draw(t, k) {
  const g = C.begin(t, k), sc = C.cuts(t, CUTS);
  g.save(); SC[sc.i](g, t, sc); g.restore();
  C.status(g, { time: C.clock(C.kf(MIN, t)), dark: C.kf(DARK, t), a: C.eo(C.pr(t, .1, .5)) });
}

function sound(s) {
  [[.05, 'woodblock', .14, .8], [.3, 'pop_soft', .1, 1], [.55, 'pop_soft', .1, 1.12], [.8, 'pop_soft', .1, 1.25], [1.4, 'pop_high', .1],
   [2.8, 'kalimba_run', .1], [3.65, 'drop', .14, .7], [4.1, 'click', .1], [5.2, 'bubble', .12],
   [5.9, 'woodblock', .1, .9], [6.05, 'woodblock', .1, 1.05], [6.25, 'woodblock', .1, 1.2], [8.05, 'bubble', .13, .9],
   [8.7, 'pop_soft', .1], [9.05, 'marimba', .08], [11.0, 'kalimba_run', .1, 1.05], [13.25, 'bubble', .14, .8],
   [13.65, 'tick', .1], [14.1, 'woodblock', .12], [15.85, 'bubble', .12, 1.1], [16.35, 'pop_high', .12], [17.0, 'pop_soft', .1, .9],
   [18.4, 'bubble_down', .12], [19.0, 'pop_soft', .1, 1], [19.18, 'pop_soft', .1, 1.1], [19.36, 'pop_soft', .1, 1.2], [19.4, 'odometer', .13],
   [21.25, 'bubble', .13], [21.9, 'drop', .1, 1.2], [22.34, 'drop', .1, 1.1], [23.0, 'success', .1], [24.45, 'kalimba_run', .1],
   [26.85, 'bubble', .14, .8], [27.5, 'woodblock', .1, .8], [28.0, 'pop_high', .1], [29.85, 'bubble', .13, 1.1], [30.85, 'success3', .14]
  ].forEach(([t, n, v, p]) => s.play(t, n, v, { pitch: p || 1 }));
}
