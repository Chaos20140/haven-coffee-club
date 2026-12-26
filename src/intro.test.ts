import { describe, expect, it } from "vitest";
import path from "./path.json";
import { barGoal, coverRect, MARK, SIGN } from "./intro";

const view = { x: 0, y: 64, width: 1440, height: 836 };

describe("intro", () => {
  it("legt einen Bildteil dorthin, wo er bei formatfüllender Darstellung steht", () => {
    expect(coverRect({ x: 0, y: 0, width: 1600, height: 900 }, [1600, 900], { x: 0.25, y: 0.5, width: 0.5 }, 0.5)).toEqual({ x: 400, y: 450, width: 800 });
    // Schmales Fenster: seitlich wird gleich viel abgeschnitten, die Mitte bleibt die Mitte.
    const narrow = coverRect({ x: 0, y: 0, width: 390, height: 780 }, [1440, 810], { x: 0.4, y: 0.5, width: 0.2 }, 0.5);
    expect(narrow.x + narrow.width / 2).toBeCloseTo(195);
    expect(narrow.y).toBeCloseTo(390);
  });

  it("richtet am oberen Rand aus wie das erste Bild der Fahrt", () => {
    const wide = { x: 0, y: 64, width: 2000, height: 800 };
    expect(coverRect(wide, [1600, 900], { x: 0, y: 0, width: 1 }, 0).y).toBe(64);
    expect(coverRect(wide, [1600, 900], { x: 0, y: 0, width: 1 }, 0.5).y).toBeLessThan(64);
  });

  it("trifft in beiden Formaten Schild und Schriftzug in der Mitte des Bildes", () => {
    for (const format of ["quer", "hoch"] as const) {
      expect(SIGN[format].x + SIGN[format].width / 2).toBeCloseTo(0.5, 2);
      expect(MARK[format].x + MARK[format].width / 2).toBeCloseTo(0.5, 2);
      const r = coverRect(view, path.size[format] as [number, number], SIGN[format], 0);
      expect(r.x).toBeGreaterThan(view.x);
      expect(r.x + r.width).toBeLessThan(view.x + view.width);
    }
  });

  it("füllt den Balken erst ganz, wenn Bilder und Video fertig sind", () => {
    expect(barGoal(1, 0.4)).toBe(0.4);
    expect(barGoal(0.3, 1)).toBe(0.3);
    expect(barGoal(1, 1)).toBe(1);
    expect(barGoal(0, 0)).toBeGreaterThan(0); // ein kleines Stück ist immer zu sehen
    expect(barGoal(2, 3)).toBe(1);
    expect(barGoal(Number.NaN, 1)).toBeLessThan(0.1); // Länge des Videos noch unbekannt
  });
});
