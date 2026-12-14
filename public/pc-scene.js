'use strict';
// Detailed procedural desktop PC with realistic, staged disassembly:
// unscrew / open latches → pull out along the real direction → carry to the ESD mat (and the reverse).
// Units are metres; origin = bottom centre of the case; +x = front of the case, +z = open side (glass panel).
class PCModel {
  constructor(THREE) {
    const T = this.T = THREE;
    this.group = new T.Group(); this.group.name = 'pc';
    Object.assign(this, {parts: {}, pickables: [], labels: {}, cables: [], spinners: [], glows: [], latches: [], state: PCParts.assembled(), powered: false, onStage: () => {}, onPower: () => {}});
    const geo = new Map(), cache = (k, make) => { if (!geo.has(k)) geo.set(k, make()); return geo.get(k); };
    const B = (w, h, d) => cache(`b${w},${h},${d}`, () => new T.BoxGeometry(w, h, d));
    const C = (r, h, s = 20) => cache(`c${r},${h},${s}`, () => new T.CylinderGeometry(r, r, h, s));
    const std = (color, metalness = .3, roughness = .55, extra = {}) => new T.MeshStandardMaterial({color, metalness, roughness, ...extra});
    const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
    const glow = (color, base = 0x0a0f14) => { const m = std(base, .2, .4, {emissive: color, emissiveIntensity: .05}); this.glows.push(m); return m; };
    const M = this.M = {
      steel: std(0x1c232e, .7, .38), steelLight: std(0x2a3340, .7, .35), black: std(0x101317, .2, .62), plastic: std(0x1b1f25, .05, .7),
      alu: std(0xc3cbd5, .92, .28), darkAlu: std(0x3a414c, .85, .35), copper: std(0xc07a45, 1, .25), gold: std(0xd4af37, 1, .22),
      brass: std(0xb59a4a, .9, .3), rubber: std(0x0b0c0e, 0, .92), white: std(0xe6eaef, .05, .5), greyPlastic: std(0xbfc4ca, .05, .6),
      pcbGreen: std(0x1e6b3f, .15, .55), paste: std(0x8d9299, .2, .8),
      glass: new T.MeshPhysicalMaterial({color: 0x1c2a3c, metalness: .1, roughness: .04, transparent: true, opacity: .26, depthWrite: false, clearcoat: 1}),
      shroud: new T.MeshPhysicalMaterial({color: 0x23282f, metalness: .55, roughness: .32, clearcoat: .8, clearcoatRoughness: .2}),
      mint: glow(0x59d8c0), pink: glow(0xff5d8f), blue: glow(0x4f8dff), led: glow(0x7dffb0, 0x10301f)
    };
    const add = (parent, geometry, material, pos = [0, 0, 0], rot) => { const m = new T.Mesh(geometry, material); m.position.set(...pos); if (rot) m.rotation.set(...rot); parent.add(m); return m; };
    const Y = new T.Vector3(0, 1, 0), AX = {x: new T.Vector3(1, 0, 0), '-x': new T.Vector3(-1, 0, 0), y: Y, z: new T.Vector3(0, 0, 1)};
    const along = (mesh, axis) => { mesh.quaternion.setFromUnitVectors(Y, AX[axis]); return mesh; };
    const label = (text, sub, bg = '#e9edf2', fg = '#101317') => new T.MeshStandardMaterial({roughness: .6, map: tex(512, 160, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = '800 54px Arial'; g.fillText(text, 24, 70); g.font = '500 30px Arial'; g.fillText(sub, 24, 122); g.fillStyle = '#59d8c0'; g.fillRect(w - 60, 20, 36, 36); })});

