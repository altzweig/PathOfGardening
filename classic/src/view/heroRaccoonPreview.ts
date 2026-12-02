// Vorschau /classic/waschbaer.html (02.12.2026): Waschbär im Animationsfilm-Look mit Shell-Fur, Rimlight, ACES und Bloom.
// Ziehen = drehen, Mausrad/Pinch = zoomen. ?view=full|face|back|side  &t=<s eingefroren>  &shells=<n>  &nobar  &nofur
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { furShared, makeHeroRaccoon } from './heroRaccoon';

const Q = new URLSearchParams(location.search);
const phone = Math.min(innerWidth, innerHeight) < 600;
const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
r.setPixelRatio(Math.min(phone ? 2 : 1.5, devicePixelRatio)); r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.outputColorSpace = THREE.SRGBColorSpace;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; document.body.appendChild(r.domElement);

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; (scene as any).environmentIntensity = .3;
// Hintergrund: unscharfer Abendgarten (Verlauf + Bokeh)
{
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#3a3247'); g.addColorStop(.45, '#4a4652'); g.addColorStop(.7, '#4b5440'); g.addColorStop(1, '#2c3326'); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 70; i++) { const px = rnd() * 512, py = rnd() * 330, rr = 6 + rnd() * 26, a = .04 + rnd() * .1; const gg = x.createRadialGradient(px, py, 0, px, py, rr); const col = rnd() < .35 ? '255,215,140' : rnd() < .5 ? '200,170,255' : '170,210,150'; gg.addColorStop(0, `rgba(${col},${a})`); gg.addColorStop(.8, `rgba(${col},${a * .8})`); gg.addColorStop(1, `rgba(${col},0)`); x.fillStyle = gg; x.beginPath(); x.arc(px, py, rr, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
// Licht: weiches warmes Hauptlicht, kühles Fülllicht, zwei Gegenlichter für den hellen Fellrand
const key = new THREE.DirectionalLight(0xffe6c8, 2.0); key.position.set(2.2, 3.2, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .012; key.shadow.radius = 7; key.shadow.blurSamples = 12;
Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.2, near: .3, far: 12 }); key.target.position.set(0, .5, 0); scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0xa8b8ff, .55); fill.position.set(-3, 1.5, 2); scene.add(fill);
const rimA = new THREE.DirectionalLight(0xffd2a0, 2.2); rimA.position.set(-2.5, 2.5, -3); scene.add(rimA);
const rimB = new THREE.DirectionalLight(0xb8c4ff, 1.2); rimB.position.set(3, 1.2, -2.5); scene.add(rimB);
scene.add(new THREE.HemisphereLight(0xcfc8e0, 0x3a3020, .4));
// Boden: Moos mit weichem Rand
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(92,104,64,1)'); g.addColorStop(.55, 'rgba(76,88,54,1)'); g.addColorStop(1, 'rgba(60,70,44,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) { const a = Math.random() * 7, d = Math.sqrt(Math.random()) * 110; x.fillStyle = `rgba(${Math.random() < .5 ? '40,50,25' : '130,140,80'},${Math.random() * .25})`; x.fillRect(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2.4, 64), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 1, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
}

const shellsN = +(Q.get('shells') ?? (phone ? 12 : 18));
const coon = makeHeroRaccoon({ shells: shellsN, cell: +(Q.get('cell') ?? .0065) });
coon.root.rotation.y = -.25; scene.add(coon.root);
if (Q.has('nofur')) furShared.uFurOn.value = 0;
console.log(`Waschbär: ${coon.tris} Dreiecke × ${shellsN + 1} Schichten, gebaut in ${Math.round(coon.buildMs)} ms`);

