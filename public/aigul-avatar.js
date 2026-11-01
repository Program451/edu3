'use strict';
class AigulAvatar {
  constructor(mount) {
    const T = window.AFRAME?.THREE;
    if (!T) throw new Error('3D-библиотека не загрузилась');
    this.mount = mount;
    this.renderer = new T.WebGLRenderer({alpha: true, antialias: true, powerPreference: 'low-power'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label', 'Айгуль: белый 3D-робот с бирюзовыми глазами');
    this.renderer.domElement.setAttribute('role', 'img');
    mount.append(this.renderer.domElement);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(36, 1, .1, 100);
    this.camera.position.set(0, .55, 6.8);
    this.camera.lookAt(0, .15, 0);
    this.scene.add(new T.HemisphereLight(0xe7faff, 0x385c92, 3));
    const key = new T.DirectionalLight(0xffffff, 3.5);
    key.position.set(-3, 5, 5); this.scene.add(key);
    const rim = new T.DirectionalLight(0x71ffe8, 2);
    rim.position.set(3, 1, -3); this.scene.add(rim);
    this.robot = new T.Group(); this.scene.add(this.robot);
    const pearl = new T.MeshStandardMaterial({color: 0xe9f4ff, metalness: .24, roughness: .25});
    const dark = new T.MeshStandardMaterial({color: 0x071b30, metalness: .3, roughness: .2});
    const trim = new T.MeshStandardMaterial({color: 0x468dce, metalness: .5, roughness: .3});
    const glow = new T.MeshBasicMaterial({color: 0x82ffe2});
    const mesh = (geometry, material, pos, scale, parent = this.robot) => {
      const object = new T.Mesh(geometry, material);
      object.position.set(...pos); if (scale) object.scale.set(...scale);
      parent.add(object); return object;
    };
    const ball = () => new T.SphereGeometry(1, 40, 28);
    mesh(ball(), pearl, [0, -.38, 0], [.61, .71, .43]);
    mesh(new T.TorusGeometry(.4, .035, 12, 64), trim, [0, -.69, 0], [1, .75, 1]).rotation.x = Math.PI / 2;
    this.head = new T.Group(); this.head.position.y = .66; this.robot.add(this.head);
    mesh(ball(), pearl, [0, 0, 0], [.9, .66, .56], this.head);
    mesh(ball(), dark, [0, -.015, .37], [.76, .47, .25], this.head);
    this.eyes = [-1, 1].map(side => mesh(ball(), glow, [side * .29, .02, .605], [.075, .13, .028], this.head));
    const smile = mesh(new T.TorusGeometry(.14, .018, 8, 32, Math.PI * .75), glow, [0, -.12, .613], [1, .65, 1], this.head);
    smile.rotation.z = Math.PI * 1.125;
    [-1, 1].forEach(side => {
      mesh(ball(), trim, [side * .86, 0, 0], [.11, .21, .23], this.head);
      mesh(ball(), glow, [side * .93, 0, .05], [.032, .1, .12], this.head);
    });
    mesh(new T.CylinderGeometry(.025, .035, .25, 12), trim, [0, .71, 0], null, this.head);
    this.beacon = mesh(ball(), glow, [0, .88, 0], [.09, .09, .09], this.head);
    this.arms = [-1, 1].map(side => {
      const arm = mesh(ball(), pearl, [side * .77, -.34, 0], [.17, .4, .19]);
      arm.rotation.z = side * .35; return arm;
    });
    mesh(ball(), dark, [0, -.27, .403], [.2, .22, .055]);
    mesh(new T.TorusGeometry(.12, .018, 12, 48), glow, [0, -.27, .46]);
    mesh(ball(), glow, [0, -.27, .47], [.042, .042, .012]);
    this.halo = mesh(new T.TorusGeometry(.73, .018, 10, 80), glow, [0, -1.25, 0]);
    this.halo.rotation.x = Math.PI / 2;
    this.orbit = new T.Group(); this.scene.add(this.orbit);
    const orbitMaterial = new T.MeshBasicMaterial({color: 0x639bbe, transparent: true, opacity: .23});
    const ring = mesh(new T.TorusGeometry(1.65, .008, 6, 100), orbitMaterial, [0, .1, 0], null, this.orbit);
    ring.rotation.set(1.1, .35, .2);
    this.state = 'idle'; this.angle = -.12; this.size = 1;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize = new ResizeObserver(() => this.fit()); this.resize.observe(mount); this.fit();
    this.onVisibility = () => { if (!document.hidden && !this.frame) this.animate(performance.now()); };
    document.addEventListener('visibilitychange', this.onVisibility);
    this.animate(performance.now());
  }
  fit() {
    const width = this.mount.clientWidth, height = this.mount.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.position.z = this.camera.aspect < .8 ? 8 : 6.8;
    this.camera.updateProjectionMatrix(); this.renderer.setSize(width, height);
  }
  animate(now) {
    this.frame = null;
    if (this.disposed || document.hidden || this.immersive) return;
    this.update(now);
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(time => this.animate(time));
  }
  update(now) {
    const t = this.reduced ? 0 : now / 1000;
    this.robot.position.y = (this.immersive ? 1.3 * this.size : 0) + Math.sin(t * 1.6) * .055;
    this.robot.rotation.y = this.angle + Math.sin(t * .6) * .08;
    this.robot.scale.setScalar(this.size);
    this.head.rotation.z = Math.sin(t * .8) * .035;
    const blink = !this.reduced && t % 5.3 > 5.1 ? .1 : 1;
    this.eyes.forEach(eye => eye.scale.y = .13 * blink);
    this.arms.forEach((arm, i) => arm.rotation.z = (i ? 1 : -1) * (.35 + Math.sin(t * (this.state === 'speaking' ? 6 : 1.4)) * .12));
    this.beacon.scale.setScalar(.09 * (this.state === 'thinking' ? 1 + Math.sin(t * 5) * .3 : 1));
    this.orbit.rotation.y = t * .08;
  }
  reset() { this.angle = -.12; this.size = 1; }
  dispose() {
    this.renderer.setAnimationLoop(null);
    this.disposed = true; cancelAnimationFrame(this.frame); this.resize.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    const geometries = new Set(), materials = new Set();
    this.scene.traverse(object => { if (object.geometry) geometries.add(object.geometry); if (object.material) materials.add(object.material); });
    geometries.forEach(item => item.dispose()); materials.forEach(item => item.dispose());
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
