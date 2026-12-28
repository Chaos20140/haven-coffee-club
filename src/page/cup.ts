/**
 * Der Becher füllt sich in vier Schritten: Eis, Milch, Kaffee oder Matcha, Deckel. Das Scrollen löst jeden Schritt nur aus, danach
 * läuft er in seinem eigenen, gleichmäßigen Tempo ab. Hinge die Bewegung direkt am Finger, liefe sie so ruckweise wie der Finger.
 *
 * Eis und Deckel sind einzelne Teile, die der Browser stufenlos bewegt (Lage in becher.json). Nur wo sich Flüssigkeit bewegt, läuft
 * eine Bildfolge mit Überblendung. Alles davon macht werkzeug/becher_bilder.py.
 */
import type { DrinkId } from "../content";
import { createFilm, type Picture } from "../film";
import { FrameStore } from "../frameStore";
import { smoothstep } from "../timeline";
import { fetchImage, unpack } from "../unpack";
import parts from "./becher.json";

export const LAST = 90;
/** Ab diesen Bildern beginnt ein neuer Schritt: Eis, Milch, Kaffee oder Matcha, Deckel. */
export const STEPS = [0, 23, 51, 75] as const;
/** Hier ist ein Schritt fertig und der Becher steht ruhig: leer, mit Eis, mit Milch, voll, mit Deckel. */
export const RESTS = [0, 22, 50, 74, LAST] as const;
/** Ab diesem Anteil des Abschnitts beginnt der jeweilige Schritt. Der erste, kurz bevor der Becher ganz oben angekommen ist. */
export const STARTS = [-0.03, 0.17, 0.37, 0.57] as const;
const BACK = 0.07; // so weit muss man zurückscrollen, damit ein Schritt rückwärts läuft. Sonst flackert es an der Grenze
const SPEED = [15.5, 20, 18, 15] as const; // Bilder je Sekunde in jedem Schritt
const TOP = [0, 0.13, 0, 0] as const; // nur die obere Kante ist weich
const WAIT = 1.2; // so lange wartet das Getränk auf ein fehlendes Bild, dann geht es ohne weiter

/** Hier setzt ein Strahl ein oder reißt ab. Dazwischen gibt es kein Bild: Eine wandernde Kante deckt von oben nach unten das zweite auf. */
export const CUTS = [[22, 24], [48, 50], [50, 52], [72, 74]] as const;
/** Bilder der Folge. Davor und danach bewegen sich nur Einzelteile. */
export const FRAMES = [RESTS[1], LAST, ...Array.from({ length: RESTS[3] - RESTS[1] }, (_, i) => RESTS[1] + 1 + i).filter((n) => !CUTS.some(([a, b]) => n > a && n < b))];

/** Eis ist bei allen dreien gleich, die Milch bei Matcha und Latte. */
export function frameName(drink: DrinkId, n: number): string {
  const own = drink === "matcha" || n >= (drink === "sesam" ? 23 : 51);
  return `${own ? drink[0] : "m"}${String(n).padStart(2, "0")}.webp`;
}

export const stepAt = (n: number): number => STEPS.findLastIndex((first) => n >= first);

/** Wie viele Schritte an dieser Stelle fertig sein sollen. done: wie viele es bisher waren. */
export function wanted(progress: number, done: number): number {
  const forth = STARTS.filter((s) => progress >= s).length;
  const back = STARTS.filter((s) => progress >= s - BACK).length;
  return Math.min(Math.max(done, forth), back);
}

export type Motion = { at: number; speed: number };
/** Ein Stück weiter zum Ziel: läuft weich an, bleibt gleichmäßig und läuft weich aus. Liegt mehr als ein Schritt davor, geht es schneller. */
export function pour({ at, speed }: Motion, to: number, dt: number): Motion {
  const gap = to - at;
  if (gap === 0) return { at, speed: 0 };
  const far = Math.abs(gap);
  const most = SPEED[Math.max(stepAt(Math.min(at, LAST)), 0)]! * (1 + Math.max(far - 30, 0) / 22) * (gap < 0 ? 1.7 : 1);
  const want = Math.sign(gap) * Math.min(most, 1.2 + far * 5);
  const next = speed + (want - speed) * (1 - Math.exp(-dt * 12));
  const there = at + next * dt;
  return Math.sign(to - there) === Math.sign(gap) ? { at: there, speed: next } : { at: to, speed: 0 };
}

