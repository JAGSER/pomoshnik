// «Ночная смена на вокзале» в стиле SLAM: 12 сцен за ~34 с.
// Композиция каждой сцены: [0N] раздел y 205, заголовок 2-4 слова y 235 (до y 470), окно сцены figPanel 60,540,960×1060,
// внутри S.view (камера: наезд или проезд). Земля (платформа, улица) y 1420, ноги людей y 1580.
// Масштаб: взрослый cell 16 (рост 368 px), ребёнок cell 16 (272 px), крупно cell 22 (506 px); главный предмет 60-80% ширины окна, верх не ниже y 700.
const S = SLAM, C = S.C;
const CUTS = [2.8, 5.6, 8.4, 11.2, 14.0, 16.8, 18.6, 21.6, 24.4, 27.2, 30.4];
const TRS = ['glitch', 'glitch', 'glitch', 'cut', 'glitch', 'flash', 'glitch', 'glitch', 'grey', 'glitch', 'glitch'];
S.setHud({ tl: 'ВОКЗАЛ · НОЧНАЯ СМЕНА', bl2: ['ПУТЬ:', '2'] });

const PX = 60, PY = 540, PW = 960, PH = 1060, GY = 1420, FEET = 1580, P = 16, BIG = 22;
// общие куски сцены
function head(g, lt, sc, n, label, text, o) {
  const out = S.outA(sc);
  S.section(g, n, label, 60, 205, lt, 0.02);
  S.typeLines(g, text, 60, 235, lt, 0.06, Object.assign({ size: 112, cps: 34, alpha: out, cursorUntil: 1.6 }, o));
}
function panel(g, lt, tl, tr) { S.figPanel(g, PX, PY, PW, PH, { tl, tr }, 0.55 + 0.45 * S.eo(lt / 0.2)); }
function night(g, t, on) { S.stars(g, t, { x: 80, y: 570, w: 920, h: 300, n: 30, on: on == null ? 1 : on }); }
function ground(g) { S.platform(g, 0, GY, 1080, 200, { cell: 12 }); }
// пар над чашкой: точки поднимаются
function steam(g, x, y, t) {
  g.fillStyle = '#C9CBD0';
  for (let i = 0; i < 6; i++) { const ph = (t * 0.8 + i / 6) % 1; g.globalAlpha = Math.sin(ph * Math.PI) * 0.7; g.fillRect(x + Math.sin(t * 3 + i * 2) * 10, y - ph * 90, 10, 10); }
  g.globalAlpha = 1;
}
// пульт диспетчера: стол и два монитора своим спрайтом из точек (grid + sprite + put)
function desk(g, x, y, cell, t) {
  const cv = S.sprite('desk', cell, { a: '#6B6E73', m: '#22303A', s: '#C6FA40', k: '#8B8E94' }, () => {
    const gr = S.grid(40, 26);
    gr.r(0, 12, 39, 13, 'a').r(2, 14, 3, 25, 'A').r(36, 14, 37, 25, 'A');
    for (const x0 of [12, 26]) { gr.r(x0, 0, x0 + 13, 9, 'k').r(x0 + 1, 1, x0 + 12, 8, 'm').r(x0 + 6, 10, x0 + 7, 11, 'k'); for (let r = 2; r < 8; r += 2) gr.r(x0 + 2, r, x0 + 2 + ((r * 7 + x0) % 9), r, 's'); }
    return gr; });
  S.put(g, cv, x, y, cell, 20, 26, {});
  if (Math.floor(t * 3) % 2) { g.fillStyle = C.red; g.fillRect(x + 17 * cell, y - 22 * cell, cell * 1.6, cell * 1.6); }
}
// навес платформы своим спрайтом: крыша y 610-690 (под подписью окна) и колонны до платформы
function canopy(g, x0) {
  const cell = 10, cv = S.sprite('canopy', cell, { a: '#5C5F66', r: 'navy', w: 'white' }, () => {
    const gr = S.grid(110, 88); gr.r(0, 0, 109, 5, 'r').r(0, 5, 109, 6, 'R').r(0, 7, 109, 7, 'w');
    for (const c of [8, 100]) gr.r(c, 8, c + 2, 87, 'a').r(c, 8, c, 87, 'A').r(c - 3, 8, c + 5, 9, 'a');
    return gr; });
  S.put(g, cv, x0, 610, cell, 0, 0, {});
}

