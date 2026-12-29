/**
 * Zwischen zwei Aufnahmen der Fahrt wandert das Bild um bis zu 9 % seiner Breite. Würde nur überblendet, sähe man beim langsamen Scrollen
 * jede einzelne Aufnahme und dazwischen alles doppelt. Darum rücken beide Bilder mit, jedes genau dorthin, wo es an dieser Stelle hingehört.
 * Wie weit, hat werkzeug/bewegung.py einmal gemessen (motion.json).
 */
import type { Format } from "./intro";
import steps from "./motion.json";

/** Vergrößerung quer und hoch, danach Verschiebung, von der Mitte aus und in Anteilen des Bildes. */
export type Shift = readonly [sx: number, sy: number, x: number, y: number];
const STEPS = steps as unknown as Record<Format, Shift[]>;
const NONE: Shift = [1, 1, 0, 0];

/** Erst a, dann b. */
const then = (a: Shift, b: Shift): Shift => [a[0] * b[0], a[1] * b[1], a[2] * b[0] + b[2], a[3] * b[1] + b[3]];
/** Den Anteil t eines Schritts, 0 bis 1. */
const part = ([sx, sy, x, y]: Shift, t: number): Shift => [sx ** t, sy ** t, x * t, y * t];
const back = ([sx, sy, x, y]: Shift): Shift => [1 / sx, 1 / sy, -x / sx, -y / sy];

/** Wohin das Bild mit der Nummer from gehört, wenn die Fahrt an der Stelle at ist. */
export function shiftOf(format: Format, from: number, at: number): Shift {
  const all = STEPS[format];
  let result = NONE;
  const whole = Math.floor(at);
  for (let i = from; i < whole; i++) result = then(result, all[i] ?? NONE);
  for (let i = from - 1; i >= whole; i--) result = then(result, back(all[i] ?? NONE));
  return at > whole ? then(result, part(all[whole] ?? NONE, at - whole)) : result;
}
