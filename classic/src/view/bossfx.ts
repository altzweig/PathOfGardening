// 29.11.2026 (Basti) boss effects: frost Umärmling (wave 10) + Erdpilz (wave 20).
// Frost: ice arrows (one instanced draw), falling ice clumps with a growing grey-blue shadow, frozen ground (one shader disc:
// plates, cracks, sparkles, spreading from the boss), a full-screen frost pass (cold grade + vignette of ice crystals growing in
// from the edges, slight refraction), drifting ice glitter, ice block around frozen players.
// Earth: rift strip (jagged glowing crack, one shader plane) that tears toward the player, then spiky fungus tentacles lash out
// on both sides (one instanced draw per rift), dirt bursts.
// Prewarm rule: every material here is drawn once in warm(), no lights.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GEO, PART, V, burst, clamp, composer, decal, envU, gradePass, rand, scene, gfx } from './core';
import type { Balancing } from '../config';
import type { Ev, Snap } from '../sim/snap';

const NOISE2 = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float sr(float a,float b,float x){ return 1.-smoothstep(b,a,x); } // reversed smoothstep (a > b is undefined in GLSL)
float fbm2(vec2 p){ float a=.5,s=0.; for(int i=0;i<3;i++){ s+=a*vn(p); p=p*2.07+vec2(3.1,1.7); a*=.5; } return s/.875; }
`;

// ---------------- full-screen frost (before the grade pass) ----------------
const frostPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uIce: { value: 0 }, uTime: { value: 0 }, uAsp: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uIce, uTime, uAsp; varying vec2 vUv;
    ${NOISE2}
    // ice crystal: 6 arms with fern branches around the nearest cell point (one 3x3 search)
    float crystal(vec2 p){
      vec2 i=floor(p), f=fract(p); float best=9., cr=0.; vec2 bl=vec2(0.); float bh=0.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=h22(i+g); vec2 l=g+o-f; float d=dot(l,l); if(d<best){ best=d; bl=l; bh=h21(i+g); } }
      float len=length(bl), sz=.3+.35*bh; if(len>sz) return 0.;
      float a=atan(bl.y,bl.x)+bh*6.28, s=1.0471976, a2=mod(a+s*.5,s)-s*.5;
      float lat=abs(len*sin(a2)), along=len*cos(a2), k=1.-along/sz;
      float arm=1.-smoothstep(.0,.018+.012*k,lat);
      float br=abs(lat-fract(along*9.+bh)*.11*k); float fern=(1.-smoothstep(.0,.014,br))*step(lat,.1*k)*.8;
      return max(arm,fern)*sr(sz,sz*.55,len)*(.55+.45*bh);
    }
    void main(){
      vec2 d=vUv-.5; d.x*=uAsp; float r=length(vUv-.5)*1.414;                // r: 0 centre .. 1 corners (also on wide screens)
      float n=fbm2(d*5.+vec2(0.,uTime*.02));
      float m=smoothstep(.78-.22*uIce, 1.02-.06*uIce, r+(n-.5)*.3)*uIce;        // frost grows in from the edges, the middle stays clear
      vec2 off=(vec2(n,fbm2(d*5.+7.3))-.5)*.018*m;                              // a little refraction under the frost
      vec4 c=texture2D(tDiffuse, vUv+off);
      float l=dot(c.rgb,vec3(.299,.587,.114));
      vec3 cold=mix(vec3(l)*vec3(.72,.9,1.2), c.rgb*vec3(.78,.93,1.15), .5)+vec3(.0,.02,.05);
      c.rgb=mix(c.rgb, cold, uIce*.8);
      if(m>.003){
        vec2 q=vec2(d.x,d.y)*9.;
        float cr=max(crystal(q), crystal(q*1.9+3.7)*.6)*smoothstep(.15,.6,m);
        float sp=step(.985,h21(floor(vUv*vec2(uAsp,1.)*260.)))*(.5+.5*sin(uTime*5.+h21(floor(vUv*90.))*30.));
        c.rgb=mix(c.rgb, vec3(.78,.9,1.), m*(.32+.4*n));
        c.rgb+=vec3(.75,.92,1.1)*(cr*.75+sp*.8)*m;
      }
      gl_FragColor=c;
    }`,
});
frostPass.enabled = false;
{ const passes = composer.passes, i = passes.indexOf(gradePass); composer.insertPass(frostPass, i < 0 ? passes.length - 1 : i); }

