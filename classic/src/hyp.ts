/** 30.11.2026 Math.hypot without the garbage: V8 runs Math.hypot as a generic builtin that boxes its result (~85 KB garbage per
 *  frame with 117 animals). This is V8's own algorithm (largest value as scale, Kahan sum) written out, so the result is the
 *  same to the last bit and the game plays exactly as before (checked: tools/balance with seed gives identical runs). */
export function hypot(a: number, b: number, c?: number) {
  if (c === undefined) return hypot2(a, b);
  a = Math.abs(a); b = Math.abs(b); c = Math.abs(c);
  if (a === Infinity || b === Infinity || c === Infinity) return Infinity;
  if (a !== a || b !== b || c !== c) return NaN;
  const max = a > b ? (a > c ? a : c) : (b > c ? b : c);
  if (max === 0) return 0;
  let sum = 0, comp = 0, n = a / max, s = n * n - comp, p = sum + s;
  comp = (p - sum) - s; sum = p;
  n = b / max; s = n * n - comp; p = sum + s; comp = (p - sum) - s; sum = p;
  n = c / max; s = n * n - comp; p = sum + s; sum = p;
  return Math.sqrt(sum) * max;
}
function hypot2(a: number, b: number) { // two values: the Kahan correction is exactly 0 after the first term
  a = Math.abs(a); b = Math.abs(b);
  if (a === Infinity || b === Infinity) return Infinity;
  if (a !== a || b !== b) return NaN;
  const max = a > b ? a : b;
  if (max === 0) return 0;
  const x = a / max, y = b / max;
  return Math.sqrt(x * x + y * y) * max;
}