const EVERY = 1.6; // Abstand zwischen zwei Eiswürfeln, in Bildern
const FALL = 9;
const BOUNCE = 2.4;
/** Wo ein Eiswürfel gerade ist: Höhe über seinem Platz (Anteil des Bildes) und Drehung. null: noch nicht unterwegs. */
export function iceAt(cube: number, at: number): { up: number; turn: number } | null {
  const t = at - cube * EVERY;
  if (t <= 0) return null;
  if (t < FALL) {
    const fallen = (t / FALL) ** 1.8;
    return { up: 0.98 * (1 - fallen), turn: (cube % 2 ? -1 : 1) * (0.7 + 0.12 * cube) * (1 - fallen) };
  }
  const b = Math.min((t - FALL) / BOUNCE, 1);
  return { up: 0.016 * 4 * b * (1 - b), turn: 0 };
}
/** Wie hoch der Deckel noch über dem Becher schwebt. */
export const lidAt = (at: number): number => 0.46 * (1 - Math.min(Math.max((at - RESTS[3]) / 14, 0), 1)) ** 2.6;

const BEHIND = [1, 2, 0, 6, 3, 5, 4]; // Eiswürfel von hinten nach vorn

type Parts = { back: Picture; front: Picture; lid: Picture; ice: Picture[] };

