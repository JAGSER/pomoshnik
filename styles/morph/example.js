// Демо «Пожарная часть: котёнок на дереве»: только MORPH и обычный canvas.
// Одна форма через весь ролик: сирена → окно-сцена (часть, город, перекрёсток, двор, лестница) → галочка → окно-сцена → сирена.
// Окно-сцена 960×960 по центру кадра, иллюстрация в своих координатах через M.view (камера: зум и проезд внутри окна).
const M = MORPH, P = M.P, C = M.C;
let TT = 0;

// подписи: [вход, уход, надзаголовок, заголовок (*ключ, _ неразрывно), {at: моменты слов}]
const CAPS = [
  [0.1, 2.3, 'пожарная часть', 'Сигнал *тревоги', { at: [0.2, 0.7] }],
  [2.45, 5.5, 'на сборы минута', 'Расчёт *выезжает', { at: [2.6, 3.1] }],
  [6.55, 9.5, 'по городу', '*Красная машина', { at: [6.7, 7.1] }],
  [9.65, 12.5, 'все уступают', 'Автобус *пропускает', { at: [9.8, 10.3] }],
  [12.65, 15.5, 'на месте за 7 минут', 'Котёнок *на_дереве', { at: [12.8, 13.3] }],
  [15.65, 18.3, 'выдвижная', 'Лестница *вверх', { at: [15.8, 16.3] }],
  [18.45, 20.9, 'аккуратно', 'Снимает *котёнка', { at: [18.6, 19.1] }],
  [21.05, 22.5, 'готово', '*Спасён', { at: [21.2] }],
  [22.65, 25.5, 'спасибо', 'Котёнок *дома', { at: [22.8, 23.3] }],
  [25.65, 28.5, 'вечером', 'Обратно *в_часть', { at: [25.8, 26.3] }],
  [28.65, 31.5, 'за день', '*6_вызовов', { at: [28.9] }],
  [31.65, 35, 'пожарная часть', 'Всегда *на_связи', { at: [31.8, 32.3] }],
];

// ---------- свои предметы темы в языке стиля: плоские скруглённые фигуры, цвета M.C, тень M.ground ----------
function wheel(g, x, y, r, t) { g.fillStyle = P.ink; g.beginPath(); g.arc(x, y, r, 0, M.PI2); g.fill(); g.fillStyle = '#B9B9B5'; g.beginPath(); g.arc(x, y, r * .42, 0, M.PI2); g.fill();
  g.strokeStyle = P.ink; g.lineWidth = r * .14; const a = t * 9; g.beginPath(); g.moveTo(x + Math.cos(a) * r * .38, y + Math.sin(a) * r * .38); g.lineTo(x - Math.cos(a) * r * .38, y - Math.sin(a) * r * .38); g.stroke(); }
