// Dev page (pilzwesen.html, 28.11.2026): the Pilzwesen (seven roles + 29.11.2026 the Stelzstumpf) with all their motions, by day and by night, and as black
// silhouettes (the readability test from Pilzwesen-Prompt.md). Not part of the game. Drag = turn, wheel = zoom.
// ?anim=idle|walk|run|attack|hit|stun|death  &only=f_raccoon,...  &t=<s frozen>  &night=1  &sil=1  &yaw= &pitch= &zoom= &cols= &nobar
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { animate, animateDeath, animalTris, DEATH_TIME, keyBoss, keyType, makeAnimal, setEnemyLook } from './animals';
import { FUNGUS_NAMES } from './fungi';
import { surgeF } from '../config';

setEnemyLook('fungi');
const Q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ antialias: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.appendChild(r.domElement);
const scene = new THREE.Scene();
const env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; scene.environment = env; (scene as any).environmentIntensity = .35;
const key = new THREE.DirectionalLight(0xfff0dc, 2.4); key.position.set(3, 6, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0006; key.shadow.normalBias = .02;
Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); scene.add(key);
const rim = new THREE.DirectionalLight(0xc8a0ff, 1.1); rim.position.set(-4, 3, -4); scene.add(rim);
const hemi = new THREE.HemisphereLight(0xd8d0e8, 0x2a2420, .5); scene.add(hemi);
// ash-grey ground like the story's world
const groundMat = new THREE.MeshStandardMaterial({ color: 0x77726c, roughness: 1 });
const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 48), groundMat); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const ALL = ['f_raccoon', 'f_panda', 'f_toad', 'f_sheep', 'f_hedgehog', 'f_qualle', 'f_squirrel', 'f_boss', 'f_stump', 'f_boss_raccoon', 'f_boss_stump'];
const ROLE: Record<string, string> = { f_raccoon: 'statt Waschbär', f_panda: 'statt Panda', f_toad: 'statt Kröte', f_sheep: 'statt Schaf', f_hedgehog: 'statt Igel', f_qualle: 'statt Igel (Hälfte)', f_squirrel: 'statt Eichhörnchen', f_boss: 'Boss (alt)', f_stump: 'neu: Brecher', f_boss_raccoon: 'Boss Welle 10', f_boss_stump: 'Boss Welle 20' };
const only = Q.get('only')?.split(',');
const list = ALL.filter(k => !only || only.includes(k)).map(k => ({ k, a: makeAnimal(keyType(k), keyBoss(k), k), el: document.createElement('div') }));
// the small ones in a grid, the big ones (boss, Stelzstumpf) get places of their own (right of the grid, on a phone below it)
const isBig = (it: { k: string; a: { boss: boolean } }) => it.a.boss || it.k === 'f_stump';
const tall = innerWidth < innerHeight, small = list.filter(it => !isBig(it)), bigs = list.filter(isBig), hasBoss = bigs.length > 0;
const cols = Math.min(small.length || 1, +(Q.get('cols') || (tall ? 2 : small.length > 6 ? 4 : 3))), sp = cols > 3 ? 2.05 : 1.5, rows = Math.ceil(small.length / cols);
const nb = bigs.length, bsp = 2.2, W = (cols - 1) * sp, D = (rows - 1) * sp * 1.45, bx = hasBoss && !tall && small.length ? W / 2 + 2 + (nb - 1) * bsp / 2 : 0, bz = hasBoss && tall && small.length ? D / 2 + 2.3 : 0, ox = -bx / 2, oz = -bz / 2;
list.forEach((it, i) => {
  const a = it.a, si = small.indexOf(it), bi = bigs.indexOf(it), row = Math.floor(si / cols); if (a.boss) a.g.scale.setScalar(2);
  const bo = (bi - (nb - 1) / 2) * bsp; // big ones side by side (landscape) / next to each other (phone)
  if (bi >= 0) a.g.position.set(ox + bx + (small.length && !tall ? (bi - (nb - 1) / 2) * bsp * .9 : bo), 0, oz + bz); else a.g.position.set(ox + (si % cols) * sp - W / 2, 0, oz + row * sp * 1.45 - D / 2); a.g.rotation.y = +(Q.get('yaw2') || .5);
  a.g.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; }); scene.add(a.g);
  const t = animalTris(it.k); it.el.innerHTML = `${FUNGUS_NAMES[it.k]}<small>${ROLE[it.k]} · ${Math.round(t.body)} Dreiecke</small>`; document.getElementById('labels')!.appendChild(it.el);
});
const home = list.map(it => it.a.g.position.clone());

