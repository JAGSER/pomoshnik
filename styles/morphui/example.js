// video.js: «Прокат велосипедов в парке». Одна карточка в центре морфится в следующую на ключевых словах (120 BPM, доля 0,5 с).
// Карточка-сцена 940×1280 (y 900), внутри иллюстрация от центра карточки (видно x ±470, y ±640) и камера o.cam.
// Между сценами короткие интерфейсные островки только там, где в тексте оплата, итог, число. Курсора нет: тема не про приложение.
const M = MORF, C = M.C, pr = M.prog, eo = M.eo, eio = M.eio, lerp = M.lerp;
const SKY = '#DCEBF7', EVE = '#F7D9BF', NIGHT = '#14213D', PATH = '#EADFCB';

// ---------- свои предметы темы в языке стиля: плоские скруглённые фигуры цветами M.C, тень M.ground ----------
// киоск проката: якорь середина низа; o.worker: опции person для кассира в окне (или false), o.lit: свет в окне 0…1, o.on: гирлянда
function kiosk(x, y, o) {
  o = o || {}; const g = M.ctx(), w = 380, h = 470;
  M.ground(x, y, w * 1.15);
  M.rr(x - w / 2, y - h + 60, w, h - 60, 18); M.fill('teal');
  M.rr(x - w / 2 - 24, y - h + 20, w + 48, 56, 16); M.fill('navy');
  const n = 7, sw = (w + 48) / n, ay = y - h + 76;                                    // маркиза полосами
  for (let k = 0; k < n; k++) { g.beginPath(); g.moveTo(x - w / 2 - 24 + k * sw, ay); g.lineTo(x - w / 2 - 24 + (k + 1) * sw, ay); g.arc(x - w / 2 - 24 + (k + .5) * sw, ay, sw / 2, 0, Math.PI); g.closePath(); g.fillStyle = k % 2 ? '#FFFFFF' : C.yellow; g.fill(); }
  const wx = x - 150, wy = y - 360, ww = 300, wh = 170;                                // окно с кассиром
  M.rr(wx, wy, ww, wh, 12); g.fillStyle = M.mix('#CFE3F2', C.warm, o.lit || 0); g.fill();
  if (o.worker !== false) { g.save(); M.rr(wx, wy, ww, wh, 12); g.clip(); M.person(x - 40, y - 40, 300, Object.assign({ shirt: 'teal', cap: 'navy' }, o.worker)); g.restore(); }
  M.rr(wx - 20, wy + wh - 6, ww + 40, 24, 8); M.fill('wood');                           // прилавок
  M.rr(x - 150, y - 150, 300, 110, 14); M.fill(M.mix(C.teal, '#000000', .18));          // нижняя панель со значком колеса
  M.circ(x - 60, y - 95, 32); M.stroke('#FFFFFF', 8); M.circ(x + 60, y - 95, 32); M.stroke('#FFFFFF', 8);
  M.ln([[x - 60, y - 95], [x - 10, y - 140], [x + 60, y - 95]], '#FFFFFF', 8);
  M.sign(x, y - h - 10, 'Прокат', { bg: 'navy', size: 44 });
  if (o.on != null) M.garland(x - w / 2 - 20, y - h + 30, x + w / 2 + 20, y - h + 30, { n: 9, sag: 26, on: o.on });
}
// стойка с велосипедами: cols цвета, пустое место = null; x: центр, шаг step
function rack(x, y, cols, w, step) {
  const n = cols.length, x0 = x - (n - 1) * step / 2;
  M.ln([[x0 - w * .5, y - w * .32], [x0 + (n - 1) * step + w * .5, y - w * .32]], '#8C9097', 9);
  for (let k = 0; k < n; k++) { M.ln([[x0 + k * step, y], [x0 + k * step, y - w * .32]], '#8C9097', 7); if (cols[k]) M.bike(x0 + k * step, y, w, { col: cols[k], rider: false }); }
}
// предметы в руке (координаты человека, 1 ед. = рост/100): шлем и мороженое
const helmet = col => (x, y) => { const g = M.ctx(); g.beginPath(); g.arc(x + 8, y - 2, 10, Math.PI, 0); g.closePath(); g.fillStyle = M.cl(col); g.fill(); M.rr(x - 4, y - 3, 24, 3.5, 1.7); M.fill(col); };
const cone = (x, y) => { const g = M.ctx(); g.beginPath(); g.moveTo(x + 2, y - 4); g.lineTo(x + 12, y - 4); g.lineTo(x + 7, y + 10); g.closePath(); M.fill('wood'); M.circ(x + 7, y - 7, 6); M.fill('pink'); };
const bench = (x, y, w) => { M.rr(x - w / 2, y - 78, w, 16, 8); M.fill('wood'); M.rr(x - w / 2 + 16, y - 66, 12, 66, 6); M.fill('brown'); M.rr(x + w / 2 - 28, y - 66, 12, 66, 6); M.fill('brown'); };
const trees = (xs, y, h, col) => xs.forEach((x, k) => M.tree(x, y, h * (k % 2 ? .86 : 1), { kind: k % 3 === 2 ? 'oak' : 'leaf', col: col || (k % 2 ? 'leaf' : 'grass') }));
// семья: папа в оранжевом, мама в розовом платье, сын в жёлтом, рыжий пёс
const DAD = { shirt: 'orange', pants: 'navy' }, MOM = { dress: 'pink', hairStyle: 'long', hair: 'blond' }, KID = { kind: 'child', shirt: 'yellow', pants: 'blue', cap: 'red' };
const cam = (z0, z1, x0, x1, y0, y1, d) => (t, i) => { const p = eio(pr(t - i.t0, 0, d || 3)); return { z: lerp(z0, z1, p), x: lerp(x0, x1, p), y: lerp(y0, y1, p) }; };