// 1. Полночь: вокзал с часами на 75% ширины окна, камера отъезжает от циферблата
function s1(g, lt, sc, t) {
  head(g, lt, sc, '01', 'ПОЛНОЧЬ', 'Полночь|на вокзале', { hi: 'вокзале' });
  panel(g, lt, 'РИС.01 - ВОКЗАЛ', ['ВРЕМЯ:', '00:00']);
  const z = S.lerp(2.3, 1.0, S.eio(S.prog(lt, 0, 1.6)));
  S.view(g, { z, fx: 540, fy: 805 }, g => {
    night(g, t); S.moon(g, 960, 640, { r: 44 });
    S.station(g, 540, GY, { w: 720, h: 540, cell: 15, lit: 1, sign: 'ВОКЗАЛ', clock: { h: 0, m: 0 } });
    S.lamp(g, 125, GY, { h: 620, cell: 10 }); S.lamp(g, 955, GY, { h: 620, cell: 10 });
    ground(g);
    S.person(g, 420, FEET, { cell: P, pose: 'walk', t, item: 'case', shirt: 'orange', p: S.prog(lt, 0.9, 1.3) });
    S.cat(g, 680, FEET, { cell: 12, pose: 'sit', col: 'grey', p: S.prog(lt, 1.2, 1.5) });
  });
}

// 2. Диспетчер принимает смену: крупный план, пульт, за окном проезжает поезд
function s2(g, lt, sc, t) {
  head(g, lt, sc, '02', 'ДИСПЕТЧЕР', 'Диспетчер|на смене', { hiLine: 1 });
  panel(g, lt, 'РИС.02 - ДИСПЕТЧЕРСКАЯ', ['СМЕНА:', 'НОЧНАЯ']);
  S.view(g, { z: S.lerp(1.08, 1.0, S.eo(lt / 2.6)), fx: 540, fy: 1200 }, g => {
    g.fillStyle = '#0E1218'; g.fillRect(100, 580, 880, 420); S.stars(g, t, { x: 110, y: 590, w: 860, h: 200, n: 18 });
    S.rails(g, 100, 940, 880, { cell: 9 });
    S.train(g, 1700 - lt * 320, 940, { cars: 3, col: 'red', lit: 1, cell: 9, move: true, t });
    g.fillStyle = '#34373D'; g.fillRect(90, 570, 900, 16); g.fillRect(90, 996, 900, 16); g.fillRect(90, 570, 16, 442); g.fillRect(974, 570, 16, 442); g.fillRect(532, 570, 16, 442);
    S.person(g, 300, FEET - 30, { cell: BIG, pose: 'sit', item: 'phone', shirt: 'navy', hair: 1, p: S.prog(lt, 0.05, 0.35) });
    desk(g, 600, FEET + 20, BIG, t);
  });
}

