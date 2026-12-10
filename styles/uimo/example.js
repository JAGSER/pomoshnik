// Пример стиля UIM: «Первое сентября: дорога в школу». 13 сцен за 34 с (+ одна серия из 3 слов-перебивок).
// Композиция каждой предметной сцены: одно огромное слово сверху (shot: центр y 330, кегль 240, цветная точка), под ним крупная
// картинка прямо на цветном фоне сцены: земля GY 1540, полоса земли до y 1690, всё выше низа слова + 60 обрезается, слово рисуется последним.
// Взрослый h 380–400 (крупный план 600–640), ребёнок h 250–280 (крупно 380–400), автобус s 760, дома и башни верхом до y 700–860.
// Сквозные герои: Маша (жёлтое платье, оранжевый рюкзак), мама в бирюзовом, рыжий пёс.
const U = UIM, C = U.C, TH = U.TH, GY = U.GY;
// склейки: 0 сентябрь | 2.8 рюкзак | 5.4 автобус | 8.2 цветы | 10.8 серия шум/смех/музыка | 12.3 школа | 15.0 линейка | 17.8 звонок
//          20.4 голуби | 23.0 мама | 25.6 класс | 28.4 домой | 31.0 ура (финал)
const CUTS = [0, 2.8, 5.4, 8.2, 10.8, 12.3, 15.0, 17.8, 20.4, 23.0, 25.6, 28.4, 31.0, 34];
const THEMES = ['light', 'blue', 'orange', 'lime', null, 'paper', 'ink', 'teal', 'blue', 'orange', 'paper', 'ink', 'lime'];
const CYC = ['teal', 'orange', 'lime'];                      // фоны серии слов (антиква, гротеск, узкий)
const CAPS = ['1 СЕНТЯБРЯ · УТРО', null, null, null, null, 'ШКОЛЬНЫЙ ДВОР · 8:30', null, null, null, null, 'ПЕРВЫЙ УРОК', 'ДЕНЬ · ДОРОГА ДОМОЙ', null];
const MASHA = { age: 'kid', dress: '#F8D877', shirt: '#F8D877', hair: U.HAIR[2], hs: 'long', skin: U.SKIN[0] };       // сквозной герой
const MOM = { shirt: C.teal, pants: C.navy, hair: U.HAIR[1], hs: 'bun', skin: U.SKIN[0] };
const DOG = '#D9822B';
const KIDS = ['#E8577A', C.blue, '#7FB843', C.orange, '#FFFFFF', C.teal];
const themeAt = S => (S.i === 4 ? CYC[U.cycle(S.u, 0.5, 3)] : THEMES[S.i]);
const sh = (g, u, th, text, fn, o) => U.shot(g, u, text, fn, Object.assign({ th, word: { dot: th.dot } }, o || {}));
// фон-город: башни (верх y 700–760), dx сдвиг для проезда
function city(g, wall, lit, dx = 0, night) {
  [[150, 3, 10], [520, 4, 9], [900, 3, 10]].forEach(([x, c, r], j) =>
    U.tower(g, ((x + dx) % 1400 + 1400) % 1400 - 160, GY, c, r, { wall, lit, night, cw: 84, ch: 84, seed: j * 5 }));
}

