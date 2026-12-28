/**
 * Der Becher füllt sich beim Scrollen. Damit nichts springt, läuft er dem Scrollen mit begrenztem Tempo nach
 * und blendet zwischen den Bildern über. Die Bilder macht werkzeug/becher_bilder.py.
 */
import type { DrinkId } from "../content";
import { FrameStore } from "../frameStore";

export const LAST = 90;
/** Ab diesen Bildern beginnt ein neuer Schritt: Eis, Milch, Kaffee oder Matcha, Deckel. */
export const STEPS = [0, 23, 51, 75] as const;
const PER_SECOND = 52; // schneller gießt niemand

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
  const pen = canvas.getContext("2d")!;
  const stores = new Map<DrinkId, FrameStore<Blob, ImageBitmap>>();
  let drink: DrinkId = "matcha";
  let at = 0;
  let painted = "";
  let changed = true;

  function store(id: DrinkId): FrameStore<Blob, ImageBitmap> {
    let s = stores.get(id);
    if (!s) {
      s = new FrameStore<Blob, ImageBitmap>({
        count: LAST + 1,
        radius: 8,
        load: async (n) => {
          const r = await fetch(`${base}seite/becher/${frameName(id, n)}`);
          if (!r.ok || !r.headers.get("content-type")?.startsWith("image/")) throw new Error(`Becher ${n}: ${r.status}`);
          return r.blob();
        },
        decode: (blob) => createImageBitmap(blob),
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
    const low = s.nearest(Math.floor(at));
    const high = s.nearest(Math.ceil(at));
    if (!low) return;
    pen.globalCompositeOperation = "source-over";
    pen.globalAlpha = 1;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    const mix = high && high !== low ? at % 1 : 0;
    // Beide Bilder addiert ergeben genau das Zwischenbild, auch an durchsichtigen Stellen.
    pen.globalAlpha = 1 - mix;
    pen.drawImage(low, 0, 0, canvas.width, canvas.height);
    if (!mix) return;
    pen.globalCompositeOperation = "lighter";
    pen.globalAlpha = mix;
    pen.drawImage(high!, 0, 0, canvas.width, canvas.height);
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
