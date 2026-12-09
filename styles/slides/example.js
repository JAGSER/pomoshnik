// Демо «Ветклиника «Лапа»: итоги года (пример отчёта)»: только SLIDES и обычный canvas. ~34 с, 10 страниц.
// Каждая страница: метка и заголовок-вывод сверху, ниже ОДИН главный блок до y 1500: крупная иллюстрация pic с людьми,
// животными, домами, машиной (рост взрослого 360–420 px) + число рядом. Внизу тёмная плашка в такт речи.
const S = SLIDES, P = S.P, X0 = 64, X1 = 1016, W0 = 952;
const SKY = '#EAF3F6', GRASS = '#D7E9D4', ROAD = '#C9D3D8';
const ground = (g, y, c) => { g.fillStyle = c || GRASS; g.fillRect(X0, y, W0, 1600 - y); };
// питомец на руках: функция item для S.person
const kitten = (g, x, y, H) => S.cat(g, x + H * .05, y + H * .12, H / 300 * .5, { col: 'рыжий', pose: 'sit' });
const puppy = (g, x, y, H) => S.dog(g, x + H * .06, y + H * .14, H / 300 * .5, { col: 'бежевый', pose: 'sit' });

// ---------- 1. Обложка [0-3.4]: клиника, девочка ведёт собаку, кот у двери
function pCover(g, t, lt) {
  S.bg(g, t);
  S.head(g, t, { t0: 0, label: 'ОТЧЁТ · 2026', title: 'Ветклиника@0.02 *«Лапа»@0.4', size: 112, lines: 1 });
  S.appear(g, t, .05, g => S.pic(g, X0, 430, W0, 1070, g => {
    S.cloud(g, 250, 560, 1.2); S.sun(g, 860, 580, 60, { col: 'жёлтый', t });
    ground(g, 1330); S.tree(g, 160, 1340, 1.5, { kind: 'oak', t });
    S.shop(g, 640, 1340, 560, 560, { sign: 'ЛАПА', awn: P.teal, col: '#F4F7F8' });
    S.cat(g, 800, 1345, 1.0, { col: 'серый', pose: 'sit', t });
    const wx = S.lerp(150, 380, S.eo(S.pr(t, .4, 3.2)));
    S.person(g, wx, 1460, 1.4, { age: 'child', pose: 'walk', t, coat: 'розовый', dress: 1, hairStyle: 'long', hair: 'blond', bag: 'жёлтый' });
    S.dog(g, wx + 190, 1465, 1.3, { col: 'рыжий', pose: 'walk', t });
  }, { fill: SKY }), { kind: 'up', dist: 80, dur: .4 });
}

// ---------- 2. Пациенты [3.4-7.0]: счётчик 1 200 → 2 400 и очередь хозяев с питомцами
function pPatients(g, t, lt) {
  S.bg(g, t, { mark: '01', lt });
  const y = S.head(g, t, { t0: 3.42, label: '01 · ПАЦИЕНТЫ', title: 'Пациентов@3.5 *вдвое@3.95 больше' });
  S.appear(g, t, 3.55, g => S.kpi(g, X0, y + 30, W0, 250, { label: 'ПРИЁМОВ ЗА ГОД', v: S.kf([[3.7, 1200], [5.2, 2400]], t, S.eo), step: 1, size: 130, note: 'в прошлом году 1 200' }), { kind: 'up', dist: 30 });
  const py = y + 310;
  S.appear(g, t, 3.75, g => S.pic(g, X0, py, W0, 1500 - py, g => {
    ground(g, 1420, '#E7EEF1');
    S.people(g, [
      { x: 190, y: 1480, s: 1.45, pose: 'hold', coat: 'синий', item: kitten, phase: 0 },
      { x: 470, y: 1480, s: 1.4, pose: 'stand', coat: 'зелёный', hairStyle: 'long', hair: 'brown', phase: .4 },
      { x: 790, y: 1480, s: 1.3, age: 'old', pose: 'stand', coat: 'сиреневый', glasses: 1, phase: .8 },
    ], t);
    S.dog(g, 620, 1485, 1.2, { col: 'коричневый', pose: 'sit', t });
    S.dog(g, 940, 1485, .9, { col: 'белый', pose: 'sit', t, dir: -1 });
  }, { fill: '#F4F7F8' }), { kind: 'up', dist: 60 });
}

