// Пример стиля AGOF: «Городская библиотека: один вторник». 13 сцен за 34 с.
// Сквозные герои из темы: библиотекарь Анна (бирюзовая кофта, пучок, очки) и рыжий библиотечный кот Пиксель.
const A = AGOF, C = A.C;
const CUTS = [0, 2.8, 5.4, 8.0, 10.6, 13.2, 15.6, 18.2, 20.8, 23.4, 26.0, 28.8, 31.4]; // фразы и ключевые слова
const BGS = [C.cream, C.cream, C.cream, C.cream, C.sand, C.sand, C.sand, C.sand, C.sand, C.sand, C.cream, C.cream, C.yellow];
const GY = 1520, PY = 1660; // земля под зданием и линия ног людей на переднем плане
const LIB = { w: 32, fl: 3, cols: 4, sign: 'БИБЛИОТЕКА', wall: '#F1E3C6', roof: '#C8553D' }; // одно здание во всех сценах
const ANNA = { shirt: 'teal', hair: 'brown', style: 'bun', glasses: true, pants: 'navy' };
const OLD = { age: 'old', beard: true, glasses: true, hat: 'cap', hatCol: 'brown', shirt: 'beige', pants: 'brown' };
const CAT = 'ginger';
const P = (lt, a, d = 0.4) => A.sp((lt - a) / d);
// появление пружиной вокруг точки (x, y)
function pop(g, x, y, p, fn) { if (p <= 0) return; g.save(); g.translate(x, y); g.scale(p, p); g.translate(-x, -y); fn(); g.restore(); }
// улица: плитка от y до 1700
function street(g, y, c = '#E6CFA8') { g.fillStyle = c; g.fillRect(0, y, 1080, 1700 - y); g.fillStyle = A.shade(c, -0.12); g.fillRect(0, y, 1080, 8); for (let x = 48; x < 1080; x += 96) g.fillRect(x, y + 56, 8, 8); }
// пол зала: доски от y до 1700
function floor(g, y) { g.fillStyle = '#D8B587'; g.fillRect(0, y, 1080, 1700 - y); g.fillStyle = '#B98F5E'; g.fillRect(0, y, 1080, 10); for (let k = 0; k < 3; k++) g.fillRect(0, y + 50 + k * 44, 1080, 4); }
// окно в стене зала (свой пиксельный предмет)
const win = (g, x, y, s, night) => A.pix(g, x, y, s, ['ffffffffff', 'fggggfgggf', 'fggggfgggf', 'fhgggfhggf', 'fggggfgggf', 'ffffffffff', 'ffffffffff', 'fggggfgggf', 'fggggfgggf', 'fggggfgggf', 'ffffffffff'], { f: '#FFFFFF', g: night ? '#2B3A67' : '#BFE3F7', h: '#FFFFFF' });
// стойка для велосипедов (свой предмет)
const rack = (g, x, y, s) => A.pix(g, x, y, s, ['.kkk...kkk...kkk.', 'k...k.k...k.k...k', 'k...k.k...k.k...k', 'kkkkkkkkkkkkkkkkk'], { k: '#5B6470' });
// ночная карточка: тёмное небо со звёздами внутри скруглённой рамки, рисование внутри fn
function night(g, t, fn) { g.save(); A.rr(g, 40, 560, 1000, 1140, 32); g.fillStyle = '#1F2747'; g.fill(); g.clip(); A.stars(g, t, 60, 580, 960, 520, { n: 34, seed: 5, s: 6 }); g.fillStyle = '#3B3F5C'; g.fillRect(40, GY + 40, 1000, 200); fn(); g.restore(); }