// ---------- сцены (draw(t, i): lt = t - i.t0, координаты от центра карточки) ----------
// 1. хук: киоск проката открыт, велосипедистка уже едет через кадр
function sOpen(t, i) {
  const lt = t - i.t0;
  M.sun(-300, -470, 70); M.cloud(160, -500, 220); M.cloud(-80, -360, 150);
  trees([-430, -170, 330, 470], 180, 600);
  M.ctx().fillStyle = PATH; M.ctx().fillRect(-1400, 340, 2800, 150);
  kiosk(250, 340, { worker: { pose: 'wave', t } });
  rack(-200, 340, ['red', 'pink', 'yellow'], 190, 175);
  M.bike(lerp(-380, 640, lt / 3.2), 580, 360, { col: 'teal', t, rider: Object.assign({ hat: 'yellow' }, MOM, { dress: 'purple' }) });
  M.bird(-120, -520, 46, { t }); M.bird(-40, -560, 34, { t, ph: 1 });
}
// 2. синий автобус у ворот парка, из него выходит семья с собакой
function sBus(t, i) {
  const lt = t - i.t0, bx = lerp(-900, -170, eo(pr(lt, 0, 1.1))), walk = eo(pr(lt, 1.0, 3.0));
  M.tower(-330, 60, 230, 470, { floors: 6, cols: 3, wall: 'beige', seed: 2 }); M.house(-60, 60, 260, 330, { wall: '#FFFFFF', roof: 'red' }); M.tower(330, 60, 250, 520, { floors: 7, cols: 3, wall: 'sky2', seed: 4 });
  M.ctx().fillStyle = '#8C9097'; M.ctx().fillRect(-1400, 60, 2800, 250);
  M.car(lerp(700, -700, lt / 3), 170, 300, { col: 'yellow', dir: -1, t });
  M.bus(bx, 310, 620, { col: 'blue', num: '12', t: bx / 200 });
  M.ctx().fillStyle = '#E9E4DA'; M.ctx().fillRect(-1400, 310, 2800, 40);
  M.ln([[260, 360], [260, -60]], '#3A3F48', 12); M.ln([[470, 360], [470, -60]], '#3A3F48', 12); M.sign(365, -70, 'Парк', { bg: 'pine', size: 46 });
  const x0 = lerp(-160, 160, walk);
  M.people(x0, 520, 360, [Object.assign({ pose: walk > 0 && walk < 1 ? 'walk' : 'stand' }, DAD), Object.assign({ pose: walk < 1 ? 'walk' : 'wave' }, KID), Object.assign({ pose: walk > 0 && walk < 1 ? 'walk' : 'stand' }, MOM)], { gap: .5, t, edge: C.grass });
  M.dog(x0 + 270, 540, 150, { col: 'ginger', pose: walk > 0 && walk < 1 ? 'walk' : 'stand', t });
}
// 4. крупно: кассир протягивает шлем, сын берёт
function sHelmet(t, i) {
  const lt = t - i.t0, got = lt > 1.1;
  trees([-420, 440], 180, 640);
  M.board(-375, -250, 228, 200, { title: 'Цены', lines: [['Час', '150 ₽'], ['День', '600 ₽']], p: pr(lt, .2, 1.2), size: 26 });
  kiosk(100, 340, { worker: { pose: 'hold', item: got ? null : helmet('red'), t } });
  M.person(-60, 560, 270, Object.assign({ pose: 'hold', item: got ? helmet('red') : null, dir: 1 }, KID, { cap: null }));
  M.dog(-270, 580, 150, { col: 'ginger', pose: 'sit' });
}
// 5. три велосипеда: папа выкатывает красный, мама берёт розовый, сын прыгает у жёлтого
function sPick(t, i) {
  const lt = t - i.t0, out = eio(pr(lt, .3, 1.8));
  M.sun(330, -480, 70); M.cloud(-200, -470, 200);
  trees([-460, -190, 120, 400], 160, 560);
  M.ctx().fillStyle = PATH; M.ctx().fillRect(-1400, 330, 2800, 170);
  rack(0, 330, [null, null, null], 220, 230);                                           // стойка опустела: взяли все три
  const dx = lerp(-200, -280, out);
  M.person(dx - 20, 560, 360, Object.assign({ pose: out > 0 && out < 1 ? 'walk' : 'stand', t, ph: 1 }, DAD)); // папа за своим велосипедом
  M.bike(dx + 40, 580, 330, { col: 'red', rider: false });
  M.person(330, 580, 350, Object.assign({ pose: 'stand', dir: -1 }, MOM));
  M.bike(lerp(250, 300, out), 600, 320, { col: 'pink', rider: false, dir: -1 });
  M.person(40, 600 - Math.abs(Math.sin(t * 6)) * 26, 250, Object.assign({ pose: 'wave', t }, KID));
  M.bike(40, 620, 240, { col: 'yellow', rider: false });
}
// 6. по аллее: трое едут, пёс бежит рядом, камера едет с ними
function sRide(t, i) {
  const lt = t - i.t0, gx = lt * 240;
  M.sun(gx + 280, -470, 66); M.cloud(gx * .7 - 100, -470, 220);
  for (let k = -2; k < 10; k++) { const x = k * 330; if (Math.abs(x - gx) > 900) continue; M.tree(x, 200, k % 2 ? 520 : 600, { kind: k % 3 ? 'leaf' : 'oak', col: k % 2 ? 'leaf' : 'grass' }); M.lamp(x + 165, 330, 330, { on: 0 }); }
  M.ctx().fillStyle = PATH; M.ctx().fillRect(gx - 1400, 330, 2800, 220);
  M.bike(gx - 230, 440, 340, { col: 'red', t, rider: Object.assign({ hat: 'yellow' }, DAD) });
  M.bike(gx + 190, 450, 330, { col: 'pink', t, ph: 2, rider: Object.assign({ hat: 'pink' }, MOM) });
  M.bike(gx - 20, 560, 250, { col: 'yellow', t, rider: Object.assign({ hat: 'red' }, KID, { cap: null }) });
  M.dog(gx + 330, 580, 150, { col: 'ginger', pose: 'walk', t });
}
// 7. вдоль пруда: лодка, рыбак машет, утки, велосипедисты на берегу
function sPond(t, i) {
  const lt = t - i.t0;
  M.cloud(-250, -500, 220); M.cloud(260, -420, 160); M.bird(lerp(-300, 200, lt / 3), -330, 54, { t });
  trees([-440, -220, 20, 260, 470], 0, 520, 'pine');
  M.sea(0, 0, 2800, 330, { col: 'sea', t });
  M.boat(lerp(-80, 40, lt / 3), 200, 460, { col: 'red', t, crew: [{ pose: 'wave', shirt: 'green' }, { pose: 'sit', shirt: 'navy', dress: null }] });
  [[250, 120], [310, 140], [360, 128]].forEach(([x, y], k) => M.bird(x + Math.sin(t + k) * 10, y, k ? 38 : 56, { pose: 'sit', col: k ? 'yellow' : '#FFFFFF', dir: -1 }));
  M.ctx().fillStyle = PATH; M.ctx().fillRect(-1400, 330, 2800, 200);
  const bx = lerp(-520, 260, eo(pr(lt, 0, 2.8)));
  M.bike(bx, 470, 330, { col: 'pink', t, rider: Object.assign({ hat: 'pink' }, MOM) });
  M.bike(bx - 330, 480, 340, { col: 'red', t, rider: Object.assign({ hat: 'yellow' }, DAD) });
  M.bike(bx + 200, 560, 250, { col: 'yellow', t, rider: Object.assign({ hat: 'red' }, KID, { cap: null }) });
}
// 8. привал у кафе: сидят на скамейке, сын ест мороженое, пёс спит, велосипеды у дерева
function sCafe(t, i) {
  const lt = t - i.t0;
  M.cafe(-200, 300, 420, 470, { sign: 'Кафе', wall: '#F2EBDD' }); M.tree(300, 300, 720, { kind: 'oak' });
  M.bike(260, 320, 260, { col: 'red', rider: false }); M.bike(400, 330, 250, { col: 'pink', rider: false });
  bench(20, 560, 420);
  M.person(-110, 560, 360, Object.assign({ pose: 'sit', ph: 0 }, DAD));
  M.person(140, 560, 350, Object.assign({ pose: 'sit', dir: -1, ph: 1 }, MOM));
  M.person(20, 600, 240, Object.assign({ pose: 'hold', item: cone }, KID));
  M.dog(-270, 610, 160, { col: 'ginger', pose: 'sleep', t });
  M.bird(-40 + Math.sin(t * 2) * 6, -172, 50, { pose: 'sit', col: 'grey', dir: 1 });   // голубь на крыше кафе
}
// 10. вечер: велосипеды вернулись на стойку, фонари зажигаются, кассир машет, семья уходит
function sReturn(t, i) {
  const lt = t - i.t0, back = eio(pr(lt, .2, 1.4));
  M.sun(-260, lerp(-280, -160, lt / 3.5), 90, { col: 'orange' }); M.cloud(240, -460, 200, { col: '#FBEBDD' });
  trees([-470, -260, 300, 480], 180, 600, 'pine');
  M.ctx().fillStyle = PATH; M.ctx().fillRect(-1400, 330, 2800, 160);
  M.lamp(-380, 560, 420, { on: pr(lt, .6, .9) });
  rack(-220, 330, ['red', 'pink', null], 240, 175);
  kiosk(200, 330, { worker: { pose: 'wave', t }, lit: pr(lt, .5, 1) });
  M.bike(lerp(640, -45, back), 330, 240, { col: 'yellow', rider: false });              // последний велосипед закатывается на место
  const wx = lerp(-60, -360, eo(pr(lt, 1.2, 3.4)));
  M.people(wx, 600, 360, [Object.assign({ pose: 'wave', dir: -1, t }, DAD), Object.assign({ pose: 'walk', dir: -1, t }, KID), Object.assign({ pose: 'walk', dir: -1, t }, MOM)], { gap: .5, t, edge: C.grass });
  M.dog(wx + 300, 620, 150, { col: 'ginger', pose: 'walk', dir: -1, t });
}
// 12. финал: вечер в парке, гирлянда на киоске, звёзды, кот на крыше
function sNight(t, i) {
  const lt = t - i.t0;
  M.stars(-470, -640, 940, 420, { n: 30, on: pr(lt, .2, 2), t }); M.moon(-200, -380, 64);
  trees([-460, -230, 460], 180, 600, 'pine');
  M.ctx().fillStyle = '#3B4A5E'; M.ctx().fillRect(-1400, 330, 2800, 160);
  rack(-230, 330, ['red', 'pink', 'yellow'], 240, 175);
  kiosk(190, 330, { worker: { pose: 'stand' }, lit: 1, on: lerp(0, 9, pr(lt, .4, 1.6)) });
  M.cat(320, -165, 110, { col: 'ginger', pose: 'sit' });
  M.lamp(-380, 560, 420, { on: 1 });
}

