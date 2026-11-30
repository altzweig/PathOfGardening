// 30.11.2026: Gegenprobe zum schwarzen Kasten: ein winziges Objekt mit NaN-Farbe (wie ein Shader-Randfall auf echter GPU)
// vor die Kamera stellen und zählen, wie viel vom fertigen Bild schwarz wird. node tools/perf/nan-inject.cjs [out.png]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://localhost:' + (process.env.PORT || 5174) + '/?perf', { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  const count = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => { const C = window.__core, gl = C.renderer.getContext();
    const cr = C.composer.render.bind(C.composer); C.composer.render = dt => { cr(dt); C.composer.render = cr;
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, a = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
      let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] < 6) n++; r((100 * n / (w * h)).toFixed(1) + ' % schwarz'); }; })));
  const pl = await p.evaluate(() => { const G = window.__pog, pl = G.sim.players[0]; if (pl.offers) G.sim.pick(pl.id, pl.offers[0].key); for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true; return 1; });
  await p.waitForTimeout(1500);
  console.log('ohne NaN-Objekt:', await count());
  await p.evaluate(ZERO => { const C = window.__core; const s = window.__pog.sim.players[0];
    const THREE = window.__THREE; const m = new THREE.Mesh(new THREE.SphereGeometry(.12, 6, 4), new THREE.ShaderMaterial({ uniforms: { uZ: { value: 0 } },
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uZ; void main(){ gl_FragColor = vec4(uZ / uZ); }' }));
    if (ZERO) { const g = new THREE.SphereGeometry(.5, 12, 8); g.attributes.normal.array.fill(0); m.geometry = g; m.material = new THREE.MeshStandardMaterial({ color: 0x88cc44 }); } // zero normals instead of a NaN colour
    m.position.set(s.x + 1.2, 1.4, s.z + 1.2); C.scene.add(m); }, !!process.env.ZERO);
  await p.waitForTimeout(800);
  console.log('mit NaN-Objekt (12 cm):', await count());
  await p.screenshot({ path: process.argv[2] || '/tmp/inject.png' });
  await b.close();
})();
