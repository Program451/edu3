'use strict';
// Detailed computer-science classroom built procedurally (no external assets).
// Repeated objects are instanced, so a standalone headset keeps a low draw-call count.
// Room: x ∈ [-5, 5], z ∈ [-6, 4.4], height 3.2 m; the board is on the z = -6 wall, windows on x = -5.
const ClassroomScene = (() => {
  function build(T, {shadows = false} = {}) {
    const root = new T.Group(); root.name = 'classroom';
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const tex = (w, h, draw, repeat) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); } return t; };
    const std = (o) => new T.MeshStandardMaterial({roughness: .7, metalness: 0, ...o});
    const mesh = (geometry, material, pos, rot, parent = root) => { const m = new T.Mesh(geometry, material); m.position.set(...pos); if (rot) m.rotation.set(...rot); m.castShadow = m.receiveShadow = shadows; parent.add(m); return m; };

    // ---------- instanced batches: one draw call per material ----------
    const batches = new Map(), unitBox = new T.BoxGeometry(1, 1, 1), unitCyl = new T.CylinderGeometry(1, 1, 1, 16), unitSphere = new T.SphereGeometry(1, 16, 12);
    const put = (kind, material, scale, pos, rot = [0, 0, 0], color) => { const key = kind + material.uuid; if (!batches.has(key)) batches.set(key, {kind, material, items: []}); batches.get(key).items.push({scale, pos, rot, color}); };
    const box = (m, size, pos, rot, color) => put('box', m, size, pos, rot, color);
    const cyl = (m, r, h, pos, rot, color) => put('cyl', m, [r, h, r], pos, rot, color);
    const ball = (m, scale, pos, rot, color) => put('sphere', m, scale, pos, rot, color);
    function flush() {
      const o = new T.Object3D();
      for (const {kind, material, items} of batches.values()) {
        const im = new T.InstancedMesh({box: unitBox, cyl: unitCyl, sphere: unitSphere}[kind], material, items.length), tinted = items.some(it => it.color !== undefined);
        items.forEach((it, i) => { o.position.set(...it.pos); o.rotation.set(...it.rot); o.scale.set(...it.scale); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (tinted) im.setColorAt(i, new T.Color(it.color ?? 0xffffff)); });
        im.castShadow = im.receiveShadow = shadows; im.computeBoundingSphere(); root.add(im);
      }
    }

    // ---------- materials & textures ----------
    const parquet = tex(1024, 1024, (g, w, h) => {
      const tones = ['#a8794d', '#b48456', '#9c6d43', '#bb8b5c', '#a27349'];
      for (let y = 0; y < h; y += 64) for (let x = -((y / 64) % 4) * 64; x < w; x += 256) {
        g.fillStyle = tones[Math.floor(rnd() * tones.length)]; g.fillRect(x, y, 256, 64);
        g.strokeStyle = 'rgba(70,40,20,.25)'; g.lineWidth = 1; for (let k = 0; k < 6; k++) { g.beginPath(); const yy = y + 6 + rnd() * 52; g.moveTo(x, yy); g.bezierCurveTo(x + 80, yy + rnd() * 6 - 3, x + 170, yy + rnd() * 6 - 3, x + 256, yy); g.stroke(); }
        g.strokeStyle = 'rgba(40,22,10,.55)'; g.lineWidth = 2; g.strokeRect(x, y, 256, 64);
      }
    }, [5, 5]);
    const plaster = tex(512, 512, (g, w, h) => { g.fillStyle = '#ece6da'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '120,110,95'},${rnd() * .06})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); } }, [4, 2]);
    const ceilingTiles = tex(512, 512, (g, w, h) => { g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4000; i++) { g.fillStyle = 'rgba(150,150,140,.18)'; g.fillRect(rnd() * w, rnd() * h, 2, 2); } g.strokeStyle = '#c9cbc8'; g.lineWidth = 8; for (let i = 0; i <= 512; i += 256) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }, [8, 8]);
    const panel = tex(512, 256, (g, w, h) => { g.fillStyle = '#3f7d70'; g.fillRect(0, 0, w, h); g.strokeStyle = '#356b60'; g.lineWidth = 10; g.strokeRect(24, 24, 210, 208); g.strokeRect(278, 24, 210, 208); g.strokeStyle = '#4f9282'; g.lineWidth = 3; g.strokeRect(30, 30, 198, 196); g.strokeRect(284, 30, 198, 196); }, [10, 1]);
    const M = {
      floor: std({map: parquet, roughness: .45}), wall: std({map: plaster, roughness: .95}), ceiling: std({map: ceilingTiles, roughness: 1}), wainscot: std({map: panel, roughness: .6}),
      trim: std({color: 0xf6f3ec, roughness: .5}), oak: std({color: 0xc49a6c, roughness: .45}), walnut: std({color: 0x6e4b31, roughness: .5}), metal: std({color: 0x59616c, metalness: .7, roughness: .35}),
      chrome: std({color: 0xd5dae0, metalness: .95, roughness: .2}), seat: std({color: 0x3c6e9e, roughness: .55}), black: std({color: 0x15181c, roughness: .5}), white: std({color: 0xf2f2ee, roughness: .6}),
      paint: std({color: 0xffffff, roughness: .6}), leaf: std({color: 0x3f8f4a, roughness: .6, side: T.DoubleSide}), pot: std({color: 0xd9d4cc, roughness: .7}), soil: std({color: 0x3a2a1c, roughness: 1}),
      lamp: new T.MeshStandardMaterial({color: 0xffffff, emissive: 0xfffbf0, emissiveIntensity: 1.2}), glass: new T.MeshPhysicalMaterial({color: 0xdfefff, transparent: true, opacity: .12, roughness: .02, metalness: 0, depthWrite: false}),
      radiator: std({color: 0xf0eeea, roughness: .4, metalness: .2}), cork: std({color: 0xc69c6d, roughness: .95})
    };

    // ---------- shell: floor, ceiling, walls with window openings ----------
    mesh(new T.PlaneGeometry(10, 10.4), M.floor, [0, 0, -.8], [-Math.PI / 2, 0, 0]).castShadow = false;
    mesh(new T.PlaneGeometry(10, 10.4), M.ceiling, [0, 3.2, -.8], [Math.PI / 2, 0, 0]);
    const wall = (w, h, pos, rotY) => mesh(new T.PlaneGeometry(w, h), M.wall, pos, [0, rotY, 0]);
    wall(10, 3.2, [0, 1.6, -6], 0); wall(10, 3.2, [0, 1.6, 4.4], Math.PI); wall(10.4, 3.2, [5, 1.6, -.8], -Math.PI / 2);
    const windows = [-4, -1.2, 1.6], WIN_W = 1.8, WIN_B = .9, WIN_T = 2.6;
    wall(10.4, WIN_B, [-5, WIN_B / 2, -.8], Math.PI / 2); wall(10.4, 3.2 - WIN_T, [-5, (3.2 + WIN_T) / 2, -.8], Math.PI / 2);
    const edges = [-6, ...windows.flatMap(z => [z - WIN_W / 2, z + WIN_W / 2]), 4.4];
    for (let i = 0; i < edges.length; i += 2) wall(edges[i + 1] - edges[i], WIN_T - WIN_B, [-5, (WIN_B + WIN_T) / 2, (edges[i] + edges[i + 1]) / 2], Math.PI / 2);
    // wainscot + skirting + chair rail on the three solid walls
    for (const [w, pos, rot] of [[10, [0, .45, -5.985], 0], [10, [0, .45, 4.385], Math.PI], [10.4, [4.985, .45, -.8], -Math.PI / 2]]) {
      mesh(new T.PlaneGeometry(w, .9), M.wainscot, pos, [0, rot, 0]);
    }
    for (const [len, pos, rot] of [[10, [0, 0, -5.98], 0], [10, [0, 0, 4.38], 0], [10.4, [4.98, 0, -.8], Math.PI / 2], [10.4, [-4.98, 0, -.8], Math.PI / 2]]) {
      box(M.trim, [len, .1, .025], [pos[0], .05, pos[2]], [0, rot, 0]); if (pos[0] > -4) box(M.trim, [len, .05, .03], [pos[0], .92, pos[2]], [0, rot, 0]);
    }
    box(M.trim, [.04, .08, 10.4], [-4.98, 3.16, -.8]); box(M.trim, [10, .08, .04], [0, 3.16, -5.98]); box(M.trim, [10, .08, .04], [0, 3.16, 4.38]); box(M.trim, [.04, .08, 10.4], [4.98, 3.16, -.8]);

    // ---------- windows: frames, sills, curtains, radiators, view outside ----------
    const view = tex(2048, 1024, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h * .7); sky.addColorStop(0, '#6fb2f0'); sky.addColorStop(1, '#d6ecff'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,250,220,.9)'; g.beginPath(); g.arc(w * .72, h * .2, 60, 0, 7); g.fill();
      for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(255,255,255,.75)'; const x = rnd() * w, y = 80 + rnd() * 220; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(x + k * 45, y + Math.sin(k) * 12, 70, 30, 0, 0, 7); g.fill(); } }
      const ridge = (base, amp, color, snow) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, h); let y = base; for (let x = 0; x <= w; x += 32) { y = base - Math.abs(Math.sin(x / 260 + amp) * amp * 3) - rnd() * 22; g.lineTo(x, y); } g.lineTo(w, h); g.fill(); if (snow) { g.fillStyle = 'rgba(255,255,255,.85)'; for (let x = 0; x < w; x += 260) { g.beginPath(); g.moveTo(x + 90, base - amp * 2.6); g.lineTo(x + 140, base - amp * 2.1); g.lineTo(x + 40, base - amp * 2.1); g.fill(); } } };
      ridge(h * .5, 70, '#8fa6c2', true); ridge(h * .6, 40, '#5f7d8f'); ridge(h * .68, 18, '#4e7b4f');
      g.fillStyle = '#5e8f52'; g.fillRect(0, h * .7, w, h * .3);
      for (let i = 0; i < 26; i++) { const x = rnd() * w, y = h * .7 - 10 - rnd() * 30, s = 30 + rnd() * 40; g.fillStyle = '#5a3e2b'; g.fillRect(x - 4, y, 8, s * .8); g.fillStyle = ['#2f6b35', '#3b7d3f', '#467f39'][i % 3]; g.beginPath(); g.arc(x, y - s * .2, s * .55, 0, 7); g.fill(); }
      for (let i = 0; i < 12; i++) { const x = rnd() * w, bw = 60 + rnd() * 90, bh = 60 + rnd() * 140; g.fillStyle = ['#c9c2b6', '#d8d2c6', '#b8b1a6'][i % 3]; g.fillRect(x, h * .7 - bh * .3, bw, bh * .3); }
    });
    mesh(new T.PlaneGeometry(26, 13), new T.MeshBasicMaterial({map: view}), [-8.5, 2.2, -1], [0, Math.PI / 2, 0]).castShadow = false;
    const curtain = new T.PlaneGeometry(.55, 2.05, 24, 1); { const p = curtain.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 34) * .035); curtain.computeVertexNormals(); }
    const curtainMat = std({color: 0x8fb8b0, roughness: .9, side: T.DoubleSide});
    for (const z of windows) {
      for (const dz of [-WIN_W / 2, 0, WIN_W / 2]) box(M.trim, [.09, WIN_T - WIN_B, .06], [-4.97, (WIN_B + WIN_T) / 2, z + dz]);
      for (const y of [WIN_B, WIN_T, 2.05]) box(M.trim, [.09, .06, WIN_W], [-4.97, y, z]);
      mesh(new T.PlaneGeometry(WIN_W, WIN_T - WIN_B), M.glass, [-4.98, (WIN_B + WIN_T) / 2, z], [0, Math.PI / 2, 0]).castShadow = false;
      box(M.white, [.3, .04, WIN_W + .2], [-4.86, WIN_B - .02, z]);
      for (const side of [-1, 1]) { const c = mesh(curtain, curtainMat, [-4.84, 1.72, z + side * (WIN_W / 2 + .12)], [0, Math.PI / 2, 0]); c.castShadow = false; }
      cyl(M.chrome, .015, WIN_W + .9, [-4.84, 2.78, z], [Math.PI / 2, 0, 0]);
      for (let r = 0; r < 18; r++) box(M.radiator, [.08, .55, .03], [-4.9, .42, z - .6 + r * .07]);
    }

    // ---------- lighting fixtures ----------
    for (const x of [-2.4, 2.4]) for (const z of [-3.6, -.4, 2.4]) { box(M.lamp, [1.2, .02, .6], [x, 3.185, z]); box(M.metal, [1.24, .03, .64], [x, 3.195, z]); }
    for (const x of [-4.6, 4.6]) { box(M.black, [.2, .3, .18], [x, 2.85, -5.85]); box(M.metal, [.17, .17, .005], [x, 2.85, -5.758]); }

    // ---------- board wall ----------
    for (const [w, h, x, y] of [[4.74, .05, 0, 2.925], [4.74, .05, 0, .575], [.05, 2.4, -2.345, 1.75], [.05, 2.4, 2.345, 1.75]]) box(M.chrome, [w, h, .05], [x, y, -5.94]);
    box(M.chrome, [4.6, .03, .12], [0, .56, -5.88]);
    [[-1.4, 0xffffff], [-1.3, 0xffe066], [-1.22, 0x8fd3ff], [1.1, 0xffffff]].forEach(([x, c]) => cyl(M.paint, .006, .08, [x, .58, -5.86], [0, 0, Math.PI / 2], c));
    box(M.walnut, [.14, .04, .05], [1.4, .595, -5.87]); box(M.black, [.14, .015, .05], [1.4, .57, -5.87]);
    const poster = (w, h, pos, rot, draw) => { mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map: tex(Math.round(512 * w / Math.max(w, h)) * 2, Math.round(512 * h / Math.max(w, h)) * 2, draw), roughness: .8}), pos, rot).castShadow = false; box(M.walnut, [w + .05, h + .05, .02], [pos[0] - Math.sin(rot[1]) * .012, pos[1], pos[2] - Math.cos(rot[1]) * .012], rot); };
    const font = (g, px, weight = 700) => g.font = `${weight} ${px}px Inter, "Segoe UI", Arial, sans-serif`;
    poster(1.1, 1.5, [-3.95, 1.85, -5.97], [0, 0, 0], (g, w, h) => {
      g.fillStyle = '#10263f'; g.fillRect(0, 0, w, h); g.fillStyle = '#8effd7'; font(g, 46); g.fillText('УСТРОЙСТВО', 50, 90); g.fillStyle = '#fff'; font(g, 64, 800); g.fillText('КОМПЬЮТЕРА', 50, 160);
      const block = (x, y, title, sub, c) => { g.fillStyle = c; g.fillRect(x, y, 300, 150); g.fillStyle = '#0b1221'; font(g, 38, 800); g.fillText(title, x + 22, y + 62); font(g, 24, 500); g.fillText(sub, x + 22, y + 108); };
      block(50, 230, 'CPU', 'обработка', '#59d8c0'); block(430, 230, 'RAM', 'рабочая память', '#ffcf5c'); block(50, 470, 'SSD', 'хранение', '#ff8fab'); block(430, 470, 'GPU', 'графика', '#8fb8ff');
      block(50, 710, 'ВВОД', 'клавиатура, мышь', '#c7f27a'); block(430, 710, 'ВЫВОД', 'монитор, звук', '#ffa36c');
      g.strokeStyle = '#fff'; g.lineWidth = 6; for (const [x1, y1, x2, y2] of [[350, 305, 430, 305], [200, 380, 200, 470], [580, 380, 580, 470], [200, 620, 200, 710], [580, 620, 580, 710]]) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
      g.fillStyle = '#9fb8d6'; font(g, 26, 500); g.fillText('ввод → обработка → хранение → вывод', 50, 960);
    });
    poster(1.0, 1.4, [3.6, 1.8, -5.97], [0, 0, 0], (g, w, h) => {
      g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d3557'; font(g, 60, 800); g.fillText('АЛГОРИТМ', 60, 110); font(g, 26, 500); g.fillText('последовательность шагов', 60, 155);
      const shape = (y, text, kind) => { g.fillStyle = kind === 'if' ? '#ffd166' : kind === 'end' ? '#06d6a0' : '#8ecae6'; g.beginPath(); if (kind === 'if') { g.moveTo(w / 2, y - 60); g.lineTo(w / 2 + 210, y); g.lineTo(w / 2, y + 60); g.lineTo(w / 2 - 210, y); } else if (kind === 'end') g.ellipse(w / 2, y, 200, 50, 0, 0, 7); else g.rect(w / 2 - 200, y - 50, 400, 100); g.fill(); g.fillStyle = '#1d3557'; font(g, 30, 700); g.textAlign = 'center'; g.fillText(text, w / 2, y + 10); g.textAlign = 'left'; };
      g.strokeStyle = '#1d3557'; g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, 260); g.lineTo(w / 2, 1000); g.stroke();
      shape(260, 'НАЧАЛО', 'end'); shape(420, 'Ввести число N', 'op'); shape(590, 'N чётное?', 'if'); shape(760, 'Вывести ответ', 'op'); shape(920, 'КОНЕЦ', 'end');
    });
    const clockTex = tex(512, 512, () => {}), clockCanvas = clockTex.image, clockCtx = clockCanvas.getContext('2d');
    const drawClock = () => { const g = clockCtx, d = new Date(), c = 256; g.clearRect(0, 0, 512, 512); g.fillStyle = '#fff'; g.beginPath(); g.arc(c, c, 240, 0, 7); g.fill(); g.lineWidth = 22; g.strokeStyle = '#22303f'; g.stroke();
      for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, r1 = i % 5 ? 205 : 180; g.lineWidth = i % 5 ? 4 : 10; g.beginPath(); g.moveTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1); g.lineTo(c + Math.sin(a) * 222, c - Math.cos(a) * 222); g.stroke(); }
      const hand = (a, len, wd, col) => { g.strokeStyle = col; g.lineWidth = wd; g.lineCap = 'round'; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.sin(a) * len, c - Math.cos(a) * len); g.stroke(); };
      hand((d.getHours() % 12 + d.getMinutes() / 60) / 12 * Math.PI * 2, 120, 16, '#22303f'); hand((d.getMinutes() + d.getSeconds() / 60) / 60 * Math.PI * 2, 175, 10, '#22303f'); hand(d.getSeconds() / 60 * Math.PI * 2, 190, 4, '#e63946');
      g.fillStyle = '#e63946'; g.beginPath(); g.arc(c, c, 12, 0, 7); g.fill(); clockTex.needsUpdate = true; };
    drawClock(); mesh(new T.CircleGeometry(.22, 48), new T.MeshStandardMaterial({map: clockTex, roughness: .4}), [3.4, 2.72, -5.965], [0, 0, 0]).castShadow = false;

    // ---------- teacher's area ----------
    const tx = 2.1, tz = -4.4;
    box(M.walnut, [1.7, .05, .78], [tx, .76, tz]); box(M.walnut, [1.62, .6, .03], [tx, .44, tz + .36]);
    box(M.walnut, [.45, .72, .72], [tx + .6, .37, tz]); for (const y of [.18, .4, .6]) { box(M.oak, [.43, .18, .01], [tx + .6, y, tz + .365]); box(M.chrome, [.12, .015, .02], [tx + .6, y + .04, tz + .375]); }
    box(M.walnut, [.04, .72, .72], [tx - .82, .37, tz]);
    box(M.black, [.36, .015, .25], [tx - .25, .792, tz - .02], [0, .25, 0]);
    const screen = mesh(new T.PlaneGeometry(.34, .22), new T.MeshStandardMaterial({emissive: 0xffffff, emissiveIntensity: .9, color: 0x000000, emissiveMap: tex(512, 330, (g, w, h) => { g.fillStyle = '#0b1221'; g.fillRect(0, 0, w, h); g.fillStyle = '#59d8c0'; font(g, 40, 800); g.fillText('ЕдуПортал', 30, 70); g.fillStyle = '#dbe7fa'; font(g, 26, 500); g.fillText('VR-урок · Айгуль ✦', 30, 120); g.fillStyle = '#2563eb'; g.fillRect(30, 160, 300, 30); g.fillStyle = '#1b2c47'; g.fillRect(30, 210, 440, 20); g.fillRect(30, 245, 380, 20); })}), [0, 0, 0]);
    const lid = new T.Group(); lid.position.set(tx - .25 - Math.sin(.25) * .12, .8, tz - .02 - Math.cos(.25) * .12); lid.rotation.set(-.25, .25, 0, 'YXZ'); root.add(lid); screen.removeFromParent(); lid.add(screen); screen.position.set(0, .11, .003);
    const lidBack = new T.Mesh(new T.BoxGeometry(.36, .235, .01), M.black); lidBack.position.set(0, .11, -.004); lid.add(lidBack);
    const globeTex = tex(1024, 512, (g, w, h) => { g.fillStyle = '#2f6fb2'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = ['#6fa85a', '#8bbf6a', '#c8b27a'][i % 3]; g.beginPath(); g.ellipse(rnd() * w, h * .15 + rnd() * h * .7, 30 + rnd() * 90, 20 + rnd() * 60, rnd() * 3, 0, 7); g.fill(); } g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26); });
    const globe = mesh(new T.SphereGeometry(.14, 32, 20), std({map: globeTex, roughness: .4}), [tx + .45, 1.03, tz - .1], [0, 0, .4]);
    cyl(M.walnut, .08, .02, [tx + .45, .795, tz - .1]); cyl(M.chrome, .008, .1, [tx + .45, .85, tz - .1]); const ring = mesh(new T.TorusGeometry(.155, .006, 8, 48, Math.PI), M.chrome, [tx + .45, 1.03, tz - .1], [0, Math.PI / 2, .4]); ring.castShadow = false;
    [[0xc0392b, .05], [0x2e86de, .1], [0xf1c40f, .14]].forEach(([c, y], i) => box(M.paint, [.24 - i * .02, .04, .17], [tx + .1, .78 + y - .03, tz + .15], [0, i * .2, 0], c));
    cyl(M.white, .04, .1, [tx - .62, .83, tz + .1]); cyl(M.paint, .042, .006, [tx - .62, .88, tz + .1], [0, 0, 0], 0x59d8c0);
    ball(M.paint, [.04, .04, .04], [tx - .5, .81, tz - .2], [0, 0, 0], 0xd62828);
    // teacher chair (office style)
    cyl(M.black, .26, .02, [tx + .1, .08, tz - .6]); cyl(M.chrome, .03, .35, [tx + .1, .26, tz - .6]); box(M.black, [.5, .08, .48], [tx + .1, .47, tz - .6]); box(M.black, [.48, .55, .07], [tx + .1, .8, tz - .84], [-.1, 0, 0]);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; box(M.black, [.03, .03, .3], [tx + .1 + Math.sin(a) * .15, .05, tz - .6 + Math.cos(a) * .15], [0, a, 0]); }

    // ---------- student desks with chairs, notebooks and laptops ----------
    const rows = [-2.4, -.8, .8], cols = [-2.4, 0, 2.4], books = [0x2e86de, 0xe76f51, 0x2a9d8f, 0xf4a261, 0x9b5de5, 0xef476f];
    for (const z of rows) for (const x of cols) {
      box(M.oak, [1.24, .035, .62], [x, .745, z]); box(M.metal, [1.2, .06, .02], [x, .7, z - .29]);
      for (const dx of [-.58, .58]) { box(M.metal, [.035, .72, .035], [x + dx, .36, z - .26]); box(M.metal, [.035, .72, .035], [x + dx, .36, z + .26]); box(M.metal, [.03, .03, .52], [x + dx, .1, z]); }
      for (const dx of [-.3, .3]) {
        const cz = z + .55; box(M.seat, [.42, .03, .4], [x + dx, .46, cz]); box(M.seat, [.42, .28, .025], [x + dx, .74, cz + .2], [-.08, 0, 0]);
        for (const [lx, lz] of [[-.18, -.17], [.18, -.17], [-.18, .17], [.18, .17]]) box(M.chrome, [.022, .46, .022], [x + dx + lx, .23, cz + lz]);
        box(M.chrome, [.022, .32, .022], [x + dx - .18, .6, cz + .19]); box(M.chrome, [.022, .32, .022], [x + dx + .18, .6, cz + .19]);
        if (x === 0 && z === .8) continue; // the learner's own seat stays free
        const color = books[Math.floor(rnd() * books.length)];
        if (rnd() > .45) { box(M.paint, [.21, .012, .29], [x + dx, .77, z + .05], [0, rnd() * .4 - .2, 0], color); box(M.white, [.2, .004, .28], [x + dx, .778, z + .05], [0, rnd() * .4 - .2, 0]); cyl(M.paint, .004, .15, [x + dx + .13, .768, z + .02], [Math.PI / 2, 0, rnd()], 0xffc300); }
        else { box(M.black, [.32, .016, .22], [x + dx, .772, z + .04]); box(M.metal, [.31, .002, .2], [x + dx, .781, z + .04]); }
      }
    }
    box(M.white, [.22, .006, .3], [.25, .77, .78], [0, -.15, 0]); cyl(M.paint, .004, .15, [.4, .77, .75], [Math.PI / 2, 0, .4], 0x2563eb);

    // ---------- bookshelf, cork board, door, plants ----------
    const sx = 4.8, sz = 1.6;
    box(M.walnut, [.36, 2.1, .04], [sx, 1.05, sz - 1.0]); box(M.walnut, [.36, 2.1, .04], [sx, 1.05, sz + 1.0]); box(M.walnut, [.02, 2.1, 2.04], [sx + .17, 1.05, sz]);
    for (let s = 0; s < 6; s++) {
      const y = .04 + s * .41; box(M.walnut, [.36, .03, 2.0], [sx, y, sz]); if (s === 5) continue;
      let z = sz - .96; while (z < sz + .9) { const bw = .025 + rnd() * .035, bh = .2 + rnd() * .12; if (rnd() > .9) { z += .08; continue; } box(M.paint, [.22, bh, bw], [sx - .03, y + .015 + bh / 2, z + bw / 2], [rnd() > .93 ? .25 : 0, 0, 0], [0xb23a48, 0x1d3557, 0x2a9d8f, 0xe9c46a, 0x264653, 0x6d597a, 0xf4a261, 0x457b9d][Math.floor(rnd() * 8)]); z += bw + .004; }
    }
    box(M.cork, [3.2, 1.2, .03], [0, 1.65, 4.37]); box(M.walnut, [3.26, 1.26, .02], [0, 1.65, 4.385]);
    for (let i = 0; i < 14; i++) { const col = [0xfff3b0, 0xcdeac0, 0xffc8dd, 0xbde0fe, 0xffffff][i % 5]; box(M.paint, [.22 + rnd() * .12, .26 + rnd() * .1, .004], [-1.4 + (i % 7) * .45 + rnd() * .05, 1.95 - Math.floor(i / 7) * .55, 4.35], [0, 0, rnd() * .2 - .1], col); ball(M.paint, [.012, .012, .012], [-1.4 + (i % 7) * .45, 2.08 - Math.floor(i / 7) * .55, 4.345], [0, 0, 0], 0xd62828); }
    const door = [4.97, -4.6];
    box(M.oak, [.05, 2.1, 1.0], [door[0] - .01, 1.05, door[1]]); box(M.trim, [.06, .08, 1.16], [door[0] - .01, 2.14, door[1]]); for (const dz of [-.54, .54]) box(M.trim, [.06, 2.18, .08], [door[0] - .01, 1.09, door[1] + dz]);
    cyl(M.chrome, .012, .14, [door[0] - .07, 1.0, door[1] + .36], [Math.PI / 2, 0, 0]); box(M.chrome, [.03, .08, .05], [door[0] - .045, 1.0, door[1] + .4]);
    mesh(new T.PlaneGeometry(.42, .16), new T.MeshStandardMaterial({map: tex(512, 196, (g, w, h) => { g.fillStyle = '#1d3557'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; font(g, 64, 800); g.fillText('204', 24, 90); font(g, 30, 600); g.fillText('Кабинет информатики', 24, 150); })}), [4.94, 1.75, door[1] - .8], [0, -Math.PI / 2, 0]).castShadow = false;
    for (const [px, pz, s] of [[-4.5, 3.9, 1.1], [4.4, -5.5, 1], [-4.55, -5.5, .8]]) {
      const pot = mesh(new T.CylinderGeometry(.2 * s, .15 * s, .38 * s, 24), M.pot, [px, .19 * s, pz]); cyl(M.soil, .18 * s, .01, [px, .37 * s, pz]);
      for (let i = 0; i < 16; i++) { const a = rnd() * Math.PI * 2, r = .05 + rnd() * .3 * s, y = (.45 + rnd() * .9) * s; ball(M.leaf, [.16 * s, .02, .08 * s], [px + Math.cos(a) * r, y, pz + Math.sin(a) * r], [rnd() * .8 - .4, -a, rnd() * .8 - .4], [0x3f8f4a, 0x2f7a3c, 0x58a55c][i % 3]); cyl(M.leaf, .006, y - .3 * s, [px + Math.cos(a) * r * .5, .37 * s + (y - .37 * s) / 2, pz + Math.sin(a) * r * .5], [0, 0, 0], 0x2f6b35); }
    }
    cyl(M.metal, .14, .32, [-4.3, .16, -5.2]); // waste bin
    flush();

    // ---------- light: soft sky fill + sun through the windows ----------
    const hemi = new T.HemisphereLight(0xfff6e6, 0x8a6a4a, 1.25); root.add(hemi);
    const sun = new T.DirectionalLight(0xfff1d6, 2.4); sun.position.set(-11, 7, -2); sun.target.position.set(0, 0, -1); root.add(sun, sun.target);
    if (shadows) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, {left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30}); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; }
    const fill = new T.PointLight(0xe8f1ff, 1.4, 12, 1.6); fill.position.set(0, 2.9, -2.5); root.add(fill);

    let lastSecond = -1;
    return {group: root, update() { const s = new Date().getSeconds(); if (s !== lastSecond) { lastSecond = s; drawClock(); } globe.rotation.y += .002; }};
  }
  return {build};
})();
if (typeof module !== 'undefined') module.exports = ClassroomScene;
