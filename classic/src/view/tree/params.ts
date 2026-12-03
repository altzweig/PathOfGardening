// Baumgenerator: Parameter und Arten-Presets (reine Daten, auch im Worker nutzbar).
// Zwei Wuchsmodelle, orientiert an etablierten Open-Source-/Fachvorbildern:
//  - 'colonize': Raumkolonisation (Runions et al. 2007, wie in vielen Open-Source-Generatoren): Äste wachsen auf Anziehungspunkte in der Kronenform zu.
//    Gut für unregelmäßige, breite Laubkronen (Eiche, Apfel, Weide).
//  - 'recursive': Rekursive Astebenen nach Weber & Penn 1995 ("Creation and Rendering of Realistic Trees", Basis von Blenders Sapling)
//    mit Ebenen-Parametern wie in ez-tree (angle/children/length/start/curve/gnarliness je Ebene): Kronenform-Funktion (shape ratio),
//    Phyllotaxis-Rotation (goldener Winkel 137,5°), Quirle, Krümmung, Lichtzug (attractionUp). Gut für Birke, Kiefer, Tanne, Pappel.
// Astdicken bei beiden nach Rohrmodell (Leonardo / "pipe model"), Wurzelanlauf, nicht-lineare Verjüngung.

export type Species = 'eiche' | 'birke' | 'kiefer' | 'tanne' | 'weide' | 'apfel' | 'pappel';
export type Season = 'fruehling' | 'sommer' | 'herbst' | 'winter';
export interface TreeParams {
  species: Species; season: Season; height: number; crown: number; branching: number; density: number; trunk: number;
  gnarl: number; // Knorrigkeit (Faktor auf Zufallskrümmung)
  light: number; // Lichtzug (Faktor auf Wuchs nach oben)
  seed: number;
}
export type LeafKind = 'oak' | 'birch' | 'willow' | 'apple' | 'pine' | 'fir' | 'poplar';
export type BarkKind = 'twisted' | 'dead' | 'pine' | 'birch';
export type CrownShape = 'clumps' | 'teardrop' | 'umbrella' | 'dome' | 'round';
// Weber-Penn "shape ratio": Länge der Hauptäste abhängig von der Höhe am Stamm
export type WPShape = 'conical' | 'spherical' | 'hemispherical' | 'cylindrical' | 'taperedCylindrical' | 'flame' | 'inverseConical' | 'tendFlame';

export interface Colonize { shape: CrownShape; attractors: number; seg: number; influence: number; kill: number; tropism: number; jitter: number; }
// Eine Astebene (Kinder der vorherigen Ebene), Winkel in Grad
export interface Level {
  children: number; start: number; // Anzahl Kinder am Elternast, ab welchem Anteil der Elternlänge
  angle: number; angleTop?: number; angleV: number; // Abgangswinkel zum Elternast (unten -> oben interpoliert), Streuung
  length: number; lengthV: number; // Länge relativ zum Elternast (Ebene 1: relativ zur Baumhöhe)
  curve: number; curveV: number; // Gesamtkrümmung (+ = nach oben), Zufallskrümmung je Abschnitt (Knorrigkeit)
  rotate?: number; // Azimut-Schritt (Standard: goldener Winkel), 180 = zweizeilig/flach
  up?: number; // Lichtzug dieser Ebene (- = Hängen)
}
export interface Recursive { shape: WPShape; whorl: number; trunkCurveV: number; levels: Level[]; }

export interface Preset {
  name: string; model: 'colonize' | 'recursive'; height: number; crownBase: number; crownW: number;
  colonize?: Colonize; recursive?: Recursive;
  trunkR: number; twigR: number; leafSize: number; leafPerNode: number; leafTip: number;
  bark: BarkKind; barkTint: number; barkScale: number; leaf: LeafKind;
  colors: Record<Season, number[]>; evergreen?: boolean; strands?: boolean; fruit?: boolean; lean: number; gnarl: number;
}

