// Baumgenerator-Worker: rechnet Wuchs + Geometrie abseits des Haupt-Threads (Seite ruckelt nicht, Wald-Varianten parallel).
import { buildTreeData, type Arrays } from './mesh';
import type { TreeParams } from './params';

self.onmessage = (e: MessageEvent<{ id: number; p: TreeParams }>) => {
  const data = buildTreeData(e.data.p);
  const tr: ArrayBuffer[] = [];
  const add = (a: Arrays | null) => { if (a) for (const x of [a.pos, a.nor, a.uv, a.col, a.idx]) if (x) tr.push(x.buffer as ArrayBuffer); };
  for (const l of data.lods) { add(l.bark); add(l.leaves); add(l.fruit); }
  (self as unknown as Worker).postMessage({ id: e.data.id, data }, tr);
};