// 3. Табло: три поезда до утра, двое пассажиров и пёс смотрят вверх
function s3(g, lt, sc, t) {
  head(g, lt, sc, '03', 'ТАБЛО', 'Три поезда|до утра', { hi: 'Три' });
  panel(g, lt, 'РИС.03 - ТАБЛО', ['ПОЕЗДОВ:', '3']);
  S.view(g, { z: S.lerp(1, 1.05, S.eio(lt / 2.8)), fx: 540, fy: 1000 }, g => {
    g.fillStyle = '#16181C'; g.fillRect(100, 620, 880, 540); g.strokeStyle = '#34373D'; g.lineWidth = 8; g.strokeRect(100, 620, 880, 540);
    const ROWS = [['00:40', '2'], ['02:15', '1'], ['05:00', '3']];
    ROWS.forEach((r, i) => { const a = S.prog(lt, 0.15 + i * 0.35, 0.45 + i * 0.35); if (a <= 0) return; const y = 675 + i * 165;
      S.pixText(g, r[0], 140, y, 14, { color: '#FFB23B', p: a, seed: i + 2 });
      S.pixText(g, 'ПУТЬ ' + r[1], 950, y + 30, 9, { color: C.lime, p: a, seed: i + 7, align: 'right' }); });
    ground(g);
    S.person(g, 380, FEET, { cell: P, pose: 'stand', dir: -1, shirt: 'violet', hairStyle: 'long', item: 'case' });
    S.person(g, 560, FEET, { cell: P, pose: 'stand', dir: -1, shirt: 'green', bag: 'blue' });
    S.dog(g, 750, FEET, { cell: 13, pose: 'sit', col: 'rust', collar: 'blue' });
  });
}

// 4. Синий поезд прибывает на второй путь: поезд на всю ширину окна, под навесом двое ждут
function s4(g, lt, sc, t) {
  head(g, lt, sc, '04', 'ПРИБЫТИЕ', 'Синий поезд|прибывает', { hi: 'Синий' });
  panel(g, lt, 'РИС.04 - ПУТЬ 2', ['ПУТЬ:', '2']);
  const x = S.lerp(2000, 640, S.eo(S.prog(lt, 0, 2.0)));
  S.view(g, { z: 1.03, fx: 540, fy: 1200 }, g => {
    S.rails(g, 0, GY, 1080, { cell: 12 });
    S.train(g, x, GY, { cars: 2, col: 'blue', lit: 1, cell: BIG, num: '2', move: lt < 2, t });
    ground(g); canopy(g, -10);
    S.person(g, 430, FEET, { cell: P, pose: lt > 1.6 ? 'wave' : 'stand', t, shirt: 'pink', hairStyle: 'long' });
    S.person(g, 640, FEET, { cell: P, pose: 'stand', shirt: 'white', item: 'case', itemCol: 'navy' });
  });
}

// 5. Пассажиры с чемоданами выходят: взрослый, ребёнок, бабушка идут в центре окна, камера едет за ними
function s5(g, lt, sc, t) {
  head(g, lt, sc, '05', 'ПАССАЖИРЫ', 'Пассажиры|с чемоданами', { hiLine: 1 });
  panel(g, lt, 'РИС.05 - ВЫХОД', ['ВАГОН:', '2']);
  const walk = lt * 60;
  S.view(g, { z: 1.0, fx: 540, fy: 1400, px: -walk * 0.6 }, g => {
    S.rails(g, -300, GY, 1600, { cell: 12 });
    S.train(g, 560, GY, { cars: 2, col: 'blue', lit: 1, cell: BIG });
    ground(g); S.platform(g, -400, GY, 400, 200, { cell: 12 }); canopy(g, -10);
    S.crowd(g, 620 - walk, FEET, { n: 3, gap: 190, cell: P, pose: 'walk', t, dir: -1, kinds: ['adult', 'child', 'old'],
      each: i => [{ item: 'case', shirt: 'orange' }, { bag: 'red', shirt: 'yellow' }, { cane: true, dress: 'violet', hairStyle: 'bun' }][i] });
  });
}