let night = Q.get('night') === '1', sil = Q.get('sil') === '1';
const black = new THREE.MeshBasicMaterial({ color: 0x0a0a0c });
const look = () => {
  scene.background = new THREE.Color(sil ? 0xe8e4ee : night ? 0x0b0a12 : 0x3a363c); groundMat.color.set(sil ? 0xe8e4ee : 0x77726c);
  key.intensity = night ? .25 : 2.4; key.color.set(night ? 0x8aa0ff : 0xfff0dc); rim.intensity = night ? .35 : 1.1; hemi.intensity = night ? .16 : .5; (scene as any).environmentIntensity = night ? .08 : .35;
  scene.overrideMaterial = null;
  for (const it of list) it.a.g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.userData.mat ??= m.material; m.material = sil && m.layers.mask === 1 ? black : m.userData.mat; });
};
look();
let anim = Q.get('anim') || 'walk', t0 = 0, clock = 0;
const ANIMS: [string, string][] = [['idle', 'Idle'], ['walk', 'Laufen'], ['run', 'Rennen'], ['attack', 'Angriff'], ['hit', 'Treffer'], ['stun', 'Betäubt'], ['death', 'Tod']];
const bar = document.getElementById('bar')!, abtn: HTMLElement[] = [];
for (const [k, l] of ANIMS) { const bt = document.createElement('button'); bt.textContent = l; bt.onclick = () => { anim = k; t0 = clock; for (const x of abtn) x.classList.toggle('on', x === bt); }; if (k === anim) bt.classList.add('on'); bar.appendChild(bt); abtn.push(bt); }
bar.appendChild(document.createElement('i'));
{ const b = document.createElement('button'); b.textContent = 'Nacht'; b.classList.toggle('on', night); b.onclick = () => { night = !night; b.classList.toggle('on', night); look(); }; bar.appendChild(b); }
{ const b = document.createElement('button'); b.textContent = 'Silhouetten'; b.classList.toggle('on', sil); b.onclick = () => { sil = !sil; b.classList.toggle('on', sil); look(); }; bar.appendChild(b); }
if (Q.has('nobar')) { bar.style.display = 'none'; }

