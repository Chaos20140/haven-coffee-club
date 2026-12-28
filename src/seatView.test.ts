import { describe, expect, it } from "vitest";
import { placeOf } from "./seatView";

/** Wo ein Punkt der Fläche (0 bis 1, links oben beginnend) auf dem Bildschirm landet: -1 bis 1, y nach oben. */
const at = (m: readonly number[], u: number, v: number) => {
  const [x, y, w] = [0, 1, 2].map((r) => m[r]! * u + m[3 + r]! * v + m[6 + r]!) as [number, number, number];
  return { x: x / w, y: y / w, w };
};
const face = { yaw: 0, pitch: 0, fov: 90, aspect: 1 };

describe("Rundumblick", () => {
  it("füllt mit einer Würfelfläche genau das Bild, wenn man sie mit 90 Grad gerade ansieht", () => {
    for (const [yaw, pitch] of [[0, 0], [90, 0], [180, 0], [-90, 0], [0, 90], [0, -90]] as const) {
      const m = placeOf({ ...face, yaw, pitch }, { yaw, pitch, fov: 90, aspect: 1 });
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        expect(at(m, u, v).x).toBeCloseTo(u * 2 - 1);
        expect(at(m, u, v).y).toBeCloseTo(1 - v * 2);
      }
    }
  });
  it("zeigt rechts, was rechts liegt, und oben, was oben liegt", () => {
    const view = { yaw: 0, pitch: 0, fov: 60, aspect: 1 };
    expect(at(placeOf({ yaw: 10, pitch: 0, fov: 5, aspect: 1 }, view), 0.5, 0.5).x).toBeGreaterThan(0.2);
    expect(at(placeOf({ yaw: 0, pitch: 10, fov: 5, aspect: 1 }, view), 0.5, 0.5).y).toBeGreaterThan(0.2);
  });
  it("stößt an den Würfelkanten nahtlos an und lässt weg, was hinter einem liegt", () => {
    const view = { yaw: 37, pitch: -12, fov: 50, aspect: 0.5 };
    const front = at(placeOf(face, view), 1, 0.3);
    const right = at(placeOf({ ...face, yaw: 90 }, view), 0, 0.3);
    expect(front.x).toBeCloseTo(right.x);
    expect(front.y).toBeCloseTo(right.y);
    expect(at(placeOf({ ...face, yaw: 217 }, { ...view, pitch: 0 }), 0.5, 0.5).w).toBeLessThan(0);
  });
});
