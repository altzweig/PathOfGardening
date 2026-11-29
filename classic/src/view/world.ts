// The garden ground, the fog all around it, blinking eye pairs in the fog (more of them where the next wave
// comes from), will-o'-wisps and the field torches.
import * as THREE from 'three';
import { GEO, M, envU, lantern, part, rand, scene, windU } from './core';
import { CHASM_U, COLOR_U, GLOW_GLSL, GROUND_U, groundMaterial } from './textures';
import { chasmLayout, type ChasmSet } from '../sim/chasms';
import type { Balancing } from '../config';
import { BodenWeights, PaintedU, loadSlots, paintedU } from './terrain';
import { BodenPaint, Rect, loadBoden } from '../boden/paint';

const ARENA = 15;

// 23.11.2026: no forest, deco or lamp post any more (they cost ~80 % of the triangles, also in the shadow pass).
// Only the ground: meadow everywhere, wet earth around and between the fields, and fog all around.
const W = 64, CS = 256, toPx = (x: number) => (x / W + .5) * CS;
interface Spot { x: number; z: number; r: number; k: number; want: number }
const spots = new Map<string, Spot>();
let ctlCv: HTMLCanvasElement, ctlTex: THREE.CanvasTexture, ctlDirty = true;
/** control map for the ground shader: r = wet earth (around the fields, grows in for new ones), g = brightness */
function drawControl() {
  const g = ctlCv.getContext('2d')!;
  g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgb(0,0,0)'; g.fillRect(0, 0, CS, CS);
  g.globalCompositeOperation = 'lighter';
  for (const s of spots.values()) {
    if (s.k <= .001) continue;
    // a slightly larger hexagon (pointy-top like the slots): neighbours merge, the earth keeps the grid's outline
    const r = s.r * (.35 + .65 * s.k) * CS / W, x = toPx(s.x), y = toPx(s.z);
    g.fillStyle = `rgba(255,0,0,${Math.min(1, s.k * 1.6)})`; g.filter = 'blur(4px)'; g.beginPath();
    for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + k * Math.PI / 3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    g.closePath(); g.fill(); g.filter = 'none';
  }
  // brightness (green): lit garden, dimmer towards the fog
  const b = g.createRadialGradient(CS / 2, CS / 2, CS * 9 / W, CS / 2, CS / 2, CS * 19 / W);
  b.addColorStop(0, 'rgba(0,255,0,1)'); b.addColorStop(.6, 'rgba(0,170,0,1)'); b.addColorStop(1, 'rgba(0,60,0,1)');
  g.fillStyle = b; g.fillRect(0, 0, CS, CS);
  ctlTex.needsUpdate = true; ctlDirty = false;
}
/** fields, buildings and the chest that get wet earth around them (radius in m); new ones grow in, removed ones fade */
export function setEarthSpots(list: { x: number; z: number; r: number }[]) {
  const seen = new Set<string>();
  for (const e of list) {
    const key = e.x.toFixed(2) + ',' + e.z.toFixed(2); seen.add(key);
    const s = spots.get(key);
    if (s) { s.want = 1; s.r = e.r; } else spots.set(key, { x: e.x, z: e.z, r: e.r, k: firstSpots ? 1 : 0, want: 1 });
  }
  for (const [key, s] of spots) if (!seen.has(key)) s.want = 0;
  firstSpots = false; ctlDirty = true;
}
let firstSpots = true;
/** earth grows in over ~1.5 s */
export function updateGround(dt: number) {
  for (const [key, s] of spots) {
    if (s.k === s.want) continue;
    s.k = s.want > s.k ? Math.min(1, s.k + dt / 1.5) : Math.max(0, s.k - dt / 1.5);
    if (!s.k && !s.want) spots.delete(key);
    ctlDirty = true;
  }
  if (ctlDirty && ctlTex && !bare) drawControl();
}

