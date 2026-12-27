import { describe, expect, it } from "vitest";
import { edgeAlpha, type Box } from "./loops";

describe("weicher Rand der Schleifen", () => {
  const inside: Box = [0.2, 0.3, 0.5, 0.4];
  it("ist innen voll und am Rand durchsichtig", () => {
    expect(edgeAlpha(400, 200, 800, 400, inside)).toBe(1);
    expect(edgeAlpha(0, 200, 800, 400, inside)).toBe(0);
    expect(edgeAlpha(400, 400, 800, 400, inside)).toBe(0);
  });
  it("blendet an der Bildkante nicht aus, sonst bliebe dort das stehende Bild sichtbar", () => {
    expect(edgeAlpha(0, 200, 800, 400, [0, 0.3, 0.5, 0.4])).toBe(1);
    expect(edgeAlpha(400, 399.9, 800, 400, [0.2, 0.6, 0.5, 0.4])).toBe(1);
  });
});
