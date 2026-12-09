// Пример стиля FINS: «Кофейня на углу: куда уходит выручка». 12 сцен за 34 с.
// Композиция каждой сцены одна: шапка y 160 (рубрика «01 / 05» y 250) → окно-сцена F.stage 960×1040 (x 60, y 290…1330, земля GY 1230)
// с крупными людьми, домами, транспортом, котом → ценник F.tag с числом внутри окна → слово капсом y 1470 → подпись y 1545.
// Сквозной герой из темы: серый кот на подоконнике кофейни.
const F = FINS, C = F.C;
const CUTS = [0, 2.8, 5.6, 8.4, 11.2, 14.0, 16.8, 19.6, 22.4, 25.2, 28.0, 31.0];
const SX = 60, SY = 290, SW = 960, SH = 1040, GY = 1230, WY = 1470, NY = 1545;
const NAME = 'КОФЕЙНЯ НА УГЛУ';
const DAY = ['#3E6E8E', '#9CC7D8'], DUSK = ['#2A1E3A', '#B0607A'], NIGHT = ['#0E1A24', '#1E3346'], ROOM = ['#3A2C24', '#5A4334'];

// ---------- свои предметы темы в языке стиля: плоская заливка, тёмный контур, цвета C ----------
function pave(g, col = '#56605B') { g.fillStyle = col; g.fillRect(0, GY, 1080, 300); g.fillStyle = F.shade(col, -0.3); g.fillRect(0, GY, 1080, 8); }
// кофемашина на стойке: (x, y) низ
function machine(g, x, y, s = 1) { g.save(); g.translate(x, y); g.scale(s, s); F.blob(g, (q) => F.rr(q, -90, -170, 180, 170, 14), '#B9C2BE'); F.blob(g, (q) => q.rect(-70, -150, 140, 40), C.dark); g.fillStyle = C.red; g.beginPath(); g.arc(-40, -130, 8, 0, 7); g.arc(40, -130, 8, 0, 7); g.fill(); F.blob(g, (q) => q.rect(-40, -100, 24, 30), '#55605A'); F.blob(g, (q) => q.rect(16, -100, 24, 30), '#55605A'); g.restore(); }
// ящик в руках поставщика (функция item для person)
const crate = (g, hx, hy) => { F.blob(g, (q) => q.rect(hx - 34, hy - 52, 68, 56), '#C58B4E'); F.line(g, [[hx - 30, hy - 30], [hx + 30, hy - 30]], 4, '#7A5136'); };
// конверт с оплатой
const envelope = (g, hx, hy) => { F.blob(g, (q) => q.rect(hx - 4, hy - 34, 56, 38), C.white); F.line(g, [[hx - 4, hy - 34], [hx + 24, hy - 14], [hx + 52, hy - 34]], 3, C.muted); };
// полоса «100 ₽ = доли»: parts [[доля, цвет, подпись]], p 0..1 заполнение слева направо
function split(g, x, y, w, h, parts, p) { let cx = x; const tot = parts.reduce((a, q) => a + q[0], 0);
  parts.forEach(([v, col, s], j) => { const pw = w * v / tot, f = F.cl((p * tot - parts.slice(0, j).reduce((a, q) => a + q[0], 0)) / v); if (f > 0) { g.fillStyle = col; g.fillRect(cx, y, pw * f, h); if (f >= 1) { g.fillStyle = C.ink; g.font = F.font(30, 900); g.textAlign = 'center'; g.fillText(s, cx + pw / 2, y + h / 2 + 11); } } cx += pw; });
  g.strokeStyle = C.dark; g.lineWidth = 6; g.strokeRect(x, y, w, h); }

