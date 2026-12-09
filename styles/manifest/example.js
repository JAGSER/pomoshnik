// Пример стиля MANI: манифест «Город для людей». ~34 с, 12 сцен, склейки на долях 128 BPM.
// Композиция каждой предметной сцены: слово-удар вверху (база y 560), под ним крупная пиктограмма на земле y 1480, HUD по краям.
// Серии слов по одной доле (сцены 3 и 11) идут короткими перебивками.
const M = MANI, C = M.C, B = M.BEAT;
const GY = 1480, WY = 560, WS = 330;                       // земля, база слова, кегль слова
// склейки в долях: 0 город | 6 пробки | 12 серия | 16 велосипед | 22 автобус | 28 деревья | 34 дети | 40 соседи | 46 15 минут | 52 ночь | 58 серия + люди | 64 финал
const CUTS = [0, 6, 12, 16, 22, 28, 34, 40, 46, 52, 58, 64].map((n) => n * B);
const THEME = ['night', 'red', 'cream', 'blue', 'night', 'cream', 'red', 'night', 'blue', 'night', 'red', 'cream'];
const pop = (t, t0, d = 0.32) => M.eo((t - t0) / d);       // вход пиктограммы от земли

function draw(t, k) {
  const g = k.g, { i, lt } = M.scene(t, CUTS), th = THEME[i], c0 = CUTS[i];
  M.bg(g, t, th);
  g.save();
  // 1. ГОРОД: три башни вырастают снизу вверх, окна зажигаются
  if (i === 0) {
    M.camera(g, lt, { drift: 0.02, cy: 1200 });
    M.word(g, 'ГОРОД.', 540, WY, WS, t, 0.15, C.cream);
    [[230, 300, 13, 0.1], [560, 280, 15, 0.3], [870, 260, 11, 0.5]].forEach(([x, w, fl, d], j) =>
      M.building(g, x, GY, { kind: 'tower', w, floors: fl, fh: 54, cols: 4, p: pop(t, d, 0.6), lit: M.cl((lt - 1 - j * 0.3) / 1.2), seed: j + 2 }));
    M.ground(g, GY, { lw: 5 });
  }
  // 2. ПРОБКИ: машины встали бампер к бамперу и сигналят (дрожат)
  if (i === 1) {
    M.camera(g, lt, { drift: 0.03, cy: 1300 });
    M.word(g, 'ПРОБКИ.', 540, WY, WS, t, c0, C.ink);
    [[-60, C.ink, 0], [330, C.night, 1], [720, C.ink, 2], [1110, C.night, 3]].forEach(([x, col, j]) => {
      const sh = Math.sin(t * 40 + j) * 3 * (lt > 0.6 + j * 0.2 ? 1 : 0);
      M.car(g, x + M.mix(260, 0, pop(t, c0 + j * 0.08, 0.35)) + sh, GY - 230, { w: 420, t: 0 });
      M.car(g, x + 190 + M.mix(-260, 0, pop(t, c0 + 0.1 + j * 0.08, 0.35)) - sh, GY, { w: 440, t: 0, flip: true });
    });
    M.typed(g, [['ЧАС В ПУТИ КАЖДЫЙ ДЕНЬ', C.ink]], 540, 760, 36, t, c0 + 0.6);
    M.ground(g, GY, { lw: 5 }); M.ground(g, GY - 230, { lw: 3, x0: 0, x1: 1080 });
  }
  // 3. серия слов по одной доле: КТО ЭТО ВЫБРАЛ?
  if (i === 2) {
    M.camera(g, lt, { drift: 0.02 });
    [['КТО', C.ink], ['ЭТО', C.ink], ['ВЫБРАЛ?', C.red]].forEach(([s, col], j) => M.word(g, s, 540, 1010, 360, t, c0 + j * B, col, { t1: j < 2 ? c0 + (j + 1) * B : null }));
  }
  // 4. ВЕЛОСИПЕД: крупный велосипедист проезжает, деревья уходят назад
  if (i === 3) {
    M.camera(g, lt, { drift: 0.02, cy: 1250 });
    M.word(g, 'ВЕЛОСИПЕД.', 540, WY, WS, t, c0 + 0.05, C.cream);
    [0, 1, 2].forEach((j) => M.tree(g, ((1300 - lt * 420 + j * 520) % 1560) - 240, GY, { h: 420, col: C.green, trunk: C.cream, t }));
    M.bike(g, M.mix(-200, 560, M.eo(lt / 1.1)), GY, { r: 110, col: C.cream, t, rider: { body: C.orange, hat: 'cap', hatCol: C.yellow } });
    M.ground(g, GY, { lw: 5 });
  }
  // 5. АВТОБУС: жёлтый автобус подъезжает к остановке, люди идут к двери
  if (i === 4) {
    M.camera(g, lt, { drift: 0.025, cy: 1250 });
    M.word(g, 'АВТОБУС.', 540, WY, WS, t, c0 + 0.05, C.cream);
    M.sign(g, 140, 960, 'ОСТАНОВКА', { size: 40, maxW: 300, col: C.cream, textCol: C.night }); g.fillStyle = C.cream; g.fillRect(136, 985, 8, GY - 985);
    M.bus(g, M.mix(1500, 650, M.eo(lt / 1.0)), GY, { w: 700, col: C.yellow, num: '7', heads: [C.cream, null, C.cream, C.cream], t: lt < 1 ? lt : 1 });
    M.crowd(g, M.mix(110, 200, M.eo((lt - 1.1) / 1.5)), GY, [{ pose: lt > 1.1 ? 'walk' : 'stand', body: C.sky }, { pose: lt > 1.1 ? 'walk' : 'stand', age: 'old', body: C.pink, cane: true }], { h: 420, t, gap: 160 });
    M.ground(g, GY, { lw: 5 });
  }
  // 6. ДЕРЕВЬЯ: зелёные деревья вырастают вдоль улицы, птицы кружат
  if (i === 5) {
    M.camera(g, lt, { drift: 0.02, cy: 1250 });
    M.word(g, 'ДЕРЕВЬЯ.', 540, WY, WS, t, c0 + 0.05, C.ink);
    [[200, 560, 0.1], [540, 720, 0.25], [880, 600, 0.4]].forEach(([x, h, d]) => { const p = M.sp((lt - d) / 0.5); if (p > 0) M.tree(g, x, GY, { h: h * Math.max(0.01, p), col: C.green, trunk: C.ink, t }); });
    M.grass(g, 0, 1080, GY, { h: 34, col: C.green });
    M.birds(g, t, { n: 5, cx: 540, cy: 760, rx: 360, ry: 80, s: 1.2 });
    M.ground(g, GY, { lw: 5 });
  }
  // 7. ДЕТИ: дети с рюкзаками бегут к школе
  if (i === 6) {
    M.camera(g, lt, { drift: 0.025, cy: 1250 });
    M.word(g, 'ДЕТИ.', 540, WY, WS, t, c0 + 0.05, C.ink);
    M.building(g, 760, GY, { kind: 'school', w: 560, floors: 3, fh: 120, cols: 5, p: pop(t, c0, 0.4), sign: 'ШКОЛА' });
    M.crowd(g, M.mix(120, 330, M.eo(lt / 2.6)), GY, [{ age: 'child', pose: 'run', backpack: C.yellow, body: C.cream }, { age: 'child', pose: 'run', backpack: C.sky, body: C.cream }, { age: 'child', pose: 'run', backpack: C.yellow, body: C.cream }], { h: 300, t, gap: 150 });
    M.ground(g, GY, { lw: 5 });
  }
  // 8. СОСЕДИ: кафе с маркизой, двое на скамье, собака, гирлянда загорается
  if (i === 7) {
    M.camera(g, lt, { drift: 0.02, cy: 1250 });
    M.word(g, 'СОСЕДИ.', 540, WY, WS, t, c0 + 0.05, C.cream);
    M.building(g, 300, GY, { kind: 'cafe', w: 480, fh: 300, awning: C.red, sign: 'КАФЕ', p: pop(t, c0, 0.35) });
    M.garland(g, 560, 820, 1040, 800, { n: 9, sag: 50, on: M.cl((lt - 0.4) / 1.4) });
    M.person(g, 700, GY, { h: 420, pose: 'sit', body: C.orange, t, item: 'book', itemCol: C.yellow });
    M.person(g, 900, GY, { h: 400, age: 'old', pose: 'sit', body: C.sky, t, hair: C.gray });
    M.dog(g, 560, GY, { s: 1.15, col: C.ginger, pose: 'sit', t });
    M.ground(g, GY, { lw: 5 });
  }
  // 9. 15 МИНУТ: всё рядом. Счётчик докручивается, человек идёт с собакой
  if (i === 8) {
    M.camera(g, lt, { drift: 0.02, cy: 1200 });
    M.counter(g, 'ВСЁ РЯДОМ, МИНУТ ПЕШКОМ', M.mix(0, 15, M.eo((lt - 0.1) / 0.8)), 540, 640, 330, C.cream);
    M.person(g, M.mix(250, 640, lt / 2.8), GY, { h: 440, pose: 'walk', body: C.yellow, t, item: 'bag', itemCol: C.cream });
    M.dog(g, M.mix(420, 810, lt / 2.8), GY, { s: 1.2, col: C.cream, pose: 'walk', t });
    M.ground(g, GY, { lw: 5 });
  }
  // 10. НОЧЬ: луна, звёзды, в домах гаснут окна, кот на крыше
  if (i === 9) {
    M.camera(g, lt, { drift: 0.02, cy: 1200 });
    M.word(g, 'НОЧЬ.', 540, WY, WS, t, c0 + 0.05, C.cream);
    M.moon(g, 860, 800, 70, { phase: 0.5 }); M.stars(g, t, { y0: 640, y1: 900, n: 26, p: M.cl(lt / 1.2) });
    const h1 = M.building(g, 280, GY, { kind: 'house', w: 380, floors: 2, fh: 120, lit: 1 - M.cl((lt - 0.5) / 2), seed: 4 });
    M.building(g, 760, GY, { kind: 'tower', w: 300, floors: 8, fh: 62, lit: 1 - M.cl((lt - 0.3) / 2.2), seed: 9 });
    M.cat(g, 280, h1.top + 6, { s: 1.2, col: C.cream, pose: 'sit', t });
    M.ground(g, GY, { lw: 5 });
  }
  // 11. серия ГОРОД ДЛЯ ЛЮДЕЙ над толпой, все машут
  if (i === 10) {
    M.camera(g, lt, { drift: 0.02, cy: 1300 });
    [['ГОРОД', C.ink], ['ДЛЯ', C.ink], ['ЛЮДЕЙ.', C.cream]].forEach(([s, col], j) => M.word(g, s, 540, WY + 60, 380, t, c0 + j * B, col, { t1: j < 2 ? c0 + (j + 1) * B : null }));
    const ppl = [{ body: C.yellow }, { age: 'child', body: C.cream }, { body: C.ink, age: 'old', hair: C.gray }, { body: C.cream }, { age: 'child', body: C.yellow }, { body: C.ink }];
    M.crowd(g, 540, GY, ppl.map((p, j) => Object.assign({ pose: lt > 0.5 + j * 0.12 ? 'wave' : 'stand' }, p)), { h: 400, gap: 165, t });
    M.ground(g, GY, { lw: 5 });
  }
  // 12. финал
  if (i === 11) M.logo(g, 'Город', ['ДЛЯ ЛЮДЕЙ', 'НЕ ДЛЯ ПРОБОК'], 'МАНИФЕСТ 02', 540, 1000, t, c0 + 0.05);
  g.restore();
  if (i === 1) M.flash(g, t, CUTS[1], 0.2, 0.4);
  M.hud(g, t, th, { brand: 'ГОРОД', a: i === 11 ? 1 - M.eo((t - c0 - 0.1) / 0.5) : 1 });
}