// ---------- 3. Кто лечится [7.0-10.4]: рейтинг и крупные животные под ним
const PETS = [{ l: 'Собаки', a: 58, hi: 1 }, { l: 'Кошки', a: 34 }, { l: 'Птицы', a: 8 }];
function pKinds(g, t, lt) {
  S.bg(g, t);
  const y = S.head(g, t, { t0: 7.02, label: '02 · КТО ЛЕЧИТСЯ', title: 'Больше@7.1 всего *собак@7.6' });
  S.hbars(g, t, X0, y + 20, W0, 130, PETS, { t0: 7.2, maxA: 58, barW: 640, fa: v => v + ' %', hiK: S.pr(t, 7.6, 8.0) });
  const py = y + 430;
  S.appear(g, t, 7.5, g => S.pic(g, X0, py, W0, 1500 - py, g => {
    ground(g, 1440, '#E7EEF1');
    S.dog(g, 270, 1450, 1.7, { col: 'рыжий', pose: 'stand', t });
    S.cat(g, 640, 1450, 1.4, { col: 'серый', pose: 'sit', t });
    S.bird(g, 860, 1340 - 20 * Math.sin(t * 2), 1.3, { t, col: 'голубой' });
  }, { fill: '#F4F7F8' }), { kind: 'pop', x: 540, y: py + 300 });
}

// ---------- 4. Выезды [10.4-13.8]: бирюзовая машина врача едет по улице мимо домов
function pVisits(g, t, lt) {
  S.bg(g, t);
  const y = S.head(g, t, { t0: 10.42, label: '03 · ВЫЕЗДЫ', title: 'Врач@10.5 *едет@10.9 к вам' });
  S.appear(g, t, 10.45, g => S.pic(g, X0, y + 30, W0, 1500 - y - 30, g => {
    S.cloud(g, 300, y + 150, 1.0); S.cloud(g, 820, y + 110, .8);
    [[230, 380, 440, 'жёлтый'], [620, 340, 400, 'голубой'], [940, 300, 380, 'розовый']].forEach(([x, w, h, c]) => S.house(g, x, 1250, w, h, { col: c, roof: P.ink2 }));
    S.tree(g, 440, 1255, 1.1, { t });
    g.fillStyle = ROAD; g.fillRect(X0, 1250, W0, 260); g.fillStyle = '#FFFFFF'; for (let i = 0; i < 6; i++) g.fillRect(X0 + 40 + i * 170, 1376, 90, 10);
    S.car(g, S.lerp(-150, 1180, S.eio(S.pr(t, 10.7, 13.6))), 1450, 1.9, { col: 'бирюзовый', t });
  }, { fill: SKY }), { kind: 'up', dist: 60 });
  S.appear(g, t, 11.4, g => S.kpi(g, 600, y + 60, 390, 230, { dark: true, label: 'ВЫЕЗДОВ', v: S.count(t, 11.45, 12.3, 0, 340), size: 110 }), { kind: 'pop', x: 795, y: y + 175 });
}

