import { describe, expect, it } from "vitest";
import { edgesOf, type Box } from "./loops";

describe("weicher Rand der Schleifen", () => {
  const inside: Box = [0.2, 0.3, 0.5, 0.4];
  it("ist an allen Seiten gleich breit, auch wenn der Ausschnitt nicht quadratisch ist", () => {
    const [left, top, right, bottom] = edgesOf(inside, 800, 400);
    expect([left * 800, top * 400, right * 800, bottom * 400]).toEqual([24, 24, 24, 24]);
  });
  it("blendet an der Bildkante nicht aus, sonst bliebe dort das stehende Bild sichtbar", () => {
    expect(edgesOf([0, 0.3, 0.5, 0.4], 800, 400)[0]).toBe(0);
    expect(edgesOf([0.2, 0.6, 0.5, 0.4], 800, 400)[3]).toBe(0);
    expect(edgesOf([0.5, 0, 0.5, 0.4], 800, 400).map((e) => e > 0)).toEqual([true, false, false, true]);
  });
});