export function createCup(canvas: HTMLCanvasElement, base: string) {
  const film = createFilm(canvas);
  const all = { x: 0, y: 0, width: canvas.width, height: canvas.height };
  const stores = new Map<DrinkId, FrameStore<Blob, Picture>>();
  let pieces: Parts | null = null;
  let fetching = false;
  let drink: DrinkId = "matcha";
  let now: Motion = { at: 0, speed: 0 };
  let done = 0; // so viele Schritte sollen fertig sein
  let waited = 0;
  let painted = "";
  let changed = true;

  film.onRestore = () => {
    for (const s of stores.values()) s.dispose();
    stores.clear();
    pieces = null;
    changed = true;
  };

  async function fetchParts(tries = 3): Promise<void> {
    if (pieces || fetching) return;
    fetching = true;
    try {
      const [back, front, lid, sheet] = await Promise.all(["leer-hinten", "leer-vorn", "deckel", "eis"].map(async (n) => unpack(await fetchImage(`${base}seite/becher/${n}.webp`))));
      const ice = await Promise.all(parts.eis.map(({ blatt: [x, y, w, h] }) => createImageBitmap(sheet!, x!, y!, w!, h!)));
      sheet!.close();
      pieces = { back: film.keep(back!), front: film.keep(front!), lid: film.keep(lid!), ice: ice.map((i) => film.keep(i)) };
      changed = true;
    } catch {
      if (tries > 1) setTimeout(() => void fetchParts(tries - 1), 1500); // bis dahin beginnt der Becher mit fertigem Eis
    } finally {
      fetching = false;
    }
  }

  function store(id: DrinkId): FrameStore<Blob, Picture> {
    let s = stores.get(id);
    if (!s) {
      s = new FrameStore<Blob, Picture>({
        count: LAST + 1,
        only: FRAMES,
        radius: 8,
        load: (n) => fetchImage(`${base}seite/becher/${frameName(id, n)}`),
        decode: async (blob) => film.keep(await unpack(blob)),
        onChange: () => { changed = true; },
      });
      stores.set(id, s);
      s.start();
    }
    return s;
  }

  /** Ein Einzelteil, um up nach oben gerückt und um seine Mitte gedreht. */
  function put(what: Picture, [x, y, w, h]: readonly number[], up: number, turn = 0): void {
    const { width, height } = all;
    const [pw, ph] = [w! * width, h! * height];
    const [cx, cy] = [(x! + w! / 2) * width, (y! + h! / 2 - up) * height];
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (px: number, py: number) => [(2 * px) / width - 1, 1 - (2 * py) / height];
    const [ox, oy] = at(cx - (c * pw - s * ph) / 2, cy - (s * pw + c * ph) / 2);
    film.drawAt(what, [(2 * c * pw) / width, (-2 * s * pw) / height, 0, (-2 * s * ph) / width, (-2 * c * ph) / height, 0, ox!, oy!, 1]);
  }
  /** Blendet von allem bisher Gezeichneten zu einem Bild über. */
  function become(image: Picture | null, share: number): void {
    if (!image || share <= 0) return;
    film.fade(1 - share);
    film.draw(image, all, { alpha: share, add: true });
  }

  function paint(at: number): void {
    const s = store(drink);
    s.focus(Math.max(Math.round(at), RESTS[1]));
    const [, iced, , full] = RESTS;
    film.begin();
    if (pieces && (at < iced || (at === iced && !s.exact(iced)))) {
      film.draw(pieces.back, all);
      for (const k of BEHIND) {
        const c = iceAt(k, at);
        if (c) put(pieces.ice[k]!, parts.eis[k]!.ort, c.up, c.turn);
      }
      film.draw(pieces.front, all);
      become(s.exact(iced), smoothstep(iced - 1.4, iced, at));
    } else if (pieces && s.exact(full) && at > full && (at < LAST || !s.exact(LAST))) {
      film.draw(s.exact(full)!, all);
      put(pieces.lid, parts.deckel, lidAt(at));
      become(s.exact(LAST), smoothstep(LAST - 4, LAST, at));
    } else {
      const [a, b] = CUTS.find(([from, to]) => at > from && at < to) ?? [0, 0];
      const [before, after] = [s.exact(a), s.exact(b)];
      if (b && before && after) {
        const tip = -0.03 + 0.96 * Math.min((at - a) / 1.6, 1) ** 1.4; // fällt und wird dabei schneller
        film.draw(before, all, { cut: [tip - 0.02, tip + 0.02] });
        film.draw(after, all, { cut: [tip + 0.02, tip - 0.02], add: true });
        film.fade(1, TOP);
        film.end();
        return;
      }
      const pair = s.around(Math.max(at, iced));
      if (!pair) return;
      // Beide Bilder addiert ergeben genau das Zwischenbild, auch an durchsichtigen Stellen.
      film.draw(pair.low, all, { alpha: 1 - pair.mix });
      if (pair.mix) film.draw(pair.high, all, { alpha: pair.mix, add: true });
    }
    film.fade(1, TOP);
    film.end();
  }

  return {
    get at() { return now.at; },
    /** Bilder schon holen, bevor der Becher zu sehen ist. */
    prepare(): void {
      void fetchParts();
      store(drink);
    },
    pick(id: DrinkId, still: boolean): void {
      if (id === drink) return;
      for (const [other, s] of stores) if (other === drink) { s.dispose(); stores.delete(other); }
      drink = id;
      if (!still) now = { at: Math.min(now.at, RESTS[1]), speed: 0 }; // das Eis bleibt, der Rest läuft neu ein
      changed = true;
    },
    /** progress: wie weit der Abschnitt gescrollt ist, 0 bis 1. */
    update(progress: number, dt: number, still: boolean): void {
      done = wanted(progress, done);
      const to = RESTS[done]!;
      if (still) now = { at: to, speed: 0 };
      else {
        const next = pour(now, to, dt);
        // Flüssigkeit fließt erst weiter, wenn das nächste Bild da ist. Ein Sprung sähe schlimmer aus als ein Moment Geduld.
        const need = CUTS.find(([a, b]) => next.at > a && next.at <= b)?.[1] ?? Math.ceil(next.at);
        const missing = next.at > now.at && need > RESTS[1] && need <= RESTS[3] && !store(drink).exact(need);
        waited = missing ? waited + dt : 0;
        now = missing && waited < WAIT ? { at: now.at, speed: 0 } : next;
      }
      if (!pieces) void fetchParts();
      const key = `${drink}${now.at.toFixed(3)}`;
      if (key === painted && !changed) return;
      painted = key;
      changed = false;
      paint(now.at);
    },
  };
}