// ---------- 5. Команда [13.8-17.0]: шесть врачей в ряд, машут на «врачей»
function pTeam(g, t, lt) {
  S.bg(g, t, { mark: '04', lt });
  const y = S.head(g, t, { t0: 13.82, label: '04 · КОМАНДА', title: 'Шесть@13.9 *врачей@14.3' });
  S.appear(g, t, 13.9, g => S.pic(g, X0, y + 30, W0, 1500 - y - 30, g => {
    ground(g, 1400, '#E7EEF1');
    S.appear(g, t, 14.0, g => { g.fillStyle = P.teal; g.fillRect(510, y + 90, 60, 180); g.fillRect(450, y + 150, 180, 60); }, { kind: 'pop', x: 540, y: y + 180 }); // знак клиники
    const L = [];
    for (let i = 0; i < 6; i++) L.push({ x: 150 + i * 156, y: 1470 - (i % 2) * 30, s: i % 2 ? 1.45 : 1.55, pose: t > 14.3 + i * .08 ? 'wave' : 'stand', coat: '#FFFFFF', pants: P.teal,
      hairStyle: ['short', 'long', 'bun', 'short', 'long', 'bald'][i], hair: ['brown', 'dark', 'blond', 'dark', 'red', 'dark'][i], skin: i % 4, phase: i * .3 });
    S.people(g, L, t);
  }, { fill: '#F4F7F8' }), { kind: 'up', dist: 60 });
}

// ---------- 6. Средний чек [17.0-20.4]: чек печатается, врач держит котёнка
function pCheck(g, t, lt) {
  S.bg(g, t);
  const y = S.head(g, t, { t0: 17.02, label: '05 · СРЕДНИЙ ЧЕК', title: 'Чек@17.1 *2 000_₽@17.6' });
  S.receipt(g, t, X0 + 120, y + 30, 712, { t0: 17.3, head: '«ЛАПА»', rows: [{ l: 'Приём', r: '900', t: 17.5 }, { l: 'Прививка', r: '1 100', t: 17.9, hi: 1 }],
    total: { l: 'ИТОГО', draw: (g, xr, yb) => S.odo(g, S.count(t, 18.3, 19.0, 0, 2000), xr, yb, 96, { al: 'right', unit: '₽', step: 10 }) } });
  const py = y + 500;
  S.appear(g, t, 17.4, g => S.pic(g, X0, py, W0, 1500 - py, g => {
    ground(g, 1420, '#E7EEF1');
    g.fillStyle = P.ink2; g.fillRect(560, 1250, 360, 22); g.fillRect(590, 1270, 18, 170); g.fillRect(870, 1270, 18, 170);   // стол врача
    S.cat(g, 730, 1252, 1.1, { col: 'рыжий', pose: 'sit', t });
    S.person(g, 330, 1480, 1.5, { pose: 'wave', coat: '#FFFFFF', pants: P.teal, t, hairStyle: 'bun', hair: 'brown' });
  }, { fill: SKY }), { kind: 'up', dist: 60 });
}

// ---------- 7. Урок доброты [20.4-23.8]: дети на стульях, врач показывает щенка, доска мелом
function pLesson(g, t, lt) {
  S.bg(g, t);
  const y = S.head(g, t, { t0: 20.42, label: '06 · ШКОЛА', title: 'Урок@20.5 *доброты@20.9' });
  S.appear(g, t, 20.45, g => S.pic(g, X0, y + 30, W0, 1500 - y - 30, g => {
    ground(g, 1380, '#EFE6D6');
    S.board(g, 110, y + 80, 520, 300, { title: 'Как ухаживать', lines: ['кормить 2 раза', 'гулять каждый день'], n: S.kf([[21.0, 0], [22.4, 2]], t), size: 40 });
    S.person(g, 850, 1460, 1.45, { pose: 'hold', coat: '#FFFFFF', pants: P.teal, item: puppy, t, dir: -1 });
    S.people(g, [0, 1, 2].map(i => ({ x: 170 + i * 200, y: 1460, s: 1.6, age: 'child', pose: 'sit', chair: P.ink2, coat: ['жёлтый', 'красный', 'зелёный'][i], hairStyle: i === 1 ? 'long' : 'short', hair: ['dark', 'blond', 'brown'][i], phase: i * .5 })), t);
  }, { fill: '#F7F1E6' }), { kind: 'up', dist: 60 });
}

