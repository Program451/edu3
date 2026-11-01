'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {AssistantCamera} = require('../public/assistant-camera');
function fixture(getUserMedia, extra = {}) {
  const states = [], video = {srcObject: null, play: async () => {}};
  const camera = new AssistantCamera({video, mediaDevices: {getUserMedia}, onState: (...s) => states.push(s), ...extra});
  return {camera, states, video};
}
function stream() {
  const track = {stopped: false, stop() { this.stopped = true; }, addEventListener(type, fn) { this[type] = fn; }};
  return {track, getTracks: () => [track], getVideoTracks: () => [track]};
}
test('AR camera: permission failures produce a recoverable state and retry works', async () => {
  let denied = true; const media = stream();
  const {camera, states, video} = fixture(async () => { if (denied) throw {name: 'NotAllowedError'}; return media; });
  assert.equal(await camera.start(), false); assert.equal(states.at(-1)[0], 'error');
  assert.match(states.at(-1)[1], /Доступ к камере запрещён/); assert.equal(video.srcObject, null);
  denied = false; assert.equal(await camera.start(), true); assert.equal(states.at(-1)[0], 'live');
  assert.equal(video.srcObject, media); camera.stop(); assert.equal(media.track.stopped, true);
});
test('AR camera: cancel before permission grant stops the late stream', async () => {
  let resolve; const media = stream();
  const {camera, states, video} = fixture(() => new Promise(r => resolve = r));
  const pending = camera.start(); camera.stop(); resolve(media);
  assert.equal(await pending, false); assert.equal(media.track.stopped, true);
  assert.equal(video.srcObject, null); assert.equal(states.at(-1)[0], 'idle');
});
test('AR camera: switching cameras ignores a stale request', async () => {
  let resolve; const first = stream(), second = stream(); let count = 0;
  const {camera, video} = fixture(() => ++count === 1 ? new Promise(r => resolve = r) : Promise.resolve(second));
  const pending = camera.start(); assert.equal(await camera.start('user'), true);
  resolve(first); assert.equal(await pending, false); assert.equal(first.track.stopped, true);
  assert.equal(video.srcObject, second); second.track.ended(); assert.equal(video.srcObject, null);
});
test('AR camera: ignored permission times out, late permission is cleaned up', async () => {
  let resolve; const media = stream();
  const {camera, states, video} = fixture(() => new Promise(r => resolve = r), {timeout: 5});
  const pending = camera.start(); await new Promise(r => setTimeout(r, 15));
  assert.equal(states.at(-1)[0], 'error'); resolve(media); await pending;
  assert.equal(media.track.stopped, true); assert.equal(video.srcObject, null);
});
test('AR camera: unavailable device, insecure context and playback error are explicit', async () => {
  for (const name of ['NotFoundError', 'NotReadableError', 'OverconstrainedError']) {
    const {camera, states} = fixture(async () => { throw {name}; });
    assert.equal(await camera.start(), false); assert.equal(states.at(-1)[0], 'error');
  }
  let called = false; const insecure = fixture(async () => { called = true; }, {secure: false});
  assert.equal(await insecure.camera.start(), false); assert.equal(called, false);
  const media = stream(), broken = fixture(async () => media);
  broken.video.play = async () => { throw new Error('Playback unavailable'); };
  assert.equal(await broken.camera.start(), false); assert.equal(media.track.stopped, true);
  assert.equal(broken.video.srcObject, null);
});
