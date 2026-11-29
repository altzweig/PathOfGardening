// Risse im Boden (29.11.2026, Basti): for a group of enemies a jagged rift tears open in the ground, they climb up
// out of it, then it grows shut again. Flat decal on the ground (one draw call per open rift, usually 0-2):
// black depth inside, the Schluchten glow gradient (violet, hot spots yellowish) rising from below, a glowing rim
// and a few fine cracks around it. Open state comes from the snapshot (rq: [id, x, z, angle, length, open 0..1]).
import * as THREE from 'three';
import { CHASM_U, GLOW_GLSL } from './textures';
import { envU } from './core';

const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
function riftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { ...CHASM_U, uOpen: { value: 0 }, uSeed: { value: 0 }, uDay: envU.uDay },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv - .5; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform float uOpen, uSeed, uDay;
      float h(float p){ return fract(sin(p*127.1 + uSeed*13.7)*43758.5); }
      float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3. - 2.*f); return mix(h(i), h(i + 1.), f); }
      ${GLOW_GLSL}
      void main(){
        // x along the rift (-.5 .. .5), y across (the quad is as wide as long, the slit is thin)
        float x = vUv.x, y = vUv.y, ax = abs(x)*2.;
        float o = smoothstep(0., 1., uOpen);
        float len = .25 + .75*o;                                    // tears open from the middle outwards
        float prof = pow(max(0., 1. - pow(ax/len, 2.)), .55);
        float y0 = (n1(x*9.) - .5)*.07 + (n1(x*23. + 4.) - .5)*.025; // jagged centre line
        float w = .17*o*prof*(.65 + .7*n1(x*14. + 9.));              // half width
        float d = abs(y - y0) - w;
        // fine cracks around it (glow a little while open)
        float cr = 0.;
        for (int k = 0; k < 4; k++) {
          float fk = float(k), cx = (h(fk + 1.) - .5)*.7*len, dir = (h(fk + 5.) < .5 ? -1. : 1.), L = .12 + .18*h(fk + 9.);
          float t = (y - y0)*dir; if (t > 0. && t < L*o) { float px = cx + t*(h(fk + 3.) - .5)*1.6 + (n1(t*30. + fk*7.) - .5)*.03; cr = max(cr, (1. - smoothstep(.0, .006 + .004*(1. - t/L), abs(x - px)))*(1. - t/(L + .001))); }
        }
        float t = clamp(.38 + .3*n1(x*6. + 2.) + .35*smoothstep(.6, .9, n1(x*4. + 7.)), 0., 1.); // mostly violet, a yellowish hot spot here and there
        vec3 g = glowGrad(t)*glowK(uDay, vec2(x*9., y));
        vec4 c;
        if (d < 0.) { float deep = clamp(-d/max(w, .001), 0., 1.); c = vec4(mix(g*1.3, vec3(.025, .005, .05), smoothstep(.05, .65, deep)), 1.); c.rgb += glowGrad(.3)*.25*(1. - deep)*o; }
        else { float halo = exp(-d*28.)*o; c = vec4(g*1.4, min(1., halo*.9 + cr*.8*o)); c.rgb = mix(vec3(.03, .02, .02), c.rgb, clamp(halo*1.5 + cr, 0., 1.)); }
        // the crack as a dark line before it opens and while it closes
        float line = (1. - smoothstep(.0, .008, abs(y - y0)))*step(ax, max(len, .4));
        c = mix(c, vec4(.05, .03, .04, .85), line*(1. - o)*step(.01, uOpen + .02));
        if (c.a < .004) discard;
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
/** one rift (also for the shader prewarm) */
export function riftMesh() { const m = new THREE.Mesh(geo, riftMaterial()); m.renderOrder = 2; m.frustumCulled = false; return m; }

export class RiftFx {
  private live = new Map<number, THREE.Mesh>();
  constructor(private scene: THREE.Scene) {}
  sync(list: number[][] | undefined) {
    const seen = new Set<number>();
    for (const r of list ?? []) {
      const [id, x, z, a, size, open] = r; seen.add(id);
      let m = this.live.get(id);
      if (!m) { m = riftMesh(); (m.material as THREE.ShaderMaterial).uniforms.uSeed.value = (id * 0.6180339) % 1 * 50; this.scene.add(m); this.live.set(id, m); }
      m.position.set(x, .015, z); m.rotation.y = -a; m.scale.set(size * 1.25, 1, size * 1.25);
      (m.material as THREE.ShaderMaterial).uniforms.uOpen.value = open;
    }
    for (const [id, m] of this.live) if (!seen.has(id)) { this.scene.remove(m); (m.material as THREE.Material).dispose(); this.live.delete(id); }
  }
  clear() { this.sync([]); }
}