const pos = list.map(() => ({ x: 0, z: 0, sg: 0 }));
function step(dt: number) {
  clock += dt; const lt = clock - t0;
  list.forEach((it, i) => {
    const a = it.a, P = pos[i], k = it.k, toad = k === 'f_toad', hog = a.type === 'hedgehog';
    const stump = k === 'f_stump', moving = anim === 'walk' || anim === 'run';
    if (stump && moving) P.sg = (P.sg + dt / 1.5) % 1; // Stelzstumpf: in surges like in the game (balancing enemies.stump.surge)
    const speed = stump ? (moving ? .8 * surgeF(P.sg) : 0) : anim === 'walk' ? (k === 'f_sheep' ? 1.5 : hog ? 1.6 : 2) : anim === 'run' ? (k === 'f_sheep' ? 7 : 4.6) : 0;
    P.z += speed * dt; a.g.position.copy(home[i]);
    if (anim === 'death') { animateDeath(a, lt % (DEATH_TIME + .8), clock); a.g.position.x = home[i].x; a.g.position.z = home[i].z; if (lt % (DEATH_TIME + .8) > DEATH_TIME) a.g.position.y = -5; return; }
    const cyc = lt % 1.2, hop = lt % 1.2 / 1.2, air = toad && speed > 0 ? (hop < .35 ? hop / .35 : 0) : 0;
    animate(a, {
      x: P.x, z: P.z, yaw: 0, dt, now: clock,
      stun: anim === 'stun', flash: anim === 'hit' && cyc < .1, lunge: anim === 'attack' && cyc < .3 && !toad,
      air, tongue: toad && anim === 'attack' ? Math.max(0, Math.sin(Math.min(1, cyc / .5) * Math.PI)) * 1.2 : 0,
      windup: k === 'f_sheep' && anim === 'attack' ? Math.min(1, cyc / .8) : 0, charge: k === 'f_sheep' && anim === 'run',
      puff: hog ? (anim === 'attack' ? (cyc < .15 ? cyc / .15 : Math.max(0, 1 - (cyc - .15))) : 0) : undefined,
      rear: a.boss && anim === 'attack' ? Math.min(1, cyc / .4) : 0, surge: stump ? P.sg : undefined,
    });
    if (hog && a.b.puff) { const u = anim === 'attack' ? (cyc < .15 ? cyc / .15 : Math.max(0, 1 - (cyc - .15))) : 0; a.b.puff.scale.multiplyScalar(1 + .3 * u); }
    if (toad) a.body.position.y += air > 0 ? Math.sin(air * Math.PI) * 1.1 : 0;
  });
}
const frozen = Q.get('t');
if (frozen) { const T = +frozen; for (let t = 0; t < T; t += 1 / 60) step(1 / 60); }

const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, .05, 80);
let yaw = +(Q.get('yaw') ?? 0), pitch = +(Q.get('pitch') ?? (innerWidth < innerHeight ? .95 : .5)), dist = (only && list.length === 1 ? (list[0].a.boss ? 7 : list[0].k === 'f_stump' ? 8.5 : 3.4) : (tall ? Math.max(W + 2.5, (D + bz * 1.6 + 2) * .5) * 1.5 : Math.max((W + bx * 1.5 + 2) * (small.length > 6 ? .72 : .62), D + 2.4) * 1.5)) / +(Q.get('zoom') ?? 1), drag: { x: number; y: number } | null = null;
addEventListener('pointerdown', e => { if ((e.target as HTMLElement).tagName !== 'BUTTON') drag = { x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => { if (!drag) return; yaw -= (e.clientX - drag.x) * .008; pitch = Math.min(1.45, Math.max(.05, pitch + (e.clientY - drag.y) * .006)); drag = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', () => drag = null);
addEventListener('wheel', e => { dist = Math.min(30, Math.max(1.2, dist * (1 + Math.sign(e.deltaY) * .1))); });
addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
const v = new THREE.Vector3(); let last = performance.now();
(window as any).__ready = true;
r.setAnimationLoop(() => {
  const n = performance.now(), dt = Math.min(.05, (n - last) / 1000); last = n; if (!frozen) step(dt);
  cam.fov = innerWidth < innerHeight ? 30 * Math.min(2.2, innerHeight / innerWidth) * .8 : 30; cam.updateProjectionMatrix();
  const cy = +(Q.get('cy') ?? .45);
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + cy, Math.cos(yaw) * Math.cos(pitch) * dist); cam.lookAt(0, cy, 0);
  list.forEach((it, i) => { v.copy(home[i]); v.y = -.06; v.z += it.a.boss ? .75 : it.k === 'f_stump' ? 1 : .38; v.project(cam); it.el.style.left = (v.x * .5 + .5) * innerWidth + 'px'; it.el.style.top = (-v.y * .5 + .5) * innerHeight + 6 + 'px'; it.el.style.display = Q.has('nolabel') ? 'none' : ''; });
  r.render(scene, cam);
});
