/**
 * Der Becher füllt sich beim Scrollen. Damit nichts springt, läuft er dem Scrollen mit begrenztem Tempo nach
 * und blendet zwischen den Bildern über. Die Bilder macht werkzeug/becher_bilder.py.
 */
import type { DrinkId } from "../content";
import { createFilm, type Picture } from "../film";
import { FrameStore } from "../frameStore";
import { fetchImage, unpack } from "../unpack";

export const LAST = 90;
/** Ab diesen Bildern beginnt ein neuer Schritt: Eis, Milch, Kaffee oder Matcha, Deckel. */
export const STEPS = [0, 23, 51, 75] as const;
const PER_SECOND = 52; // schneller gießt niemand
const TOP = [0, 0.13, 0, 0] as const; // nur die obere Kante ist weich

/** Eis ist bei allen dreien gleich, die Milch bei Matcha und Latte. */
export function frameName(drink: DrinkId, n: number): string {
  const own = drink === "matcha" || n >= (drink === "sesam" ? 23 : 51);
  return `${own ? drink[0] : "m"}${String(n).padStart(2, "0")}.webp`;
}

export const stepAt = (n: number): number => STEPS.findLastIndex((first) => n >= first);

/** Ein Schritt in Richtung Ziel: am Ende weich, unterwegs nie schneller als das Gießen. */
export function follow(from: number, to: number, dt: number): number {
  const gap = to - from;
  if (Math.abs(gap) < 0.02) return to;
  const step = gap * (1 - Math.exp(-dt * 9));
  const most = PER_SECOND * dt;
  return from + Math.min(Math.max(step, -most * 1.6), most);
}

export function createCup(canvas: HTMLCanvasElement, base: string) {
  const film = createFilm(canvas);
  const all = { x: 0, y: 0, width: canvas.width, height: canvas.height };
  const stores = new Map<DrinkId, FrameStore<Blob, Picture>>();
  let drink: DrinkId = "matcha";
  let at = 0;
  let painted = "";
  let changed = true;

  film.onRestore = () => {
    for (const s of stores.values()) s.dispose();
    stores.clear();
    changed = true;
  };

  function store(id: DrinkId): FrameStore<Blob, Picture> {
    let s = stores.get(id);
    if (!s) {
      s = new FrameStore<Blob, Picture>({
        count: LAST + 1,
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

  function paint(): void {
    const s = store(drink);
    s.focus(Math.round(at));
    const pair = s.around(at);
    if (!pair) return;
    const { low, high, mix } = pair;
    // Beide Bilder addiert ergeben genau das Zwischenbild, auch an durchsichtigen Stellen. Oben laufen sie weich aus.
    film.begin();
    film.draw(low, all, { alpha: 1 - mix, edge: TOP });
    if (mix) film.draw(high, all, { alpha: mix, add: true, edge: TOP });
    film.end();
  }

  return {
    get at() { return at; },
    /** Bilder schon holen, bevor der Becher zu sehen ist. */
    prepare: () => void store(drink),
    pick(id: DrinkId, still: boolean): void {
      if (id === drink) return;
      for (const [other, s] of stores) if (other === drink) { s.dispose(); stores.delete(other); }
      drink = id;
      if (!still) at = Math.min(at, STEPS[1] - 1); // das Eis bleibt, der Rest läuft neu ein
      changed = true;
    },
    update(target: number, dt: number, still: boolean): void {
      at = still ? target : follow(at, target, dt);
      const key = `${drink}${at.toFixed(2)}`;
      if (key === painted && !changed) return;
      painted = key;
      changed = false;
      paint();
    },
  };
}