// ---------------- frozen ground ----------------
function iceGroundMat(R: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: { uSpread: { value: 0 }, uA: { value: 0 }, uTime: { value: 0 }, uR: { value: R }, uO: { value: new THREE.Vector2() }, uDay: envU.uDay },
    vertexShader: `varying vec2 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
      uniform float uSpread, uA, uTime, uR, uDay; uniform vec2 uO; varying vec2 vP;
      ${NOISE2}
      float vorEdge(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=9., d2=9.;
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), l=g+h22(i+g)-f; float d=dot(l,l); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; }
        return sqrt(d2)-sqrt(d1); }
      void main(){
        float n=fbm2(vP*.32);
        float reach=uSpread*uR*2.3, dd=length(vP-uO)+(n-.5)*3.;
        float cover=sr(reach, reach-2.2, dd)*sr(uR+2., uR, length(vP))*uA;
        if(cover<.01) discard;
        vec2 wp=vP*.5+(vec2(fbm2(vP*.45),vn(vP*.6+5.2))-.5)*1.6;           // warped: irregular plates, no visible grid
        float e=vorEdge(wp);
        float crack=(1.-smoothstep(.0,.035,e))*(.45+.55*vn(vP*1.1));
        float fine=1.-smoothstep(.0,.05,abs(vn(vP*2.6)-.5));                       // thin hairline cracks
        float cloud=vn(vP*1.4+3.)*.6+vn(vP*3.1)*.4;
        vec3 col=mix(vec3(.22,.44,.72), vec3(.52,.74,.92), cloud*.8+e*.3);
        col+=vec3(.5,.72,.88)*(crack*.5+fine*.1);
        vec2 gc=vP*7.; float h=h21(floor(gc)); float sp=step(.95,h)*pow(max(0.,sin(uTime*2.6+h*50.)),16.)*sr(.22,0.,length(fract(gc)-.5));
        col+=vec3(1.5,1.6,1.7)*sp;                                                  // glitter points (feed the bloom)
        float rim=smoothstep(reach-2.2,reach-.4,dd)*uSpread; col+=vec3(.4,.7,1.)*rim*.5; // frosty front while it spreads
        col*=mix(.55,.95,uDay);
        gl_FragColor=vec4(col, clamp(cover*(.3+.18*cloud+crack*.3+sp),0.,.8));
      }`,
  });
}