// пожарная машина: якорь середина низа, w длина; o.lad 0…1 подъём лестницы, o.ext 0…1 выдвижение, o.dir ±1, o.flash мигалка
function truck(g, x, y, w, o = {}) {
  const h = w * .4, dir = o.dir || 1, t = o.t ?? TT, roll = o.roll ?? 0;
  g.save(); g.translate(x, y); M.ground(g, 0, 0, w * 1.05, .16); g.scale(dir, 1);
  // лестница на крыше: шарнир сзади, угол и длина
  const px = -w * .3, py = -h * .98;
  // o.aim [x, y] в координатах сцены: лестница встаёт точно к этой точке
  const A = o.aim ? [(o.aim[0] - x) * dir - px, o.aim[1] - y - py] : null, a1 = A ? Math.atan2(A[1], A[0]) : -58 * M.DEG, l1 = A ? Math.hypot(A[0], A[1]) : w * 1.25;
  const ang = M.lerp(0, a1, M.eio(o.lad || 0)), L = M.lerp(w * .62, l1, M.eio(o.ext || 0));
  g.save(); g.translate(px, py); g.rotate(ang);
  g.fillStyle = '#C9C8C2'; M.rr(g, -w * .02, -h * .1, L, h * .05, 4); g.fill(); M.rr(g, -w * .02, -h * .02, L, h * .05, 4); g.fill();
  g.fillStyle = '#A9A8A2'; for (let i = 0; i < 9; i++) { const xx = -w * .02 + (i + .5) * L / 9; g.fillRect(xx - 3, -h * .08, 6, h * .1); }
  g.restore();
  g.fillStyle = P.ink2; M.rr(g, px - w * .05, py - h * .04, w * .1, h * .1, 8); g.fill();
  // кузов и кабина
  g.fillStyle = o.col || C.red; M.rr(g, -w / 2, -h * .9, w * .7, h * .74, h * .1); g.fill();
  M.rr(g, w * .18, -h, w * .32, h * .84, h * .16); g.fill();
  g.fillStyle = '#CFE3F2'; M.rr(g, w * .27, -h * .9, w * .19, h * .3, 10); g.fill();
  g.fillStyle = P.white; g.fillRect(-w / 2, -h * .48, w * .97, h * .07);
  g.fillStyle = M.rgba('#000', .12); for (let i = 0; i < 3; i++) { M.rr(g, -w * .45 + i * w * .2, -h * .82, w * .16, h * .28, 8); g.fill(); }
  // мигалка
  const fl = o.flash === false ? 0 : (Math.sin(t * 14) > 0 ? 1 : 0);
  g.fillStyle = fl ? C.blue : '#6E95F2'; M.rr(g, w * .24, -h * 1.1, w * .09, h * .1, 6); g.fill();
  g.fillStyle = fl ? '#FF9E8A' : C.red; M.rr(g, w * .34, -h * 1.1, w * .09, h * .1, 6); g.fill();
  if (fl && o.flash !== false) { g.save(); g.globalAlpha = .18; g.fillStyle = C.blue; g.beginPath(); g.arc(w * .28, -h * 1.05, h * .35, 0, M.PI2); g.fill(); g.restore(); }
  g.fillStyle = C.warm; M.rr(g, w * .46, -h * .42, w * .04, h * .1, 3); g.fill();
  wheel(g, -w * .3, -h * .14, h * .2, roll); wheel(g, -w * .08, -h * .14, h * .2, roll); wheel(g, w * .32, -h * .14, h * .2, roll);
  g.restore();
}
// пожарная часть: три ворот, o.open 0…1 ворота поднимаются
function station(g, x, y, w, h, o = {}) {
  const x0 = x - w / 2; M.ground(g, x, y, w * 1.06);
  g.fillStyle = '#E06A50'; M.rr(g, x0, y - h, w, h, 14); g.fill();
  g.fillStyle = '#C9563E'; g.fillRect(x0, y - h, w, h * .08);
  M.sign(g, x, y - h * .84, 'ПОЖАРНАЯ ЧАСТЬ', { size: h * .07, bg: P.white, col: P.ink });
  for (let i = 0; i < 3; i++) { const gw = w * .27, gx = x0 + w * .05 + i * w * .31, gh = h * .58, op = M.cl((o.open ?? 0) * 1.4 - i * .2);
    g.fillStyle = P.ink2; M.rr(g, gx, y - gh, gw, gh, 10); g.fill();
    g.fillStyle = '#EDEBE6'; M.rr(g, gx, y - gh, gw, gh * (1 - op), 10); g.fill();
    g.fillStyle = M.rgba('#000', .08); for (let k = 1; k < 5; k++) if (k / 5 < 1 - op) g.fillRect(gx, y - gh + gh * k / 5, gw, 3); }
  g.fillStyle = '#CFE3F2'; for (let i = 0; i < 4; i++) { M.rr(g, x0 + w * .08 + i * w * .23, y - h * .7, w * .14, h * .08, 6); g.fill(); }
}
// сирена: купол на подставке, on 0…1 вращающийся свет
function siren(g, cx, cy, r, on, t) {
  if (on > .01) { g.save(); g.translate(cx, cy - r * .2); g.rotate(t * 5); g.globalAlpha = .28 * on; g.fillStyle = C.red;
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r * 2.4, -.35, .35); g.closePath(); g.fill(); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r * 2.4, Math.PI - .35, Math.PI + .35); g.closePath(); g.fill(); g.restore(); }
  g.fillStyle = M.mix('#B0362C', C.red, on); g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.lineTo(cx + r, cy + r * .1); g.lineTo(cx - r, cy + r * .1); g.closePath(); g.fill();
  g.fillStyle = M.rgba('#fff', .35); M.rr(g, cx - r * .55, cy - r * .7, r * .28, r * .55, r * .14); g.fill();
  g.fillStyle = '#3A3A3D'; M.rr(g, cx - r * 1.2, cy + r * .1, r * 2.4, r * .32, r * .12); g.fill();
}
// котёнок для рук: функция item для M.person
const kitten = (g, x, y) => M.cat(g, x + 6, y + 12, 34, { col: C.ginger, pose: 'sit', shadow: false });