// 6. Носильщик везёт тележку с багажом: крупный план, за ним вагон
function s6(g, lt, sc, t) {
  head(g, lt, sc, '06', 'НОСИЛЬЩИК', 'Носильщик|везёт багаж', { hiLine: 1 });
  panel(g, lt, 'РИС.06 - БАГАЖ', null);
  const x = S.lerp(380, 560, S.eio(lt / sc.d));
  S.view(g, { z: 1.0, fx: 540, fy: 1400, px: (x - 470) }, g => {
    S.rails(g, -200, GY, 1500, { cell: 12 });
    S.train(g, 700, GY, { cars: 2, col: 'blue', lit: 1, cell: BIG });
    ground(g); S.platform(g, 1080, GY, 400, 200, { cell: 12 }); canopy(g, -10); canopy(g, 1090);
    S.cart(g, x + 260, FEET, { cell: 18, bags: ['rust', 'blue', 'yellow', 'green'], move: true, t });
    S.person(g, x, FEET, { cell: BIG, pose: 'hold', shirt: 'orange', helmet: 'navy', t });
  });
}

// 7. Удар: сорок чемоданов за ночь (лаймовый фон, LED-число и 40 чемоданов точками)
function s7(g, lt, sc, t, theme) {
  const n = S.count(lt, 0.05, 0.8, 40);
  S.section(g, '07', 'ЗА НОЧЬ', 60, 300, lt, 0, { theme, line: false });
  S.pixText(g, String(n), 60, 380, 44, { color: C.ink, p: S.prog(lt, 0, 0.15), seed: 4 });
  g.font = S.F(500, 110); g.fillStyle = C.ink; g.fillText('чемоданов', 60, 820);
  for (let i = 0; i < 40; i++) { if (i >= n) break; const cx = 90 + (i % 10) * 92, cy = 930 + Math.floor(i / 10) * 140;
    g.fillStyle = C.ink; g.fillRect(cx + 22, cy, 24, 10); g.fillRect(cx, cy + 12, 70, 74); g.fillStyle = '#A6D82E'; g.fillRect(cx + 8, cy + 26, 54, 8); }
  S.person(g, 900, 840, { cell: 10, pose: 'hold', shirt: '#0A0B0D', pants: '#0A0B0D', skin: 0, helmet: '#0A0B0D', p: S.prog(lt, 0.2, 0.5) });
}

// 8. Вокзальный кот обходит платформу: кот крупно идёт по центру, за ним спящий пассажир и вагон
function s8(g, lt, sc, t) {
  head(g, lt, sc, '08', 'ОБХОД', 'Кот обходит|платформу', { hi: 'Кот' });
  panel(g, lt, 'РИС.08 - КОТ', ['ПЛАТФОРМА:', '2']);
  const x = S.lerp(300, 700, lt / sc.d);
  S.view(g, { z: 1.0, fx: 540, fy: 1400, px: (x - 500) * 0.6 }, g => {
    S.rails(g, -200, GY, 1500, { cell: 12 });
    S.train(g, 500, GY, { cars: 2, col: 'red', lit: 0, cell: BIG });
    ground(g); canopy(g, -10); canopy(g, 1090);
    S.bench(g, 820, 1490, { w: 260, cell: 14 });                                     // сидит: скамья и человек с одним cell и одним y
    S.person(g, 820, 1490, { cell: 14, pose: 'sit', shirt: 'sky', hair: 2, noEyes: true });
    S.cat(g, x, 1590, { cell: BIG, pose: 'walk', col: 'rust', t });
  });
}

// 9. Буфет на всю ширину окна: продавщица с чаем, двое пассажиров с чашками впереди
function s9(g, lt, sc, t) {
  head(g, lt, sc, '09', 'БУФЕТ', 'Горячий чай|в буфете', { hi: 'Горячий' });
  panel(g, lt, 'РИС.09 - БУФЕТ', null);
  S.view(g, { z: S.lerp(1.0, 1.05, S.eio(lt / 2.8)), fx: 540, fy: 1300 }, g => {
    S.cafe(g, 540, GY, { w: 840, h: 560, sign: 'БУФЕТ', cell: 14, col: 'beige' });
    S.person(g, 330, 1300, { cell: 14, pose: 'hold', item: 'cup', itemCol: 'white', shirt: 'white', hairStyle: 'bun', hair: 4 });
    steam(g, 440, 1110, t);
    ground(g);
    S.person(g, 470, FEET, { cell: P, pose: 'hold', item: 'cup', itemCol: 'white', shirt: 'navy', p: S.prog(lt, 0.4, 0.7) });
    S.person(g, 720, FEET, { cell: P, pose: 'hold', item: 'cup', itemCol: 'white', shirt: 'rust', hairStyle: 'long', dir: -1, p: S.prog(lt, 0.8, 1.1) });
    if (lt > 0.7) steam(g, 585, 1250, t); if (lt > 1.1) steam(g, 605, 1250, t + 0.4);
  });
}