    // ---------- textures ----------
    const pcbMap = tex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#141b1f'; g.fillRect(0, 0, w, h); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      g.lineCap = 'round';
      for (let i = 0; i < 260; i++) { g.strokeStyle = rnd() > .5 ? '#1f2c31' : '#243539'; g.lineWidth = 1 + rnd() * 3; g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 3; k++) { if (rnd() > .5) x += (rnd() - .5) * 260; else y += (rnd() - .5) * 260; g.lineTo(x, y); } g.stroke(); }
      g.fillStyle = '#4b5a5f'; for (let i = 0; i < 500; i++) g.fillRect(rnd() * w, rnd() * h, 3, 3);
      g.fillStyle = '#dfe6ea'; g.font = '700 34px Arial'; g.fillText('EDU B760M · ЕдуПортал', 520, 980); g.font = '600 20px Arial';
      [['CPU', 230, 230], ['DDR5_A1', 680, 70], ['DDR5_B1', 740, 70], ['PCIE_X16', 230, 730], ['M2_1', 560, 890], ['ATX_PWR', 930, 420], ['CPU_FAN', 420, 70], ['CMOS', 560, 640]].forEach(([t, x, y]) => g.fillText(t, x, y));
    });
    const matMap = tex(1024, 512, (g, w, h) => {
      g.fillStyle = '#163552'; g.fillRect(0, 0, w, h); g.strokeStyle = '#21486d'; g.lineWidth = 2;
      for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#ffd23f'; g.fillRect(24, 24, 60, 60); g.fillStyle = '#163552'; g.font = '900 44px Arial'; g.fillText('⚡', 34, 72);
      g.fillStyle = '#9cc4ea'; g.font = '700 30px Arial'; g.fillText('АНТИСТАТИЧЕСКИЙ КОВРИК · ESD SAFE', 100, 66); g.font = '500 24px Arial'; g.fillText('Кладите детали сюда · ЕдуПортал / AR-мастерская', 100, 100);
    });
    const shadowMap = tex(256, 256, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
    const ihsMap = tex(256, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#d9dee4'); l.addColorStop(1, '#9aa3ad'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.fillStyle = '#5b636c'; g.font = '700 26px Arial'; g.fillText('EDU CORE i7', 40, 110); g.font = '500 18px Arial'; g.fillText('4.8 GHz · 8 ядер', 40, 145); g.fillText('LGA1700  KZ', 40, 175); });

    // ---------- helpers ----------
    const fan = (parent, size, pos, axis, ring) => {
      const f = new T.Group(); f.position.set(...pos); parent.add(f);
      const frame = new T.Group(); f.add(frame); const t = size * .08;
      for (const [w, h, x, y] of [[size, t, 0, (size - t) / 2], [size, t, 0, -(size - t) / 2], [t, size, (size - t) / 2, 0], [t, size, -(size - t) / 2, 0]]) add(frame, B(w, h, size * .22), M.black, [x, y, 0]);
      add(frame, C(size * .14, size * .2, 24), M.black, [0, 0, 0], [Math.PI / 2, 0, 0]);
      const blades = new T.Group(); f.add(blades); this.spinners.push(blades);
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, b = add(blades, B(size * .32, size * .1, size * .012), M.plastic, [Math.cos(a) * size * .26, Math.sin(a) * size * .26, 0]); b.rotation.set(.45, 0, a); }
      if (ring) { const r = new T.Mesh(new T.TorusGeometry(size * .43, size * .012, 8, 48), ring); r.position.z = size * .11; f.add(r); }
      if (axis === 'x') f.rotation.y = Math.PI / 2; else if (axis === 'y') f.rotation.x = -Math.PI / 2; else if (axis === '-y') f.rotation.x = Math.PI / 2;
      return f;
    };
    const screwHead = (parent, pos, axis = 'z', r = .0032) => {
      const s = new T.Group(); s.position.set(...pos); parent.add(s);
      add(s, C(r, .0022, 16), M.alu, [0, .0011, 0]); add(s, B(r * 1.4, .0006, r * .35), M.black, [0, .0023, 0]); add(s, B(r * .35, .0006, r * 1.4), M.black, [0, .0023, 0]);
      along(s, axis); s.userData = {base: s.position.clone(), axis: AX[axis].clone(), q0: s.quaternion.clone()}; return s;
    };

    // ---------- case (fixed) ----------
    const shell = this.shell = new T.Group(); this.group.add(shell);
    add(shell, B(.44, .01, .22), M.steel, [0, .005, 0]); add(shell, B(.44, .012, .22), M.steel, [0, .454, 0]); add(shell, B(.3, .002, .13), M.black, [-.02, .461, 0]);
    add(shell, B(.022, .46, .22), M.plastic, [.226, .23, 0]); add(shell, B(.002, .38, .16), M.darkAlu, [.238, .23, 0]);
    add(shell, B(.006, .46, .22), M.steel, [-.217, .23, 0]); add(shell, B(.44, .46, .006), M.steel, [0, .23, -.107]);
    for (const y of [.3, .16]) add(shell, B(.012, .06, .002), M.rubber, [.2, y, -.103]);
    add(shell, B(.22, .11, .2), M.steelLight, [.09, .055, 0]); add(shell, B(.12, .012, .001), M.mint, [.09, .07, .1005]);
    for (const x of [-.18, .18]) for (const z of [-.08, .08]) add(shell, C(.015, .012), M.rubber, [x, -.004, z]);
    add(shell, C(.009, .004), M.alu, [.17, .462, .06]); add(shell, C(.0035, .004), M.led, [.17, .462, .082]);
    add(shell, B(.003, .3, .004), M.mint, [.237, .23, .085]);
    fan(shell, .12, [.205, .175, 0], 'x', M.mint); fan(shell, .12, [.205, .305, 0], 'x', M.mint); fan(shell, .1, [-.2, .36, 0], 'x', M.blue);
    for (let i = 0; i < 4; i++) add(shell, B(.003, .013, .1), M.alu, [-.212, .2 - i * .022, 0]); // PCIe bracket covers
    const standoffs = [[-.135, .135], [.135, .135], [-.135, -.135], [.135, -.135], [-.135, 0], [.135, -.02]];
    for (const [x, y] of standoffs) along(add(shell, C(.0028, .006, 6), M.brass, [.04 + x, .29 + y, -.101]), 'z');
    const mat = add(this.group, new T.PlaneGeometry(1.24, .46), new T.MeshStandardMaterial({map: matMap, roughness: .9}), [0, .0015, .39], [-Math.PI / 2, 0, 0]); mat.name = 'mat';
    add(this.group, new T.PlaneGeometry(.75, .45), new T.MeshBasicMaterial({map: shadowMap, transparent: true, depthWrite: false}), [0, .0008, 0], [-Math.PI / 2, 0, 0]);

    // ---------- parts ----------
    const part = (id, spec, build) => {
      const g = new T.Group(); g.userData.partId = id; this.group.add(g); const screws = []; build(g, (pos, axis, r) => { const s = screwHead(g, pos, axis, r); screws.push(s); return s; });
      g.position.set(...spec.home); const meshes = []; g.traverse(o => { if (o.isMesh) meshes.push(o); }); this.pickables.push(...meshes);
      const box = new T.Box3(); g.updateMatrixWorld(true); const inv = new T.Matrix4().copy(g.matrixWorld).invert();
      for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv, m.matrixWorld))); }
      const helper = new T.Box3Helper(box.expandByScalar(.006), 0x59d8c0); helper.visible = false; helper.raycast = () => {}; g.add(helper);
      this.parts[id] = {id, group: g, helper, box, screws, home: new T.Vector3(...spec.home), homeQ: new T.Quaternion(), slot: new T.Vector3(...spec.slot), slotQ: new T.Quaternion().setFromEuler(new T.Euler(...(spec.slotRot || [0, 0, 0]))),
        out: (spec.out || [[0, 0, .1]]).map(p => new T.Vector3(...p)), anim: null, held: false};
    };
    part('panel', {home: [0, .23, .113], out: [[-.045, 0, 0], [-.045, 0, .14]], slot: [.3, .226, .02], slotRot: [0, Math.PI / 2, -.05]}, (g, screw) => {
      add(g, B(.43, .45, .004), M.glass);
      for (const [w, h, x, y] of [[.43, .012, 0, .219], [.43, .012, 0, -.219], [.012, .45, -.209, 0], [.012, .45, .209, 0]]) add(g, B(w, h, .006), M.steelLight, [x, y, 0]);
      screw([-.209, .17, .003], 'z', .005); screw([-.209, -.17, .003], 'z', .005);
    });
    part('mb', {home: [.04, .29, -.1], out: [[0, 0, .03], [0, 0, .2]], slot: [.45, .004, .42], slotRot: [-Math.PI / 2, 0, 0]}, (g, screw) => {
      add(g, B(.3, .3, .004), new T.MeshStandardMaterial({map: pcbMap, roughness: .5, metalness: .2}));
      add(g, B(.056, .056, .004), M.greyPlastic, [-.04, .05, .004]);
      for (const [w, h, x, y] of [[.064, .004, 0, .03], [.064, .004, 0, -.03], [.004, .064, .03, 0], [.004, .064, -.03, 0]]) add(g, B(w, h, .003), M.alu, [-.04 + x, .05 + y, .007]);
      const lever = new T.Group(); lever.position.set(-.074, .02, .006); g.add(lever); along(add(lever, C(.0012, .062, 8), M.alu, [0, .031, 0]), 'y'); add(lever, B(.006, .004, .004), M.alu, [0, .062, 0]);
      this.latches.push({obj: lever, part: 'cpu', axis: 'x', open: 1.25});
      add(g, B(.022, .11, .024), M.darkAlu, [-.115, .05, .014]); add(g, B(.1, .022, .024), M.darkAlu, [-.04, .122, .014]);
      for (let i = 0; i < 6; i++) add(g, B(.024, .002, .025), M.steelLight, [-.115, .005 + i * .018, .015]);
      for (let i = 0; i < 4; i++) {
        const x = .06 + i * .015; add(g, B(.007, .136, .008), M.black, [x, .05, .006]);
        for (const side of [1, -1]) { const l = new T.Group(); l.position.set(x, .05 + side * .07, .004); g.add(l); add(l, B(.007, .006, .012), i < 2 ? M.white : M.greyPlastic, [0, side * .002, .006]); if (i < 2) this.latches.push({obj: l, part: 'ram', axis: 'x', open: side * .55}); }
      }
      add(g, B(.097, .0095, .011), M.alu, [-.035, -.08, .007]); add(g, B(.095, .008, .012), M.black, [-.035, -.08, .007]);
      const pl = new T.Group(); pl.position.set(.017, -.08, .006); g.add(pl); add(pl, B(.008, .009, .006), M.white, [.003, 0, .004]); this.latches.push({obj: pl, part: 'gpu', axis: 'y', open: -.6});
      add(g, B(.025, .007, .009), M.black, [-.08, -.115, .006]);
      add(g, B(.006, .024, .006), M.black, [.018, -.14, .005]); along(add(g, C(.0028, .004, 8), M.brass, [.1, -.14, .004]), 'z');
      add(g, B(.045, .045, .009), M.darkAlu, [.1, -.09, .007]); add(g, B(.045, .003, .001), M.mint, [.1, -.07, .012]);
      add(g, B(.012, .06, .014), M.black, [.142, .05, .009]); add(g, B(.022, .01, .012), M.black, [-.1, .142, .008]); add(g, B(.01, .006, .008), M.white, [0, .14, .006]);
      add(g, B(.022, .1, .032), M.darkAlu, [-.14, .07, .018]); add(g, B(.004, .09, .004), M.mint, [-.128, .07, .035]);
      for (const [x, y] of [[-.09, .09], [-.085, .0], [.005, .09], [.01, .0], [-.09, -.02], [.0, -.03]]) along(add(g, C(.003, .009, 12), M.alu, [x, y, .006]), 'z');
      along(add(g, C(.01, .002, 24), M.alu, [.04, -.045, .004]), 'z');
      for (const [x, y] of standoffs) screw([x, y, .002], 'z');
    });
    part('cpu', {home: [0, .34, -.0905], out: [[0, 0, .055]], slot: [.2, .003, .28], slotRot: [-Math.PI / 2, 0, 0]}, g => {
      add(g, B(.042, .042, .002), M.pcbGreen); add(g, B(.034, .034, .003), new T.MeshStandardMaterial({map: ihsMap, metalness: .8, roughness: .3}), [0, 0, .0025]);
      add(g, B(.006, .006, .0003), M.gold, [-.018, -.018, .0012]);
      this.paste = along(add(g, C(.011, .0009, 24), M.paste, [0, 0, .0045]), 'z');
    });
    part('cooler', {home: [0, .34, -.0855], out: [[0, 0, .13]], slot: [.02, .003, .45], slotRot: [-Math.PI / 2, 0, Math.PI / 2]}, (g, screw) => {
      add(g, B(.04, .04, .006), M.copper, [0, 0, .003]); add(g, B(.072, .012, .003), M.alu, [0, 0, .0075]);
      for (const y of [-.018, -.006, .006, .018]) along(add(g, C(.003, .13, 10), M.copper, [0, y, .07]), 'z');
      for (let i = 0; i < 27; i++) add(g, B(.05, .12, .0011), M.alu, [0, 0, .03 + i * .0039]);
      add(g, B(.052, .122, .006), M.black, [0, 0, .136]); add(g, B(.04, .1, .001), M.mint, [0, 0, .1395]);
      fan(g, .12, [.033, 0, .084], 'x', M.mint);
      screw([-.032, 0, .009], 'z'); screw([.032, 0, .009], 'z');
    });
    part('ram', {home: [.1, .34, -.098], out: [[0, 0, .09]], slot: [-.2, .004, .28], slotRot: [0, 0, Math.PI / 2]}, g => {
      for (const x of [0, .015]) {
        add(g, B(.0012, .133, .031), M.pcbGreen, [x, 0, .0175]); add(g, B(.0014, .124, .003), M.gold, [x, 0, .0035]);
        for (const s of [-1, 1]) add(g, B(.0012, .128, .026), M.darkAlu, [x + s * .0013, 0, .02]);
        add(g, B(.004, .128, .004), M.pink, [x, 0, .035]);
      }
    });
    part('gpu', {home: [.03, .21, -.096], out: [[0, 0, .11]], slot: [-.22, .021, .47], slotRot: [0, .15, 0]}, (g, screw) => {
      add(g, B(.24, .002, .1), M.black, [0, .016, .05]); add(g, B(.26, .026, .106), M.shroud, [0, 0, .055]);
      for (const x of [-.083, 0, .083]) { const f = fan(g, .072, [x, -.014, .055], '-y'); f.children[0].visible = false; along(add(g, C(.037, .003, 32), M.black, [x, -.0135, .055]), 'y'); const r = new T.Mesh(new T.TorusGeometry(.037, .0012, 6, 40), M.mint); r.rotation.x = Math.PI / 2; r.position.set(x, -.0155, .055); g.add(r); }
      add(g, B(.26, .002, .106), M.darkAlu, [0, .019, .055]); add(g, B(.2, .0006, .004), M.mint, [0, .0202, .1]);
      add(g, B(.002, .042, .12), M.alu, [-.132, 0, .06]); for (let i = 0; i < 5; i++) add(g, B(.0024, .02, .006), M.black, [-.132, .005, .03 + i * .014]);
      add(g, B(.09, .0016, .008), M.gold, [-.04, .016, .004]);
      add(g, B(.022, .01, .008), M.black, [.09, .012, .108]);
      screw([-.134, 0, .112], '-x');
    });
    part('ssd', {home: [.1, .15, -.0965], out: [[0, 0, .012], [.045, 0, .02]], slot: [.2, .002, .41], slotRot: [-Math.PI / 2, 0, 0]}, (g, screw) => {
      add(g, B(.08, .022, .0012), M.black); add(g, B(.006, .02, .0013), M.gold, [-.037, 0, 0]);
      add(g, B(.012, .012, .0012), M.black, [-.017, 0, .0011]); for (const x of [.005, .025]) add(g, B(.016, .014, .0013), M.plastic, [x, 0, .0011]);
      add(g, B(.066, .019, .0003), label('EDU NVMe 1TB', 'M.2 2280 · PCIe 4.0', '#101317', '#e6eaef'), [.003, 0, .002]);
      screw([.04, 0, .002], 'z', .0026);
    });
    part('psu', {home: [-.13, .055, 0], out: [[0, 0, .18]], slot: [-.47, .043, .3], slotRot: [0, .45, 0]}, (g, screw) => {
      add(g, B(.16, .085, .15), M.steel); along(add(g, C(.058, .002, 40), M.darkAlu, [0, .0435, 0]), 'y');
      for (const r of [.02, .038, .055]) { const t = new T.Mesh(new T.TorusGeometry(r, .0012, 6, 40), M.alu); t.rotation.x = Math.PI / 2; t.position.y = .0445; g.add(t); }
      add(g, B(.12, .05, .0005), label('EDU POWER 650W', '80 PLUS GOLD · 12V / 5V / 3.3V'), [0, 0, .0753]);
      for (let i = 0; i < 4; i++) add(g, B(.0015, .014, .018), M.black, [.0805, .02 - (i % 2) * .03, -.035 + Math.floor(i / 2) * .05]);
      add(g, B(.002, .022, .03), M.black, [-.081, .01, .035]); add(g, B(.002, .01, .01), M.pink, [-.081, -.02, .035]);
      screw([-.081, .03, -.055], '-x'); screw([-.081, -.03, -.055], '-x');
    });

    // ---------- power cables: unplugged automatically before a part comes out ----------
    const cable = (points, r, needs, color = 0x111317) => {
      const material = new T.MeshStandardMaterial({color, roughness: .8, transparent: true, opacity: 1});
      const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p))), 48, r, 8, false), material); m.raycast = () => {};
      this.group.add(m); this.cables.push({mesh: m, needs});
    };
    cable([[-.05, .07, .06], [.05, .1, .09], [.17, .16, .07], [.2, .26, .01], [.182, .34, -.08]], .006, ['psu', 'mb']);
    cable([[-.07, .08, .06], [-.17, .2, .085], [-.19, .41, .02], [-.06, .433, -.084]], .0035, ['psu', 'mb']);
    cable([[-.04, .08, .04], [.06, .13, .075], [.12, .2, .05], [.12, .227, .014]], .0035, ['psu', 'gpu']);
    cable([[.04, .4, -.01], [.04, .43, -.05], [.04, .432, -.088]], .0013, ['cooler', 'mb'], 0x333a44);
    for (const id of PCParts.ids) this.place(id, true);
  }

  // ---------- public API ----------
  setLabels(factory) { for (const p of PCParts.parts) { const part = this.parts[p.id], label = factory(p); label.position.set(0, 0, 0); label.visible = false; part.group.add(label); this.labels[p.id] = label; } }
  partOf(object) { for (let o = object; o; o = o.parent) if (o.userData?.partId) return o.userData.partId; return null; }
  select(id) { this.selected = id; for (const [pid, p] of Object.entries(this.parts)) { p.helper.visible = pid === id; p.helper.material.color.set(0x59d8c0); } }
  flash(id) { const p = this.parts[id]; if (!p) return; p.helper.visible = true; p.helper.material.color.set(0xff9a5c); clearTimeout(this.flashTimer); this.flashTimer = setTimeout(() => this.select(this.selected), 1100); }
  place(id, installed) { const p = this.parts[id]; p.anim = null; p.held = false; this.state[id] = installed; p.group.position.copy(installed ? p.home : p.slot); p.group.quaternion.copy(installed ? p.homeQ : p.slotQ); this.screws(p, installed ? 0 : 1); }
  set(id, installed) { this.place(id, installed); }
  cancel(id) { const p = this.parts[id]; if (p.anim) { p.anim.resolve(); p.anim = null; } this.screws(p, 1); }
  animate(id, installed) {
    const p = this.parts[id]; this.cancel(id); this.state[id] = installed;
    return new Promise(resolve => {
      const latch = this.latches.some(l => l.part === id);
      p.anim = {type: installed ? 'install' : 'remove', t: 0, phase: '', resolve, U: p.screws.length || latch ? .75 : .35, E: .45 * p.out.length, V: .95,
        from: p.group.position.clone(), fromQ: p.group.quaternion.clone()};
    });
  }
  idle() { return Object.values(this.parts).every(p => !p.anim && !p.held); }

  // ---------- animation ----------
  screws(p, k) { for (const s of p.screws) { const {base, axis, q0} = s.userData; s.visible = k < .999; s.position.copy(base).addScaledVector(axis, k * .012); s.quaternion.copy(q0).multiply(new this.T.Quaternion().setFromAxisAngle(new this.T.Vector3(0, 1, 0), -k * 16)); } }
  path(p, k) { // home → each waypoint, piecewise linear in part-local "out" offsets
    const pts = [p.home, ...p.out.map(o => p.home.clone().add(o))], n = pts.length - 1, x = Math.min(n - 1e-6, k * n), i = Math.floor(x);
    return pts[i].clone().lerp(pts[i + 1], x - i);
  }
  stage(p, phase) { if (p.anim.phase === phase) return; p.anim.phase = phase; const info = PCParts.byId[p.id];
    const text = {remove: {U: `${info.short}: ${info.how}`, E: `Вынимаем: ${info.name.toLowerCase()}…`, V: `Кладём на антистатический коврик.`}, install: {V: `Несём к месту установки: ${info.name.toLowerCase()}.`, E: `Вставляем ровно, без перекоса…`, U: p.screws.length ? 'Закручиваем винты (крест-накрест, без усилия).' : 'Фиксируем защёлками.'}}[p.anim.type][phase];
    this.onStage(p.id, text);
  }
  step(p, dt) {
    const a = p.anim, ease = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2, g = p.group; a.t += dt;
    const outEnd = p.home.clone().add(p.out[p.out.length - 1]);
    const arc = (from, to, k, fromQ, toQ) => { const e = ease(k); g.position.copy(from).lerp(to, e); g.position.y += Math.sin(Math.PI * e) * (.1 + from.distanceTo(to) * .25); g.quaternion.copy(fromQ).slerp(toQ, e); };
    if (a.type === 'remove') {
      if (a.t < a.U) { this.stage(p, 'U'); g.position.copy(p.home); g.quaternion.copy(p.homeQ); this.screws(p, ease(a.t / a.U)); }
      else if (a.t < a.U + a.E) { this.stage(p, 'E'); this.screws(p, 1); g.position.copy(this.path(p, ease((a.t - a.U) / a.E))); }
      else if (a.t < a.U + a.E + a.V) { this.stage(p, 'V'); arc(outEnd, p.slot, (a.t - a.U - a.E) / a.V, p.homeQ, p.slotQ); }
      else { this.place(p.id, false); a.resolve(); }
    } else {
      if (a.t < a.V) { this.stage(p, 'V'); this.screws(p, 1); arc(a.from, outEnd, a.t / a.V, a.fromQ, p.homeQ); }
      else if (a.t < a.V + a.E) { this.stage(p, 'E'); g.quaternion.copy(p.homeQ); g.position.copy(this.path(p, 1 - ease((a.t - a.V) / a.E))); }
      else if (a.t < a.V + a.E + a.U) { this.stage(p, 'U'); g.position.copy(p.home); this.screws(p, 1 - ease((a.t - a.V - a.E) / a.U)); }
      else { this.place(p.id, true); a.resolve(); }
    }
  }
  latchOpen(id) { const a = this.parts[id].anim; return a ? !(a.type === 'install' && a.phase === 'U') : !this.state[id]; }
  update(dt, time) {
    for (const p of Object.values(this.parts)) if (!p.held && p.anim) this.step(p, dt);
    const k = 1 - Math.pow(.002, dt);
    for (const l of this.latches) { const target = this.latchOpen(l.part) ? l.open : 0; l.obj.rotation[l.axis] += (target - l.obj.rotation[l.axis]) * k; }
    for (const c of this.cables) {
      const on = c.needs.every(id => this.state[id] && !this.parts[id].anim && !this.parts[id].held), m = c.mesh.material;
      m.opacity += ((on ? 1 : 0) - m.opacity) * Math.min(1, dt * 6); c.mesh.visible = m.opacity > .02; m.depthWrite = m.opacity > .9;
    }
    if (this.paste) this.paste.visible = !this.state.cooler || !!this.parts.cooler.anim;
    for (const [id, label] of Object.entries(this.labels)) { const p = this.parts[id]; label.visible = !this.state[id] && !p.anim && !p.held; label.position.y = (p.box.max.y - p.box.min.y) * .5 + .05; }
    const powered = PCParts.ids.every(id => this.state[id]) && this.idle();
    if (powered !== this.powered) { this.powered = powered; this.onPower(powered); }
    const glowTarget = powered ? 1.8 : .04; for (const m of this.glows) m.emissiveIntensity += (glowTarget - m.emissiveIntensity) * Math.min(1, dt * 3);
    this.spin = (this.spin || 0) + ((powered ? 22 : 0) - (this.spin || 0)) * Math.min(1, dt * 1.5);
    for (const s of this.spinners) s.rotation.z += this.spin * dt;
    if (this.selected) { const h = this.parts[this.selected].helper; h.visible = true; }
  }
  dispose() { const g = new Set(), m = new Set(); this.group.traverse(o => { if (o.geometry) g.add(o.geometry); if (o.material) m.add(o.material); }); g.forEach(x => x.dispose()); m.forEach(x => { x.map?.dispose(); x.dispose(); }); }
}
if (typeof module !== 'undefined') module.exports = {PCModel};