function draw(t, k) {
  const g = k.g, { i, lt, dur } = F.scene(t, CUTS), c0 = CUTS[i], u = F.eio(lt / dur);
  F.bg(g, i === 6);
  g.save(); F.cam(g, lt, 540, 960, 0.5);

  // 1. Хук: кофейня на углу крупно, гость идёт за кофе, кот на подоконнике, ценник «100 ₽»
  if (i === 0) {
    F.top(g, NAME);
    F.stage(g, SX, SY, SW, SH, { sky: DAY, z: F.mix(1.18, 1, u), fy: 1000 }, () => {
      F.cloud(g, 230, 420, 1, { col: '#E8F1F4' }); F.cloud(g, 820, 380, 0.8, { col: '#E8F1F4' }); pave(g);
      F.tree(g, 935, GY, 1.4, { t });
      F.shop(g, 520, GY, 640, 600, { kind: 'cafe', sign: 'КОФЕЙНЯ', wall: '#D8CDB4', awning: C.red, lit: 1 });
      F.cat(g, 360, GY - 75, 0.95, { fur: C.grey, t });
      F.person(g, F.mix(170, 250, F.eo(lt / 2)), GY + 40, 1.6, { pose: lt < 2 ? 'walk' : 'hold', t, shirt: C.blue, pants: '#2E3A44', item: (g, hx, hy) => F.cup(g, hx + 26, hy + 10, 0.6, { t }) });
    });
    F.tag(g, 100, 330, '100 ₽', t, 0.2, { sub: 'ЧАШКА КОФЕ' });   // хук: число строкой, сразу читается
    F.word(g, 'СТО РУБЛЕЙ', WY, t, 0.1, C.yellow, 130); F.note(g, 'Куда уходят деньги за одну чашку', NY);
  }

  // 2. Старая мысль → зачёркивание: бариста отдаёт чашку, крупный план через зум внутри окна
  if (i === 1) {
    F.top(g, NAME);
    F.stage(g, SX, SY, SW, SH, { sky: ROOM, z: F.mix(1.0, 1.12, u), fx: 560, fy: 1050 }, () => {
      F.board(g, 520, 360, 440, 280, ['Кофе 100 ₽'], { title: 'КОФЕЙНЯ', size: 60, t, t0: c0 + 0.3 });
      g.fillStyle = '#2A201A'; g.fillRect(0, 720, 1080, 16);
      for (let j = 0; j < 7; j++) F.cup(g, 140 + j * 120, 720, 0.7, { steam: false, col: j % 2 ? C.white : C.yellow });
      F.person(g, 660, GY - 60, 2.0, { pose: 'hold', t, shirt: C.green, hat: '#1F5A3A', item: (g, hx, hy) => F.cup(g, hx + 26, hy + 10, 0.45, { t }) });
      F.counter(g, 600, GY + 40, 820, 200, { col: C.wood });
      machine(g, 360, GY - 178, 1.1);
      F.person(g, 230, GY + 70, 1.75, { pose: 'stand', t, shirt: C.blue, pants: '#2E3A44', dir: 1 });
    });
    const old = lt > 1.1;
    F.word(g, 'ВСЁ ХОЗЯИНУ', WY, t, c0 + 0.15, old ? C.faded : C.text, 130);
    if (old) { F.strike(g, 70, WY - 52, 860, t, c0 + 1.1); F.word(g, 'ДЕЛИМ НА ПЯТЬ', WY + 135, t, c0 + 1.35, C.yellow, 110); }
  }

  // 3. Статья 01: фургон поставщика подъезжает, поставщик несёт ящик зерна
  if (i === 2) {
    F.top(g, NAME, '01', 5, 'ЗЕРНО И МОЛОКО');
    F.stage(g, SX, SY, SW, SH, { sky: DAY, z: F.mix(1.05, 1.15, u), fy: 1100 }, () => {
      F.cloud(g, 760, 430, 1.1, { col: '#E8F1F4' }); pave(g);
      F.shop(g, 930, GY, 520, 560, { kind: 'cafe', sign: 'КОФЕ', lit: 1 });
      F.van(g, F.mix(-260, 330, F.eo(lt / 1.1)), GY + 50, 1.45, { body: C.white, sign: 'ЗЕРНО', signCol: C.brown, dir: 1 });
      if (lt > 0.9) F.person(g, F.mix(560, 690, F.eo((lt - 0.9) / 1.6)), GY + 60, 1.6, { pose: lt < 2.5 ? 'walk' : 'hold', t, shirt: C.orange, hat: '#C9561E', item: crate });
    });
    F.tag(g, 990, 330, 30, t, c0 + 0.6, { sub: 'ЗЕРНО И МОЛОКО', unit: ' ₽', al: 'right' });
    F.word(g, 'ПОСТАВЩИК', WY, t, c0 + 0.15, C.text, 130); F.note(g, 'Фургон с зерном и молоком каждое утро', NY);
  }

  // 4. Статья 02: аренда. Камера ползёт вниз по дому, кофейня на первом этаже, хозяйка дома получает конверт
  if (i === 3) {
    F.top(g, NAME, '02', 5, 'АРЕНДА');
    F.stage(g, SX, SY, SW, SH, { sky: DAY, z: 1.12, fy: F.mix(560, 1150, u) }, () => {
      pave(g); F.tree(g, 120, GY, 1.3, { t });
      F.tower(g, 540, GY, 620, 980, { wall: '#C7B9A4', floors: 9, cols: 4, lit: 0.25 });
      F.shop(g, 540, GY, 620, 300, { kind: 'cafe', sign: 'КОФЕЙНЯ', wall: '#D8CDB4', lit: 1 });
      F.person(g, 790, GY + 60, 1.6, { age: 'old', pose: 'hold', t, shirt: C.purple, long: true, item: envelope });
    });
    F.tag(g, 100, 330, 25, t, c0 + 0.6, { sub: 'АРЕНДА', unit: ' ₽', ax: 540, ay: 700 });
    F.word(g, 'АРЕНДА', WY, t, c0 + 0.15, C.text, 130); F.note(g, 'Первый этаж дома на углу', NY);
  }

  // 5. Статья 03: зарплата. Команда машет у входа
  if (i === 4) {
    F.top(g, NAME, '03', 5, 'ЗАРПЛАТА');
    F.stage(g, SX, SY, SW, SH, { sky: DAY, z: F.mix(1.12, 1.0, u), fy: 1150 }, () => {
      F.cloud(g, 260, 420, 1, { col: '#E8F1F4' }); pave(g);
      F.shop(g, 540, GY, 900, 620, { kind: 'cafe', sign: 'КОФЕЙНЯ', wall: '#D8CDB4', lit: 1 });
      F.crowd(g, 540, GY + 60, 1.75, [{ pose: 'wave', shirt: C.green, hat: '#1F5A3A' }, { pose: 'wave', shirt: C.green, long: true, hair: '#7A3E1E' }, { pose: 'hold', shirt: C.white, hat: C.white, item: (g, hx, hy) => F.cup(g, hx + 24, hy + 8, 0.6, { t }) }], 120, t);
    });
    F.tag(g, 990, 330, 20, t, c0 + 0.6, { sub: 'ЗАРПЛАТА', unit: ' ₽', al: 'right' });
    F.word(g, 'КОМАНДА', WY, t, c0 + 0.15, C.text, 130); F.note(g, 'Два бариста и пекарь', NY);
  }

  // 6. Статья 04: свет и налоги. Вечер, фонари и окна зажигаются по одному
  if (i === 5) {
    F.top(g, NAME, '04', 5, 'СВЕТ И НАЛОГИ');
    const on = F.cl((lt - 0.4) / 1.2);
    F.stage(g, SX, SY, SW, SH, { sky: DUSK, z: F.mix(1.0, 1.1, u), fy: 1000 }, () => {
      F.stars(g, 60, 300, 960, 300, t, { n: 24, show: on });
      pave(g, '#3E4642');
      F.tower(g, 420, GY, 560, 900, { wall: '#5E5A6E', floors: 9, cols: 4, lit: (j) => F.hash(j, 3) < on * 0.8 });
      F.shop(g, 420, GY, 560, 280, { kind: 'cafe', sign: 'КОФЕЙНЯ', wall: '#B8AC96', lit: on > 0.3 ? 1 : 0 });
      F.lamp(g, 820, GY + 10, 1.9, { on: F.cl(on * 2) });
      F.cat(g, 260, GY - 37, 0.9, { fur: C.grey, t });
    });
    F.tag(g, 990, 330, 10, t, c0 + 0.6, { sub: 'СВЕТ И НАЛОГИ', unit: ' ₽', al: 'right', ax: 880, ay: 830 });
    F.word(g, 'СВЕТ И НАЛОГИ', WY, t, c0 + 0.15, C.text, 130); F.note(g, 'Счета приходят каждый месяц', NY);
  }

  // 7. Статья 05: остаётся. Жёлтая сцена-удар: лучи, кот крупно, сумма чёрным
  if (i === 6) {
    F.burst(g, t, 540, 820);
    const p = F.sp(lt / 0.5);
    g.fillStyle = '#FFF4C4'; g.beginPath(); g.arc(540, 820, 400 * p, 0, 7); g.fill();
    if (p > 0) { g.save(); g.translate(540, 1110); g.scale(p, p); F.cat(g, 0, 0, 3.4, { fur: C.grey, t }); g.restore(); }
    F.top(g, NAME);
    F.tag(g, 640, 430, 15, t, c0 + 0.4, { sub: 'ЧИСТЫМИ', unit: ' ₽', size: 120 });
    F.word(g, '15 РУБЛЕЙ', WY, t, c0 + 0.15, C.ink, 130); F.note(g, 'Остаётся хозяйке с каждой чашки', NY, C.ink);
  }

  // 8. Очередь: гости утром, взрослые, ребёнок, пожилой, собака; счётчик чашек
  if (i === 7) {
    F.top(g, NAME);
    F.stage(g, SX, SY, SW, SH, { sky: DAY, dx: F.mix(60, -60, u) }, () => {
      F.cloud(g, 300, 420, 1, { col: '#E8F1F4' }); F.cloud(g, 860, 470, 0.8, { col: '#E8F1F4' }); pave(g);
      F.shop(g, 870, GY, 520, 600, { kind: 'cafe', sign: 'КОФЕ', lit: 1 });
      const Q = [{ x: 160, o: { age: 'old', cane: true, shirt: C.purple } }, { x: 300, o: { shirt: C.red, long: true } }, { x: 420, o: { age: 'child', shirt: C.yellow, bag: C.blue } }, { x: 560, o: { shirt: C.blue, glasses: true, pose: 'hold', item: (g, hx, hy) => F.cup(g, hx + 26, hy + 10, 0.6, { t }) } }];
      Q.forEach((q, j) => F.person(g, q.x, GY + 60, 1.55, Object.assign({ pose: 'stand', t, phase: j }, q.o)));
      F.dog(g, 680, GY + 60, 1.2, { fur: C.ginger, t });
    });
    F.tag(g, 100, 330, 200, t, c0 + 0.4, { sub: 'ЧАШЕК В ДЕНЬ', d: 1.4 });
    F.word(g, 'ОЧЕРЕДЬ', WY, t, c0 + 0.15, C.text, 130); F.note(g, '200 чашек в день', NY);
  }

  // 9. Месяц: график выручки и расходов по неделям + полоса-сцена: хозяйка считает за столиком, кот рядом
  if (i === 8) {
    F.top(g, NAME);
    F.bars(g, [[0.78, 0.66], [0.84, 0.7], [0.9, 0.74], [0.96, 0.78]], ['Выручка', 'Расходы'], ['1 НЕД', '2 НЕД', '3 НЕД', '4 НЕД'], SX, SY, SW, 640, t, c0 + 0.1);
    F.stage(g, SX, 950, SW, 380, { sky: ROOM }, () => {
      g.fillStyle = '#2A201A'; g.fillRect(0, 1260, 1080, 100);
      F.person(g, 420, 1262, 1.1, { pose: 'sit', t, shirt: C.red, long: true, hair: '#7A3E1E', glasses: true });
      F.table(g, 530, 1262, 1.1, { col: C.white, cup: true, t });
      F.cat(g, 760, 1262, 0.85, { fur: C.grey, t });
    });
    F.tag(g, 990, 960, 90000, t, c0 + 0.9, { sub: 'ЗА МЕСЯЦ', unit: ' ₽', al: 'right', size: 80, d: 1.2 });
    F.word(g, 'МЕСЯЦ', WY, t, c0 + 0.15, C.text, 130); F.note(g, 'Столько остаётся хозяйке', NY);
  }

  // 10. Как вырасти: вечерние гости за столиками под гирляндой, десерт к кофе
  if (i === 9) {
    F.top(g, NAME);
    F.stage(g, SX, SY, SW, SH, { sky: DUSK, z: F.mix(1.0, 1.12, u), fy: 1100 }, () => {
      pave(g, '#4A4A50');
      F.shop(g, 540, GY - 60, 900, 520, { kind: 'cafe', sign: 'КОФЕЙНЯ', wall: '#B8AC96', lit: 1 });
      F.garland(g, 70, 470, 1010, 500, { n: 14, on: F.cl((lt - 0.2) / 0.8), t, sag: 70 });
      [[220, C.blue, 1], [840, C.pink, -1]].forEach(([x, col, d], j) => { F.person(g, x, GY + 60, 1.5, { pose: 'sit', t, shirt: col, dir: d, long: j === 1 }); F.table(g, x + 150 * d, GY + 60, 1.5, { col: C.white, cup: true, t }); });
      F.person(g, 540, GY + 60, 1.6, { pose: 'hold', t, shirt: C.green, hat: '#1F5A3A', item: (g, hx, hy) => { F.blob(g, (q) => F.rr(q, hx - 6, hy - 18, 70, 18, 6), C.white); F.blob(g, (q) => F.rr(q, hx + 8, hy - 48, 42, 32, 8), C.pink); } });
    });
    F.tag(g, 100, 330, 40, t, c0 + 0.6, { sub: 'ДЕСЕРТ К КОФЕ', unit: ' ₽', pre: '+', ax: 580, ay: 920 });
    F.word(g, 'ДЕСЕРТ', WY, t, c0 + 0.15, C.yellow, 130); F.note(g, 'Каждый третий гость берёт пирожное', NY);
  }

  // 11. Ночь: кофейня закрыта, автобус проезжает, кот спит на подоконнике
  if (i === 10) {
    F.top(g, NAME);
    F.stage(g, SX, SY, SW, SH, { sky: NIGHT, z: F.mix(1.08, 1.0, u), fy: 1000 }, () => {
      F.stars(g, 60, 300, 960, 400, t, { n: 40 }); F.moon(g, 860, 430, 70, { bg: NIGHT[0] }); pave(g, '#2E3438');
      F.tower(g, 300, GY, 420, 820, { wall: '#3E4A52', floors: 8, cols: 3, lit: (j) => F.hash(j, 2) < 0.6 * (1 - F.cl((lt - 0.5) / 2)) });
      F.shop(g, 760, GY, 460, 440, { kind: 'cafe', sign: 'ЗАКРЫТО', wall: '#6A6458', signCol: C.red });
      F.cat(g, 660, GY - 50, 0.8, { fur: C.grey, t });
      F.lamp(g, 1000, GY, 1.6, { on: 1 });
      F.bus(g, F.mix(-300, 1400, F.cl(lt / 3)), GY + 90, 1.5, { body: C.blue, num: 7 });
    });
    F.word(g, 'ЗАКРЫТО', WY, t, c0 + 0.15, C.text, 130); F.note(g, 'Завтра снова двести чашек', NY);
  }

  // 12. Финал: вся улица утром, полоса «100 ₽» по долям, итоговая фраза
  if (i === 11) {
    F.top(g, NAME);
    F.stage(g, SX, SY, SW, SH, { sky: DAY, z: F.mix(1.15, 1.0, F.eo(lt / 1.2)), fy: 1100 }, () => {
      F.sun(g, 860, 620, 70, { col: C.yellow }); pave(g);
      F.tower(g, 300, GY, 420, 760, { wall: '#C7B9A4', floors: 8, cols: 3, lit: 0.2 });
      F.shop(g, 300, GY, 420, 260, { kind: 'cafe', sign: 'КОФЕЙНЯ', lit: 1 });
      F.cat(g, 220, GY - 30, 0.7, { fur: C.grey, t });
      F.van(g, 760, GY + 50, 1.2, { body: C.white, sign: 'ЗЕРНО', signCol: C.brown, dir: -1 });
      F.person(g, 560, GY + 60, 1.5, { pose: 'wave', t, shirt: C.green, hat: '#1F5A3A' });
      F.tree(g, 990, GY, 1.2, { t });
      split(g, 100, 370, 880, 80, [[30, C.orange, '30'], [25, C.purple, '25'], [20, C.green, '20'], [10, C.blue, '10'], [15, C.yellow, '15']], F.eio((lt - 0.4) / 1.2));
    });
    F.word(g, 'СЧИТАЙ ЧАШКИ', WY, t, c0 + 0.2, C.yellow, 130); F.note(g, 'Сто рублей: пять честных долей', NY);
  }
  g.restore();
}

function sound(s) {
  s.play(0.12, 'drop', 0.12); s.play(0.4, 'counter', 0.07);
  s.play(2.95, 'drop', 0.1); s.play(3.9, 'error_soft', 0.1); s.play(4.15, 'drop', 0.13);
  [5.6, 8.4, 11.2, 14.0].forEach((c) => { s.play(c + 0.15, 'drop', 0.1); s.play(c + 0.6, 'counter', 0.07); });
  s.play(6.0, 'woodblock', 0.08); s.play(15.0, 'toggle_on', 0.08);
  s.play(16.85, 'ta_da', 0.1); s.play(17.2, 'odometer', 0.07);
  s.play(19.8, 'counter', 0.07); s.play(22.5, 'marimba_run', 0.07); s.play(23.3, 'odometer', 0.07);
  s.play(25.4, 'bubble', 0.08); s.play(25.8, 'counter', 0.07); s.play(28.2, 'pop_high', 0.06);
  s.play(31.4, 'abacus', 0.08); s.play(32.4, 'success3', 0.1);
  F.cutSounds(s, CUTS, 'rim', 0.08);
}
