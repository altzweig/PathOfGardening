// Waschbär Stufe 5: Fell als Shell-Fur (04.12.2026). Jede Schicht ist dieselbe Haut, entlang der Normalen nach außen geschoben
// und pro Haarzelle ausgestanzt (Alpha-to-Coverage, braucht MSAA). Die Haare sind wie beim echten Waschbären gebändert:
// dunkler Ansatz, helles Band, dunkle Spitze, dazwischen einzelne schwarze Leithaare (aGriz steuert, wie stark).
import * as THREE from 'three';

const LIGHT_WRAP = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\n\tvec3 irradiance = dotNL * directLight.color;',
  `float nl = dot( geometryNormal, directLight.direction );
	float dotNL = saturate( nl );
	float wrapNL = saturate( ( nl + uWrap ) / ( 1.0 + uWrap ) );
	vec3 irradiance = wrapNL * directLight.color + directLight.color * uScatter * smoothstep( -0.35, 0.15, nl ) * smoothstep( 0.6, 0.0, nl ) * vec3( 1.0, .55, .38 );`);

export const furShared = { uWrap: { value: .38 }, uScatter: { value: .1 }, uRim: { value: new THREE.Color(1.0, .9, .78).multiplyScalar(.5) }, uRim2: { value: new THREE.Color(.6, .7, 1.0).multiplyScalar(.22) }, uDensity: { value: 400 } };

/** h = 0: Haut unter dem Fell (deckend), h in (0, 1]: Fellschicht auf dieser Höhe */
export function furMaterial(h: number) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .84, metalness: 0, sheen: .1, sheenRoughness: .6, sheenColor: new THREE.Color(0xcfc6b6), envMapIntensity: .8 });
  if (h > 0) m.alphaToCoverage = true;
  m.userData.h = { value: h };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, furShared, { uH: m.userData.h });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aFur; attribute vec3 aComb; attribute float aAO; attribute float aGriz;
uniform float uH; varying vec3 vRest; varying vec3 vRestN; varying float vFur; varying float vAO; varying float vGriz;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vRest = position; vRestN = normal; vFur = aFur; vAO = aAO; vGriz = aGriz;
#ifdef USE_SKINNING
vec3 cbS = ( skinMatrix * vec4( aComb, 0.0 ) ).xyz;
#else
vec3 cbS = aComb;
#endif
float fl = aFur * uH;
transformed += normalize( objectNormal ) * fl * 0.72 + cbS * ( aFur * uH * uH * 0.95 ) + vec3( 0.0, -1.0, 0.0 ) * aFur * uH * uH * 0.14;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uH; uniform float uDensity; uniform float uWrap; uniform float uScatter; uniform vec3 uRim; uniform vec3 uRim2;
varying vec3 vRest; varying vec3 vRestN; varying float vFur; varying float vAO; varying float vGriz;
float hash13( vec3 p3 ) { p3 = fract( p3 * .1031 ); p3 += dot( p3, p3.zyx + 31.32 ); return fract( ( p3.x + p3.y ) * p3.z ); }`)
      .replace('#include <lights_physical_pars_fragment>', LIGHT_WRAP)
      .replace('#include <color_fragment>', `#include <color_fragment>
float furA = 1.0; float hh = 0.0;
vec3 sq = vRest * uDensity; vec3 cell = floor( sq ); float rnd = hash13( cell );
${h > 0 ? `
if ( vFur < 0.0015 ) discard;
vec3 lc = fract( sq ) - 0.5; vec3 rn = normalize( vRestN ); lc -= rn * dot( lc, rn );
float len = 0.5 + 0.5 * rnd; hh = uH / len; if ( hh > 1.0 ) discard;
float rad = 0.52 * ( 1.0 - hh * hh * 0.85 ) * ( 0.75 + 0.5 * hash13( cell + 17.0 ) );
float dd = length( lc ); float fw = fwidth( dd ) + 1e-4;
furA = 1.0 - smoothstep( rad - fw, rad + fw, dd ); if ( furA < 0.02 ) discard;` : ''}
float furK = smoothstep( 0.0, 0.012, vFur );
float rootDark = mix( 1.0, mix( 0.44, 0.96, pow( uH, 0.75 ) ) * ( 0.86 + 0.28 * rnd ), furK );
// gebändertes Grannenhaar: helles Band unter dunkler Spitze, jedes fünfte Haar ganz dunkel
float band = smoothstep( 0.3, 0.55, hh ) * ( 1.0 - smoothstep( 0.78, 1.0, hh ) );
float gz = mix( 0.8, 1.24, band ) * mix( 1.0, 0.5, smoothstep( 0.8, 1.0, hh ) );
if ( hash13( cell + 5.0 ) > 0.8 ) gz = mix( 0.8, 0.5, smoothstep( 0.2, 0.6, hh ) );
diffuseColor.rgb *= rootDark * mix( vAO, 1.0, uH * 0.55 ) * mix( 1.0, gz, vGriz * furK );`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix( 0.32, roughnessFactor, smoothstep( 0.0, 0.004, vFur ) );`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ float ndv = saturate( dot( normal, normalize( vViewPosition ) ) ); float rimF = pow( 1.0 - ndv, 2.6 ) * mix( 0.35, 1.0, uH ) * vAO;
  vec3 rd = normalize( vec3( -0.75, 0.55, -0.1 ) ); vec3 rd2 = normalize( vec3( 0.85, 0.25, -0.1 ) );
  reflectedLight.directDiffuse += diffuseColor.rgb * 1.6 * rimF * ( uRim * saturate( dot( normal, rd ) + 0.15 ) + uRim2 * saturate( dot( normal, rd2 ) + 0.1 ) ); }`)
      .replace('#include <opaque_fragment>', `gl_FragColor = vec4( outgoingLight, ${h > 0 ? 'furA' : '1.0'} );`);
  };
  m.customProgramCacheKey = () => 'coonfur' + (h > 0 ? 's' : 'b');
  return m;
}