function sound(s) {
  M.cutSounds(s, CUTS);
  s.play(0.15, 'drop', 0.18); [0.1, 0.3, 0.5].forEach((x, j) => s.play(x, 'pop_soft', 0.12, { pitch: 0.9 + j * 0.1 })); s.play(1.2, 'sparkle', 0.1);
  s.play(CUTS[1], 'drop', 0.18); [0.6, 0.8, 1.0].forEach((x, j) => s.play(CUTS[1] + x, 'rim', 0.11, { pitch: 1.2 - j * 0.1 })); s.play(CUTS[1] + 0.6, 'type', 0.08);
  [0, 1].forEach((j) => s.play(CUTS[2] + j * B, 'drop', 0.17, { pitch: 1 + j * 0.05 })); s.play(CUTS[2] + 2 * B, 'drop', 0.2, { pitch: 0.8 });
  s.play(CUTS[3] + 0.05, 'drop', 0.17); s.play(CUTS[3] + 0.3, 'tick', 0.1); s.play(CUTS[3] + 1.0, 'pop_high', 0.1);
  s.play(CUTS[4] + 0.05, 'drop', 0.17); s.play(CUTS[4] + 0.9, 'bubble_down', 0.1); s.play(CUTS[4] + 1.1, 'pop_soft', 0.11);
  s.play(CUTS[5] + 0.05, 'drop', 0.17); [0.1, 0.25, 0.4].forEach((x, j) => s.play(CUTS[5] + x, 'pop_high', 0.11, { pitch: 1 + j * 0.12 }));
  s.play(CUTS[6] + 0.05, 'drop', 0.17); s.play(CUTS[6] + 0.3, 'tick', 0.1);
  s.play(CUTS[7] + 0.05, 'drop', 0.17); s.play(CUTS[7] + 0.4, 'sparkle', 0.12);
  s.play(CUTS[8] + 0.1, 'odometer', 0.12); s.play(CUTS[8] + 0.9, 'drop', 0.16);
  s.play(CUTS[9] + 0.05, 'drop', 0.17); s.play(CUTS[9] + 0.6, 'sparkle', 0.08);
  [0, 1].forEach((j) => s.play(CUTS[10] + j * B, 'drop', 0.17, { pitch: 1 + j * 0.05 })); s.play(CUTS[10] + 2 * B, 'drop', 0.2, { pitch: 0.8 });
  s.play(CUTS[11] + 0.05, 'marimba', 0.12); s.play(CUTS[11] + 0.35, 'success', 0.15);
}