/** weapon test room: plain earth everywhere, bright inside the room, dark far outside */
function bareControl() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
  g.fillStyle = 'rgb(255,0,0)'; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  const b = g.createRadialGradient(S / 2, S / 2, S * 15 / 64, S / 2, S / 2, S * 30 / 64);
  b.addColorStop(0, 'rgba(0,255,0,1)'); b.addColorStop(1, 'rgba(0,40,0,1)');
  g.fillStyle = b; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
}
const GW = 48; // m, ground size
const FOG: [number, number] = [12.5, 19]; // m, ground -> fog (balancing ground.fog)
const flatGeo = new THREE.PlaneGeometry(GW, GW);
let ground: THREE.Mesh, gardenMat: THREE.MeshStandardMaterial, bareTex: THREE.Texture | null = null, bare = false;
/** weapon test room on/off: only earth, no fog banks or wisps */
export function setBareRoom(on: boolean) {
  bare = on;
  if (on && !bareTex) bareTex = bareControl();
  gardenMat.map = on ? bareTex! : ctlTex; GROUND_U.uFogR.value.set(on ? 22 : FOG[0], on ? 30 : FOG[1]);
  if (chasmGeo) { ground.geometry = on ? flatGeo : chasmGeo; if (chasmMesh) chasmMesh.visible = !on; CHASM_U.uChOn.value = on ? 0 : 1; }
  for (const o of [mistMesh, ...spirits.map(w => w.s)]) if (o) o.visible = !on;
  if (on) clearEyes(); else ctlDirty = true;
}
export const isBareRoom = () => bare;

// ---------------- painted ground (boden.html, 23.11.2026) ----------------
export interface BodenHandle { P: BodenPaint; W: BodenWeights; U: PaintedU; changed(R?: Rect): void; layersChanged(): Promise<void> }
let boden: BodenHandle | null = null;
/** show a painted ground (the game at start, the editor live); the old material stays until the textures are there */
export async function setBoden(P: BodenPaint): Promise<BodenHandle> {
  const W = new BodenWeights(P), U = paintedU(W);
  W.compose(); await loadSlots(W, U);
  const mat = groundMaterial(ctlTex, U);
  const swap = () => { const old = ground.material as THREE.Material; gardenMat = mat; if (bare) { mat.map = bareTex; GROUND_U.uFogR.value.set(22, 30); } ground.material = mat; if (old !== mat) old.dispose(); };
  swap();
  const h: BodenHandle = {
    P, W, U,
    changed: R => W.compose(R),
    /** base/layers/visibility changed: new slots (maybe new textures), recompose everything */
    layersChanged: async () => {
      if (W.updateSlots()) { const ok = await loadSlots(W, U); if (!ok) return; if (U.nl !== W.slots.length) { U.nl = W.slots.length; mat.needsUpdate = true; } }
      W.compose();
    },
  };
  boden = h; return h;
}
export const bodenHandle = () => boden;