const GOLD = 137.5;
export const PRESETS: Record<Species, Preset> = {
  eiche: { name: 'Eiche', model: 'colonize', height: 11, crownBase: .28, crownW: .5,
    colonize: { shape: 'clumps', attractors: 3000, seg: .3, influence: 2.4, kill: .75, tropism: .02, jitter: .25 },
    trunkR: .055, twigR: .012, leafSize: 1.45, leafPerNode: 1.8, leafTip: 4, bark: 'twisted', barkTint: 0xd8c8b4, barkScale: .9, leaf: 'oak', lean: .06, gnarl: .35,
    colors: { fruehling: [0x9cc94e, 0x8dbf45, 0xa8d060], sommer: [0x4e7a2a, 0x5a8530, 0x456f26], herbst: [0xb8862e, 0x9a6a26, 0xc9a23a, 0x7d7a2e, 0xa0502a], winter: [] } },
  birke: { name: 'Birke', model: 'recursive', height: 13, crownBase: .3, crownW: .22,
    recursive: { shape: 'tendFlame', whorl: 0, trunkCurveV: 1.1, levels: [
      { children: 34, start: .28, angle: 42, angleTop: 26, angleV: 8, length: .36, lengthV: .15, curve: -18, curveV: 7, up: .15 },
      { children: 9, start: .15, angle: 45, angleV: 10, length: .55, lengthV: .2, curve: -35, curveV: 9 },
      { children: 6, start: .1, angle: 38, angleV: 10, length: .5, lengthV: .2, curve: -30, curveV: 10, up: -.35 },
    ] },
    trunkR: .026, twigR: .008, leafSize: 1.0, leafPerNode: 1.3, leafTip: 3, bark: 'birch', barkTint: 0xffffff, barkScale: .8, leaf: 'birch', lean: .08, gnarl: .1,
    colors: { fruehling: [0xb2d85c, 0xa4d050], sommer: [0x6f9e36, 0x7aa83c, 0x638f30], herbst: [0xe9c53a, 0xdcaa2a, 0xf0d660, 0xb9b040], winter: [] } },
  kiefer: { name: 'Kiefer', model: 'recursive', height: 15, crownBase: .55, crownW: .3,
    recursive: { shape: 'spherical', whorl: 0, trunkCurveV: 1.6, levels: [
      { children: 16, start: .52, angle: 70, angleTop: 42, angleV: 12, length: .4, lengthV: .25, curve: 45, curveV: 13, up: .2 },
      { children: 8, start: .2, angle: 48, angleV: 14, length: .55, lengthV: .25, curve: 25, curveV: 14 },
      { children: 4, start: .3, angle: 40, angleV: 12, length: .45, lengthV: .2, curve: 15, curveV: 12, up: .3 },
    ] },
    trunkR: .03, twigR: .014, leafSize: 1.25, leafPerNode: 2.4, leafTip: 2, bark: 'pine', barkTint: 0xb4a49c, barkScale: 1, leaf: 'pine', lean: .1, gnarl: .45, evergreen: true,
    colors: { fruehling: [0x5d8a3a, 0x4f7b34], sommer: [0x3f6a30, 0x4a7536], herbst: [0x3e6630, 0x4a6e32], winter: [0x355a32, 0x3d6036] } },
  tanne: { name: 'Tanne', model: 'recursive', height: 14, crownBase: .06, crownW: .2,
    recursive: { shape: 'conical', whorl: 5, trunkCurveV: .8, levels: [
      { children: 125, start: .06, angle: 100, angleTop: 62, angleV: 6, length: .22, lengthV: .12, curve: 22, curveV: 4 },
      { children: 14, start: .08, angle: 58, angleV: 8, length: .36, lengthV: .2, curve: 0, curveV: 6, rotate: 180 },
    ] },
    trunkR: .032, twigR: .01, leafSize: 1.1, leafPerNode: 1.15, leafTip: 99, bark: 'dead', barkTint: 0xc8b8ae, barkScale: .9, leaf: 'fir', lean: .015, gnarl: 0, evergreen: true,
    colors: { fruehling: [0x48783c, 0x6aa04a], sommer: [0x3d6e38, 0x4a7a3e], herbst: [0x3a6a38, 0x42703a], winter: [0x35603a, 0x3a663e] } },
  pappel: { name: 'Pappel', model: 'recursive', height: 18, crownBase: .1, crownW: .13,
    recursive: { shape: 'tendFlame', whorl: 0, trunkCurveV: 1.5, levels: [
      { children: 70, start: .08, angle: 24, angleTop: 16, angleV: 6, length: .2, lengthV: .2, curve: 12, curveV: 5, up: .5 },
      { children: 8, start: .15, angle: 32, angleV: 8, length: .5, lengthV: .2, curve: 10, curveV: 7, up: .4 },
    ] },
    trunkR: .028, twigR: .009, leafSize: .95, leafPerNode: 2.4, leafTip: 3, bark: 'twisted', barkTint: 0xbcb6aa, barkScale: .8, leaf: 'poplar', lean: .03, gnarl: .1,
    colors: { fruehling: [0xa6cf55, 0x98c54c], sommer: [0x557f30, 0x5f8a36, 0x4c7429], herbst: [0xe0c040, 0xd4ae32, 0xe8cf58], winter: [] } },
  weide: { name: 'Weide', model: 'colonize', height: 10, crownBase: .26, crownW: .55,
    colonize: { shape: 'dome', attractors: 1100, seg: .34, influence: 2.4, kill: .75, tropism: .22, jitter: .2 },
    trunkR: .06, twigR: .01, leafSize: 1.1, leafPerNode: 1.4, leafTip: 2, bark: 'twisted', barkTint: 0xd0c8b8, barkScale: .9, leaf: 'willow', lean: .1, gnarl: .4, strands: true,
    colors: { fruehling: [0xbad86a, 0xaed05c], sommer: [0x82a646, 0x8fb050, 0x759a40], herbst: [0xc8b84a, 0xb4a63e, 0xd6c25a], winter: [] } },
  apfel: { name: 'Apfelbaum', model: 'colonize', height: 5.5, crownBase: .25, crownW: .55,
    colonize: { shape: 'round', attractors: 1100, seg: .24, influence: 1.6, kill: .5, tropism: .05, jitter: .45 },
    trunkR: .05, twigR: .009, leafSize: .75, leafPerNode: 2.3, leafTip: 3, bark: 'twisted', barkTint: 0xc8baa8, barkScale: .7, leaf: 'apple', lean: .12, gnarl: .6, fruit: true,
    colors: { fruehling: [0x95c655, 0x88bb4c], sommer: [0x557f2f, 0x5f8a34, 0x4d7629], herbst: [0x6f8a33, 0x9a9a3a, 0xb8a040, 0x5f7f30], winter: [] } },
};
export const SPECIES: Species[] = ['eiche', 'birke', 'kiefer', 'tanne', 'pappel', 'weide', 'apfel'];
export const DEFAULT_ROTATE = GOLD;

// Weber-Penn-Kronenform: r = 1 an der Kronenbasis, 0 an der Spitze
export function shapeRatio(s: WPShape, r: number) {
  switch (s) {
    case 'conical': return .2 + .8 * r;
    case 'spherical': return .2 + .8 * Math.sin(Math.PI * r);
    case 'hemispherical': return .2 + .8 * Math.sin(Math.PI * r / 2);
    case 'cylindrical': return 1;
    case 'taperedCylindrical': return .5 + .5 * r;
    case 'flame': return r <= .7 ? r / .7 : (1 - r) / .3;
    case 'inverseConical': return 1 - .8 * r;
    case 'tendFlame': return r <= .7 ? .5 + .5 * r / .7 : .5 + .5 * (1 - r) / .3;
  }
}
