// Пример стиля CHAOS: «Городской марафон». ~33 с, 12 сцен (+ серия из 3 слов-перебивок).
// Композиция каждой предметной сцены: слово-удар сверху (head, база y 600, кегль 300), под ним крупная картинка в stage
// (всё выше низа слова + 60 px обрезается), земля y 1540, полоса земли/дороги до y 1690. Текст рисуется последним.
// Взрослый s 1.3 (≈ 380 px), крупный план s 1.9–2.0 (≈ 560 px), автобус s 1.35, башни h 760–820.
const L = CHAOS;
const GY = 1540;                                         // земля
// склейки: 0 старт | 2.8 перекрыто | 5.6 5 000 | 8.4 серия (3 слова) | 10.0 бегут | 12.8 зрители | 15.6 пёс | 18.4 мост | 21.2 вода | 23.8 41 км | 26.4 финиш | 29.4 финал
const CUTS = [0, 2.8, 5.6, 8.4, 8.9, 9.4, 10.0, 12.8, 15.6, 18.4, 21.2, 23.8, 26.4, 29.4];
const KIND = ['ink', 'ink', 'ink', 'ink', 'paper', 'coral', 'ink', 'ink', 'coral', 'blue', 'ink', 'paper', 'ink', 'paper'];
const GO = 9.4, FIN = 27.1;                              // «МАРШ!» и момент финиша
const HERO = { top: 'coral', legs: 'navy', hat: 'cap', hatCol: 'yellow', bib: true, skin: 1 };   // сквозной герой: бегун в коралловой майке
const RUN = ['coral', 'blue', 'yellow', 'green', 'lilac', 'bone', 'pink'];
// время забега на табло: 0 до «МАРШ!», к финишу 2:14:37
const race = t => { const s = Math.max(0, Math.min(t, FIN) - GO) / (FIN - GO) * 8077; return L.pad(s / 3600, 1) + ':' + L.pad((s / 60) % 60) + ':' + L.pad(s % 60); };
// фон-город: башни-силуэты (верх не выше y 720), dx сдвиг для проезда камеры
function city(g, col, dx = 0, lit = 0.35) {
  [[140, 280, 780], [430, 240, 700], [700, 300, 800], [980, 260, 740]].forEach(([x, w, h], j) =>
    L.tower(g, ((x + dx) % 1400 + 1400) % 1400 - 160, GY, w, h, { col, floors: Math.round(h / 95), cols: 3, lit, seed: j + 2 }));
}