// ---------- 8. Приют [23.8-27.4]: 85 питомцев нашли дом, семья ведёт собаку домой
function pShelter(g, t, lt) {
  S.bg(g, t);
  const y = S.head(g, t, { t0: 23.82, label: '07 · ПРИЮТ', title: '*85@24.0 питомцев | нашли@24.6 дом@24.9' });
  S.appear(g, t, 23.9, g => S.pic(g, X0, y + 30, W0, 1500 - y - 30, g => {
    ground(g, 1360); S.sun(g, 880, y + 160, 55, { col: 'жёлтый', t });
    S.house(g, 800, 1370, 360, 480, { col: 'песочный', roof: P.teal, lit: 1 });
    const wx = S.lerp(160, 470, S.eo(S.pr(t, 24.2, 27.0)));
    S.people(g, [{ x: wx, y: 1470, s: 1.45, pose: 'walk', coat: 'оранжевый', phase: 0 }, { x: wx - 160, y: 1470, s: 1.4, age: 'child', pose: 'walk', coat: 'голубой', phase: .5 }], t);
    S.dog(g, wx + 190, 1475, 1.2, { col: 'белый', pose: 'walk', t });
  }, { fill: SKY }), { kind: 'up', dist: 60 });
  S.appear(g, t, 24.0, g => S.kpi(g, X0 + 30, y + 60, 340, 220, { dark: true, label: 'ПИТОМЦЕВ', v: S.count(t, 24.0, 24.8, 0, 85), size: 110 }), { kind: 'pop', x: X0 + 200, y: y + 170 });
}

// ---------- 9. План [27.4-30.8]: второй этаж растёт, статус ФАКТ → ПЛАН
function pPlan(g, t, lt) {
  S.bg(g, t, { mark: '08', lt });
  const y = S.head(g, t, { t0: 27.42, label: '08 · ПЛАН 2027', title: 'Второй@27.5 *этаж@27.9' });
  S.appear(g, t, 27.45, g => S.pic(g, X0, y + 30, W0, 1500 - y - 30, g => {
    ground(g, 1380, '#E7EEF1'); S.cloud(g, 820, y + 160, 1.0);
    const gr = S.kf([[27.9, .5], [29.4, 1]], t, S.eo);
    S.building(g, 540, 1380, 520, 760, { floors: 2, cols: 4, col: P.tealL, win: '#FFFFFF', grow: gr, seed: 3 });
    if (gr < 1) S.hatch(g, 280, 1380 - 760, 520, 760 * (1 - gr), { r: 4 });
    S.people(g, [{ x: 170, y: 1470, s: 1.35, age: 'old', pose: 'stand', coat: 'синий', phase: 0 }, { x: 900, y: 1470, s: 1.4, pose: 'wave', coat: '#FFFFFF', pants: P.teal, dir: -1, phase: .7 }], t);
  }, { fill: SKY }), { kind: 'up', dist: 60 });
}

// ---------- 10. Итог [30.8-34]: три карточки с галочками, собака и кот вместе
const SUM = [['Пациентов вдвое больше', 31.0], ['340 выездов', 31.4], ['85 питомцев дома', 31.8]];
function pFinal(g, t, lt) {
  S.bg(g, t);
  const y = S.head(g, t, { t0: 30.82, label: '09 · ИТОГ', title: 'Год@30.9 *удался@31.2' });
  SUM.forEach(([s, t0], i) => S.appear(g, t, t0, g => { S.card(g, X0, y + 30 + i * 150, W0, 126, { fill: i === 2 ? P.tealP : P.page, line: P.line, r: 16 });
    S.check(g, X0 + 70, y + 93 + i * 150, 34, S.eo(S.pr(t, t0 + .15, t0 + .45))); S.text(g, s, X0 + 130, y + 93 + i * 150, 50, { wt: 800 }); }, { kind: 'up', dist: 24 }));
  const py = y + 490;
  S.appear(g, t, 31.9, g => S.pic(g, X0, py, W0, 1500 - py, g => {
    ground(g, 1420);
    S.person(g, 300, 1480, 1.5, { age: 'child', pose: 'cheer', coat: 'розовый', dress: 1, hairStyle: 'long', hair: 'blond', t });
    S.dog(g, 580, 1480, 1.35, { col: 'рыжий', pose: 'sit', t }); S.cat(g, 820, 1480, 1.2, { col: 'серый', pose: 'sit', t });
  }, { fill: SKY }), { kind: 'pop', x: 540, y: py + 200 });
}