// ---------- содержимое состояний формы (B: коробка формы; сцены рисуются в поле 960×960 через M.view) ----------
const sirenUI = (g, B, lt) => siren(g, B.cx, B.cy + 70, 150, 1, TT);
const sirenOff = (g, B, lt) => siren(g, B.cx, B.cy + 70, 150, 1 - M.eo(M.pr(lt, 1.2, 2.2)), TT);
// 2. часть: ворота поднимаются, трое бегут к машине
function sStation(g, B, lt) {
  M.view(g, B, g => {
    g.fillStyle = '#DDEBF7'; g.fillRect(-200, -200, 1400, 1040); M.cloud(g, 200, 150, 220); M.cloud(g, 760, 110, 160);
    g.fillStyle = '#D9D8D4'; g.fillRect(-200, 840, 1400, 400);
    station(g, 480, 840, 900, 600, { open: M.eo(M.pr(lt, .2, 1.4)) });
    if (lt > .9) truck(g, M.lerp(250, 290, M.eo(M.pr(lt, 1.6, 3))), 840, 420, { t: TT, roll: lt });
    const run = M.eo(M.pr(lt, .3, 2.6));
    M.people(g, M.lerp(980, 700, run), 900, 380, [
      { pose: 'run', shirt: C.navy, pants: C.navy, hat: C.yellow, dir: -1 },
      { pose: 'run', shirt: C.navy, pants: C.navy, hat: C.yellow, dir: -1 },
      { pose: 'run', shirt: C.navy, pants: C.navy, hat: C.yellow, dir: -1 }], { gap: .5, edge: '#D9D8D4' });
  }, { z: M.lerp(1.12, 1, M.eo(M.pr(lt, 0, 2.5))), fy: 520 });
}
// 3. островок: мигалка
const islandUI = (g, B, lt) => { const on = Math.sin(TT * 14) > 0; g.fillStyle = on ? C.blue : '#2A2A2D'; g.beginPath(); g.arc(B.cx - 40, B.cy, 22, 0, M.PI2); g.fill();
  g.fillStyle = on ? '#2A2A2D' : C.red; g.beginPath(); g.arc(B.cx + 40, B.cy, 22, 0, M.PI2); g.fill(); };
