'use strict';
// Educational desktop PC: parts, real disassembly order and a procedural 3D model.
const PCParts = (() => {
  // needs: parts that must be installed underneath; over: parts that physically cover this one.
  const parts = [
    {id: 'panel', name: 'Боковая крышка', short: 'Крышка', needs: [], over: [],
      role: 'Закрывает корпус, защищает детали от пыли и направляет поток воздуха.',
      fact: 'Перед разборкой ПК выключают из розетки и снимают статический заряд, коснувшись металла корпуса.',
      how: 'Открутите два винта сзади и сдвиньте крышку назад.'},
    {id: 'gpu', name: 'Видеокарта (GPU)', short: 'Видеокарта', needs: ['mb'], over: ['panel'],
      role: 'Строит изображение на экране и считает графику: игры, 3D, видео, нейросети.',
      fact: 'В видеокарте тысячи маленьких ядер — они работают параллельно, поэтому GPU так хорош в графике и ИИ.',
      how: 'Отключите кабель питания, открутите винт на задней планке, нажмите защёлку слота PCIe и потяните вверх.'},
    {id: 'ram', name: 'Оперативная память (RAM)', short: 'ОЗУ', needs: ['mb'], over: ['panel'],
      role: 'Быстрая временная память: в ней лежат программы и данные, с которыми процессор работает прямо сейчас.',
      fact: 'При выключении питания всё содержимое ОЗУ стирается — поэтому несохранённый документ пропадает.',
      how: 'Отожмите защёлки по краям слота — модуль приподнимется сам.'},
    {id: 'cooler', name: 'Кулер процессора', short: 'Кулер', needs: ['cpu'], over: ['panel'],
      role: 'Отводит тепло от процессора: радиатор забирает тепло, вентилятор продувает его воздухом.',
      fact: 'Между кулером и процессором наносят термопасту — она заполняет микронеровности и улучшает теплоотвод.',
      how: 'Отключите вентилятор от платы, ослабьте крепления крест-накрест и аккуратно снимите радиатор.'},
    {id: 'cpu', name: 'Процессор (CPU)', short: 'Процессор', needs: ['mb'], over: ['panel', 'cooler'],
      role: '«Мозг» компьютера: выполняет команды программ и управляет работой остальных частей.',
      fact: 'Современный процессор выполняет миллиарды операций в секунду; частота 4 ГГц — это 4 млрд тактов в секунду.',
      how: 'Поднимите рычаг сокета и достаньте процессор за края, не касаясь контактов.'},
    {id: 'ssd', name: 'Накопитель SSD M.2', short: 'SSD', needs: ['mb'], over: ['panel', 'gpu'],
      role: 'Долговременная память: хранит систему, программы и файлы даже без питания.',
      fact: 'SSD не имеет движущихся частей и в десятки раз быстрее старых жёстких дисков HDD.',
      how: 'Открутите маленький винт на конце модуля — SSD приподнимется, вытяните его из слота под углом.'},
    {id: 'psu', name: 'Блок питания (PSU)', short: 'Блок питания', needs: [], over: ['panel'],
      role: 'Преобразует переменный ток из розетки в постоянные 12, 5 и 3,3 В для всех деталей.',
      fact: 'Мощность блока питания подбирают с запасом 20–30% к суммарному потреблению деталей.',
      how: 'Отключите все кабели питания от деталей, открутите четыре винта сзади корпуса.'},
    {id: 'mb', name: 'Материнская плата', short: 'Мат. плата', needs: [], over: ['panel'],
      role: 'Главная плата: соединяет процессор, память, видеокарту, накопители и порты в одну систему.',
      fact: 'Дорожки на плате — это тонкие медные проводники; по ним данные идут между деталями.',
      how: 'Снимите всё, что на ней установлено, отключите кабели и открутите винты-стойки.'}
  ];
  const byId = Object.fromEntries(parts.map(p => [p.id, p]));
  const ids = parts.map(p => p.id);
  const assembled = () => Object.fromEntries(ids.map(id => [id, true]));
  const disassembled = () => Object.fromEntries(ids.map(id => [id, false]));

  function canRemove(state, id) {
    const part = byId[id]; if (!part) return {ok: false, reason: 'Такой детали нет.'};
    if (!state[id]) return {ok: false, reason: `${part.name} уже снята.`};
    const cover = part.over.find(o => state[o]); if (cover) return {ok: false, reason: `Сначала снимите: ${byId[cover].short.toLowerCase()}.`, blocker: cover};
    const dependent = ids.find(o => state[o] && byId[o].needs.includes(id));
    if (dependent) return {ok: false, reason: `На этой детали ещё стоит ${byId[dependent].short.toLowerCase()} — снимите её первой.`, blocker: dependent};
    return {ok: true};
  }
  function canInstall(state, id) {
    const part = byId[id]; if (!part) return {ok: false, reason: 'Такой детали нет.'};
    if (state[id]) return {ok: false, reason: `${part.name} уже установлена.`};
    const missing = part.needs.find(n => !state[n]); if (missing) return {ok: false, reason: `Сначала установите: ${byId[missing].short.toLowerCase()}.`, blocker: missing};
    const cover = part.over.find(o => state[o]); if (cover) return {ok: false, reason: `Мешает ${byId[cover].short.toLowerCase()} — снимите её, чтобы поставить деталь.`, blocker: cover};
    return {ok: true};
  }
  // A valid full sequence, used for hints and tests.
  function plan(state, mode) {
    const s = {...state}, order = [];
    for (let guard = 0; guard < 40; guard++) {
      // When installing, never put a part over something that still has to go in underneath it.
      const blocksOthers = id => ids.some(o => o !== id && !s[o] && byId[o].over.includes(id));
      const next = ids.find(id => mode === 'remove' ? canRemove(s, id).ok : canInstall(s, id).ok && !blocksOthers(id));
      if (!next) break; s[next] = mode !== 'remove'; order.push(next);
    }
    return order;
  }
  return {parts, byId, ids, assembled, disassembled, canRemove, canInstall, plan};
})();
if (typeof module !== 'undefined') module.exports = {PCParts};
