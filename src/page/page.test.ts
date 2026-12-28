import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../content";
import { euros, HOURS, MENU, PAGE, parisNow, weekOf } from "./content";
import { follow, frameName, LAST, stepAt, STEPS } from "./cup";
import { onCup } from "./menucup";
import { windowAt } from "./page";

const pictures = new Set(Object.keys(import.meta.glob("../../public/seite/becher/*.webp")).map((f) => f.split("/").pop()));

describe("Fenster im Spiegel", () => {
  const mirror = { x: 500, y: 300, w: 200, h: 120, r: 15 };
  it("beginnt genau auf dem Spiegel und endet auf dem ganzen Bildschirm", () => {
    const from = windowAt(mirror, 1440, 810, 0);
    const to = windowAt(mirror, 1440, 810, 1);
    for (const k of ["x", "y", "w", "h"] as const) expect(from[k]).toBeCloseTo(mirror[k], 3);
    expect([to.x, to.y, to.w, to.h].map(Math.round)).toEqual([0, 0, 1440, 810]);
    expect(to.r).toBeCloseTo(0, 3);
  });
  it("wird nie kleiner", () => {
    let last = 0;
    for (let t = 0; t <= 1; t += 0.05) {
      const { w } = windowAt(mirror, 390, 844, t);
      expect(w).toBeGreaterThanOrEqual(last - 0.01);
      last = w;
    }
  });
});

describe("Becher", () => {
  it("holt gemeinsame Bilder nur einmal", () => {
    expect(frameName("matcha", 0)).toBe("m00.webp");
    expect(frameName("latte", 30)).toBe("m30.webp");
    expect(frameName("latte", 60)).toBe("l60.webp");
    expect(frameName("sesam", 10)).toBe("m10.webp");
    expect(frameName("sesam", 23)).toBe("s23.webp");
  });
  it("hat jedes Bild, das die Seite anfragt", () => {
    const missing = (["matcha", "sesam", "latte"] as const).flatMap((d) => Array.from({ length: LAST + 1 }, (_, i) => frameName(d, i)))
      .filter((n) => !pictures.has(n));
    expect([...new Set(missing)]).toEqual([]);
  });
  it("füllt sich gleichmäßig, auch wenn jemand springt", () => {
    let at = 0;
    let most = 0;
    for (let i = 0; i < 400; i++) {
      const next = follow(at, LAST, 1 / 60);
      most = Math.max(most, next - at);
      at = next;
    }
    expect(at).toBeCloseTo(LAST, 0);
    expect(most).toBeLessThan(1); // nie ein ganzes Bild auf einmal übersprungen
  });
  it("nennt den richtigen Schritt", () => {
    STEPS.forEach((s, i) => expect(stepAt(s)).toBe(i));
    expect(stepAt(LAST)).toBe(3);
  });
});

describe("Speisekarte und Zeiten", () => {
  const items = MENU.flatMap((g) => g.items);
  it("hat zu jedem Getränk Preis und Becher", () => {
    for (const item of items) {
      expect(item.price).toBeGreaterThan(0);
      expect(pictures.has(`${item.cup}.webp`), item.cup).toBe(true);
    }
    expect(new Set(items.map((i) => i.cup)).size).toBe(items.length);
  });
  it("schreibt die Schichten von unten nach oben an, mit genug Abstand zum Lesen", () => {
    for (const { layers } of items) layers.forEach(([, level], i) => {
      const { side, up } = onCup(level);
      expect(up).toBeGreaterThan(0);
      expect(up).toBeLessThan(1);
      expect(side).toBeLessThan(1);
      if (i > 0) expect(up - onCup(layers[i - 1]![1]).up).toBeGreaterThan(0.07);
    });
  });
  it("rechnet mit der Uhr in Paris, im Winter wie im Sommer", () => {
    expect(parisNow(new Date("2026-12-28T19:30:00Z"))).toMatchObject({ day: 0, hour: 20, minute: 30, open: false });
    expect(parisNow(new Date("2026-12-28T18:59:00Z"))).toMatchObject({ day: 0, hour: 19, minute: 59, open: true, until: 20 });
    expect(parisNow(new Date("2026-07-05T17:30:00Z"))).toMatchObject({ day: 6, hour: 19, minute: 30, open: false });
  });
});

describe("Sprachen der Seite", () => {
  /** Alle Texte einer Sprache, Funktionen mit Beispielwerten. */
  const call = (f: Function): unknown => { try { return f(9, 8); } catch { return f("A", "B"); } }; // Zahlen oder Tagesnamen
  const flat = (v: unknown): string[] => typeof v === "function" ? [String(call(v))] : typeof v === "object" ? Object.values(v!).flatMap(flat) : [String(v)];
  it("hat überall gleich viele Texte und keinen leeren", () => {
    const all = LANGUAGES.map((l) => flat(PAGE[l]));
    expect(new Set(all.map((t) => t.length)).size).toBe(1);
    for (const t of all.flat()) expect(t.trim()).not.toBe("");
  });
  it("lässt nichts Deutsches in den anderen Sprachen stehen", () => {
    for (const l of ["fr", "en"] as const) for (const t of flat(PAGE[l])) expect(t).not.toMatch(/[äöüß]|\b(der|die|das|und|folgt|nicht|Uhr)\b/i);
  });
  it("schreibt Preise und Zeiten wie im Land üblich", () => {
    const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
    expect(LANGUAGES.map((l) => plain(euros(l, 2.8)))).toEqual(["2,80 €", "€2.80", "2,80 €"]);
    expect(LANGUAGES.map((l) => plain(PAGE[l].hours(8, 20)))).toEqual(["8 h à 20 h", "8 am to 8 pm", "8 bis 20 Uhr"]);
    expect(LANGUAGES.map((l) => plain(PAGE[l].time(17, 5)))).toEqual(["17 h 05", "5:05 pm", "17:05 Uhr"]);
    expect(plain(PAGE.en.time(0, 30))).toBe("12:30 am");
  });
  it("fasst gleiche Öffnungszeiten zusammen", () => {
    expect(weekOf(HOURS)).toEqual([[0, 4, [8, 20]], [5, 5, [9, 20]], [6, 6, [9, 19]]]);
  });
});
