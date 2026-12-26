import { describe, expect, it } from "vitest";
import { DRINKS } from "./content";
import { at, coverFov, cropAt, lookFreedom, progressOfDrink, progressOfScene, SCENES, STILLS, TOTAL_SCREENS } from "./timeline";

const steps = Array.from({ length: 2001 }, (_, i) => i / 2000);

describe("timeline", () => {
  it("beginnt beim ersten und endet beim letzten Bild", () => {
    expect(at(0).frame).toBe(0);
    expect(at(1).frame).toBe(232);
  });

  it("läuft nie rückwärts und überspringt nur zwischen Sitzplatz und Spiegeln ein Bild", () => {
    const perStep = TOTAL_SCREENS / 2000 / 0.032; // so viele Bilder liegen zwischen zwei Messpunkten
    for (let i = 1; i < steps.length; i++) {
      const a = at(steps[i - 1]!).frame;
      const b = at(steps[i]!).frame;
      expect(b).toBeGreaterThanOrEqual(a);
      expect(b - a).toBeLessThanOrEqual(1 + perStep + 1e-9);
    }
  });

  it("füllt die Linie in der Kopfzeile gleichmäßig, an jeder Station steht sie genau am Punkt", () => {
    for (let i = 1; i < steps.length; i++) {
      const grown = at(steps[i]!).route - at(steps[i - 1]!).route;
      expect(grown).toBeGreaterThanOrEqual(0);
      expect(grown).toBeLessThan(0.05);
    }
    expect(at(0).route).toBe(0);
    expect(at(1).route).toBe(4);
    for (const scene of SCENES) expect(at(progressOfScene(scene)).route).toBe(scene - 1);
  });

  it("dreht am Sitzplatz den Blick, während das Bild stehen bleibt", () => {
    const seated = steps.map(at).filter((s) => s.seat);
    expect(seated.length).toBeGreaterThan(100);
    expect(new Set(seated.map((s) => s.frame))).toEqual(new Set([210]));
    expect(seated[0]!.seat!.yaw).toBeCloseTo(-90, 0);
    expect(seated.at(-1)!.seat!.yaw).toBeCloseTo(-42, 0);
    expect(Math.min(...seated.map((s) => s.seat!.yaw))).toBeLessThan(-150);
    // Am Anfang und Ende gleicher Bildwinkel wie im Film, sonst springt das Bild beim Übergang.
    expect(seated[0]!.seat!.wide).toBeCloseTo(0, 2);
    expect(seated.at(-1)!.seat!.wide).toBeCloseTo(0, 2);
  });

  it("dreht den Blick am Sitzplatz ruhig, höchstens 12 Grad je Zehntel Bildschirmhöhe", () => {
    const fine = Array.from({ length: 4001 }, (_, i) => at(i / 4000));
    const perStep = (TOTAL_SCREENS / 4000) * 10;
    for (let i = 1; i < fine.length; i++) {
      const [a, b] = [fine[i - 1]!.seat, fine[i]!.seat];
      if (a && b) expect(Math.abs(b.yaw - a.yaw) / perStep).toBeLessThanOrEqual(12);
    }
  });

  it("begrenzt Werte außerhalb von 0 bis 1 und ungültige Werte", () => {
    expect(at(-3)).toEqual(at(0));
    expect(at(7)).toEqual(at(1));
    expect(at(Number.NaN)).toEqual(at(0));
  });

  it("springt zu jeder Szene an die richtige Stelle", () => {
    // Browser runden auf ganze Pixel, deshalb muss es auch ein Pixel daneben stimmen.
    const pixel = 1 / (TOTAL_SCREENS * 600);
    for (const s of SCENES) {
      for (const off of [-pixel, 0, pixel]) {
        const state = at(progressOfScene(s) + off);
        expect(state.scene).toBe(s);
        if (s !== 1) expect(state.frame).toBe(STILLS[s]);
      }
    }
  });

  it("landet beim Sprung zum Platz dort, wo man sich schon umsehen kann", () => {
    const seat = at(progressOfScene(4)).seat!;
    expect(lookFreedom(seat.t)).toBe(1);
    expect(seat.yaw).toBeCloseTo(-90, 0);
    expect(lookFreedom(0)).toBe(0);
    expect(lookFreedom(1)).toBe(0);
  });

  it("zeigt an jeder Station das fertige Bild, dazwischen die Fahrt", () => {
    for (const s of SCENES) expect(at(progressOfScene(s)).real).toBe(1);
    expect(at(1).real).toBe(1);
    for (const s of steps.map(at)) {
      // Das fertige Bild passt nur, solange die Kamera genau an der Station steht.
      if (!s.seat && s.frame !== STILLS[s.scene]) expect(s.real).toBe(0);
    }
  });

  it("blendet zwischen Fahrt und fertigem Bild weich über", () => {
    const fine = Array.from({ length: 20001 }, (_, i) => at(i / 20000).real);
    for (let i = 1; i < fine.length; i++) expect(Math.abs(fine[i]! - fine[i - 1]!)).toBeLessThan(0.05);
  });

  it("blickt beim Ausblenden am Sitzplatz schon genau zu den Spiegeln", () => {
    const leaving = steps.map(at).filter((s) => s.seat && s.seat.t > 0.5 && s.real < 1);
    expect(leaving.length).toBeGreaterThan(5);
    for (const s of leaving) {
      expect(s.seat!.yaw).toBeCloseTo(-42);
      expect(lookFreedom(s.seat!.t)).toBe(0);
    }
  });

  it("zeigt an der Theke alle Getränke nacheinander und springt gezielt zu jedem", () => {
    const seen = steps.map(at).filter((s) => s.drink !== null).map((s) => s.drink!);
    expect([...new Set(seen)]).toEqual(DRINKS.map((_, i) => i));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    DRINKS.forEach((_, i) => {
      const s = at(progressOfDrink(i));
      expect([s.scene, s.drink, s.real]).toEqual([3, i, 1]);
    });
    expect(at(progressOfDrink(99)).drink).toBe(DRINKS.length - 1);
  });

  it("hat für jede Szene ein Standbild", () => {
    expect(SCENES.map((s) => STILLS[s])).toEqual([0, 105, 121, 210, 232]);
  });
});

describe("cropAt", () => {
  it("zeigt am Eingang den oberen Rand mit dem Schriftzug und ab der Karte die Mitte", () => {
    expect(cropAt(0)).toBe(0);
    for (const f of [STILLS[2], STILLS[3], STILLS[4], STILLS[5]]) expect(cropAt(f)).toBe(0.5);
  });
});

describe("coverFov", () => {
  it("lässt den Bildwinkel, wenn die Höhe ganz sichtbar ist", () => {
    expect(coverFov(42, 16 / 9, 16 / 9)).toBeCloseTo(42);
    expect(coverFov(42, 16 / 9, 1)).toBeCloseTo(42);
  });

  it("wird kleiner, wenn oben und unten abgeschnitten wird", () => {
    expect(coverFov(42, 16 / 9, 21 / 9)).toBeLessThan(42);
  });
});