// 0. сентябрь: двор с домами и башнями, мама и Маша выходят, рыжий пёс бежит впереди, падают листья
function s0(g, u, th, S, t) {
  sh(g, u, th, 'сентябрь', g => {
    city(g, '#DCDDF5', 0.2);
    [[200, 330, 600, C.orange], [880, 330, 600, C.teal]].forEach(([x, w, h, roof]) => U.house(g, x, GY, w, h, { roof, wall: '#FFFFFF' }));
    U.tree(g, 540, GY, 560, { col: '#E0662B', t });
    U.ground(g, GY, { th });
    U.pop(g, u, 0.02, 520, GY, g => {
      const x = 330 + u * 50;
      U.person(g, x, GY + 70, Object.assign({ h: 390, pose: 'walk', t, dir: 1 }, MOM));
      U.person(g, x + 150, GY + 70, Object.assign({ h: 260, pose: 'walk', t: t + 0.3, dir: 1, bag: C.orange }, MASHA));
      U.dog(g, x + 400, GY + 70, 250, { col: DOG, pose: 'run', t });
    });
    U.leaves(g, t, 80, 1000, 520, 1540, { n: 9, s: 22 });
  });
}
// 1. рюкзак: крупный план, мама надевает Маше новый оранжевый рюкзак, в окне сидит кот
function s1(g, u, th, S, t) {
  sh(g, u, th, 'рюкзак', g => {
    U.house(g, 540, GY, 900, 1000, { wall: '#FFFFFF', roof: C.orange, door: C.teal });
    U.cat(g, 290, 1257, 150, { col: '#5B6472', pose: 'sit', t });
    U.ground(g, GY, { th });
    U.person(g, 740, GY + 60, Object.assign({ h: 620, pose: 'hold', t, dir: -1 }, MOM));
    const P = U.person(g, 400, GY + 60, Object.assign({ h: 400, pose: 'stand', t, dir: 1 }, MASHA));
    U.pop(g, u, 0.3, 322, 1480, g => U.backpack(g, 322, 1480, 170, { col: C.orange }));
  }, { z: 1.0, push: 0.012 });
}
// 2. автобус: жёлтый автобус подъезжает к остановке, дети на тротуаре машут
function s2(g, u, th, S, t) {
  sh(g, u, th, 'автобус', g => {
    city(g, '#FFB89C', 0.15, 40);
    U.road(g, GY - 140, { h: 140, t: u, speed: 0, dash: false });
    U.ground(g, GY, { th });
    U.sign(g, 140, GY - 140, 470, 'Остановка', { size: 32 });
    const bx = U.lerp(1320, 610, U.eo(u / 0.9));
    U.bus(g, bx, GY - 30, 760, { col: '#F8D877', num: '7', people: true, dir: -1, t: Math.min(u, 0.9) });
    U.pop(g, u, 0.05, 560, 1650, g => {
      U.person(g, 360, 1650, Object.assign({ h: 290, pose: 'wave', t, dir: 1, bag: C.orange }, MASHA));
      U.person(g, 560, 1650, { age: 'kid', h: 285, pose: 'stand', shirt: C.blue, cap: C.ink, t, dir: 1, bag: '#7FB843' });
      U.person(g, 760, 1650, { age: 'kid', h: 280, pose: 'wave', dress: '#E8577A', shirt: '#E8577A', hair: U.HAIR[0], t: t + 0.4, dir: -1 });
    });
  });
}
// 3. цветы: цветочный ларёк, мама показывает, Маша берёт букет (появляется на слове)
function s3(g, u, th, S, t) {
  sh(g, u, th, 'цветы', g => {
    U.shop(g, 540, GY, 820, 790, { sign: 'Цветы', awning: C.orange, door: C.teal });
    [[150, [C.orange, '#FFFFFF']], [930, ['#F7A3C0', '#F8D877']]].forEach(([x, cols]) => {
      U.box(g, x - 60, GY - 130, 120, 130, 14, C.blue); [-30, 0, 30].forEach(d => U.flowers(g, x + d, GY - 120, 170, { cols, wrap: C.blue }));
    });
    U.ground(g, GY, { th });
    U.person(g, 680, GY + 70, Object.assign({ h: 400, pose: 'point', t, dir: -1 }, MOM));
    const P = U.person(g, 420, GY + 70, Object.assign({ h: 280, pose: 'hold', t, dir: 1, bag: C.orange }, MASHA));
    U.pop(g, u, 0.45, P.hand[0], P.hand[1], g => U.flowers(g, P.hand[0], P.hand[1], 190, { cols: ['#FFFFFF', '#F7A3C0', C.orange] }));
  });
}
// 4. серия слов-перебивок (1,5 с): фон и шрифт меняются на каждой доле, снизу летят шары
function s4(g, u, th, S, t) {
  const k = U.cycle(u, 0.5, 3), w = ['шум', 'смех', 'музыка!'][k];
  [[180, '#E5484D'], [380, '#FFFFFF'], [700, '#F8D877'], [900, C.blue], [540, '#F7A3C0']].forEach(([x, col], i) =>
    U.balloon(g, x, 1900 - u * 520 - i * 70, 150, { col, t: t + i, len: 260 }));
  U.word(g, w, 540, 820, { u: u - k * 0.5, enter: k === 0 ? 'smear' : 'pop', kind: th.font, color: th.ink, dot: k < 2 ? th.dot : null, size: th.font === 'cond' ? 330 : 270 });
}
// 5. школа: здание во всю ширину, флаг, родители и дети идут к двери
function s5(g, u, th, S, t) {
  sh(g, u, th, 'школа', g => {
    U.pop(g, u, 0.02, 540, GY, g => U.school(g, 540, GY, 940, 820, { sign: 'Школа', flag: C.blue, t }));
    U.ground(g, GY, { th });
    U.crowd(g, 200, 880, 1650, 6, { h: 380, pose: 'walk', t, kids: 1, dir: 1, shirts: KIDS, seed: 2,
      opts: i => (i === 3 ? Object.assign({ h: 270, bag: C.orange }, MASHA) : i % 2 ? { bag: KIDS[(i + 2) % 6] } : {}) });
  });
}
// 6. линейка: флажки над двором, родители сзади, первоклассники с букетами впереди
function s6(g, u, th, S, t) {
  sh(g, u, th, 'линейка', g => {
    U.school(g, 540, GY - 60, 1000, 780, { wall: '#F1E3C8', roof: C.orange, lit: 0, t });
    U.garland(g, 60, 760, 1020, 760, { n: 14, sag: 40, on: U.prog(u, 0.2, 1.2) });
    U.ground(g, GY - 60, { th });
    U.crowd(g, 170, 910, GY - 60, 6, { h: 370, pose: 'stand', t, seed: 5 });
    const K = U.crowd(g, 180, 900, 1660, 6, { h: 390, pose: 'hold', t, kids: true, shirts: KIDS, seed: 1, opts: i => (i === 2 ? Object.assign({ h: 270 }, MASHA) : {}) });
    K.forEach((P, i) => U.pop(g, u, 0.15 + i * 0.08, P.hand[0], P.hand[1], g => U.flowers(g, P.hand[0], P.hand[1], 140, { cols: [KIDS[i], '#FFFFFF', '#F8D877'] })));
  });
}
// 7. звонок: крупный план, учительница звонит в колокольчик, Маша рядом с букетом
function s7(g, u, th, S, t) {
  sh(g, u, th, 'звонок', g => {
    U.school(g, 540, GY, 1300, 1250, { wall: '#FFFFFF', roof: C.orange, door: C.orange, t });
    U.ground(g, GY, { th });
    const T = U.person(g, 680, GY + 60, { h: 640, pose: 'wave', t: t * 0.6, dir: -1, dress: C.navy, shirt: C.navy, hair: U.HAIR[0], hs: 'bun', glasses: true, skin: U.SKIN[1] });
    U.pop(g, u, 0.1, T.hand[0], T.hand[1], g => U.bell(g, T.hand[0], T.hand[1] - 10, 130, { t: u > 0.4 ? t : 0 }));
    const P = U.person(g, 330, GY + 60, Object.assign({ h: 400, pose: 'hold', t, dir: 1 }, MASHA));
    U.flowers(g, P.hand[0], P.hand[1], 230, { cols: ['#FFFFFF', '#F7A3C0', C.orange] });
  }, { push: 0.014 });
}
// 8. голуби: сидят у крыльца, на слове взлетают по одному, дети смеются
function s8(g, u, th, S, t) {
  sh(g, u, th, 'голуби', g => {
    U.school(g, 540, GY, 980, 860, { wall: '#F1E3C8', roof: C.orange, t });
    U.ground(g, GY, { th });
    U.person(g, 400, 1650, Object.assign({ h: 300, pose: 'wave', t, dir: 1 }, MASHA));
    U.person(g, 640, 1650, { age: 'kid', h: 295, pose: 'shout', t, dir: -1, shirt: C.orange, hair: U.HAIR[0] });
    for (let i = 0; i < 7; i++) {
      const x0 = 140 + i * 130, a = U.prog(u, 0.6 + i * 0.12, 2.2 + i * 0.12);
      if (a <= 0) U.bird(g, x0, 1640 + (i % 2) * 30, 130, { fly: false, col: '#4A5466', dir: i % 2 ? -1 : 1 });
      else U.bird(g, x0 + a * 260, 1620 - U.eo(a) * 900, 150, { fly: true, col: '#4A5466', t: t + i });
    }
  });
}
// 9. мама: машет из-за забора, рыжий пёс сидит у калитки
function s9(g, u, th, S, t) {
  sh(g, u, th, 'мама', g => {
    U.tree(g, 170, GY - 40, 800, { col: '#2E9E6E', t }); U.tree(g, 910, GY - 40, 760, { kind: 'oak', col: '#7FB843', t });
    U.ground(g, GY - 40, { th });
    U.person(g, 320, GY - 40, { h: 430, pose: 'stand', t, shirt: C.blue, dir: 1, skin: U.SKIN[2] });
    U.person(g, 560, GY - 40, Object.assign({ h: 460, pose: 'wave', t, dir: 1 }, MOM));
    U.person(g, 800, GY - 40, { h: 430, pose: 'wave', t: t + 0.5, dress: '#F7A3C0', shirt: '#F7A3C0', dir: -1, hair: U.HAIR[3] });
    U.fence(g, 60, 1020, GY + 10, { h: 180, col: '#FFFFFF' });
    U.pop(g, u, 0.25, 430, 1660, g => U.dog(g, 430, 1660, 300, { col: DOG, pose: 'sit', t }));
    U.leaves(g, t, 80, 1000, 600, 1600, { n: 7, s: 24 });
  });
}
// 10. класс: доска с надписью мелом, учительница показывает, дети за партами
function s10(g, u, th, S, t) {
  sh(g, u, th, 'класс', g => {
    U.board(g, 600, 800, 780, 340, ['1 сентября', 'Здравствуй, школа!'], { kind: 'chalk', n: Math.floor(U.prog(u, 0.3, 1.6) * 28) });
    U.ground(g, GY, { th, col: '#E3C9A6' });
    U.person(g, 140, GY + 40, { h: 500, pose: 'point', t, dir: 1, dress: C.blue, shirt: C.blue, hair: U.HAIR[0], hs: 'bun', glasses: true, skin: U.SKIN[1] });
    [[380, MASHA], [640, { age: 'kid', shirt: C.blue, hair: U.HAIR[0] }], [890, { age: 'kid', dress: '#E8577A', shirt: '#E8577A', hair: U.HAIR[3] }]].forEach(([x, p], i) =>
      U.pop(g, u, 0.05 + i * 0.07, x, 1650, g => {
        U.chair(g, x + 62, 1650, 84, { col: C.blue, dir: -1 });
        U.person(g, x + 36, 1650, Object.assign({ h: 380, pose: 'sit', t, dir: -1 }, p));
        U.desk(g, x - 30, 1650, 240, { h: 150 });
      }));
  });
}
// 11. домой: вечерняя улица, машина проезжает, мама с Машей и пёс идут домой
function s11(g, u, th, S, t) {
  sh(g, u, th, 'домой', g => {
    city(g, '#2A3152', 0.6, -u * 60, true);
    U.road(g, GY - 150, { h: 150, t: u, speed: 0 });
    U.car(g, U.lerp(1300, -320, u / 2.6), GY - 40, 440, { col: C.blue, dir: -1, t });
    [200, 880].forEach(x => U.lamp(g, x, GY - 150, 560, { on: 1, col: '#9AA0AE' }));
    U.ground(g, GY, { th });
    U.person(g, 420, 1650, Object.assign({ h: 400, pose: 'walk', t, dir: 1 }, MOM));
    U.person(g, 570, 1650, Object.assign({ h: 270, pose: 'walk', t: t + 0.3, dir: 1, bag: C.orange }, MASHA));
    U.dog(g, 780, 1650, 250, { col: DOG, pose: 'run', t });
  });
}
// 12. финал: ура! Маша с друзьями прыгают с шарами у школы, мама и пёс рядом
function s12(g, u, th, S, t) {
  sh(g, u, th, 'ура!', g => {
    U.school(g, 540, GY - 50, 900, 760, { wall: '#FFFFFF', roof: C.orange, flag: '#E5484D', t });
    U.ground(g, GY - 50, { th });
    U.person(g, 860, GY - 50, Object.assign({ h: 420, pose: 'wave', t, dir: -1 }, MOM));
    const K = U.crowd(g, 190, 720, 1660, 4, { h: 430, pose: 'dance', t, kids: true, shirts: KIDS, seed: 3, opts: i => (i === 1 ? Object.assign({ h: 300, bag: C.orange }, MASHA) : { bag: KIDS[i + 1] }) });
    K.forEach((P, i) => U.pop(g, u, 0.1 + i * 0.1, P.hand[0], P.hand[1], g => U.balloon(g, P.hand[0], P.hand[1], 120, { col: ['#E5484D', C.blue, '#F8D877', '#F7A3C0'][i], t: t + i, len: 230 })));
    U.dog(g, 900, 1660, 260, { col: DOG, pose: 'run', t });
  }, { word: { dot: null } });
}
const SC = [s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12];