// 10. Два жёлтых такси подъезжают ко входу, пассажиры выходят с чемоданом и псом
function s10(g, lt, sc, t) {
  head(g, lt, sc, '10', 'ВЫХОД В ГОРОД', 'Жёлтые такси|у входа', { hi: 'Жёлтые' });
  panel(g, lt, 'РИС.10 - ПЛОЩАДЬ', ['ТАКСИ:', '2']);
  S.view(g, { z: 1.0, fx: 540, fy: 1100, px: -lt * 10 }, g => {
    night(g, t, 0.6);
    S.station(g, 540, 1200, { w: 780, h: 420, lit: 1, sign: 'ВОКЗАЛ', clock: { h: 4, m: 30 }, cell: 13 });
    g.fillStyle = '#1C1E23'; g.fillRect(0, 1200, 1080, 400); g.fillStyle = '#5C5F66'; for (let x = 0; x < 1080; x += 140) g.fillRect(x + 20, 1290, 70, 10);
    [0, 1].forEach(i => { const x = S.lerp(1500 + i * 200, 300 + i * 460, S.eo(S.prog(lt, i * 0.3, 1.2 + i * 0.3))); S.car(g, x, 1420, { cell: 20, col: 'yellow', move: true, t }); });
    S.person(g, 420, FEET + 10, { cell: P, pose: 'walk', t, item: 'case', shirt: 'green', p: S.prog(lt, 1.2, 1.5) });
    S.person(g, 600, FEET + 10, { cell: P, pose: 'walk', t: t + 0.3, shirt: 'pink', hairStyle: 'long', bag: 'yellow', p: S.prog(lt, 1.4, 1.7) });
    S.dog(g, 770, FEET + 10, { cell: 12, pose: 'walk', col: 'white', t, dir: -1, p: S.prog(lt, 1.6, 1.9) });
  });
}

// 11. Рассвет: в пять утра уходит первая зелёная электричка, над ней розовое солнце и птицы
function s11(g, lt, sc, t) {
  head(g, lt, sc, '11', '05:00', 'Первая|электричка', { hi: 'Первая' });
  panel(g, lt, 'РИС.11 - РАССВЕТ', ['ВРЕМЯ:', '05:00']);
  const x = S.lerp(560, -1400, S.ein(S.prog(lt, 0.6, sc.d)));
  S.view(g, { z: S.lerp(1.0, 1.05, lt / sc.d), fx: 540, fy: 1200 }, g => {
    S.sun(g, 720, 860, { r: 200, col: 'pink', horizon: GY - 28 * BIG + 40, rise: S.eo(S.prog(lt, 0, 2.5)) });
    S.birds(g, t, { x: 520, y: 690, n: 5, rx: 300, ry: 50, cell: 8 });
    S.pixText(g, '05:00', 110, 600, 14, { color: '#FFB23B', p: S.prog(lt, 0.05, 0.3) });
    S.rails(g, 0, GY, 1080, { cell: 12 });
    S.train(g, x, GY, { cars: 2, col: 'green', stripe: 'yellow', cell: BIG, move: true, t, dir: -1 });
    ground(g);
    S.person(g, 640, FEET, { cell: P, pose: 'wave', t, shirt: 'orange', helmet: 'navy' });
  });
}