// 4. город: машина едет, дома уезжают назад (камера едет с машиной)
function sCity(g, B, lt) {
  const tx = 300 + lt * 260;
  M.view(g, B, g => {
    g.fillStyle = '#DDEBF7'; g.fillRect(tx - 1200, -200, 2400, 1200); M.sun(g, tx + 260 - lt * 20, 180, 70, { col: C.yellow });
    for (let i = -3; i < 9; i++) { const bx = i * 300 + 150; if (Math.abs(bx - tx) > 900) continue;
      if (i % 3 === 0) M.tower(g, bx, 700, 220, 520, { floors: 6, cols: 3, wall: [C.sky, C.beige, C.rose][((i % 3) + 3) % 3] || C.beige, win: '#FFFFFF', seed: i });
      else if (i % 3 === 1) M.house(g, bx, 700, 230, 300, { wall: C.beige, roof: C.brown });
      else M.tree(g, bx, 700, 300); }
    g.fillStyle = '#3A3A3D'; g.fillRect(tx - 1200, 700, 2400, 260); g.fillStyle = P.white;
    for (let i = -6; i < 12; i++) M.rr(g, i * 160, 826, 90, 12, 6), g.fill();
    truck(g, tx, 880, 520, { roll: lt * 4 });
  }, { fx: tx + 60, fy: 520, z: 1.05 });
}
// 5. перекрёсток: синий автобус и жёлтая машина прижимаются к обочине, пожарная проезжает
function sCross(g, B, lt) {
  const aside = M.eo(M.pr(lt, .2, 1.1)), tx = M.lerp(-350, 1300, M.eio(M.pr(lt, .4, 2.7)));
  M.view(g, B, g => {
    g.fillStyle = '#E8E7E3'; g.fillRect(-200, -200, 1400, 1300);
    g.fillStyle = '#3A3A3D'; g.fillRect(-200, 520, 1400, 420);
    g.fillStyle = P.white; for (let i = 0; i < 7; i++) { M.rr(g, -40 + i * 160, 720, 90, 12, 6); g.fill(); }
    M.tower(g, 150, 520, 240, 420, { floors: 5, cols: 3, wall: C.beige, win: '#CFE3F2' }); M.tree(g, 420, 520, 260); M.tower(g, 760, 520, 260, 470, { floors: 6, cols: 3, wall: C.sky, win: '#FFFFFF' });
    M.bus(g, 250, M.lerp(740, 640, aside), 560, { col: C.blue, num: '12' });
    M.car(g, 780, M.lerp(740, 650, aside), 300, { col: C.yellow });
    truck(g, tx, 900, 500, { roll: lt * 5 });
  }, { z: M.lerp(1, 1.06, lt / 3), fy: 560 });
}
// 6. двор: котёнок на ветке, девочка показывает, бабушка рядом
// двор: дом, дуб с длинной ветвью влево; на конце ветви котёнок. Вернёт точку ветви под котёнком
const BR = [700, 416, Math.PI + .45, 330];                     // ветвь: начало x, y, угол, длина
const CAT = [BR[0] + Math.cos(BR[2]) * BR[3] * .92, BR[1] + Math.sin(BR[2]) * BR[3] * .92];
function yard(g, lt, o = {}) {
  g.fillStyle = '#DDEBF7'; g.fillRect(-400, -400, 1800, 1300); M.cloud(g, 160, 120, 200); M.cloud(g, 880, 90, 150);
  M.house(g, 120, 900, 320, 480, { wall: P.white, roof: C.red });
  g.fillStyle = C.green; g.fillRect(-400, 900, 1800, 500); M.grass(g, -400, 906, 1800, { h: 34, col: C.dgreen });
  g.fillStyle = C.brown; g.save(); g.translate(BR[0], BR[1]); g.rotate(BR[2]); M.rr(g, 0, -13, BR[3], 26, 13); g.fill(); g.restore();
  M.tree(g, 760, 900, 760, { kind: 'oak' });
  if (!o.noCat) M.cat(g, CAT[0], CAT[1] - 6 + Math.sin(TT * 3) * 2, 150, { col: C.ginger, pose: 'sit' });
  return CAT;
}
function sYard(g, B, lt) {
  M.view(g, B, g => {
    yard(g, lt);
    M.person(g, 380, 950, 280, { kind: 'child', pose: 'wave', shirt: C.pink, dress: C.pink, hairStyle: 'long', hair: C.blond });
    M.person(g, 200, 950, 400, { kind: 'old', pose: 'stand', shirt: C.purple, item: 'cane' });
    M.dog(g, 600, 960, 200, { col: C.grey, pose: 'stand' });
  }, { z: M.lerp(1.0, 1.08, M.eo(M.pr(lt, 0, 3))), fx: 480, fy: 560 });
}
// 7. крупно: лестница поднимается к котёнку
function sLadder(g, B, lt) {
  M.view(g, B, g => {
    const c = yard(g, lt);
    truck(g, 200, 920, 540, { lad: M.pr(lt, .2, 1.2), ext: M.pr(lt, .9, 2.2), aim: [c[0] - 60, c[1] + 40] });
  }, { z: M.lerp(1.1, 1.3, M.eo(M.pr(lt, 0, 2.6))), fx: M.lerp(420, 360, M.eo(M.pr(lt, 0, 2.6))), fy: M.lerp(620, 520, M.eo(M.pr(lt, .6, 2.6))) });
}
// 8. пожарный на лестнице берёт котёнка
function sRescue(g, B, lt) {
  M.view(g, B, g => {
    const c = yard(g, lt, { noCat: lt > 1.0 });
    truck(g, 200, 920, 540, { lad: 1, ext: 1, aim: [c[0] - 60, c[1] + 40] });
    // пожарный поднимается по лестнице (от шарнира к верху) и берёт котёнка
    const p0 = [200 - 540 * .3, 920 - 540 * .4 * .98], p1 = [c[0] - 60, c[1] + 40], up = M.eio(M.pr(lt, 0, .9)) * .78;
    M.person(g, M.lerp(p0[0], p1[0], up) + 10, M.lerp(p0[1], p1[1], up) + 20, 300, { pose: lt > 1.0 ? 'hold' : 'walk', shirt: C.navy, pants: C.navy, hat: C.yellow, item: lt > 1.0 ? kitten : null, shadow: false });
  }, { z: M.lerp(1.35, 1.5, lt / 2.6), fx: 380, fy: 420 });
}
// 9. галочка
const okUI = (g, B, lt) => M.checkmark(g, B.cx, B.cy, 124, M.eo(M.pr(lt, .1, .42)), P.white, 20);
// 10. девочка обнимает котёнка, все машут пожарным
function sHome(g, B, lt) {
  M.view(g, B, g => {
    yard(g, lt, { noCat: true });
    M.person(g, 330, 950, 300, { kind: 'child', pose: 'hold', shirt: C.pink, dress: C.pink, hairStyle: 'long', hair: C.blond, item: kitten });
    M.person(g, 150, 950, 410, { kind: 'old', pose: 'wave', shirt: C.purple });
    M.person(g, 760, 950, 430, { pose: 'wave', shirt: C.navy, pants: C.navy, hat: C.yellow, dir: -1 });
    M.dog(g, 540, 960, 200, { col: C.grey, pose: 'stand' });
  }, { z: M.lerp(1.22, 1.12, M.eo(M.pr(lt, 0, 3))), fx: 460, fy: 680 });
}
// 11. вечер: машина возвращается, фонари загораются, солнце садится
function sEvening(g, B, lt) {
  const tx = M.lerp(1100, 380, M.eo(M.pr(lt, 0, 2.6)));
  M.view(g, B, g => {
    g.fillStyle = '#2A2F4A'; g.fillRect(-200, -200, 1400, 1300);
    M.sun(g, 760, M.lerp(470, 560, lt / 3), 90, { col: C.orange, rays: 0 }); M.stars(g, 0, 40, 960, 300, { n: 16, on: M.pr(lt, .5, 2.5) });
    for (let i = 0; i < 4; i++) M.tower(g, 90 + i * 260, 720, 200, 360 + (i % 2) * 120, { floors: 5, cols: 3, wall: '#3A3F5C', lit: (k, r) => M.pr(TT, 25.9 + r * 2, 26.2 + r * 2), seed: i });
    g.fillStyle = '#1E1E22'; g.fillRect(-200, 720, 1400, 400);
    [140, 480, 820].forEach((x, i) => M.lamp(g, x, 760, 300, { on: M.pr(lt, .4 + i * .3, .6 + i * .3) }));
    truck(g, tx, 900, 480, { dir: -1, roll: -lt * 4, flash: false });
  }, { z: 1.02, fy: 540 });
}
// 12. в части: команда пьёт чай, далматинец спит, доска считает вызовы
function sRest(g, B, lt) {
  M.view(g, B, g => {
    g.fillStyle = '#F4EEE4'; g.fillRect(-200, -200, 1400, 1300); g.fillStyle = '#E3D6C3'; g.fillRect(-200, 820, 1400, 400);
    M.board(g, 560, 110, 340, 260, { title: 'вызовов', lines: [] });
    M.roll(g, 730, 300, 120, M.count(TT, 28.7, 29.5, 0, 6), n => String(n), { col: '#F4F1E6', al: 'center', w: 700 });
    g.fillStyle = C.brown; M.rr(g, 160, 640, 520, 26, 12); g.fill(); g.fillRect(190, 660, 18, 170); g.fillRect(630, 660, 18, 170);
    [[220, C.navy], [420, C.navy], [610, C.navy]].forEach(([x, sh], i) => M.person(g, x, 830, 360, { pose: 'sit', shirt: sh, pants: C.navy, item: (g, hx, hy) => { g.fillStyle = P.white; M.rr(g, hx - 10, hy - 22, 22, 24, 5); g.fill(); }, ph: i, seat: '#6B4A33' }));
    M.dog(g, 820, 860, 220, { col: P.white, pose: 'sleep' });
    g.fillStyle = P.ink; [[790, 840], [840, 832], [870, 846]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 7, 0, M.PI2); g.fill(); });
  }, { z: M.lerp(1.3, 1.18, M.eo(M.pr(lt, 0, 3))), fx: 520, fy: 600 });
}