let READY = false;
function warm() {
  const W = ['сентябрь', 'рюкзак', 'автобус', 'цветы', null, 'школа', 'линейка', 'звонок', 'голуби', 'мама', 'класс', 'домой', 'ура!'];
  W.forEach((w, i) => { if (w) { const th = TH[THEMES[i]]; U.prep([[w, { color: th.ink, dot: w !== 'ура!', size: 240 }]]); } });
  CYC.forEach((n, k) => { const th = TH[n]; U.prep([[['шум', 'смех', 'музыка!'][k], { kind: th.font, color: th.ink, dot: k < 2, size: th.font === 'cond' ? 330 : 270 }]]); });
  READY = true;
}
function draw(t, k) {
  const g = k.g; U.tex(); if (!READY) warm();
  const S = U.scene(t, CUTS), th = TH[themeAt(S)];
  U.bg(g, th);
  SC[S.i](g, S.u, th, S, t);
  if (CAPS[S.i]) U.caption(g, CAPS[S.i], th, S.u, 'clock');
}
function sound(s) {
  U.cutSounds(s, CUTS, { skip: [5, 6] });
  U.sfx(s, [
    [0.1, 'pop_high', 0.14], [3.1, 'pop_soft', 0.14], [5.5, 'bamboo', 0.13], [6.3, 'tick', 0.1], [8.65, 'sparkle', 0.12],
    [10.8, 'pop_soft', 0.12, 1.0], [11.3, 'pop_soft', 0.12, 1.2], [11.8, 'pop_soft', 0.12, 1.4],
    [12.35, 'magic', 0.13], [15.2, 'kalimba_run', 0.13], [18.2, 'success', 0.13], [18.9, 'tick', 0.1], [21.0, 'bubble', 0.11], [21.4, 'bubble', 0.11],
    [23.3, 'pop_soft', 0.12], [25.9, 'type', 0.11], [28.5, 'bamboo', 0.12], [31.05, 'fanfare_soft', 0.14], [32.0, 'success3', 0.13]
  ]);
}
