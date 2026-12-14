'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {PCParts} = require('../public/pc-model.js');
const XRKit = require('../public/xr-kit.js');

test('PC disassembly follows a real workshop order', () => {
  const s = PCParts.assembled();
  assert.equal(PCParts.canRemove(s, 'cpu').ok, false, 'cpu is under the side panel and cooler');
  assert.equal(PCParts.canRemove(s, 'panel').ok, true);
  s.panel = false;
  assert.match(PCParts.canRemove(s, 'cpu').reason, /кулер/i);
  assert.equal(PCParts.canRemove(s, 'ssd').ok, false, 'ssd sits under the graphics card');
  assert.equal(PCParts.canRemove(s, 'mb').ok, false, 'parts are still mounted on the motherboard');
  s.cooler = false; assert.equal(PCParts.canRemove(s, 'cpu').ok, true);
});

test('full plans take every part out and back in', () => {
  const out = PCParts.plan(PCParts.assembled(), 'remove');
  assert.equal(out.length, PCParts.ids.length); assert.equal(out[0], 'panel');
  assert.ok(out.indexOf('cooler') < out.indexOf('cpu')); assert.ok(out.indexOf('gpu') < out.indexOf('ssd')); assert.equal(out.at(-1) === 'mb' || out.at(-1) === 'psu', true);
  const back = PCParts.plan(PCParts.disassembled(), 'install');
  assert.equal(back.length, PCParts.ids.length); assert.equal(back.at(-1), 'panel');
  assert.ok(back.indexOf('mb') < back.indexOf('cpu')); assert.ok(back.indexOf('cpu') < back.indexOf('cooler')); assert.ok(back.indexOf('ssd') < back.indexOf('gpu'));
});

test('installing respects what must be underneath', () => {
  const s = PCParts.disassembled();
  assert.match(PCParts.canInstall(s, 'cpu').reason, /мат/i);
  s.mb = true; s.gpu = true;
  assert.match(PCParts.canInstall(s, 'ssd').reason, /видеокарт/i);
  s.panel = true; assert.equal(PCParts.canInstall(s, 'ram').ok, false, 'closed case blocks installs');
});

test('lesson answers become board slides', () => {
  const steps = XRKit.steps('1. **Процессор** — выполняет команды.\nОн очень быстрый.\n2. Память: хранит данные [1].\n3. Итог — всё вместе.');
  assert.equal(steps.length, 3);
  assert.deepEqual(steps[0], {title: 'Процессор', body: 'выполняет команды. Он очень быстрый.'});
  assert.equal(steps[1].title, 'Память'); assert.equal(steps[1].body, 'хранит данные.');
});

test('quiz answers are parsed, latin or cyrillic letters', () => {
  const q = XRKit.quiz('ВОПРОС: Что хранит файлы без питания?\nА) ОЗУ\nБ) SSD\nВ) Кулер\nОТВЕТ: Б');
  assert.equal(q.question, 'Что хранит файлы без питания?'); assert.equal(q.correct, 'B'); assert.equal(q.options[1].text, 'SSD');
  assert.equal(XRKit.quiz('Просто текст без формата'), null);
});