// 1. Хук: библиотека во весь кадр, часы бьют 9, двери открываются, Анна машет, кот на ступенях
function s1(g, lt, t) {
  A.sun(g, 930, 640, { s: 12, t, rays: true }); A.cloud(g, 170, 640, { s: 12 });
  street(g, GY);
  A.hall(g, 540, GY, Object.assign({ s: 22, open: A.eo(A.pr(lt, 0.9, 1.5)) }, LIB));
  A.clock(g, 100, 940, { s: 10, r: 7, h: 8, m: 58 + 2 * A.eo(A.pr(lt, 0.2, 0.9)), pole: 52 });
  A.cat(g, 830, GY - 30, { s: 14, col: CAT, t });
  A.dog(g, 200, PY, { s: 18, col: 'white', pose: 'sit', t });
  A.person(g, 360, PY, Object.assign({ s: 24, t, pose: 'stand', item: 'book', itemCol: 'gray' }, OLD));
  pop(g, 620, PY, P(lt, 1.2), () => A.person(g, 620, PY, Object.assign({ s: 24, t, pose: 'wave' }, ANNA)));
  A.head(g, 'Библиотека *в 9 утра*', t, 0.05);
}
// 2. Крупно у входа: дедушка с белым псом идёт к дверям, Анна встречает
function s2(g, lt, t) {
  const go = A.eio(A.pr(lt, 0, 1.6)), x = A.mix(250, 450, go), walk = go < 1;
  g.save(); A.view(g, { z: 1.45, fx: 560, fy: PY, clip: [540, 1700] });
  street(g, GY); A.hall(g, 540, GY, Object.assign({ s: 22, open: 1 }, LIB));
  A.person(g, 720, PY, Object.assign({ s: 24, t, pose: 'wave', dir: -1 }, ANNA));
  A.dog(g, x - 170, PY, { s: 18, col: 'white', pose: walk ? 'walk' : 'sit', t });
  A.person(g, x, PY, Object.assign({ s: 24, t, pose: walk ? 'walk' : 'stand', item: 'book', itemCol: 'gray' }, OLD));
  g.restore();
  A.head(g, 'Первым приходит *дедушка*', t, CUTS[1] + 0.05);
}
// 3. Синий автобус №5 подъезжает к остановке, выходят три студента с рюкзаками
function s3(g, lt, t) {
  A.cloud(g, 860, 640, { s: 10 });
  street(g, 1230); A.hall(g, 330, 1238, Object.assign({ s: 14 }, LIB)); A.tower(g, 840, 1238, { s: 14, fl: 6, cols: 4, wall: '#E9D8BC' }); A.tree(g, 640, 1238, { s: 12 });
  g.fillStyle = '#8E8A86'; g.fillRect(0, 1270, 1080, 300); g.fillStyle = '#FFFFFF'; for (let x = 20; x < 1080; x += 160) g.fillRect(x, 1414, 80, 10);
  street(g, 1570);
  const arr = A.eo(A.pr(lt, 0, 1.1)), bx = A.mix(1500, 620, arr);
  A.bus(g, bx, 1540, { s: 20, col: 'blue', num: '№5', pax: arr < 1 ? 3 : 0, dir: -1 });
  A.stop(g, 150, PY, { s: 16, num: '5', col: 'green' });
  [0, 1, 2].forEach((j) => { const t0 = 1.15 + j * 0.3, p = A.pr(lt, t0, t0 + 1.2); if (lt < t0) return;
    A.person(g, A.mix(330, 420 + j * 220, A.eo(p)), PY, { s: 22, t, ph: j * 0.4, pose: p < 1 ? 'walk' : 'stand', j: j + 1, bag: ['orange', 'red', 'violet'][j], style: j === 1 ? 'long' : 'short' }); });
  A.head(g, '*Синий автобус* №5', t, CUTS[2] + 0.05);
}
// 4. Кто-то приезжает на велосипеде к стойке у входа
function s4(g, lt, t) {
  A.sun(g, 900, 660, { s: 10, t }); street(g, 1480);
  A.hall(g, 540, 1480, Object.assign({ s: 18 }, LIB)); A.tree(g, 110, 1480, { s: 14 }); A.tree(g, 975, 1480, { s: 14, kind: 'oak' });
  rack(g, 820, PY, 14); A.bike(g, 740, PY, { s: 16, rider: false, col: 'green' }); A.bike(g, 900, PY, { s: 16, rider: false, col: 'yellow' });
  const go = A.eo(A.pr(lt, 0, 1.4));
  A.bike(g, A.mix(-260, 400, go), PY, { s: 26, t: go < 1 ? t : 0, col: 'red', shirt: 'violet', hat: 'helmet', hatCol: 'yellow' });
  A.head(g, 'Кто-то *на велосипеде*', t, CUTS[3] + 0.05);
}
// 5. Внутри: стеллажи заполняются книгами, счётчик доходит до 12 000, кот на стеллаже
function s5(g, lt, t) {
  floor(g, 1560);
  [200, 540, 880].forEach((x, j) => A.shelf(g, x, 1560, { s: 20, w: 16, rows: 7, seed: 3 + j * 5, n: A.eo(A.pr(lt, 0.05 + j * 0.12, 0.9 + j * 0.12)) }));
  pop(g, 960, 680, P(lt, 0.6), () => A.cat(g, 960, 680, { s: 12, col: CAT, t }));
  A.person(g, 540, PY, Object.assign({ s: 24, t, pose: 'hold', item: 'book', itemCol: 'red' }, ANNA));
  A.head(g, 'Внутри *' + A.count(12000 * A.eo(A.pr(lt, 0.3, 1.3))) + '* книг', t, CUTS[4] + 0.05);
}
// 6. Крупно: красная книга сама выезжает с полки и летит Анне в руки, часы отсчитывают минуту
function s6(g, lt, t) {
  const fly = A.eio(A.pr(lt, 0.5, 1.3)), got = fly >= 1;
  g.save(); A.view(g, { z: 1.6, fx: 300, fy: PY, clip: [540, 1700] });
  floor(g, 1560); A.shelf(g, 330, 1560, { s: 20, w: 16, rows: 7, seed: 8 });
  A.person(g, 560, PY, Object.assign({ s: 24, t, pose: got ? 'read' : 'stand', itemCol: 'red' }, ANNA));
  if (!got) { const x = A.mix(370, 530, fly), y = A.mix(1180, 1460, fly) - Math.sin(fly * Math.PI) * 160; A.pix(g, x, y, 12, ['rrrrrrrr', 'rwwwwwwr', 'rrrrrrrr'], { r: 'red', w: '#F4EBD0' }); }
  g.restore();
  A.clock(g, 900, 800, { s: 12, r: 7, h: 10, m: 15 + A.eo(A.pr(lt, 0, 1.4)) * 1 });
  A.head(g, 'Нужная книга *за минуту*', t, CUTS[5] + 0.05);
}
// 7. Читальный зал: двое читают за столами с зелёными лампами, табличка «Тихо», кот спит
function s7(g, lt, t) {
  win(g, 230, 1180, 24); win(g, 850, 1180, 24); A.clock(g, 540, 720, { s: 10, r: 6, h: 10, m: 30 });
  pop(g, 540, 960, P(lt, 0.2), () => A.board(g, 390, 880, 300, 130, ['Тихо'], { kind: 'wood', size: 70 }));
  floor(g, 1560);
  [[280, 'violet', 'long'], [800, 'orange', 'short']].forEach(([x, sh, st], j) => { A.person(g, x - 20, 1580, { s: 28, t, pose: 'sit', item: 'book', itemCol: j ? 'blue' : 'green', shirt: sh, style: st, j }); A.table(g, x, 1640, { s: 26, w: 16, lamp: true, books: j + 1 }); });
  A.cat(g, 540, 1680, { s: 14, col: CAT, pose: 'sleep', zzz: true, t });
  A.head(g, 'В зале *тихо*', t, CUTS[6] + 0.05);
}
// 8. Занятие для детей: Анна читает, на доске пишется «Сказки про кота», трое детей на ковре
function s8(g, lt, t) {
  A.board(g, 120, 640, 840, 420, ['Сказки', 'про кота'], { kind: 'chalk', n: 16 * A.pr(lt, 0.3, 1.4), size: 104 });
  floor(g, 1560); g.fillStyle = '#E5484D'; g.fillRect(90, 1600, 720, 60); g.fillStyle = '#F49AB5'; g.fillRect(110, 1612, 680, 8);
  A.person(g, 880, PY, Object.assign({ s: 28, t, pose: 'read', dir: -1, itemCol: 'red' }, ANNA));
  [[200, 'cheer', 'yellow'], [420, 'wave', 'pink'], [640, 'stand', 'green']].forEach(([x, pose, sh], j) => pop(g, x, PY, P(lt, 0.15 + j * 0.15), () => A.person(g, x, PY, { s: 26, age: 'kid', t, ph: j * 0.5, pose, shirt: sh, style: j === 1 ? 'long' : j === 2 ? 'curly' : 'short', j })));
  A.head(g, '*Занятие* для детей', t, CUTS[7] + 0.05);
}
// 9. Крупно: рыжий кот Пиксель заходит и садится между детьми
function s9(g, lt, t) {
  const go = A.eo(A.pr(lt, 0, 1.3));
  g.save(); A.view(g, { z: 1.6, fx: 540, fy: PY, clip: [540, 1700] });
  A.shelf(g, 540, 1560, { s: 14, w: 30, rows: 5, seed: 6 }); floor(g, 1560); g.fillStyle = '#E5484D'; g.fillRect(-100, 1600, 1280, 60);
  A.person(g, 230, PY, { s: 22, age: 'kid', t, pose: 'cheer', shirt: 'yellow', j: 0 });
  A.person(g, 850, PY, { s: 22, age: 'kid', t, ph: 0.5, pose: 'wave', shirt: 'pink', style: 'long', dir: -1, j: 1 });
  A.cat(g, A.mix(1150, 560, go), PY, { s: 18, col: CAT, pose: go < 1 ? 'walk' : 'sit', t, dir: -1 });
  g.restore();
  A.head(g, 'Кот *Пиксель* слушает', t, CUTS[8] + 0.05);
}
// 10. Выдача: Анна за столом, стопка растёт, трое читателей в очереди, счётчик до 48
function s10(g, lt, t) {
  A.shelf(g, 260, 1560, { s: 18, w: 16, rows: 7, seed: 11 }); A.shelf(g, 820, 1560, { s: 18, w: 16, rows: 7, seed: 13 }); floor(g, 1560);
  A.person(g, 300, 1560, Object.assign({ s: 24, t, pose: 'hold', item: 'book', itemCol: 'blue' }, ANNA));
  A.table(g, 330, PY, { s: 22, w: 22 });
  A.books(g, 470, PY - 7 * 22, { s: 14, n: 12 * A.eo(A.pr(lt, 0.2, 1.4)) });
  [[660, 'green'], [810, 'pink'], [960, 'orange']].forEach(([x, sh], j) => A.person(g, x, PY, { s: 22, t, pose: 'hold', item: 'book', itemCol: ['gold', 'violet', 'teal'][j], shirt: sh, dir: -1, j: j + 2, age: j === 2 ? 'old' : 'adult', style: j === 1 ? 'long' : 'short' }));
  A.head(g, 'Выдано *' + Math.round(48 * A.eo(A.pr(lt, 0.3, 1.4))) + '* книг', t, CUTS[9] + 0.05);
}
// 11. Вечер: окна гаснут по одному, фонари горят, Анна уезжает на велосипеде
function s11(g, lt, t) {
  night(g, t, () => {
    A.moon(g, 900, 700, { s: 10 });
    A.hall(g, 540, GY + 40, Object.assign({ s: 20, open: 0, lit: 1 - A.pr(lt, 0.3, 1.8) }, LIB));
    A.lamp(g, 110, PY, { s: 14, on: 1 }); A.lamp(g, 970, PY, { s: 14, on: 1 });
    A.bike(g, A.mix(560, 1250, A.eio(A.pr(lt, 1.5, 2.8))), PY, { s: 18, t, col: 'red', shirt: 'teal', hair: 'brown' });
  });
  A.head(g, 'Вечером окна *гаснут*', t, CUTS[10] + 0.05);
}
// 12. Крупно: кот Пиксель остаётся на ступенях сторожить и засыпает
function s12(g, lt, t) {
  night(g, t, () => {
    g.save(); A.view(g, { z: 1.7, fx: 540, fy: GY + 40 });
    A.hall(g, 540, GY + 40, Object.assign({ s: 20, open: 0, lit: 0 }, LIB));
    A.cat(g, 660, GY + 40, { s: 20, col: CAT, pose: lt < 1.2 ? 'sit' : 'sleep', zzz: lt >= 1.2, t });
    g.restore();
  });
  A.head(g, 'Кот *на посту*', t, CUTS[11] + 0.05);
}
// 13. Финал на жёлтом: библиотека, Анна, ребёнок, дедушка и кот машут
function s13(g, lt, t) {
  A.sun(g, 930, 640, { s: 10, col: 'white', t, rays: true }); A.cloud(g, 150, 650, { s: 10 }); street(g, 1480);
  A.hall(g, 540, 1480, Object.assign({ s: 18, open: 1 }, LIB));
  [[330, ANNA, 'wave'], [540, { age: 'kid', shirt: 'yellow', j: 0 }, 'cheer'], [750, OLD, 'wave']].forEach(([x, look, pose], j) => pop(g, x, PY, P(lt, 0.1 + j * 0.12), () => A.person(g, x, PY, Object.assign({ s: 22, t, ph: j * 0.3, pose }, look))));
  pop(g, 920, PY, P(lt, 0.5), () => A.cat(g, 920, PY, { s: 14, col: CAT, t }));
  A.head(g, 'До встречи *в среду*', t, CUTS[12] + 0.05, { keyBg: 'white' });
}
const SC = [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13];
function draw(t, k) {
  const g = k.g, { i, lt, dur } = A.scene(t, CUTS), last = i === CUTS.length - 1;
  g.fillStyle = BGS[i]; g.fillRect(0, 0, 1080, 1920);
  g.save(); A.cam(g, lt, 540, 1100, 0.5); g.globalAlpha = A.out(lt, dur, last);
  SC[i](g, lt, t);
  g.restore();
}
function sound(s) {
  A.cutSounds(s, CUTS, 'marimba_run', 0.12);
  s.play(0.9, 'marimba', 0.14); s.play(1.2, 'pop_high', 0.1); s.play(2.9, 'woodblock', 0.08); s.play(4.2, 'pop_soft', 0.08);
  s.play(5.5, 'drop', 0.08); [6.6, 6.9, 7.2].forEach((x) => s.play(x, 'pop_soft', 0.07)); s.play(8.4, 'kalimba_run', 0.1); s.play(9.5, 'click', 0.1);
  s.play(10.9, 'odometer', 0.1); s.play(13.7, 'pop_high', 0.1); s.play(14.5, 'bubble', 0.1); s.play(15.9, 'tick', 0.06);
  [18.5, 18.8, 19.1, 19.4].forEach((x) => s.play(x, 'type', 0.07)); s.play(21.0, 'pop_soft', 0.08); s.play(22.2, 'kalimba', 0.1);
  s.play(23.7, 'counter', 0.1); s.play(26.4, 'toggle_off', 0.08); s.play(27.5, 'toggle_off', 0.08); s.play(30.0, 'bubble_down', 0.08);
  s.play(31.6, 'ta_da', 0.12); s.play(32.2, 'success3', 0.08);
}