// ---------------- meshes ----------------
/** spiky ice arrow along +z */
function arrowGeo() {
  const core = new THREE.OctahedronGeometry(1, 0); core.scale(.09, .09, .5);
  const parts = [core];
  for (let i = 0; i < 4; i++) { const s = new THREE.ConeGeometry(.04, .22, 4); s.rotateZ(-Math.PI / 2); s.translate(.1, 0, 0); s.rotateZ(i * Math.PI / 2 + .4); s.rotateY(-.5); s.translate(0, 0, -.08 - i * .05); parts.push(s as unknown as THREE.OctahedronGeometry); }
  return mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
}
const ICE_MAT = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x3d9ee8, emissiveIntensity: .9, roughness: .12, metalness: .1, flatShading: true, transparent: true, opacity: .88 });
const CLUMP_MAT = new THREE.MeshStandardMaterial({ color: 0xd6efff, emissive: 0x2a6fae, emissiveIntensity: .55, roughness: .25, metalness: .05, flatShading: true });
const BLOCK_MAT = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x1d5a8a, emissiveIntensity: .7, roughness: .1, metalness: .1, flatShading: true, transparent: true, opacity: .5, depthWrite: false });
let CLUMP_GEO: THREE.BufferGeometry | null = null, BLOCK_GEO: THREE.BufferGeometry | null = null;
function jag(g: THREE.BufferGeometry, k: number, seed: number) { const p = g.attributes.position as THREE.BufferAttribute; let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const m = new Map<string, number>();
  for (let i = 0; i < p.count; i++) { const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; let f = m.get(key); if (f === undefined) { f = 1 + (rnd() - .5) * k; m.set(key, f); } p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
  g.computeVertexNormals(); return g; }
/** ice clump: jagged lump with a few spikes, radius ~1 */
function clumpGeo() {
  if (CLUMP_GEO) return CLUMP_GEO;
  const parts: THREE.BufferGeometry[] = [jag(new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), .45, 11)];
  for (let i = 0; i < 6; i++) { const c = new THREE.ConeGeometry(.28, 1.1, 5).toNonIndexed(); c.translate(0, .9, 0); c.rotateX(rand(-1.4, 1.4)); c.rotateZ(i * 1.05); parts.push(c); }
  return CLUMP_GEO = mergeGeometries(parts);
}
/** ice block around a frozen player (unit height) */
function blockGeo() {
  if (BLOCK_GEO) return BLOCK_GEO;
  const b = new THREE.CylinderGeometry(.42, .5, 1, 7, 2).toNonIndexed(); b.translate(0, .5, 0);
  const parts: THREE.BufferGeometry[] = [jag(b, .22, 5)];
  for (let i = 0; i < 5; i++) { const c = new THREE.ConeGeometry(.1, .42, 4).toNonIndexed(); c.translate(0, .21, 0); c.rotateZ(rand(-.7, .7)); c.translate(Math.cos(i * 1.3) * .35, .85 + rand(0, .2), Math.sin(i * 1.3) * .35); parts.push(c); }
  return BLOCK_GEO = mergeGeometries(parts);
}
/** spiky fungus tentacle: tapered, bent outward to +x, unit length, vertex colours dark brown -> ochre tip, pale spikes */
function tentacleGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.CylinderGeometry(.02, .15, 1, 7, 10, true).toNonIndexed(); body.translate(0, .5, 0);
  const bend = (g: THREE.BufferGeometry) => { const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * .55); p.setY(i, y * (1 - y * .12)); } };
  const tint = (g: THREE.BufferGeometry, f: (y: number) => THREE.Color) => { const p = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = f(p.getY(i)); c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); };
  const dark = new THREE.Color(0x3a2412), ochre = new THREE.Color(0xd99a3a), tmp = new THREE.Color();
  tint(body, y => tmp.copy(dark).lerp(ochre, Math.pow(clamp(y, 0, 1), 1.4)).clone());
  bend(body); parts.push(body);
  for (let i = 0; i < 9; i++) {
    const y = .12 + i * .09, s = new THREE.ConeGeometry(.035, .2 * (1 - y * .5), 4).toNonIndexed(); s.translate(0, .1 * (1 - y * .5), 0);
    s.rotateZ(i % 2 ? 1.2 : -1.2); s.rotateY(i * 2.1); s.translate(0, y, 0);
    tint(s, () => new THREE.Color(0xf0d8b0)); bend(s); parts.push(s);
  }
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}
const TENT_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, flatShading: true, emissive: 0x6a3a08, emissiveIntensity: .35 });
let TENT_GEO: THREE.BufferGeometry | null = null;
function riftMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    uniforms: { uLen: { value: 1 }, uHead: { value: 0 }, uFade: { value: 1 }, uGlow: { value: 1 }, uDay: envU.uDay },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`
      uniform float uLen, uHead, uFade, uGlow, uDay; varying vec2 vUv;
      ${NOISE2}
      void main(){
        float along=vUv.y*uLen; if(along>uHead) discard;
        float ac=abs(vUv.x-.5)*2.;                                      // 0 centre .. 1 edge of the plane (2x rift width)
        float tip=sr(uHead, uHead-.8, along)*smoothstep(0.,.5,along);
        float jg=vn(vec2(along*2.6,1.))*.35+vn(vec2(along*8.,4.))*.18;
        float w=(.28+jg)*mix(.35,1.,tip);
        float core=sr(w, w-.08, ac);
        float rim=sr(w+.18, w, ac)*(1.-core);
        float dirt=sr(w+.45, w+.1, ac+ (vn(vec2(along*5.,ac*6.))-.5)*.3)*(1.-core);
        float deep=smoothstep(.0,w,ac);                                     // 0 deep in the middle .. 1 at the crack edge
        vec3 col=mix(vec3(.02,.01,.005), vec3(.16,.08,.03), deep)*core + vec3(.95,.5,.12)*rim*uGlow*.75*mix(.6,1.,uDay) + vec3(.2,.12,.06)*dirt*mix(.4,1.,uDay);
        col+=vec3(.9,.42,.08)*core*(1.-deep)*uGlow*.25*(.4+.6*vn(vec2(along*1.5,0.)));  // ochre glow deep in the crack
        float a=max(core*.95, max(rim*.9, dirt*.7))*uFade;
        if(a<.01) discard;
        gl_FragColor=vec4(col,a);
      }`,
  });
}