// 12. Финал: смена сдана. Вокзал утром, диспетчер и носильщик машут, кот сидит; название и строка
function s12(g, lt, sc, t) {
  S.wordmark(g, 'смена сдана', 540, 400, 130, S.prog(lt, 0.1, 0.7));
  S.kicker(g, 'вокзал не спал, а город уже просыпается', 80, 500, lt, 0.8, { size: 28 });
  panel(g, lt, 'РИС.12 - УТРО', ['СМЕНА:', 'СДАНА']);
  S.view(g, { z: S.lerp(1.08, 1.0, S.eo(lt / 1.5)), fx: 540, fy: 1200 }, g => {
    S.sun(g, 950, 650, { r: 70, col: 'pink' });
    S.station(g, 540, GY, { w: 720, h: 540, cell: 15, lit: 0, sign: 'ВОКЗАЛ', clock: { h: 5, m: 30 } });
    ground(g);
    S.person(g, 400, FEET, { cell: P, pose: 'wave', t, shirt: 'navy', item: 'phone' });
    S.person(g, 600, FEET, { cell: P, pose: 'wave', t: t + 0.4, shirt: 'orange', helmet: 'navy' });
    S.cat(g, 770, FEET, { cell: 12, pose: 'sit', col: 'rust' });
  });
}

const SCENES = [
  { bg: 'dark', fig: 'РИС.01 - ПОЛНОЧЬ', draw: s1 },
  { bg: 'dark', fig: 'РИС.02 - ДИСПЕТЧЕР', draw: s2 },
  { bg: 'dark', fig: 'РИС.03 - ТАБЛО', draw: s3 },
  { bg: 'dark', fig: 'РИС.04 - ПРИБЫТИЕ', draw: s4 },
  { bg: 'dark', fig: 'РИС.05 - ПАССАЖИРЫ', draw: s5 },
  { bg: 'dark', fig: 'РИС.06 - НОСИЛЬЩИК', draw: s6 },
  { bg: 'lime', fig: 'РИС.07 - ЗА НОЧЬ', draw: s7 },
  { bg: 'dark', fig: 'РИС.08 - КОТ', draw: s8 },
  { bg: 'dark', fig: 'РИС.09 - БУФЕТ', draw: s9 },
  { bg: 'dark', fig: 'РИС.10 - ТАКСИ', draw: s10 },
  { bg: 'dark', fig: 'РИС.11 - РАССВЕТ', draw: s11 },
  { bg: 'dark', fig: 'РИС.12 - УТРО', draw: s12 }
];

function draw(t, k) { S.frame(k, t, CUTS, SCENES, { tr: TRS }); }

function sound(s) {
  const P = (t, n, v, p) => s.play(t, n, v, { pitch: p || 1 });
  S.cutSounds(s, CUTS, TRS);
  [0.1, 2.9, 5.7, 8.5, 11.3, 14.1, 18.7, 21.7, 24.5, 27.3].forEach(t => { P(t, 'type', 0.08); P(t + 0.25, 'type', 0.07, 1.1); });
  P(1.0, 'pop_soft', 0.1); P(3.0, 'toggle_on', 0.1); P(6.0, 'tick', 0.1, 1.1); P(6.35, 'tick', 0.1, 1.2); P(6.7, 'tick', 0.1, 1.3);
  P(8.6, 'woodblock', 0.12, 0.7); P(10.2, 'notify', 0.1); P(12.0, 'pop_soft', 0.1); P(14.3, 'rim', 0.1, 0.8);
  P(16.85, 'counter', 0.14); P(17.7, 'woodblock', 0.15, 0.8); P(19.0, 'pop_soft', 0.09, 1.3); P(22.2, 'bubble', 0.1);
  P(24.6, 'click', 0.12, 0.8); P(25.0, 'click', 0.12, 0.9);
  P(27.5, 'sparkle', 0.1); P(28.5, 'toggle_off', 0.1); P(30.6, 'magic', 0.12); P(31.2, 'success', 0.14);
}
