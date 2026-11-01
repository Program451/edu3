'use strict';
// One canonical description of exercise state, shared by the browser and server.
const LabDomain = (() => {
  const ids = ['queue','molecule','gears'];
  const titles = {queue:'Очередь сообщений',molecule:'Молекула воды',gears:'Зубчатая передача'};
  const defaults = {queue:{items:[1,2,3],next:4,answer:'',checked:false},molecule:{hydrogen:0,oxygen:0,checked:false},gears:{driver:12,driven:24,direction:'opposite',checked:false}};
  const fail = () => { throw Object.assign(new Error('Некорректное состояние лаборатории'),{status:400}); };
  function initial(id) { if (!ids.includes(id)) return fail(); return JSON.parse(JSON.stringify(defaults[id])); }
  function validate(id,s) {
    if (!ids.includes(id) || !s || typeof s !== 'object' || Array.isArray(s) || (s.checked !== undefined && typeof s.checked !== 'boolean')) return fail();
    const checked = s.checked === true;
    if (id === 'molecule') {
      if (!Number.isInteger(s.hydrogen) || s.hydrogen < 0 || s.hydrogen > 4 || !Number.isInteger(s.oxygen) || s.oxygen < 0 || s.oxygen > 2) return fail();
      return {hydrogen:s.hydrogen,oxygen:s.oxygen,checked};
    }
    if (id === 'gears') {
      if (s.driver !== 12 || ![12,24,36].includes(s.driven) || !['opposite','same'].includes(s.direction)) return fail();
      return {driver:12,driven:s.driven,direction:s.direction,checked};
    }
    if (!Array.isArray(s.items) || s.items.length > 6 || s.items.some(n => !Number.isSafeInteger(n) || n < 1 || n > 999999) || new Set(s.items).size !== s.items.length || !Number.isSafeInteger(s.next) || s.next < 1 || s.next > 1000000 || s.items.some((n,i) => n >= s.next || i > 0 && n <= s.items[i-1]) || !['','fifo','lifo'].includes(s.answer ?? '')) return fail();
    return {items:[...s.items],next:s.next,answer:s.answer || '',checked};
  }
  function normalize(id,s) { try { return validate(id,s); } catch { return initial(id); } }
  function result(id,value) {
    const s = validate(id,value);
    const correct = id === 'queue' ? s.answer === 'fifo' : id === 'molecule' ? s.hydrogen === 2 && s.oxygen === 1 : s.driven === 24 && s.direction === 'opposite';
    const success = {queue:'Верно: FIFO. Первым обрабатывается сообщение, которое пришло раньше.',molecule:'Верно: H₂O — два атома водорода и один атом кислорода. Угол в модели — 104,5°.',gears:'Верно: 12 / 24 = ½. Ведомая шестерня вращается вдвое медленнее и в обратную сторону.'};
    const retry = {queue:s.answer ? 'Проследите, какой блок выходит первым. Для очереди нужен порядок поступления.' : 'Сначала выберите порядок обработки.',molecule:`Сейчас H: ${s.hydrogen}, O: ${s.oxygen}. Для воды нужны ровно 2 H и 1 O.`,gears:s.driven !== 24 ? 'Чтобы уменьшить скорость вдвое, у ведомой должно быть вдвое больше зубьев.' : 'При внешнем зацеплении шестерни вращаются в противоположных направлениях.'};
    return {correct,completed:s.checked && correct,message:correct ? success[id] : retry[id]};
  }
  function summary(id,value) {
    const s = validate(id,value);
    if (id === 'molecule') return `Состав: ${s.hydrogen} H и ${s.oxygen} O. Цель: собрать H₂O (2 H, 1 O). Схематическая модель, угол связей 104,5°.`;
    if (id === 'gears') return `Ведущая: 12 зубьев; ведомая: ${s.driven}; относительная скорость: ${(12/s.driven).toFixed(2)}; выбранное направление: ${s.direction==='opposite'?'противоположное':'одинаковое'}. Цель: ведомая вдвое медленнее, внешнее зацепление. Одинаковое направление показано как ошибочная гипотеза.`;
    return `Очередь слева направо: ${s.items.join(', ') || 'пуста'}. Следующий номер: ${s.next}. Выбранный ответ: ${s.answer || 'не выбран'}. Цель: понять FIFO — первым пришёл, первым вышел.`;
  }
  return {ids,titles,initial,validate,normalize,result,summary};
})();
if (typeof module !== 'undefined') module.exports = LabDomain;