// ---------- одна карточка через весь ролик: сцены и островки ----------
const SC = (t, fill, o) => ({ t, k: 'scene', w: 940, h: 1280, r: 44, y: 900, fill, o });
const S = [
  SC(0, SKY, { ground: [180, 'grass'], draw: sOpen, cam: cam(1.14, 1, 0, 0, 120, 60, 3), cap: { text: 'Прокат в парке', t0: .5 } }),                                   // 1
  SC(3.0, SKY, { ground: [310, 'grass'], draw: sBus, cam: cam(1.05, 1.1, -60, 120, 140, 180, 3), cap: { text: 'На автобусе', t0: 3.4 } }),                              // 2
  { t: 6.0, k: 'status', w: 660, h: 164, r: 82, y: 900, o: { label: 'Оплата', done: 6.8, doneLabel: 'Оплачено', badge: '150 ₽' } },                               // 3
  SC(7.5, SKY, { ground: [180, 'grass'], draw: sHelmet, cam: cam(1.28, 1.36, -40, -40, 120, 110, 3), cap: { text: 'Шлем каждому', t0: 7.9 } }),                     // 4
  SC(10.5, SKY, { ground: [160, 'grass'], draw: sPick, cam: cam(1.02, 1.12, 0, 0, 150, 200, 3), cap: { text: 'Три велосипеда', t0: 10.9 } }),                       // 5
  SC(13.5, SKY, { ground: [200, 'grass'], draw: sRide, cam: (t, i) => ({ z: 1.08, x: (t - i.t0) * 240, y: 130 }), cap: { text: 'По аллее', t0: 13.9 } }),           // 6
  SC(16.5, SKY, { ground: [0, 'grass'], draw: sPond, cam: cam(1.0, 1.08, 0, 40, 40, 100, 3), cap: { text: 'Вдоль пруда', t0: 16.9 } }),                              // 7
  SC(19.5, SKY, { ground: [300, 'grass'], draw: sCafe, cam: cam(1.22, 1.12, 0, 0, 180, 140, 3), cap: { text: 'Привал', t0: 19.9 } }),                               // 8
  { t: 22.5, k: 'toast', w: 900, h: 200, r: 32, y: 900, o: { title: 'Поездка: 2 часа', done: 23.1, sub: 'Велосипеды сданы', badge: '300 ₽' } },                   // 9
  SC(24.0, EVE, { ground: [180, 'grass'], draw: sReturn, cam: cam(1.0, 1.08, 0, -60, 90, 120, 3.5), cap: { text: 'Вечером обратно', t0: 24.4 } }),                  // 10
  { t: 27.5, k: 'count', w: 860, h: 500, r: 32, y: 900, o: { from: 0, to: 1240, t0: 27.65, t1: 28.7, label: 'поездок за лето' } },                                 // 11
  SC(29.5, NIGHT, { ground: [180, 'pine'], draw: sNight, cam: cam(1.25, 1.0, 40, 0, 60, 60, 4), cap: { text: 'Прокат в парке', t0: 30.2 } })                        // 12
];
const R = { scene: M.uiScene, status: M.uiStatus, toast: M.uiToast, count: M.uiCounter };

function draw(t, k) {
  M.begin(k, t);
  M.hero(t, S, R);
}

function sound(s) {
  M.cutSounds(s, [
    [0.1, 'scene'], [0.5, 'tick', .08], [3.0, 'morph'], [3.9, 'woodblock', .1], [4.6, 'tick', .08], [6.0, 'morph'], [6.8, 'done', .11],
    [7.5, 'morph'], [8.6, 'pop_soft', .1], [10.5, 'morph'], [11.0, 'click'], [12.0, 'tick', .08], [13.5, 'scene'], [14.5, 'kalimba_run', .1],
    [16.5, 'morph'], [17.4, 'bubble', .1], [19.5, 'morph'], [20.4, 'pop_soft', .09], [22.5, 'morph'], [23.1, 'notify'], [24.0, 'scene'],
    [24.7, 'toggle'], [25.1, 'toggle', .12, 1.1], [27.5, 'morph'], [27.65, 'roll'], [28.7, 'done', .1], [29.5, 'scene'], [30.2, 'kalimba_run', .1], [31.8, 'end']
  ]);
}