interface RiftView { g: THREE.Group; crack: THREE.Mesh; mat: THREE.ShaderMaterial; tent: THREE.InstancedMesh; n: number; seed: number[]; dust: number; struck: boolean; seen: number }
interface IceV { m: THREE.Mesh; k: number }
const TENT_MAX = 80;

export class BossFX {
  private arrows: THREE.InstancedMesh;
  private ground: THREE.Mesh; private gMat: THREE.ShaderMaterial;
  private rifts = new Map<number, RiftView>();
  private ice = 0; private prevIce = 0; private spread = 0; private melt = false;
  private fa: Snap['fa'] = undefined;
  private time = 0;
  private dm = new THREE.Object3D();
  /** frozen share of the local player (adds a lighter frost vignette) */
  meFrz = 0;
  constructor(private cfg: Balancing) {
    this.arrows = new THREE.InstancedMesh(arrowGeo(), ICE_MAT, 64); this.arrows.count = 0; this.arrows.frustumCulled = false; scene.add(this.arrows);
    const R = cfg.arena.radius;
    this.gMat = iceGroundMat(R);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(R + 2, 64), this.gMat); this.ground.rotation.x = -Math.PI / 2; this.ground.position.y = .045; this.ground.renderOrder = 2; this.ground.visible = false; scene.add(this.ground);
  }
  /** smoothed ice 0..1: freezes animations (wind, animals) */
  get iced() { return this.ice; }
  sync(s: Snap, id: number) {
    this.fa = s.fa;
    this.ice = s.ic ?? 0;
    for (const r of s.eq ?? []) {
      let v = this.rifts.get(r[0]);
      if (!v) v = this.newRift(r[0]);
      v.seen = id; v.g.position.set(r[1], 0, r[2]); v.g.rotation.y = r[3];
      v.mat.uniforms.uLen.value = Math.max(.5, r[5]); v.mat.uniforms.uHead.value = r[4];
      v.crack.scale.set(1, 1, Math.max(.5, r[5]));
      (v as any).t = r[6]; (v as any).len = r[5]; (v as any).head = r[4];
    }
    for (const [k, v] of this.rifts) if (v.seen !== id) { scene.remove(v.g); v.tent.dispose(); v.mat.dispose(); this.rifts.delete(k); }
  }
  private newRift(rid: number) {
    const E = this.cfg.enemies.boss.earth, W = E?.rift.width ?? .6;
    const g = new THREE.Group(), mat = riftMat();
    const pg = new THREE.PlaneGeometry(W * 2.4, 1); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, .5); // spans z 0..1, scaled by the rift length
    const crack = new THREE.Mesh(pg, mat); crack.position.y = .05; crack.renderOrder = 3; g.add(crack);
    const tent = new THREE.InstancedMesh(TENT_GEO ??= tentacleGeo(), TENT_MAT, TENT_MAX); tent.count = 0; tent.frustumCulled = false; tent.castShadow = true; g.add(tent);
    const seed: number[] = []; for (let i = 0; i < TENT_MAX; i++) seed.push(Math.random());
    scene.add(g);
    const v: RiftView = { g, crack, mat, tent, n: 0, seed, dust: 0, struck: false, seen: 0 }; this.rifts.set(rid, v); return v;
  }
  event(e: Ev, shake: (s: number) => void) {
    switch (e.k) {
      case 'frostHit': burst(V(e.x, .9, e.z), 0xd8f2ff, 14, 2.2, .1, .4, { g: 4 }); burst(V(e.x, .9, e.z), 0x6ac8ff, 8, 1.4, .16, .3); break;
      case 'frostBoom': {
        burst(V(e.x, .3, e.z), 0xe8f8ff, 22, 3, .13, .55, { g: 7 }); burst(V(e.x, .3, e.z), 0x5ab8ff, 16, 2, .26, .5);
        decal(e.x, e.z, 0x9fdcff, .2, .45, { ring: true, add: true, grow: e.r * 1.4, op: .9 }); decal(e.x, e.z, 0xbfe0ff, e.r * .8, 2, { op: .2 });
        shake(.05); break;
      }
      case 'iceOn': {
        burst(V(e.x, .5, e.z), 0xe8f8ff, 60, 6, .2, 1.1, { g: 2 }); burst(V(e.x, .3, e.z), 0x6ac8ff, 30, 4, .35, .8);
        decal(e.x, e.z, 0xbfe8ff, .5, 1.1, { ring: true, add: true, grow: 14, op: .8 });
        this.gMat.uniforms.uO.value.set(e.x, e.z); this.spread = 0; this.melt = false; shake(.25); break;
      }
      case 'iceOff': this.melt = true; break;
      case 'ramHit': burst(V(e.x, .9, e.z), 0xffffff, 18, 3.4, .14, .45); burst(V(e.x, .5, e.z), 0x9fdcff, 12, 2.4, .25, .5); shake(.3); break;
      case 'dirt': { // minion bursts out of the ground
        burst(V(e.x, .2, e.z), 0x5a3a1c, 26, 3, .12, .7, { g: 9 }); burst(V(e.x, .3, e.z), 0x8a6a48, 10, 1.4, .4, .9, { a: .5, s1: .7 });
        decal(e.x, e.z, 0x2a1a0c, .7, 4, { op: .7 }); decal(e.x, e.z, 0xd99a3a, .2, .5, { ring: true, add: true, grow: 1.4, op: .7 }); break;
      }
    }
  }
  /** per frame; px/pz = local player (glitter around it) */
  frame(dt: number, px: number, pz: number) {
    this.time += dt;
    // arrows
    const fa = this.fa ?? [], A = this.arrows; let n = 0;
    for (const a of fa) { if (n >= 64) break; this.dm.position.set(a[1], .95, a[2]); this.dm.rotation.set(0, a[3], 0); this.dm.scale.setScalar(1.2); this.dm.updateMatrix(); A.setMatrixAt(n++, this.dm.matrix);
      if (Math.random() < dt * 30 * gfx.particles) PART.spawn(V(a[1] + rand(-.06, .06), .95 + rand(-.06, .06), a[2] + rand(-.06, .06)), V(0, .05, 0), Math.random() < .5 ? 0xd8f2ff : 0x6ac8ff, rand(.08, .14), .3, { a: .7, s1: .02 }); }
    A.count = n; A.instanceMatrix.needsUpdate = true;
    // ground
    const I = this.ice;
    if (I > this.prevIce && !this.melt) this.spread = Math.max(this.spread, I);
    if (this.melt || I < this.prevIce) this.spread = 1;
    this.prevIce = I;
    const U = this.gMat.uniforms; U.uSpread.value = this.spread; U.uA.value = this.melt ? I : Math.min(1, I * 3 + .2 * (I > 0 ? 1 : 0)); U.uTime.value = this.time;
    this.ground.visible = I > .001;
    // screen frost
    const sf = Math.max(I, this.meFrz * .55);
    frostPass.enabled = sf > .002; frostPass.uniforms.uIce.value = sf; frostPass.uniforms.uTime.value = this.time;
    frostPass.uniforms.uAsp.value = innerWidth / Math.max(1, innerHeight);
    if (I > .05 && Math.random() < dt * 40 * I * gfx.particles) { // drifting ice glitter around the player
      const a = rand(0, 7), r = rand(1, 9); PART.spawn(V(px + Math.cos(a) * r, rand(.3, 2.6), pz + Math.sin(a) * r), V(rand(-.15, .15), rand(-.25, -.05), rand(-.15, .15)), Math.random() < .6 ? 0xe8f8ff : 0x8fd4ff, rand(.04, .09), rand(1.5, 3), { a: .9 });
    }
    // rifts + tentacles
    const E = this.cfg.enemies.boss.earth;
    if (E) for (const v of this.rifts.values()) {
      const R = E.rift, t: number = (v as any).t, len: number = (v as any).len, head: number = (v as any).head;
      if (t < 0) { // tearing: dirt + glow at the head
        v.mat.uniforms.uFade.value = 1; v.mat.uniforms.uGlow.value = 1;
        const hx = v.g.position.x + Math.sin(v.g.rotation.y) * head, hz = v.g.position.z + Math.cos(v.g.rotation.y) * head;
        v.dust -= dt; while (v.dust <= 0) { v.dust += .03; PART.spawn(V(hx + rand(-.2, .2), .1, hz + rand(-.2, .2)), V(rand(-1.2, 1.2), rand(1.5, 3), rand(-1.2, 1.2)), Math.random() < .6 ? 0x4a3018 : 0xd99a3a, rand(.07, .14), rand(.4, .7), { g: 9 }); }
        v.tent.count = 0; continue;
      }
      const L = R.linger, tt = t - R.tentacleDelay, fade = clamp((R.tentacleDelay + L - t) / .5, 0, 1);
      v.mat.uniforms.uFade.value = fade; v.mat.uniforms.uGlow.value = .6 + .4 * Math.max(0, 1 - Math.max(0, tt) * 2);
      if (tt < 0) { v.tent.count = 0; continue; }
      if (!v.struck) { v.struck = true; // lash: a puff of spores + dust along the rift
        for (let d = 0; d < len; d += .8) { const x = v.g.position.x + Math.sin(v.g.rotation.y) * d, z = v.g.position.z + Math.cos(v.g.rotation.y) * d; PART.spawn(V(x, .2, z), V(rand(-1.5, 1.5), rand(.6, 1.6), rand(-1.5, 1.5)), Math.random() < .5 ? 0xd99a3a : 0xb48cff, rand(.1, .2), rand(.4, .8), { a: .8, g: 2 }); }
      }
      const out = clamp(tt / .12, 0, 1), back = clamp((L - tt) / .35, 0, 1), k = Math.min(out, back);
      const step = .42, cnt = Math.min(TENT_MAX, Math.floor(len / step) * 2), reach = (R.reach + R.width * .5) * 1.35;
      for (let i = 0; i < cnt; i++) {
        const side = i % 2 ? 1 : -1, s = v.seed[i], along = (Math.floor(i / 2) + .5 + (s - .5) * .5) * step;
        const lash = k * (1.05 + .25 * Math.sin(this.time * 18 + s * 30) * (1 - k * .5)); // whips out, wobbles
        this.dm.position.set(side * R.width * .25, -.1, along);
        this.dm.rotation.set(0, side > 0 ? 0 : Math.PI, -(.1 + .7 * k)); // bent geometry points to +x; tilt down toward the ground
        this.dm.scale.set(reach * lash * (.85 + .3 * s), reach * lash * (.85 + .3 * s), reach * (.85 + .3 * s));
        this.dm.updateMatrix(); v.tent.setMatrixAt(i, this.dm.matrix);
      }
      v.tent.count = cnt; v.tent.instanceMatrix.needsUpdate = true;
    }
  }
  /** ice block (iz = frozen share left) on a player figure */
  playerIce(g: THREE.Group, iz: number | undefined, dt: number, scale = 1) {
    const u = g.userData as { ice?: IceV };
    if (iz && !u.ice) { const m = new THREE.Mesh(blockGeo(), BLOCK_MAT); m.scale.set(1.1 * scale, 1.25 * scale, 1.1 * scale); g.add(m); u.ice = { m, k: 0 }; }
    if (!u.ice) return;
    const was = u.ice.k > .5; u.ice.k = clamp(u.ice.k + (iz ? dt * 10 : -dt * 6), 0, 1);
    const k = u.ice.k; u.ice.m.visible = k > 0; u.ice.m.scale.y = 1.25 * scale * (iz ? k : 1); u.ice.m.position.y = 0;
    if (was && !iz && k <= .5) { const p = new THREE.Vector3(); g.getWorldPosition(p); burst(V(p.x, .8, p.z), 0xe8f8ff, 20, 2.4, .1, .5, { g: 8 }); burst(V(p.x, .6, p.z), 0x8fd4ff, 10, 1.6, .18, .4); }
    if (iz && Math.random() < dt * 6) { const p = new THREE.Vector3(); g.getWorldPosition(p); PART.spawn(V(p.x + rand(-.4, .4), rand(.2, 1.4), p.z + rand(-.4, .4)), V(0, .2, 0), 0xe8f8ff, .07, .6); }
  }
  /** one instance of everything, for the shader prewarm; unwarm() hides it again */
  warm() {
    this.fa = [[-1, 0, -50, 0]]; this.frame(0, 0, -50); this.ground.visible = true; this.gMat.uniforms.uA.value = .001;
    const v = this.newRift(-1); v.g.position.set(0, -50, 0); (v as any).t = 1; (v as any).len = 2; (v as any).head = 2; this.frame(0, 0, -50);
    frostPass.enabled = true; frostPass.uniforms.uIce.value = .0001;
    const extra = new THREE.Group(); extra.position.set(0, -50, 0); extra.add(new THREE.Mesh(clumpGeo(), CLUMP_MAT), new THREE.Mesh(blockGeo(), BLOCK_MAT)); scene.add(extra); this.warmG = extra;
  }
  private warmG: THREE.Object3D | null = null;
  unwarm() { if (this.warmG) scene.remove(this.warmG); this.warmG = null; this.clear(); }
  clear() {
    this.fa = undefined; this.arrows.count = 0; this.ice = this.prevIce = this.spread = 0; this.melt = false; this.ground.visible = false; frostPass.enabled = false; this.meFrz = 0;
    for (const v of this.rifts.values()) { scene.remove(v.g); v.tent.dispose(); v.mat.dispose(); } this.rifts.clear();
  }
}

