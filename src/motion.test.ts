import { describe, expect, it } from "vitest";
import { shiftOf, type Shift } from "./motion";
import steps from "./motion.json";
import { FRAME_COUNT } from "./timeline";

const near = (a: Shift, b: Shift) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));
const to = (s: Shift, x: number, y: number) => [s[0] * x + s[2], s[1] * y + s[3]];

describe("Bewegung zwischen den Aufnahmen", () => {
  it("ist für jeden Schritt beider Formate gemessen, ohne Ausreißer", () => {
    for (const format of ["quer", "hoch"] as const) {
      expect(steps[format].length).toBe(FRAME_COUNT - 1);
      for (const [sx, sy, x, y] of steps[format] as unknown as Shift[]) {
        expect(Math.max(Math.abs(sx - 1), Math.abs(sy - 1), Math.abs(x), Math.abs(y))).toBeLessThan(0.13);
      }
    }
  });
  it("lässt ein Bild an seiner eigenen Stelle unverändert", () => {
    for (const i of [0, 60, 140, FRAME_COUNT - 1]) near(shiftOf("hoch", i, i), [1, 1, 0, 0]);
  });
  it("legt beide Nachbarn an jeder Stelle genau aufeinander, auch wenn dazwischen Bilder fehlen", () => {
    for (const [low, high] of [[70, 71], [126, 127], [130, 136]] as const) {
      const whole = shiftOf("hoch", low, high);
      for (let at = low; at <= high; at += 0.2) {
        const point = [0.31, -0.22] as const;
        const [x, y] = to(whole, ...point) as [number, number]; // derselbe Gegenstand im hinteren Bild
        const [a, b] = [to(shiftOf("hoch", low, at), ...point), to(shiftOf("hoch", high, at), x, y)];
        expect(a[0]).toBeCloseTo(b[0]!, 6);
        expect(a[1]).toBeCloseTo(b[1]!, 6);
      }
    }
  });
});