// ---------- одна форма через весь ролик ----------
const WIN = { x: 540, y: 1160, w: 960, h: 960, r: 64, elev: 1 };
const TL = M.timeline([
  [0, { x: 540, y: 1150, w: 560, h: 560, r: 'pill', fill: P.ink, elev: 1.2, draw: sirenUI, delay: 0, float: 10 }],
  [2.45, Object.assign({}, WIN, { fill: P.white, draw: sStation, delay: .1 })],
  [5.6, { y: 1120, w: 300, h: 92, r: 'pill', fill: P.ink, draw: islandUI, delay: .05, din: .15 }],
  [6.55, Object.assign({}, WIN, { fill: P.white, draw: sCity, delay: .1 })],
  [9.65, { w: 900, h: 900, draw: sCross, delay: .08 }],
  [12.65, Object.assign({}, WIN, { draw: sYard, delay: .08 })],
  [15.65, { w: 900, h: 1000, r: 80, draw: sLadder, delay: .06 }],
  [18.45, Object.assign({}, WIN, { draw: sRescue, delay: .06 })],
  [21.05, { y: 1130, w: 280, h: 280, r: 'pill', fill: P.ink, elev: 1.2, draw: okUI, delay: .06 }],
  [22.65, Object.assign({}, WIN, { fill: P.white, draw: sHome, delay: .1 })],
  [25.65, Object.assign({}, WIN, { fill: P.ink, draw: sEvening, delay: .1 })],
  [28.65, Object.assign({}, WIN, { fill: P.white, draw: sRest, delay: .1 })],
  [31.65, { x: 540, y: 1150, w: 560, h: 560, r: 'pill', fill: P.ink, elev: 1.2, draw: sirenOff, delay: .1 }],
]);
const HITS = TL.times.filter(x => x > 0);
// условное время вызова: 7 минут до приезда сжаты в 10 секунд ролика
const CLK = [[0, 0], [2.45, 0], [12.65, 420]];