const S = [
  // 1. МАРАФОН: арка «СТАРТ» во всю ширину, бегуны в номерах ждут под ней, табло 0:00:00
  (g, u, t) => {
    L.shot(g, u, [{ s: 'МАРАФОН.', c: 'coral', at: 0.05 }], g => {
      city(g, '#262524'); L.ground(g, GY);
      L.fig(g, u, 0.02, g => L.gate(g, 540, GY, 860, 780, { text: 'СТАРТ', col: 'coral', clock: race(t) }), { x: 540, y: 1200 });
      L.crowd(g, 250, 830, GY, 5, 1.3, { pose: 'stand', lt: u, t0: 0.06, stag: 0.04, tops: RUN, each: i => (i === 2 ? HERO : { bib: true }) });
    });
  },
  // 2. ПЕРЕКРЫТО: синий автобус подъезжает к ограждению и встаёт, регулировщик в оранжевом машет
  (g, u, t) => {
    L.shot(g, u, [{ s: 'ПЕРЕКРЫТО.', c: 'bone', at: 0.05 }], g => {
      city(g, '#262524', 60); L.road(g, GY, { lt: u });
      const bx = L.lerp(1300, 640, L.eo(u / 0.9));
      L.bus(g, bx, GY, 1.35, { col: 'blue', num: '12', faces: true, lt: Math.min(u, 0.9), dir: -1 });
      L.fig(g, u, 0.03, g => { L.barrier(g, 250, GY, 400); L.barrier(g, 250, GY - 2, 400, { h: 90 }); }, { x: 250, y: 1450 });
      L.person(g, 140, GY, 1.3, { pose: 'wave', top: 'orange', legs: 'navy', hat: 'cap', hatCol: 'orange', ph: t, skin: 2 });
    });
  },
  // 3. 5 000: число-удар, толпа бегунов в номерах плотной стеной, подпись моно над числом
  (g, u, t) => {
    L.type(g, 'бегунов на старте', 540, 330, { u, at: 0.3, size: 38, align: 'center' });
    L.shot(g, u, [{ s: '5 000', c: 'coral', at: 0.05 }], g => {
      city(g, '#262524', 200, 0.5); L.ground(g, GY);
      L.crowd(g, 170, 910, GY - 70, 6, 1.1, { pose: 'stand', lt: u, t0: 0.02, stag: 0.02, tops: RUN.slice(1), seed: 2, each: { bib: true } });
      L.crowd(g, 110, 970, GY, 7, 1.3, { pose: 'cheer', lt: u, t0: 0.05, stag: 0.03, tops: RUN, each: i => (i === 3 ? HERO : { bib: true }) });
    });
  },
  // 4–6. серия слов по одной доле, фоны прыгают (перебивка 1,6 с)
  (g, u) => { L.poster(g, u, [{ s: 'НА СТАРТ.', c: 'bone', at: 0.02 }], { y: 1000, size: 360, seed: 1 }); },
  (g, u) => { L.poster(g, u, [{ s: 'ВНИМАНИЕ.', c: 'ink', at: 0.02 }], { y: 1000, size: 360, kind: 'paper', jit: 1, seed: 2 }); },
  (g, u) => { L.poster(g, u, [{ s: 'МАРШ!', c: 'ink', at: 0.02 }], { y: 1000, size: 520, kind: 'coral', jit: 1, seed: 3 }); },
  // 7. БЕГУТ: крупный план, три бегуна во весь рост, город и разметка уезжают назад
  (g, u, t) => {
    L.shot(g, u, [{ s: 'БЕГУТ.', c: 'bone', at: 0.05 }], g => {
      city(g, '#262524', -u * 320, 0.2);
      [0, 1].forEach(j => L.tree(g, ((900 - u * 520 + j * 700) % 1400 + 1400) % 1400 - 150, GY, 1.5, { col: 'dgreen', lt: t }));
      L.road(g, GY, { lt: u, speed: 600 });
      L.person(g, 250, GY, 1.75, { pose: 'run', top: 'blue', legs: 'navy', bib: true, ph: t * 1.25 + 0.4, skin: 2, hairStyle: 'long', hair: 'dbrown' });
      L.person(g, 800, GY, 1.75, { pose: 'run', top: 'green', legs: 'navy', bib: true, ph: t * 1.25 + 0.7, skin: 3 });
      L.person(g, 530, GY, 2.0, Object.assign({ pose: 'run', ph: t * 1.25 }, HERO));
    });
  },
  // 8. ЗРИТЕЛИ: за ограждением машут флажками, ребёнок с флажком впереди, дома за спиной
  (g, u, t) => {
    L.shot(g, u, [{ s: 'ЗРИТЕЛИ.', c: 'coral', at: 0.05 }], g => {
      [[180, 'navy', 'coral'], [540, '#3A3836', 'yellow'], [900, 'navy', 'blue']].forEach(([x, col, roof], j) =>
        L.house(g, x, GY - 60, 340, 520, { col, roof, lit: 0.7, seed: j + 1, on: 'yellow' }));
      L.ground(g, GY - 60);
      L.crowd(g, 150, 930, GY - 60, 6, 1.3, { poses: ['cheer', 'wave', 'cheer'], lt: u, t0: 0.04, stag: 0.03, tops: ['coral', 'blue', 'yellow', 'green', 'lilac', 'pink'],
        each: i => ({ item: 'flag', itemCol: ['red', 'blue', 'yellow', 'green', 'coral', 'sky'][i], ph: t + i * 0.3, hat: i === 2 ? 'cap' : undefined, hatCol: 'red' }) });
      L.person(g, 470, GY + 60, 1.05, { age: 'kid', pose: 'cheer', top: 'yellow', legs: 'navy', item: 'flag', itemCol: 'red', ph: t * 1.3 });
      L.road(g, GY + 70, { dash: false });
      [[260, 0], [820, 1]].forEach(([x]) => L.barrier(g, x, GY + 70, 420, { h: 130 }));
    });
  },
  // 9. И ПЁС: рыжий пёс бежит рядом с героем, деревья уезжают назад (коралловый фон)
  (g, u, t) => {
    L.shot(g, u, [{ s: 'И ПЁС.', c: 'ink', at: 0.05 }], g => {
      [0, 1, 2].forEach(j => L.tower(g, ((200 - u * 160 + j * 420) % 1260 + 1260) % 1260 - 90, GY, 280, 780 - j * 40, { col: '#B65C40', floors: 8, cols: 3, seed: j }));
      [0, 1].forEach(j => L.tree(g, ((700 - u * 480 + j * 700) % 1400 + 1400) % 1400 - 150, GY, 1.6, { kind: 'round', col: 'dgreen', lt: t }));
      L.ground(g, GY, { kind: 'coral' });
      L.person(g, 400, GY, 1.9, Object.assign({ pose: 'run', ph: t * 1.25 }, HERO));
      L.fig(g, u, 0.04, g => L.dog(g, 790, GY, 1.3, { col: 'ginger', pose: 'run', lt: t }), { x: 790, y: 1400 });
    }, { kind: 'coral' });
  },
  // 10. МОСТ: бегуны идут по мосту над рекой, под аркой проходит лодка, чайки (голубой фон)
  (g, u, t) => {
    L.shot(g, u, [{ s: 'МОСТ.', c: 'ink', at: 0.05 }], g => {
      L.sea(g, 1330, { col: 'navy', lt: t, y1: 1700, lines: 4 });
      L.boat(g, L.lerp(-150, 520, u / 3), 1560, 0.9, { col: 'bone', stripe: 'coral', crew: 1, lt: t });
      [0, 1].forEach(j => L.lamp(g, 160 + j * 760, 1250, 520, { col: 'ink' }));
      L.fig(g, u, 0.02, g => L.bridge(g, -40, 1120, 1250, { col: 'bone', y1: 1700 }), { x: 540, y: 1300 });
      L.crowd(g, L.lerp(60, 220, u / 3), L.lerp(820, 980, u / 3), 1250, 5, 1.1, { pose: 'run', lt: u, t0: 0.05, stag: 0.03, tops: RUN, seed: 1,
        each: i => (i === 2 ? Object.assign({}, HERO, { ph: t * 1.25 }) : { bib: true, ph: t * 1.25 + i * 0.27 }) });
      [0, 1, 2].forEach(j => L.bird(g, 300 + j * 230 + Math.sin(t + j) * 40, 820 + j * 40, 0.8, { col: 'bone', lt: t }));
    }, { kind: 'blue' });
  },
  // 11. ВОДА: палатка с водой, волонтёры в зелёном протягивают стаканы, бегун хватает стакан на ходу
  (g, u, t) => {
    L.shot(g, u, [{ s: 'ВОДА.', c: 'coral', at: 0.05 }], g => {
      city(g, '#262524', 330, 0.3); L.ground(g, GY);
      L.fig(g, u, 0.02, g => {
        L.box(g, 160, 940, 18, GY - 940, 'grey'); L.box(g, 902, 940, 18, GY - 940, 'grey');
        L.poly(g, [[110, 950], [970, 950], [900, 840], [180, 840]], 'bone');
        for (let i = 0; i < 8; i++) L.poly(g, [[110 + i * 107.5, 950], [110 + (i + 1) * 107.5, 950], [110 + (i + 0.5) * 107.5, 1010]], i % 2 ? 'bone' : 'coral');
      }, { x: 540, y: 1100 });
      L.crowd(g, 330, 750, GY - 40, 2, 1.3, { pose: 'hold', lt: u, t0: 0.05, tops: ['green'], each: { item: 'cup' } });
      L.box(g, 190, 1340, 700, 26, 'bone'); L.box(g, 220, 1366, 16, GY - 1366, 'grey'); L.box(g, 844, 1366, 16, GY - 1366, 'grey');
      for (let i = 0; i < 9; i++) L.poly(g, [[250 + i * 70, 1290], [290 + i * 70, 1290], [285 + i * 70, 1340], [255 + i * 70, 1340]], 'white');
      L.person(g, L.lerp(-120, 620, L.eo(u / 1.6)), GY + 100, 1.5, Object.assign({ pose: 'run', ph: t * 1.25, item: 'cup' }, HERO));
    });
  },
  // 12. 41 КМ: указатель «41», усталые бегуны идут шагом, голубь на указателе, дома и дерево (бумага)
  (g, u, t) => {
    L.shot(g, u, [{ s: '41 КМ.', c: 'ink', at: 0.05 }], g => {
      L.house(g, 300, GY, 360, 520, { col: 'sand', roof: 'coral', seed: 2 }); L.house(g, 780, GY, 340, 480, { col: 'sky', roof: 'navy', seed: 3 });
      L.tree(g, 560, GY, 1.6, { kind: 'round', col: 'green', lt: t });
      L.ground(g, GY, { kind: 'paper' });
      L.fig(g, u, 0.03, g => { L.box(g, 140, 1020, 16, GY - 1020, 'ink'); L.box(g, 60, 900, 180, 140, 'ink'); L.label(g, '41', 150, 972, 150, 120, 'yellow'); }, { x: 150, y: 1200, light: true });
      L.bird(g, 196, 900, 0.9, { kind: 'sit', col: 'grey' });
      L.crowd(g, 380, 900, GY, 3, 1.3, { pose: 'walk', lt: u, t0: 0.05, stag: 0.03, tops: ['blue', 'green', 'lilac'], seed: 3, each: i => ({ bib: true, ph: t * 0.8 + i * 0.3, mouth: 0.6 }) });
    }, { kind: 'paper' });
  },
  // 13. ФИНИШ: арка «ФИНИШ», табло останавливается, герой рвёт ленту и вскидывает руки, конфетти
  (g, u, t) => {
    const hit = 0.7;
    L.shot(g, u, [{ s: 'ФИНИШ.', c: 'bone', at: 0.05 }], g => {
      city(g, '#262524', 500, 0.6); L.ground(g, GY);
      L.fig(g, u, 0.02, g => L.gate(g, 540, GY, 860, 780, { text: 'ФИНИШ', col: 'coral', clock: race(t), tape: L.eo((u - hit) / 0.4) }), { x: 540, y: 1200 });
      L.person(g, 230, GY, 1.15, { pose: 'run', top: 'blue', legs: 'navy', bib: true, ph: t * 1.25 + 0.3 });
      L.person(g, 860, GY, 1.15, { pose: 'run', top: 'green', legs: 'navy', bib: true, ph: t * 1.25 + 0.6 });
      L.person(g, 540, GY, 1.45, Object.assign({ pose: u < hit ? 'run' : 'cheer', ph: t * 1.25, mouth: u < hit ? 0 : 0.8 }, HERO));
      if (u > hit) for (let i = 0; i < 26; i++) { const k = u - hit - (i % 5) * 0.05, x = 140 + L.rnd(i * 3.7) * 800 + Math.sin(k * 3 + i) * 30, y = 760 + k * (260 + L.rnd(i) * 200);
        if (k > 0 && y < GY) { g.save(); g.translate(x, y); g.rotate(k * 4 + i); L.box(g, -9, -5, 18, 10, ['yellow', 'coral', 'blue', 'green', 'pink'][i % 5]); g.restore(); } }
    });
  },
  // 14. финал отдельной сценой: финишёры с медалями машут, пёс сидит рядом (бумага)
  (g, u, t) => {
    L.type(g, 'городской марафон · 42 км', 540, 330, { u, at: 0.6, size: 36, align: 'center', col: '#7E7A72', cursor: true });
    L.shot(g, u, [{ s: 'ДОБЕЖАЛИ!', c: 'ink', at: 0.1 }], g => {
      [[150, 260, 760, 'sky'], [450, 240, 700, 'sand'], [740, 280, 800, 'sky'], [1000, 240, 720, 'sand']].forEach(([x, w, hh, col], j) => L.tower(g, x, GY, w, hh, { col, floors: 8, cols: 3, seed: j }));
      L.ground(g, GY, { kind: 'paper' });
      L.crowd(g, 170, 910, GY, 5, 1.3, { poses: ['wave', 'cheer', 'cheer', 'cheer', 'wave'], lt: u, t0: 0.04, stag: 0.03, tops: ['blue', 'green', 'coral', 'lilac', 'yellow'],
        each: i => Object.assign({ medal: true, bib: true, ph: t + i * 0.2 }, i === 2 ? HERO : {}, { medal: true }) });
      L.fig(g, u, 0.1, g => L.dog(g, 700, GY + 40, 0.85, { col: 'ginger', pose: 'sit', lt: t }), { x: 700, y: 1450, light: true });
    }, { kind: 'paper' });
  }
];