export function buildWorld() {
  ctlCv = document.createElement('canvas'); ctlCv.width = ctlCv.height = CS;
  ctlTex = new THREE.CanvasTexture(ctlCv); ctlTex.colorSpace = THREE.NoColorSpace; drawControl();
  gardenMat = groundMaterial(ctlTex);
  ground = new THREE.Mesh(flatGeo, gardenMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  lantern.visible = false; // the lamp post is gone
  buildFog(); buildWisps();
  // painted ground (boden.html): public/world/boden.json or the editor's draft (?boden=entwurf); none = built-in meadow
  if (!(window as { __bodenEditor?: boolean }).__bodenEditor) void loadBoden().then(P => { if (P) void setBoden(P); });
  // eyes glow in the fog on a ring around the garden
  BUSHES.length = 0;
  for (let i = 0; i < 46; i++) { const a = i / 46 * Math.PI * 2 + rand(-.05, .05), r = rand(12.6, 14.6), s = rand(.6, 1.05); BUSHES.push({ x: Math.cos(a) * r, y: s * .6, z: Math.sin(a) * r, r: s * .9, a }); }
}

// ---------------- eyes on the bushes ----------------
// Small dark-blue to purple eye pairs sit on the bush silhouettes, 2-3 pairs per bush.
// They are self-lit (no light source, below the bloom threshold) and blink with quick lids.
// Before a wave, bushes in that direction fill up with eyes.
const BUSHES: { x: number; y: number; z: number; r: number; a: number }[] = [];
interface Pair { g: THREE.Group; l: THREE.Mesh; r: THREE.Mesh; mat: THREE.MeshBasicMaterial; size: number; y0: number; blink: number; ph: number }
interface EyeBush { b: number; pairs: Pair[]; life: number; t: number }
const eyeBushes: EyeBush[] = [];
const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
const BASE_BUSHES = 14, EYE_SIZE = .032;
function eyeColor() { return new THREE.Color().setHSL(rand(.64, .78), rand(.6, .8), rand(.28, .36)); }
function activateBush(b: number, life: number) {
  if (b < 0 || eyeBushes.some(e => e.b === b) || eyeBushes.length > 40) return;
  const B = BUSHES[b], pairs: Pair[] = [], n = Math.random() < .5 ? 2 : 3;
  // face the garden: put the pairs on the inner side of the bush
  const ix = -Math.cos(B.a), iz = -Math.sin(B.a), tx = -iz, tz = ix;
  for (let k = 0; k < n; k++) {
    const size = EYE_SIZE * rand(.9, 1.1), gap = size * 2.7;
    const mat = new THREE.MeshBasicMaterial({ color: eyeColor(), transparent: true, opacity: 0, fog: false, depthWrite: false, depthTest: false });
    const g = new THREE.Group(), l = new THREE.Mesh(eyeGeo, mat), rr = new THREE.Mesh(eyeGeo, mat);
    l.scale.setScalar(size); rr.scale.setScalar(size); l.position.x = -gap / 2; rr.position.x = gap / 2; // always horizontal
    l.renderOrder = rr.renderOrder = 20; g.add(l, rr);
    const side = rand(-.6, .6) * B.r, up = rand(-.15, .45) * B.r;
    g.position.set(B.x + ix * B.r * .8 + tx * side, B.y + up, B.z + iz * B.r * .8 + tz * side);
    scene.add(g); pairs.push({ g, l, r: rr, mat, size, y0: 0, blink: rand(.3, 4), ph: rand(0, 7) });
  }
  eyeBushes.push({ b, pairs, life, t: 0 });
}
const nearestBushes = (angle: number, count: number) => BUSHES.map((B, i) => ({ i, d: Math.abs(Math.atan2(Math.sin(B.a - angle), Math.cos(B.a - angle))) })).sort((p, q) => p.d - q.d).slice(0, count).map(p => p.i);
export function warnEyes(dirs: number[], _types: number[][], warnTime: number) {
  for (const a of dirs) for (const b of nearestBushes(a + rand(-.1, .1), 3)) activateBush(b, warnTime + rand(1, 2));
}
let eyeCount = BASE_BUSHES;
/** night share 0..1: idle eyes in the bushes mostly at night */
export function setEyeNight(n: number) { eyeCount = Math.round(BASE_BUSHES * (.2 + .8 * n)); }
export function updateEyes(dt: number) {
  if (bare) return;
  if (BUSHES.length && eyeBushes.length < eyeCount) activateBush(Math.floor(Math.random() * BUSHES.length), rand(7, 16));
  for (let i = eyeBushes.length - 1; i >= 0; i--) {
    const E = eyeBushes[i]; E.t += dt;
    if (E.t >= E.life) { for (const p of E.pairs) { scene.remove(p.g); p.mat.dispose(); } eyeBushes.splice(i, 1); continue; }
    const fade = Math.min(1, E.t / .8, (E.life - E.t) / .8);
    for (const p of E.pairs) {
      p.mat.opacity = fade; p.ph += dt;
      // quick lid: closes from the top (bottom edge stays), opens again
      p.blink -= dt; let open = 1;
      if (p.blink < 0) { const b = -p.blink; open = b < .05 ? 1 - b / .05 : b < .12 ? (b - .05) / .07 : 1; if (b >= .12) p.blink = Math.random() < .18 ? .1 : rand(1.5, 6); }
      open = Math.max(.06, open);
      for (const m of [p.l, p.r]) { m.scale.set(p.size, p.size * open, p.size); m.position.y = -p.size * (1 - open); }
      p.g.position.y += Math.sin(p.ph * 1.1) * .0006; // barely moving
    }
  }
}
export function clearEyes() { for (const E of eyeBushes) for (const p of E.pairs) scene.remove(p.g); eyeBushes.length = 0; }

// ---------------- fog banks drifting in from all around ----------------
// Finely animated mist: flat, ground-hugging strips (one instanced draw call) that are born between the trees,
// creep slowly towards the garden while their noise texture churns, and dissolve before they reach the beds.
const MIST = 40;
const mistU = { uTime: windU, uCol: { value: new THREE.Color(0x8aa0c8) }, uOp: { value: 1 } };
interface Mist { a: number; r: number; v: number; turn: number; len: number; wid: number; t: number; life: number; y: number }
const mists: Mist[] = [];
let mistMesh: THREE.InstancedMesh | null = null, mistFade: THREE.InstancedBufferAttribute, mistSeed: THREE.InstancedBufferAttribute;
function newMist(m: Partial<Mist> = {}, age = 0): Mist {
  const life = rand(22, 38);
  return Object.assign(m, { a: rand(0, Math.PI * 2), r: rand(14.5, 20), v: rand(.2, .42), turn: rand(-.012, .012), len: rand(5, 9), wid: rand(2.2, 3.6), t: age * life, life, y: rand(.25, .7) }) as Mist;
}
function buildFog() {
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: mistU, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float aFade; attribute float aSeed; varying vec2 vUv; varying float vF; varying float vS; varying vec2 vW;
      void main(){ vUv=uv; vF=aFade; vS=aSeed; vec4 wp=modelMatrix*instanceMatrix*vec4(position,1.); vW=wp.xz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uCol; uniform float uOp; varying vec2 vUv; varying float vF; varying float vS; varying vec2 vW;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        // world-space noise (strips blend seamlessly where they overlap), two layers moving against each other = churning
        vec2 p=vW*.55+vS*17.;
        float a=n(p+vec2(uTime*.07,uTime*.03))*.55+n(p*2.1-vec2(uTime*.11,-uTime*.05))*.3+n(p*4.3+vec2(uTime*.17,0.))*.15;
        float b=n(p*.7-vec2(uTime*.04,uTime*.06));
        float m=smoothstep(.38,.8,a*.75+b*.4);
        vec2 e=abs(vUv-.5)*2.; float edge=(1.-smoothstep(.35,1.,e.x))*(1.-smoothstep(.15,1.,e.y)); // soft, elongated strip
        float al=m*edge*vF*uOp*.65; if(al<.003) discard;
        gl_FragColor=vec4(uCol,al); }`,
  });
  mistMesh = new THREE.InstancedMesh(geo, mat, MIST); mistMesh.frustumCulled = false; mistMesh.renderOrder = 5;
  mistFade = new THREE.InstancedBufferAttribute(new Float32Array(MIST), 1); mistSeed = new THREE.InstancedBufferAttribute(new Float32Array(MIST), 1);
  geo.setAttribute('aFade', mistFade); geo.setAttribute('aSeed', mistSeed);
  for (let i = 0; i < MIST; i++) { mists.push(newMist({}, Math.random())); mistSeed.setX(i, Math.random()); }
  scene.add(mistMesh);
}
const mistM4 = new THREE.Matrix4(), mistQ = new THREE.Quaternion(), mistUp = new THREE.Vector3(0, 1, 0), mistP = new THREE.Vector3(), mistS = new THREE.Vector3();
function updateMist(dt: number) {
  if (!mistMesh) return;
  for (let i = 0; i < MIST; i++) {
    const m = mists[i]; m.t += dt;
    if (m.t >= m.life || m.r < 9.5) { newMist(m); mistSeed.setX(i, Math.random()); }
    m.r -= m.v * dt; m.a += m.turn * dt; // creeps inwards, curving slightly
    const k = m.t / m.life, inner = Math.min(1, Math.max(0, (m.r - 10) / 3)); // dissolves before the garden
    mistFade.setX(i, Math.min(1, k / .25, (1 - k) / .25) * inner);
    const x = Math.cos(m.a) * m.r, z = Math.sin(m.a) * m.r;
    // long side along the drift direction (towards the garden), stretching a bit while it creeps in
    mistQ.setFromAxisAngle(mistUp, -m.a); mistP.set(x, m.y, z); mistS.set(m.len * (1 + k * .3), 1, m.wid);
    mistMesh.setMatrixAt(i, mistM4.compose(mistP, mistQ, mistS));
  }
  mistMesh.instanceMatrix.needsUpdate = true; mistFade.needsUpdate = true;
}
// will-o'-wisps: small cold lights wandering between the trees, mostly at night
const wispTex = (() => {
  const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(.18, 'rgba(255,255,255,.75)'); grd.addColorStop(.45, 'rgba(255,255,255,.14)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S); return new THREE.CanvasTexture(cv);
})();
interface Spirit { s: THREE.Sprite; a: number; r: number; y: number; da: number; ph: number; sp: number }
const spirits: Spirit[] = [];
function buildWisps() {
  for (let i = 0; i < 16; i++) {
    const col = new THREE.Color().setHSL(Math.random() < .6 ? rand(.47, .53) : rand(.72, .8), .9, .62);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: wispTex, color: col, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    s.scale.setScalar(rand(.35, .55)); scene.add(s);
    spirits.push({ s, a: rand(0, Math.PI * 2), r: rand(10.5, 18), y: rand(.5, 2.2), da: rand(.02, .06) * (Math.random() < .5 ? -1 : 1), ph: rand(0, 7), sp: rand(.6, 1.4) });
  }
}
function updateWisps(dt: number, night: number) {
  for (const w of spirits) {
    w.a += w.da * dt; w.ph += dt * w.sp;
    w.s.position.set(Math.cos(w.a) * (w.r + Math.sin(w.ph * .4) * 1.2), w.y + Math.sin(w.ph) * .35, Math.sin(w.a) * (w.r + Math.sin(w.ph * .4) * 1.2));
    const flick = .65 + .35 * Math.sin(w.ph * 3.1) * Math.sin(w.ph * 1.7);
    (w.s.material as THREE.SpriteMaterial).opacity = (.12 + .88 * night) * flick;
  }
}
const fogLook = { col: new THREE.Color(0x8aa0c8), mul: 1, night: 1 };
/** colour + strength of the drifting fog (day-night) */
export function setFogLook(col: THREE.Color, mul: number, night = 1) { fogLook.col.copy(col); fogLook.mul = mul; fogLook.night = night; }
export function updateFog(dt: number) {
  updateWisps(dt, fogLook.night);
  mistU.uCol.value.copy(fogLook.col); mistU.uOp.value = Math.min(1.4, Math.max(.6, fogLook.mul)); // the fog replaces the forest: never quite gone
  updateMist(dt);
}

// ---------------- small torches at the field corners ----------------
const glowTex = (() => {
  const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); grd.addColorStop(0, 'rgba(255,190,110,1)'); grd.addColorStop(.35, 'rgba(255,140,60,.35)'); grd.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S); return new THREE.CanvasTexture(cv);
})();
interface Torch { g: THREE.Group; flame: THREE.Sprite; glow: THREE.Mesh; ph: number }
const torches: Torch[] = [];
const torchGroup = new THREE.Group();
const stickMat = M(0x3a2a1c), headMat = M(0x221a12);
/** one torch per unique corner of the existing fields (shared corners get one torch) */
export function syncTorches(fields: { x: number; z: number }[], H: number) {
  if (!torchGroup.parent) scene.add(torchGroup);
  for (const t of torches) torchGroup.remove(t.g); torches.length = 0;
  const seen = new Set<string>();
  for (const f of fields) for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + i * Math.PI / 3; // pointy-top: corners at ±z
    const x = f.x + Math.cos(a) * H, z = f.z + Math.sin(a) * H, key = Math.round(x * 4) + ',' + Math.round(z * 4);
    if (seen.has(key)) continue; seen.add(key);
    const g = new THREE.Group(); g.position.set(x, 0, z);
    part(g, GEO.cyl, stickMat, .025, .55, .025, 0, .275, 0, false);
    part(g, GEO.cyl, headMat, .045, .08, .045, 0, .58, 0, false);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb060, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    flame.position.y = .7; flame.scale.set(.32, .45, 1); g.add(flame);
    const glow = new THREE.Mesh(GEO.circle, new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffa050, transparent: true, opacity: .22, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = .052; glow.scale.setScalar(1.25); g.add(glow);
    torchGroup.add(g); torches.push({ g, flame, glow, ph: rand(0, 7) });
  }
}
let torchLevel = 1;
/** 1 = full night flame, lower by day (small flame, no ground glow) */
export function setTorchLevel(l: number) { torchLevel = l; }
export function updateTorches(dt: number) {
  for (const t of torches) {
    t.ph += dt * rand(6, 11);
    const f = .85 + Math.sin(t.ph) * .08 + Math.sin(t.ph * 2.3) * .06, k = .55 + .45 * torchLevel;
    t.flame.scale.set(.3 * f * k, .44 * (2 - f) * k, 1);
    (t.glow.material as THREE.MeshBasicMaterial).opacity = .2 * f * torchLevel;
  }
}

// ---------------- Schluchten (29.11.2026, Basti's reference image) ----------------
// Real geometry: the ground plane gets a hole per crack, the walls are extruded straight down (narrower at the bottom so
// they are seen from above), a floor closes it. Darkness and the violet-to-yellowish glow come from the shader:
// on the walls by depth, on the floor as glowing veins, on the ground as a distance field (shade + glow spill) and
// painted hairline cracks branching off the rifts.
let chasmGeo: THREE.BufferGeometry | null = null, chasmMesh: THREE.Mesh | null = null, chasmSig = '';
function hexColor(c: string) { return new THREE.Color(c); }
export function setChasms(cfg: Balancing) {
  const S = chasmLayout(cfg), C = cfg.chasms, L = C?.look;
  if (cfg.ground?.fog) { FOG[0] = cfg.ground.fog[0]; FOG[1] = cfg.ground.fog[1]; if (!bare) GROUND_U.uFogR.value.set(FOG[0], FOG[1]); }
  if (cfg.ground) { COLOR_U.uSat.value = cfg.ground.saturation; COLOR_U.uBright.value = cfg.ground.brightness; COLOR_U.uTint.value.set(...cfg.ground.tint); }
  const sig = S.list.length ? JSON.stringify(C) : '';
  if (sig === chasmSig) return; chasmSig = sig;
  if (chasmMesh) { scene.remove(chasmMesh); chasmMesh.geometry.dispose(); chasmMesh = null; }
  if (chasmGeo) { chasmGeo.dispose(); chasmGeo = null; }
  ground.geometry = flatGeo; CHASM_U.uChOn.value = 0;
  if (!S.list.length || !L) return;
  // glow gradient + strengths
  const st = L.glow.slice(0, 6);
  for (let i = 0; i < 6; i++) { const g = st[Math.min(i, st.length - 1)]; CHASM_U.uGC.value[i].copy(hexColor(g[1])); CHASM_U.uGS.value[i] = i < st.length ? g[0] : 1 + i * .01; }
  CHASM_U.uRimGlow.value = L.rimGlow; CHASM_U.uRimW.value = L.rimWidth; CHASM_U.uShade.value = L.shade; CHASM_U.uShadeW.value = L.shadeWidth;
  CHASM_U.uHairGlow.value = L.hairGlow; CHASM_U.uPulse.value = L.pulse; CHASM_U.uDayGlow.value = L.dayGlow;
  chasmGeo = groundWithHoles(S);
  chasmMesh = new THREE.Mesh(chasmWalls(S), chasmMaterial(hexColor(L.rock), L.floorGlow)); chasmMesh.frustumCulled = false; scene.add(chasmMesh);
  CHASM_U.tChD.value.dispose(); CHASM_U.tChD.value = distanceTex(S);
  CHASM_U.tChL.value.dispose(); CHASM_U.tChL.value = hairlineTex(S, L.hairlines, cfg.chasms!.seed);
  if (bare) { chasmMesh.visible = false; } else { ground.geometry = chasmGeo; CHASM_U.uChOn.value = 1; }
}
/** the ground plane (as PlaneGeometry: rotated -90° about x, uv over 48 m) with a hole for every crack */
function groundWithHoles(S: ChasmSet) {
  const h = GW / 2, sh = new THREE.Shape([new THREE.Vector2(-h, -h), new THREE.Vector2(h, -h), new THREE.Vector2(h, h), new THREE.Vector2(-h, h)]);
  for (const P of S.list) { const pts: THREE.Vector2[] = []; for (let i = 0; i < P.top.length; i += 2) pts.push(new THREE.Vector2(P.top[i], -P.top[i + 1])); sh.holes.push(new THREE.Path(pts)); }
  const g = new THREE.ShapeGeometry(sh), pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / GW + .5, pos.getY(i) / GW + .5);
  return g;
}
/** walls (top outline down to the narrower bottom outline) + floor; aD = 0 at the top edge, 1 at the floor */
function chasmWalls(S: ChasmSet) {
  const pos: number[] = [], dep: number[] = [], idx: number[] = [], D = S.depth;
  for (const P of S.list) {
    const n = P.top.length / 2, b0 = pos.length / 3, rings = [P.top, P.mid, P.bot];
    rings.forEach((Rg, k) => {
      for (let i = 0; i < n; i++) {
        const f = k === 0 ? 0 : k === 1 ? .38 + .14 * Math.sin(i * 2.3 + 1) : .85 + .15 * Math.sin(i * 1.7);
        pos.push(Rg[i * 2], -D * f, Rg[i * 2 + 1]); dep.push(f);
      }
    });
    // ring k vertex i -> b0 + k*n + i; quads between the rings (double sided material)
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = b0 + k * n + i, b = b0 + k * n + j, c = b0 + (k + 1) * n + j, d = b0 + (k + 1) * n + i;
      if ((i + k) % 2) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d); // alternating diagonals: more facets
    }
    const fl = THREE.ShapeUtils.triangulateShape(Array.from({ length: n }, (_, i) => new THREE.Vector2(P.bot[i * 2], P.bot[i * 2 + 1])), []);
    for (const t of fl) idx.push(b0 + 2 * n + t[0], b0 + 2 * n + t[1], b0 + 2 * n + t[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx);
  return g;
}
function chasmMaterial(rock: THREE.Color, floorGlow: number) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: { ...CHASM_U, uRock: { value: rock }, uFloor: { value: floorGlow }, uDay: envU.uDay, uSun: envU.uSun, uFogCol: envU.uFogCol, uFogR: GROUND_U.uFogR },
    vertexShader: /* glsl */`attribute float aD; varying float vD; varying vec3 vWP;
      void main(){ vD = aD; vec4 w = modelMatrix*vec4(position, 1.); vWP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`varying float vD; varying vec3 vWP;
      uniform vec3 uRock, uFogCol, uSun; uniform float uFloor, uDay; uniform vec2 uFogR;
      float h(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ return n(p)*.55 + n(p*2.13 + 7.1)*.3 + n(p*4.37 + 3.3)*.15; }
      ${GLOW_GLSL}
      void main(){
        vec2 p = vWP.xz; float y = -vWP.y;
        // rock: rough strata, dark already near the top, black further down
        float st = fbm(vec2(p.x + p.y, y*3.)*1.6) * .6 + fbm(p*2.3)*.4;
        vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP))); if (fn.y < 0.) fn = -fn; // flat facets (low poly)
        float lit = .3 + .7*max(dot(fn, normalize(uSun + vec3(0., .3, 0.))), 0.);
        float cr = smoothstep(.55, .62, fbm(vec2(p.x - p.y, y*5.)*3.)); // dark cracks in the rock
        vec3 rock = uRock*(.45 + 1.1*st*st)*(1. - cr*.5)*lit*mix(.5, 1., uDay)*mix(1., .03, smoothstep(.0, .4, vD));
        // glow rising from the floor: veins (ridged noise), mostly violet, yellowish where they are hottest
        float v = 1. - abs(fbm(p*.9 + vec2(uTime*.03, 0.))*2. - 1.), vein = pow(v, 4.);
        float t = clamp(.25 + .5*vD*vD + .45*vein*vD + (smoothstep(.5, .8, fbm(p*.25 + 3.)) - .35)*.4, 0., 1.);
        vec3 glow = glowGrad(t)*uFloor*(pow(vD, 1.8)*.8 + vein*vD*vD*.9)*glowK(uDay, p);
        vec3 col = rock + glow + glowGrad(.5)*uFloor*.35*smoothstep(.25, 1., vD)*glowK(uDay, p); // the walls catch the glow from below
        col = mix(col, uFogCol, smoothstep(uFogR.x, uFogR.y, length(p) + (fbm(p*.25) - .5)*3.));
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
/** r = distance to the next crack edge (m / 4, 0 inside), 256² over the ground */
function distanceTex(S: ChasmSet) {
  const N = 256, d = new Uint8Array(N * N * 4), px = GW / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) * px - GW / 2, z = (j + .5) * px - GW / 2; let best = 4;
    for (const P of S.list) {
      if (x < P.minx - 4 || x > P.maxx + 4 || z < P.minz - 4 || z > P.maxz + 4) continue;
      const T = P.top, n = T.length / 2; let inside = false;
      for (let a = 0, b = n - 1; a < n; b = a++) {
        const ax = T[b * 2], az = T[b * 2 + 1], bx = T[a * 2], bz = T[a * 2 + 1];
        if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
        const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
        best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
      }
      if (inside) best = 0;
    }
    const o = (j * N + i) * 4; d[o] = Math.round(best / 4 * 255); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
/** fine cracks: branching off the rifts (they glow near them) + a few dark ones in the ground */
function hairlineTex(S: ChasmSet, count: number, seed: number) {
  const N = 1024, k = N / GW, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
  let a = seed * 9301 + 49297; const R = () => { a = (a * 9301 + 49297) % 233280; return a / 233280; };
  const crack = (x: number, z: number, dir: number, len: number, w: number, depth: number) => {
    let s = 0; const pts: [number, number][] = [[x, z]];
    while (s < len) { const st = .15 + R() * .25; dir += (R() - .5) * .9; x += Math.cos(dir) * st; z += Math.sin(dir) * st; s += st; pts.push([x, z]); }
    for (let i = 1; i < pts.length; i++) {
      g.lineWidth = Math.max(.7, w * (1 - i / pts.length) * k * .045); g.globalAlpha = .55 + .45 * (1 - i / pts.length);
      g.beginPath(); g.moveTo((pts[i - 1][0] + GW / 2) * k, (pts[i - 1][1] + GW / 2) * k); g.lineTo((pts[i][0] + GW / 2) * k, (pts[i][1] + GW / 2) * k); g.stroke();
      if (depth < 2 && R() < .07) crack(pts[i][0], pts[i][1], dir + (R() < .5 ? -1 : 1) * (.5 + R() * .7), len * (.3 + R() * .3), w * .6, depth + 1);
    }
  };
  const per = Math.max(1, Math.round(count * .8 / S.list.length));
  for (const P of S.list) {
    const T = P.top, n = T.length / 2, sp = P.spine;
    for (let c = 0; c < per; c++) {
      const i = 1 + Math.floor(R() * (n - 1)), x = T[i * 2], z = T[i * 2 + 1];
      // away from the rift's spine (nearest spine point)
      let bx = sp[0], bz = sp[1], bd = 1e9; for (let s = 0; s < sp.length; s += 2) { const d = Math.hypot(sp[s] - x, sp[s + 1] - z); if (d < bd) { bd = d; bx = sp[s]; bz = sp[s + 1]; } }
      crack(x, z, Math.atan2(z - bz, x - bx) + (R() - .5) * 1.2, 1.2 + R() * 3.5, 3 + R() * 2, 0);
    }
  }
  for (let c = 0; c < Math.round(count * .2); c++) { const an = R() * Math.PI * 2, r = 3 + R() * 9; crack(Math.cos(an) * r, Math.sin(an) * r, R() * 6.28, .8 + R() * 1.8, 2, 1); }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export { ARENA };