function draw(t, k) {
  TT = t;
  const b = TL.at(t), g = M.begin(t, k, { dx: (540 - b.cx) * .05, dy: (1150 - b.cy) * .06 + Math.sin(t * .3) * 12 });
  M.floaters(g, t, { n: 3, a: .6, seed: 5 });
  M.cam(g, t, HITS, g => {
    M.hero(g, TL, t, { scale: M.lerp(.74, 1, M.spring(t + .02, 260, 17)) });
    M.burst(g, 540, 1130, t - 21.3, { r0: 180, r1: 270, n: 12 });
    M.burst(g, 540, 1150, t - 33.0, { r0: 300, r1: 400, n: 14 });
  }, { cy: 1150 });
  M.hud(g, t, { t0: 2.6, t1: 25.5, icon: 'clock', text: M.mmss(M.kf(CLK, t, M.eio)), label: 'в пути', steps: 4,
    step: M.track(t, [[0, 0], [6.55, 1], [12.65, 2], [21.05, 3]], 200, 22), done: M.eo(M.pr(t, 21.1, 21.5)) });
  M.captions(g, t, CAPS);
}

function sound(s) {
  M.cues(s, [
    [0.02, 'pop_soft', .14], [0.3, 'notify', .14], [1.1, 'notify', .12, 1.1], [2.45, 'bubble', .12], [2.7, 'woodblock', .1], [3.2, 'abacus', .1],
    [4.1, 'tick', .1], [5.6, 'bubble_down', .1], [5.7, 'toggle_on', .12], [6.55, 'bubble', .12, .9], [6.8, 'marimba_run', .1],
    [9.65, 'marimba_run', .11, 1.05], [10.0, 'tick', .1], [10.7, 'woodblock', .1], [12.65, 'bubble', .12], [13.2, 'pop_high', .1],
    [15.65, 'kalimba_run', .11], [16.2, 'counter', .1], [17.0, 'counter', .1, 1.1], [18.45, 'bubble', .11], [19.4, 'pop_high', .12],
    [21.05, 'bubble_down', .1], [21.3, 'success', .18], [22.65, 'bubble', .12], [23.2, 'woodblock', .1], [25.65, 'marimba_run', .11, .94],
    [26.3, 'toggle_on', .1], [28.65, 'bubble', .12], [28.8, 'odometer', .12], [31.65, 'kalimba_run', .13], [33.0, 'success3', .16],
  ]);
}