// Kamera + Steuerung
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, .05, 50);
const ctl = new OrbitControls(cam, r.domElement); ctl.enableDamping = true; ctl.enablePan = false; ctl.minDistance = .45; ctl.maxDistance = 6; ctl.maxPolarAngle = 1.62;
const VIEWS: Record<string, { p: number[]; t: number[] }> = {
  full: { p: [.9, .95, 3.0], t: [0, .58, 0] },
  face: { p: [.3, .93, 1.3], t: [0, .82, .05] },
  side: { p: [3.0, .8, .4], t: [0, .58, 0] },
  back: { p: [-1.4, 1.0, -2.6], t: [0, .55, 0] },
};
const fitDist = () => { const a = cam.aspect; return a < .8 ? 1.0 / Math.max(.42, a) * .62 : 1; };
let tween: { from: THREE.Vector3; to: THREE.Vector3; tf: THREE.Vector3; tt: THREE.Vector3; t: number } | null = null;
function setView(k: string, instant = false) {
  const v = VIEWS[k] ?? VIEWS.full, tt = new THREE.Vector3(...v.t), dir = new THREE.Vector3(...v.p).sub(tt), to = tt.clone().addScaledVector(dir, fitDist());
  if (instant) { cam.position.copy(to); ctl.target.copy(tt); ctl.update(); return; }
  tween = { from: cam.position.clone(), to, tf: ctl.target.clone(), tt, t: 0 };
}
setView(Q.get('view') ?? 'full', true);

// Nachbearbeitung: MSAA (für Alpha-to-Coverage im Fell), dezenter Bloom, ACES, Vignette
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const comp = new EffectComposer(r, rt);
comp.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .22, .5, .92); comp.addPass(bloom);
comp.addPass(new OutputPass());
comp.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - .5; c.rgb *= mix(1., .68, smoothstep(.25, .85, dot(d, d) * 2.2)); gl_FragColor = c; }',
}));
const resize = () => { r.setSize(innerWidth, innerHeight); comp.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

// Knöpfe
const bar = document.getElementById('bar')!;
const views: HTMLButtonElement[] = [];
for (const [k, l] of [['full', 'Ganz'], ['face', 'Gesicht'], ['side', 'Seite'], ['back', 'Rücken']]) {
  const b = document.createElement('button'); b.textContent = l; b.onclick = () => { setView(k); views.forEach(x => x.classList.toggle('on', x === b)); }; b.classList.toggle('on', k === (Q.get('view') ?? 'full')); views.push(b); bar.appendChild(b);
}
bar.appendChild(document.createElement('i'));
let spin = Q.has('spin');
{ const b = document.createElement('button'); b.textContent = 'Fell'; b.classList.toggle('on', furShared.uFurOn.value > 0); b.onclick = () => { furShared.uFurOn.value = furShared.uFurOn.value > 0 ? 0 : 1; b.classList.toggle('on', furShared.uFurOn.value > 0); for (const s of coon.shells) s.visible = furShared.uFurOn.value > 0; }; bar.appendChild(b); }
{ const b = document.createElement('button'); b.textContent = 'Drehen'; b.classList.toggle('on', spin); b.onclick = () => { spin = !spin; b.classList.toggle('on', spin); }; bar.appendChild(b); }
if (Q.has('nobar')) bar.style.display = 'none';
if (Q.has('nofur')) for (const s of coon.shells) s.visible = false;

const frozen = Q.get('t');
let clock = 0, last = performance.now();
if (frozen) { const T = +frozen; for (let t = 0; t < T; t += 1 / 60) coon.update(t, 1 / 60); clock = T; }
(window as any).__ready = true;
r.setAnimationLoop(() => {
  const n = performance.now(), dt = Math.min(.05, (n - last) / 1000); last = n;
  if (!frozen) { clock += dt; coon.update(clock, dt); }
  if (spin) coon.root.rotation.y += dt * .35;
  if (tween) { tween.t = Math.min(1, tween.t + dt * 1.6); const e = tween.t * tween.t * (3 - 2 * tween.t); cam.position.lerpVectors(tween.from, tween.to, e); ctl.target.lerpVectors(tween.tf, tween.tt, e); if (tween.t >= 1) tween = null; }
  ctl.update(); comp.render();
});
