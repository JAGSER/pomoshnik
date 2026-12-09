// Пример стиля INFO: «Как молоко доходит до магазина». 12 сцен за 34 с.
// Композиция: ярлык y 300, заголовок y 330, окно-сцена x 40…1040, y 520…1620, земля GY 1500. Взрослый h 370, корова s 560, молоковоз s 820.
const I = INFO, C = I.C, GY = 1500;
const CUTS = [0, 3.0, 5.8, 8.6, 11.2, 14.0, 16.8, 19.4, 22.0, 24.8, 27.6, 30.6];
const pr = (t, a, b) => I.cl((t - a) / (b - a));
// окно-сцена: камера оседает после склейки и медленно наезжает к земле
function win(g, lt, look, fn, cam = {}) {
  const z = (cam.z || 1) * (1 + 0.05 * (1 - I.eo(lt / 0.7)) + 0.012 * lt);
  I.frame(g, 40, 520, 1000, 1100, fn, Object.assign({ fx: 540, fy: GY }, look, cam, { z }));
}
function land(g, col = '#1C3A2E') { I.ground(g, 40, 1040, GY, 1620, { col, line: '#2E6A4A' }); I.grass(g, 40, 1040, GY + 2, { col: '#3FAE6A', h: 26 }); }

// 0. Хук: рассвет на ферме, корова выходит к забору
function s0(g, lt, t) {
  win(g, lt, { sky: 'dawn' }, (g) => {
    I.sun(g, 820, I.mix(1260, 900, I.eo(lt / 2.5)), 80, { col: '#FF9F6B', rays: true, t: lt });
    I.cloud(g, 300, 700, 260, { col: '#5A4A6E' }); I.cloud(g, 760, 640, 200, { col: '#5A4A6E' });
    I.hill(g, 300, GY, 900, 300, { col: '#2B2F4E' }); I.hill(g, 900, GY, 700, 220, { col: '#33365A' });
    I.barn(g, 270, GY, 420, 640, { lit: 0.8 }); I.tree(g, 560, GY, 380, { kind: 'oak', t: lt });
    land(g); I.fence(g, 40, 1040, GY - 10, { h: 100 });
    const walk = lt < 1.7, x = I.mix(1300, 720, I.eo(lt / 1.7));
    I.cow(g, x, GY + 60, 580, { pose: walk ? 'walk' : lt < 2.4 ? 'moo' : 'stand', t: lt, bell: '#FFC61A' });
    I.flock(g, lt, 640, 760, 4, { r: 200, s: 50 });
  });
  I.label(g, 'ПУТЬ МОЛОКА', 300, t, 0.1);
  I.title(g, 'Как молоко *доходит до магазина*', 330, t, 0.2, { size: 76 });
}
// 1. 4:30, ещё темно: доярка с ведром идёт к коровнику, пёс рядом
function s1(g, lt, t) {
  win(g, lt, { sky: 'night' }, (g) => {
    I.stars(g, lt, 40, 520, 1000, 600, { n: 60 }); I.moon(g, 880, 680, 60);
    I.barn(g, 780, GY, 460, 700, { lit: I.eo(pr(lt, 0.3, 0.8)), door: 0.3, night: true });
    I.lamp(g, 470, GY, 420, { on: I.eo(pr(lt, 0.2, 0.6)) });
    land(g, '#14261F');
    const x = I.mix(120, 440, I.eio(lt / 2.6)), p = I.person(g, x, GY + 40, { h: 370, pose: 'walk', t: lt, dress: '#7EA3FF', apron: '#EEF1F6', scarf: '#FF7EB6', shirt: '#7EA3FF' });
    I.milk(g, p.hand2[0], p.hand2[1] + 120, 130, { kind: 'pail', fill: 0 });
    I.dog(g, x + 190, GY + 70, 200, { pose: 'run', t: lt, col: '#E07A2E', collar: '#FF5A4E' });
    I.figure(g, 90, 760, '4:30', 'утра', t, CUTS[1] + 0.35, { sub: 'ПОДЪЁМ', size: 150 });
  });
  I.label(g, 'ЕЩЁ ТЕМНО', 300, t, CUTS[1]);
  I.title(g, 'Доярка *идёт на ферму*', 330, t, CUTS[1] + 0.1);
}
// 2. Три коровы у забора, у каждой 25 литров в день
function s2(g, lt, t) {
  win(g, lt, { sky: 'morning' }, (g) => {
    I.sun(g, 900, 700, 70, { t: lt }); I.cloud(g, 520, 660, 220);
    I.hill(g, 540, GY, 1200, 380, { col: '#22324F' });
    I.barn(g, 860, GY - 60, 300, 440);
    land(g); I.fence(g, 40, 1040, GY - 20, { h: 110 });
    [[560, GY + 10, 340, 'stand', 2], [250, GY + 80, 380, 'eat', 1], [800, GY + 80, 380, 'eat', 3]].forEach(([x, y, cs, pose, seed], i) => {
      const pp = I.sp((lt - 0.1 - i * 0.15) / 0.5); if (pp <= 0) return;
      g.save(); g.translate(x, y); g.scale(pp, pp); g.translate(-x, -y);
      I.cow(g, x, y, cs, { pose, t: lt + i, seed, spot: i === 0 ? '#8A5A3C' : '#1B1F2A' }); g.restore();
    });
    I.figure(g, 90, 760, 25, 'литров', t, CUTS[2] + 0.5, { sub: 'ОДНА КОРОВА В ДЕНЬ', size: 150 });
  });
  I.label(g, 'ФЕРМА', 300, t, CUTS[2]);
  I.title(g, 'Каждая корова *даёт 25 литров*', 330, t, CUTS[2] + 0.1);
}
// 3. Крупный план: дойка, ведро наполняется
function s3(g, lt, t) {
  win(g, lt, { bg: '#2A2030' }, (g) => {
    g.fillStyle = '#33263A'; for (let x = 40; x < 1040; x += 90) g.fillRect(x, 520, 6, 1000);
    I.ground(g, 40, 1040, GY, 1620, { col: '#3A2A22', line: '#5A4030' });
    I.cow(g, 600, GY, 880, { pose: 'stand', t: lt, seed: 5 });
    const fill = I.eio(pr(lt, 0.4, 2.4)), ux = 600 - 0.12 * 880, uy = GY - 0.64 * 880 + 0.32 * 880 * 1.17;
    g.strokeStyle = '#FBFAF6'; g.lineWidth = 6; g.setLineDash([18, 14]); g.lineDashOffset = -lt * 160;
    if (lt > 0.4) { g.beginPath(); g.moveTo(ux - 12, uy); g.lineTo(ux - 4, GY - 150); g.moveTo(ux + 14, uy); g.lineTo(ux + 6, GY - 150); g.stroke(); }
    g.setLineDash([]);
    I.milk(g, ux, GY, 200, { kind: 'pail', fill: 0.15 + 0.8 * fill });
    I.person(g, 330, GY + 20, { h: 390, pose: 'sit', seat: '#8A5A3C', dress: '#7EA3FF', shirt: '#7EA3FF', apron: '#EEF1F6', scarf: '#FF7EB6', hands: [[ux - 40, uy + 30], [ux - 20, uy + 10]] });
    I.figure(g, 90, 760, 12, 'литров', t, CUTS[3] + 0.4, { sub: 'ВЕДРО', size: 150, d: 2 });
  }, { z: 1.04 });
  I.label(g, 'ДОЙКА', 300, t, CUTS[3]);
  I.title(g, 'Молоко *льётся в ведро*', 330, t, CUTS[3] + 0.1);
}
// 4. Танк-охладитель: табло досчитывает до +4 °C, рабочий показывает
function s4(g, lt, t) {
  const v = Math.round(I.mix(30, 4, I.eio(pr(lt, 0.3, 1.8))));
  win(g, lt, { bg: '#1A2238' }, (g) => {
    g.strokeStyle = '#26304A'; g.lineWidth = 3; for (let y = 560; y < GY; y += 80) { g.beginPath(); g.moveTo(40, y); g.lineTo(1040, y); g.stroke(); }
    I.rr(g, 120, 640, 220, 260, 16); g.fillStyle = '#3A2A4E'; g.fill(); I.sun(g, 230, 820, 40, { col: '#FF9F6B', glow: 0.3 }); g.strokeStyle = C.line; g.lineWidth = 10; g.stroke();
    I.ground(g, 40, 1040, GY, 1620, { col: '#202B45' });
    I.tank(g, 520, GY, 680, 520, { kind: 'cooler', label: '+' + v + ' °C', col: '#C9D1E0' });
    I.person(g, 920, GY + 40, { h: 380, pose: 'point', dir: -1, shirt: '#EEF1F6', pants: '#3A4566', cap: '#3B82F6', glasses: true });
    I.cat(g, 150, GY + 60, 150, { pose: 'sit', col: '#7A7E88', t: lt });
    I.figure(g, 1000, 760, '+' + v, '°C', t, CUTS[4] + 0.3, { sub: 'ХОЛОДНЕЕ', size: 150, al: 'right' });
  });
  I.label(g, 'ОХЛАЖДЕНИЕ', 300, t, CUTS[4]);
  I.title(g, 'Танк *остужает до +4 °C*', 330, t, CUTS[4] + 0.1);
}
// 5. Молоковоз заезжает на ферму, фермер машет, у коровника бидоны
function s5(g, lt, t) {
  win(g, lt, { sky: 'morning' }, (g) => {
    I.sun(g, 880, 680, 70, { t: lt }); I.cloud(g, 640, 640, 240);
    I.hill(g, 400, GY, 1100, 320, { col: '#22324F' });
    I.barn(g, 860, GY, 380, 640, { door: 1 });
    land(g);
    const x = I.mix(-460, 450, I.eo(pr(lt, 0, 1.5)));
    I.truck(g, x, GY + 50, 820, { col: '#3B82F6', sign: 'МОЛОКО', t: lt * (1 - pr(lt, 1.2, 1.5)), lights: true });
    I.person(g, 930, GY + 80, { h: 370, pose: 'wave', t: lt, shirt: '#22C55E', pants: '#3A4566', cap: '#FFB21E' });
    I.dog(g, 770, GY + 110, 170, { pose: 'sit', col: '#E07A2E', t: lt });
    I.figure(g, 90, 760, 8, 'тонн', t, CUTS[5] + 0.8, { sub: 'В ЦИСТЕРНЕ', size: 150 });
  });
  I.label(g, '7:00', 300, t, CUTS[5]);
  I.title(g, 'Молоковоз *забирает 8 тонн*', 330, t, CUTS[5] + 0.1);
}
// 6. Дорога: молоковоз едет, мимо проплывают деревья и холмы, навстречу машина
function s6(g, lt, t) {
  win(g, lt, { sky: 'day' }, (g) => {
    I.sun(g, 860, 700, 70, { t: lt }); I.cloud(g, 640 - lt * 20, 640, 240); I.cloud(g, 900 - lt * 20, 860, 180);
    for (let i = 0; i < 4; i++) I.hill(g, ((i * 420 - lt * 40) % 1680 + 1680) % 1680 - 200, GY - 60, 700, 300, { col: i % 2 ? '#22324F' : '#2A3B5E' });
    I.ground(g, 40, 1040, GY - 60, 1620, { col: '#1C3A2E', line: '#2E6A4A' });
    for (let i = 0; i < 5; i++) { const x = ((i * 300 - lt * 260) % 1500 + 1500) % 1500 - 200; I.tree(g, x, GY - 50, 300 + (i % 2) * 80, { kind: i % 3 ? 'leaf' : 'pine', t: lt }); }
    g.fillStyle = '#2A3350'; g.fillRect(40, GY - 10, 1000, 130); g.fillStyle = '#FFB21E';
    for (let x = ((-lt * 500) % 160) - 160; x < 1100; x += 160) g.fillRect(x, GY + 52, 80, 8);
    I.truck(g, 470, GY + 40, 800, { col: '#3B82F6', sign: 'МОЛОКО', t: lt });
    I.car(g, I.mix(1400, -400, pr(lt, 0.6, 2.2)), GY + 115, 300, { col: '#FF5A4E', t: lt, dir: -1 });
    I.figure(g, 90, 760, 120, 'км', t, CUTS[6] + 0.4, { sub: 'ДО ЗАВОДА', size: 150, d: 1.6 });
  });
  I.label(g, 'ДОРОГА', 300, t, CUTS[6]);
  I.title(g, '*120 км* до завода', 330, t, CUTS[6] + 0.1);
}
// 7. Завод: цистерна у ворот, лаборант проверяет, молоко греют до 75 °C
function s7(g, lt, t) {
  win(g, lt, { sky: 'day' }, (g) => {
    const f = I.factory(g, 560, GY, 940, 860, { sign: 'МОЛОЧНЫЙ ЗАВОД', lit: I.eo(pr(lt, 0.2, 0.8)), glow: false, silos: 2, t: lt });
    I.ground(g, 40, 1040, GY, 1620, { col: '#202B45' });
    I.truck(g, I.mix(-300, 340, I.eo(pr(lt, 0, 1.2))), GY + 60, 600, { col: '#3B82F6', sign: 'МОЛОКО', t: lt * (1 - pr(lt, 0.9, 1.2)) });
    const p = I.person(g, 880, GY + 90, { h: 380, pose: 'hold', dir: -1, shirt: '#EEF1F6', pants: '#3A4566', glasses: true, hs: 'long' });
    I.milk(g, p.hand[0], p.hand[1] + 20, 90, { kind: 'glass', fill: 0.8 });
    I.figure(g, 90, 760, 75, '°C', t, CUTS[7] + 0.6, { sub: 'ПАСТЕРИЗАЦИЯ', size: 150, col: '#FF8A00' });
  });
  I.label(g, 'ЗАВОД', 300, t, CUTS[7]);
  I.title(g, 'Проверяют и *греют до 75 °C*', 330, t, CUTS[7] + 0.1);
}
// 8. Розлив: пакеты едут по конвейеру, рабочие у ленты
function s8(g, lt, t) {
  win(g, lt, { bg: '#1A2238' }, (g) => {
    for (let i = 0; i < 4; i++) I.winR(g, 90 + i * 240, 840, 190, 200, 0.5, { glow: false });
    I.ground(g, 40, 1040, GY, 1620, { col: '#202B45' });
    I.belt(g, 60, 1020, 1170, { t: lt, legs: 330, speed: 220, gap: 200, item: (g, x, y, i) => I.milk(g, x, y, 200, { kind: 'carton', col: ['#3B82F6', '#22C55E'][i % 2], label: 'МОЛОКО' }) });
    I.person(g, 170, GY + 70, { h: 390, pose: 'hold', shirt: '#EEF1F6', pants: '#3A4566', helmet: '#FFC61A' });
    I.person(g, 900, GY + 70, { h: 380, pose: 'point', dir: -1, shirt: '#FF8A00', pants: '#3A4566', helmet: '#FFC61A' });
    I.figure(g, 90, 790, 12000, 'пакетов в час', t, CUTS[8] + 0.4, { sub: 'РОЗЛИВ', size: 130, d: 1.2 });
  });
  I.label(g, 'ЦЕХ РОЗЛИВА', 300, t, CUTS[8]);
  I.title(g, 'Молоко *разливают в пакеты*', 330, t, CUTS[8] + 0.1);
}
// 9. Жёлтая шторка: итоги пути крупными цифрами и пакет молока
function s9(g, lt, t) {
  I.label(g, 'ПУТЬ ЗА СУТКИ', 300, t, CUTS[9] + 0.2, true);
  I.title(g, 'От коровы *до полки*', 330, t, CUTS[9] + 0.3, { dark: true, size: 76 });
  I.stats(g, [['В дороге', 24, 'часа'], ['Расстояние', 120, 'км'], ['Холод всё время', 4, '°C']], t, CUTS[9] + 0.5, { y: 640, gap: 300 });
  const p = I.sp((lt - 0.6) / 0.6); if (p > 0) { g.save(); g.translate(820, 1560); g.scale(p, p); g.translate(-820, -1560); I.milk(g, 820, 1560, 560, { kind: 'carton', col: '#3B82F6', label: 'МОЛОКО' }); g.restore(); }
}
// 10. Магазин: холодильник наполняется, продавец ставит пакет, мама с сыном берут молоко
function s10(g, lt, t) {
  win(g, lt, { bg: '#1E2840' }, (g) => {
    g.fillStyle = '#26304A'; g.fillRect(40, 560, 1000, 30);
    I.ground(g, 40, 1040, GY, 1620, { col: '#2A3555' });
    I.fridge(g, 330, GY, 560, 900, { rows: 4, cols: 5, n: I.eio(pr(lt, 0.1, 1.6)), price: '89 ₽', tones: ['#3B82F6', '#22C55E', '#FF6B6B'] });
    const w = I.person(g, 690, GY + 40, { h: 370, pose: 'hold', dir: -1, shirt: '#22C55E', apron: '#FFB21E', cap: '#22C55E' });
    I.milk(g, w.hand[0], w.hand[1] + 40, 130, { kind: 'carton', col: '#3B82F6' });
    const x = I.mix(1200, 880, I.eo(pr(lt, 0.3, 1.6)));
    I.person(g, x, GY + 80, { h: 370, pose: lt < 1.6 ? 'walk' : 'stand', t: lt, dir: -1, dress: '#FF7EB6', shirt: '#FF7EB6', hs: 'long', bag: '#FFB21E' });
    I.person(g, x + 110, GY + 100, { h: 370, age: 'kid', pose: lt < 1.6 ? 'walk' : 'point', t: lt, dir: -1, shirt: '#3B82F6', ph: 1.5 });
    I.figure(g, 1000, 700, '8:00', '', t, CUTS[10] + 0.5, { sub: 'МАГАЗИН ОТКРЫТ', size: 120, al: 'right' });
  });
  I.label(g, 'МАГАЗИН', 300, t, CUTS[10]);
  I.title(g, 'К *8 утра* молоко на полке', 330, t, CUTS[10] + 0.1);
}
// 11. Финал: весь путь в одном окне, маршрут пунктиром, фраза-итог
function s11(g, lt, t) {
  win(g, lt, { sky: 'morning' }, (g) => {
    I.sun(g, 880, 700, 60, { t: lt });
    I.ground(g, 40, 1040, GY, 1620, { col: '#1C3A2E', line: '#2E6A4A' });
    const pts = [[180, 1420], [430, 1420], [660, 1420], [900, 1420]], p = I.eio(pr(lt, 0.2, 1.6));
    g.strokeStyle = C.amber; g.lineWidth = 6; g.setLineDash([16, 12]); g.lineDashOffset = -lt * 60; g.beginPath(); g.moveTo(140, 1560); g.lineTo(140 + 820 * p, 1560); g.stroke(); g.setLineDash([]);
    const pop = (i, fn) => { const q = I.sp((lt - 0.1 - i * 0.3) / 0.45); if (q <= 0) return; const [x] = pts[i]; g.save(); g.translate(x, GY); g.scale(q, q); g.translate(-x, -GY); fn(x); g.restore(); };
    pop(0, (x) => { I.barn(g, x - 20, GY, 220, 340); I.cow(g, x + 40, GY + 20, 260, { pose: 'eat', t: lt }); });
    pop(1, (x) => I.truck(g, x, GY + 20, 320, { col: '#3B82F6', t: 0, driver: false }));
    pop(2, (x) => I.factory(g, x, GY, 300, 380, { silos: 1, t: lt, lit: 1 }));
    pop(3, (x) => { I.shop(g, x, GY, 240, 300, { sign: 'Продукты', lit: 1 }); });
    [[0, 'ферма'], [1, 'дорога'], [2, 'завод'], [3, 'магазин']].forEach(([i, s]) => { const q = I.eo((lt - 0.3 - i * 0.3) / 0.3); if (q <= 0) return; g.save(); g.globalAlpha *= q; g.fillStyle = C.text; g.font = I.font(30, 700, 'mono'); g.textAlign = 'center'; g.fillText(s, pts[i][0], 1600); g.restore(); });
    const b = I.sp((lt - 1.4) / 0.5); if (b > 0) { I.glow(g, 540, 960, 260 * b, C.amber, 0.6); g.save(); g.translate(540, 1100); g.scale(b, b); g.translate(-540, -1100); I.milk(g, 540, 1100, 400, { kind: 'bottle', col: '#3B82F6', label: 'МОЛОКО' }); g.restore(); }
  });
  I.label(g, 'ИТОГ', 300, t, CUTS[11]);
  I.title(g, 'От фермы *до вашего стола*', 330, t, CUTS[11] + 0.1, { size: 76 });
}
const SC = [s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11];
function draw(t, k) {
  const g = k.g, { i, lt } = I.scene(t, CUTS);
  I.bg(g, 'ПУТЬ МОЛОКА', 'ФЕРМА → МАГАЗИН');
  if (i === 9) I.wipe(g, I.eio(lt / 0.4));
  SC[i](g, lt, t);
}
function sound(s) {
  I.cutSounds(s, CUTS, 'wood', 0.07);
  s.play(0.2, 'sparkle', 0.09); s.play(1.8, 'pop_soft', 0.1);
  s.play(3.3, 'pop_soft', 0.09); s.play(3.35, 'counter', 0.06);
  [5.9, 6.05, 6.2].forEach((x) => s.play(x, 'pop_soft', 0.09)); s.play(6.3, 'counter', 0.07);
  s.play(9.0, 'bubble', 0.08); s.play(9.4, 'pop_soft', 0.08);
  s.play(11.5, 'counter', 0.07); s.play(12.8, 'toggle_on', 0.08);
  s.play(14.2, 'bubble', 0.08); s.play(15.4, 'pop_soft', 0.09); s.play(14.8, 'counter', 0.06);
  s.play(17.2, 'counter', 0.07); s.play(18.0, 'bubble', 0.06);
  s.play(19.6, 'pop_soft', 0.09); s.play(20.0, 'counter', 0.07);
  s.play(22.4, 'counter', 0.07); [22.6, 23.5, 24.4].forEach((x) => s.play(x, 'tick', 0.06));
  s.play(24.9, 'bubble_down', 0.1); [25.3, 25.5, 25.7].forEach((x) => s.play(x, 'counter', 0.06)); s.play(25.4, 'pop_soft', 0.09);
  s.play(27.8, 'pop_soft', 0.08); s.play(28.1, 'counter', 0.06);
  [30.7, 31.0, 31.3, 31.6].forEach((x) => s.play(x, 'pop_soft', 0.09)); s.play(32.2, 'success3', 0.1);
}