const PAGES = [{ t0: 0, draw: pCover }, { t0: 3.4, draw: pPatients, tr: 'push' }, { t0: 7.0, draw: pKinds, tr: 'up' }, { t0: 10.4, draw: pVisits, tr: 'push' },
  { t0: 13.8, draw: pTeam, tr: 'drill', from: [700, 900, 200, 200] }, { t0: 17.0, draw: pCheck, tr: 'push' }, { t0: 20.4, draw: pLesson, tr: 'cut' },
  { t0: 23.8, draw: pShelter, tr: 'up' }, { t0: 27.4, draw: pPlan, tr: 'push' }, { t0: 30.8, draw: pFinal, tr: 'fade' }];
const PILLS = [[.3, 3.3, 'итоги@.4 *года@.9'], [3.6, 6.9, 'было@3.8 1 200,@4.3 стало@4.8 *2 400@5.2'], [7.3, 10.3, '*58_%@7.7 это@8.2 собаки'],
  [11.3, 13.7, '*340@11.5 выездов@12.0 за@12.4 год'], [14.2, 16.9, 'шесть@14.3 *врачей@14.6 в@15.0 смене'], [17.6, 20.3, 'приём@17.6 и@17.9 *прививка@18.1'],
  [20.9, 23.7, 'уроки@21.0 для@21.4 *детей@21.7'], [24.1, 27.3, '*85@24.1 питомцев@24.5 дома@25.0'], [27.9, 30.7, 'стройка@28.0 *весной@28.6'], [31.3, 34.5, 'спасибо@31.4 *хозяевам@31.9']];

function draw(t, k) {
  const g = S.begin(t, k), d = S.deck(g, t, PAGES);
  S.hud(g, t, { page: d.i + 1, total: PAGES.length, t0: d.t0, t1: d.t1, brand: 'Ветклиника «Лапа» · отчёт', status: [[0, 'ФАКТ · 2026'], [27.4, 'ПЛАН · 2027', 1]], a: 1 - d.ov });
  S.pill(g, t, PILLS);
}

function sound(s) {
  [[.02, 'pop_high', .14], [.4, 'marimba', .12], [.6, 'pop_soft', .12], [3.4, 'marimba_run', .13], [3.7, 'counter', .1], [4.6, 'odometer', .1], [3.9, 'pop_soft', .11],
   [7.0, 'kalimba_run', .12], [7.25, 'tally', .1], [7.6, 'toggle_on', .11], [7.6, 'pop_soft', .11], [10.4, 'marimba_run', .13], [10.8, 'pop_soft', .1], [11.45, 'counter', .1],
   [13.8, 'kalimba_run', .12], [14.3, 'pop_high', .11], [14.5, 'pop_high', .1, 1.1], [17.0, 'marimba_run', .13], [17.5, 'type', .1], [17.9, 'type', .1], [18.3, 'odometer', .11],
   [20.4, 'woodblock', .12], [21.0, 'type', .09], [21.7, 'type', .09], [23.8, 'kalimba_run', .12], [24.05, 'counter', .1], [24.9, 'pop_soft', .11],
   [27.4, 'marimba_run', .13], [27.45, 'toggle_on', .13], [28.0, 'tally', .1], [30.8, 'kalimba_run', .12], [31.15, 'pop_soft', .1], [31.55, 'pop_soft', .1], [31.95, 'success3', .15]]
    .forEach(([t, n, v, p]) => s.play(t, n, v, { pitch: p || 1 }));
}