/** falling ice clump of the frost boss (bb row with kind 2): the clump + its grey-blue shadow that grows until impact */
export function frostClump(r: number) {
  const g = new THREE.Group();
  const clump = new THREE.Mesh(clumpGeo(), CLUMP_MAT); clump.scale.setScalar(r * .55); clump.castShadow = true; g.add(clump);
  const shadow = new THREE.Mesh(GEO.circle, new THREE.MeshBasicMaterial({ color: 0x3a4a66, transparent: true, opacity: 0, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = .05; g.add(shadow);
  const ring = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0x8fd4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); ring.rotation.x = -Math.PI / 2; ring.position.y = .06; ring.scale.setScalar(r); g.add(ring);
  g.userData = { clump, shadow, ring, r, frost: true }; return g;
}
export function animFrostClump(g: THREE.Object3D, y: number, frac: number, dt: number) {
  const { clump, shadow, ring, r } = g.userData as { clump: THREE.Mesh; shadow: THREE.Mesh; ring: THREE.Mesh; r: number };
  clump.position.y = y + r * .3; clump.rotation.x += dt * 3; clump.rotation.z += dt * 2; clump.visible = y < 6.8;
  const k = clamp(frac, 0, 1);
  shadow.scale.setScalar(r * (.35 + .65 * k)); (shadow.material as THREE.MeshBasicMaterial).opacity = .15 + .5 * k;
  (ring.material as THREE.MeshBasicMaterial).opacity = .15 + .45 * k * (.6 + .4 * Math.sin(performance.now() / 45));
  if (clump.visible && Math.random() < dt * 25 * gfx.particles) { const p = new THREE.Vector3(); g.getWorldPosition(p); PART.spawn(V(p.x + rand(-.15, .15), y + .5, p.z + rand(-.15, .15)), V(0, 1.5, 0), 0xd8f2ff, rand(.06, .12), .25, { a: .7 }); }
}