function draw(t, k) {
  const g = k.g, { i, u } = L.scene(t, CUTS, k.duration), kind = KIND[i];
  L.bg(g, kind, t, { ghost: kind === 'ink' && i < 12 ? 'М' : null });
  S[i](g, u, t);
  if (i > 0) L.cut(g, u, i + 1, kind, i >= 3 && i <= 5 ? 0.14 : 0.18);
  if (i < 13) L.hud(g, t, { kind, title: 'городской марафон', live: t < GO ? 'старт' : 'забег', p: t / k.duration,
    left: 'км ' + [0, 0, 0, 0, 0, 0, 5, 12, 20, 28, 35, 41, 42][i], right: race(t) });
}

function sound(s) {
  L.cutSounds(s, CUTS, ['click', 'tick'], 0.14);
  L.sfx(s, [
    [0.05, 'pop_high', 0.12], [0.1, 'rim', 0.15], [0.3, 'pop_soft', 0.1],
    [2.85, 'woodblock', 0.14], [3.1, 'toggle_on', 0.08], [3.7, 'pop_soft', 0.1],
    [5.65, 'counter', 0.12], [5.9, 'type', 0.07], [6.2, 'pop_soft', 0.1],
    [8.42, 'rim', 0.16], [8.92, 'rim', 0.16, 1.2], [9.42, 'woodblock', 0.2, 0.8],
    [10.05, 'pop_double', 0.12], [11.2, 'tick', 0.08], [12.85, 'pop_high', 0.12], [13.3, 'sparkle', 0.08],
    [15.65, 'pop_soft', 0.12], [16.4, 'bamboo', 0.1], [18.45, 'magic', 0.1], [19.3, 'pop_soft', 0.08],
    [21.25, 'pop_soft', 0.12], [22.3, 'bubble', 0.1], [23.85, 'rim', 0.14], [24.6, 'tick', 0.08],
    [26.45, 'counter', 0.12], [27.1, 'woodblock', 0.2], [27.15, 'sparkle', 0.1],
    [29.45, 'kalimba_run', 0.14], [30.1, 'type', 0.07], [31.0, 'success3', 0.16]
  ]);
}
