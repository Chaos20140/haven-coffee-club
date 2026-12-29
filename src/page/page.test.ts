import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../content";
import { euros, HOURS, MENU, PAGE, parisNow, weekOf } from "./content";
import { filesOf } from "./cup";
import { between, front, iceAt, keysOf, LAST, levelAt, LEVELS, lidAt, posesAt, pour, RATE, RESTS, stepAt, STARTS, STEPS, streamAt, wanted, wayTo, type Key, type Pose } from "./cupscript";
import parts from "./becher.json";
import { onCup } from "./menucup";
import { windowAt } from "./page";

const partsAt = (i: number) => parts.pegel[i]!;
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
  it("hat jedes Bild, das die Seite anfragt", () => {
    const needed = (["matcha", "sesam", "latte"] as const).flatMap((d) => Object.values(filesOf(d)));
    expect(needed.filter((n) => !pictures.has(`${n}.webp`))).toEqual([]);
  });
  it("füllt sich gleichmäßig und ohne Sprung bis genau zur nächsten Höhe", () => {
    expect([0, 22, 50, 74, LAST].map(levelAt).map((v) => +v.toFixed(6))).toEqual([0, 0, 0.58, 1, 1]);
    let last = 0;
    for (let at = 22; at <= 74; at += 0.3) { // ein Bild des Bildschirms
      const level = levelAt(at);
      expect(level).toBeGreaterThanOrEqual(last);
      expect((level - last) * 350).toBeLessThan(3.2); // Pixel, die der Rand dabei steigt
      last = level;
    }
  });
  it("steigt erst, wenn der Strahl unten ankommt, und hört auf, bevor er abreißt", () => {
    expect(streamAt(10)).toBeNull();
    expect(streamAt(80)).toBeNull();
    for (let at = 22.1; at < 74; at += 0.1) {
      const s = streamAt(at);
      const rising = levelAt(at + 0.1) - levelAt(at) > 1e-9;
      if (rising && s) expect(s.tip === 1 || at + 0.1 >= (s.second ? 52 : 24)).toBe(true);
      if (s) expect(s.tail).toBeLessThanOrEqual(s.tip);
    }
  });
  it("findet zu jeder Füllhöhe die beiden gerenderten daneben", () => {
    expect(between(0)).toEqual({ low: 0, high: 0, mix: 0 });
    expect(between(1).mix).toBeCloseTo(0);
    for (let v = 0; v <= 1; v += 0.007) {
      const { low, high, mix } = between(v);
      expect(high - low).toBeLessThanOrEqual(1);
      expect(mix).toBeGreaterThanOrEqual(0);
      expect(mix).toBeLessThanOrEqual(1);
    }
  });
  /** Alle Stellen auf dem Weg von from nach to, 60 Mal je Sekunde. */
  const way = (from: number, to: number) => {
    const all = [from];
    for (let m = { at: from, speed: 0 }; m.at !== to && all.length < 1000; all.push(m.at)) m = pour(m, to, 1 / 60);
    return all;
  };
  it("läuft jeden Schritt gleichmäßig durch und kommt genau an", () => {
    for (let s = 0; s < 4; s++) {
      const all = way(RESTS[s]!, RESTS[s + 1]!);
      expect(all.at(-1)).toBe(RESTS[s + 1]);
      expect(all.length / 60).toBeGreaterThan(1);
      expect(all.length / 60).toBeLessThan(2.4);
      const steps = all.slice(1).map((v, i) => v - all[i]!);
      steps.slice(0, -1).forEach((v, i) => expect(Math.abs(steps[i + 1]! - v)).toBeLessThan(0.07)); // kein Ruck
      expect(Math.min(...steps)).toBeGreaterThan(0);
    }
  });
  it("überspringt auch dann kein Bild, wenn jemand ganz schnell durchscrollt", () => {
    const all = way(0, LAST);
    expect(all.length / 60).toBeLessThan(4);
    all.slice(1).forEach((v, i) => expect(v - all[i]!).toBeLessThan(1.1));
    expect(way(LAST, 0).at(-1)).toBe(0);
  });
  it("löst Schritte beim Scrollen aus, ohne an der Grenze zu flackern", () => {
    expect(wanted(-0.5, 0)).toBe(0);
    STARTS.forEach((s, i) => expect(wanted(s, i)).toBe(i + 1));
    expect(wanted(1, 0)).toBe(4);
    expect(wanted(STARTS[2] - 0.03, 3)).toBe(3); // ein Stück zurück ändert nichts
    expect(wanted(STARTS[2] - 0.1, 3)).toBe(2);
  });
  it("lässt Eis und Deckel ohne Sprung an ihren Platz fallen", () => {
    for (let k = 0; k < 7; k++) {
      expect(iceAt(k, 0)).toBeNull();
      expect(iceAt(k, RESTS[1])).toEqual({ up: 0, turn: 0 });
      for (let at = 0; at < RESTS[1]; at += 0.25) {
        const [a, b] = [iceAt(k, at), iceAt(k, at + 0.25)];
        if (a && b) expect(Math.abs(a.up - b.up)).toBeLessThan(0.06);
        else if (b) expect(b.up).toBeGreaterThan(0.9); // taucht über dem Bild auf, nicht mitten darin
      }
    }
    expect(lidAt(RESTS[3])).toBeCloseTo(0.46);
    expect(lidAt(LAST)).toBe(0);
  });
  it("lässt den Hintergrund nie durch das Getränk scheinen", () => {
    for (let at = RESTS[1]; at <= LAST; at += 0.05) {
      const all = posesAt(at);
      const through = Array.from({ length: LEVELS }, (_, i) => 1 - all[`level${i}`]!.o).reduce((a, b) => a * b, 1);
      expect(through, String(at)).toBeLessThan(1e-9);
    }
  });
  it("schiebt jede Füllhöhe so, dass ihr Rand genau auf der gewünschten Höhe liegt", () => {
    for (let at = 40; at <= 74; at += 0.37) {
      const level = levelAt(at);
      if (level < 0.25) continue;
      const all = posesAt(at);
      const { low, high } = between(level);
      for (const i of [low, high]) if (all[`level${i}`]!.o > 0) expect(all[`level${i}`]!.y).toBeCloseTo(front(level) - front(partsAt(i)), 6);
    }
  });
  /** Wo eine Schicht zur Zeit t (0 bis 1) steht, wenn der Browser zwischen den Stützstellen gerade weitergeht. */
  const play = (keys: Key[], t: number): Pose => {
    const b = keys.find((k) => k.t >= t)!;
    const a = keys[Math.max(keys.indexOf(b) - 1, 0)]!;
    const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    return Object.fromEntries((["o", "y", "sx", "sy", "turn"] as const).map((f) => [f, a[f] + (b[f] - a[f]) * u])) as Pose;
  };
  it("gibt dem Browser für jeden Schritt einen Ablauf, der genau dem berechneten folgt", () => {
    for (const [from, to] of [[0, 22], [22, 50], [50, 74], [74, LAST], [0, LAST], [LAST, 50], [31.4, 0]] as const) {
      const way = wayTo({ at: from, speed: 0 }, to);
      expect(way.at(-1)!.at).toBe(to);
      expect(way.length / RATE).toBeLessThan(4);
      const poses = way.map((m) => posesAt(m.at));
      let moving = 0;
      for (const name of Object.keys(poses[0]!)) {
        const own = poses.map((p) => p[name]!);
        const keys = keysOf(own);
        if (!keys) {
          expect(own.every((p) => p.o === own[0]!.o), name).toBe(true);
          continue;
        }
        moving++;
        expect([keys[0]!.t, keys.at(-1)!.t]).toEqual([0, 1]);
        own.forEach((p, i) => {
          const shown = play(keys, i / (own.length - 1));
          expect(Math.abs(shown.o - p.o), `${name} Deckkraft`).toBeLessThan(0.005);
          if (p.o > 0) expect(Math.abs(shown.y - p.y), `${name} Lage`).toBeLessThan(0.07);
        });
      }
      expect(moving).toBeGreaterThan(2);
    }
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
