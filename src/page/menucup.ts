/**
 * Der Haven-Becher neben der Speisekarte. Er bleibt stehen, beim Wechsel steigt das neue Getränk von unten hoch.
 * Die Bilder kommen aus Blender (blender/ideen/becher_fuellen.py, „karte“), die kalten sind die vollen Becher aus dem Abschnitt darüber.
 */
import { onGraphicsBack } from "../shader";
import { smoothstep } from "../timeline";
import { fetchImage, unpack } from "../unpack";

/** Ausschnitt des Bildes, der gezeigt wird: links, oben, Breite, Höhe als Anteil. */
const CUT = { x: 0.05, y: 0.3, w: 0.9, h: 0.7 };
export const CUP_SIZE = { width: Math.round(600 * CUT.w), height: Math.round(844 * CUT.h) };
const SECONDS = 0.85;

/** Wo eine Füllhöhe (0 Boden, 1 Oberkante) am rechten Rand des Bechers liegt, als Anteil des Ausschnitts von links und von unten. */
export function onCup(level: number): { side: number; up: number } {
  const y = 0.8791 - 0.4207 * level;
  const half = 0.1893 + 0.0857 * Math.min(level, 1);
  return { side: (0.5 + half - CUT.x) / CUT.w, up: 1 - (y - CUT.y) / CUT.h };
}

export function createMenuCup(canvas: HTMLCanvasElement, base: string) {
  const { width, height } = Object.assign(canvas, CUP_SIZE);
  const pen = canvas.getContext("2d")!;
  const layer = () => Object.assign(document.createElement("canvas"), CUP_SIZE).getContext("2d")!;
  const before = layer(); // was beim Wechsel zu sehen war
  const part = layer();
  const files = new Map<string, Promise<HTMLCanvasElement>>();
  let wanted = "";
  let now: HTMLCanvasElement | null = null;
  let t = 1;
  let changed = false;

  function load(name: string): Promise<HTMLCanvasElement> {
    let f = files.get(name);
    if (!f) {
      f = fetchImage(`${base}seite/becher/${name}.webp`).then((file) => unpack(file)).then((image) => {
        const cut = layer(); // als Leinwand bleibt der Becher auf der Grafikkarte
        cut.drawImage(image, image.width * CUT.x, image.height * CUT.y, image.width * CUT.w, image.height * CUT.h, 0, 0, width, height);
        image.close();
        return cut.canvas;
      });
      f.catch(() => files.delete(name)); // beim nächsten Antippen neu versuchen
      files.set(name, f);
    }
    return f;
  }

  /** Behält von einem Bild nur den Teil unter (oder über) der steigenden Kante. */
  function keep(edge: number, tilt: number, under: boolean): void {
    const soft = height * 0.035;
    const g = part.createLinearGradient(width / 2 - tilt * soft, edge - soft, width / 2 + tilt * soft, edge + soft);
    g.addColorStop(0, `rgb(0 0 0 / ${under ? 0 : 1})`);
    g.addColorStop(1, `rgb(0 0 0 / ${under ? 1 : 0})`);
    part.globalCompositeOperation = "destination-in";
    part.fillStyle = g;
    part.fillRect(0, 0, width, height);
    part.globalCompositeOperation = "source-over";
  }

  function paint(): void {
    pen.globalCompositeOperation = "source-over";
    pen.clearRect(0, 0, width, height);
    if (!now) return;
    if (t >= 1) return pen.drawImage(now, 0, 0);
    const edge = height * (1.04 - 1.08 * smoothstep(0, 1, t));
    const tilt = 1.8 * Math.sin(t * 9) * (1 - t); // schwappt beim Steigen
    for (const under of [false, true]) {
      part.clearRect(0, 0, width, height);
      part.drawImage(under ? now : before.canvas, 0, 0);
      keep(edge, tilt, under);
      pen.globalCompositeOperation = "lighter"; // beide Teile ergeben zusammen wieder genau einen Becher
      pen.drawImage(part.canvas, 0, 0);
    }
  }

  onGraphicsBack.add(() => {
    files.clear();
    const name = wanted;
    wanted = "";
    now = null;
    if (name) cup.show(name);
  });
  const cup = {
    prepare: (names: readonly string[]) => names.forEach((n) => void load(n).catch(() => {})),
    show(name: string): void {
      if (name === wanted) return;
      wanted = name;
      load(name).then((image) => {
        if (name !== wanted) return; // inzwischen ein anderes gewählt
        before.clearRect(0, 0, width, height);
        before.drawImage(canvas, 0, 0);
        t = now ? 0 : 1;
        now = image;
        changed = true;
      }, () => { if (name === wanted) wanted = ""; });
    },
    update(dt: number, still: boolean): void {
      if (t >= 1 && !changed) return;
      changed = false;
      t = still ? 1 : Math.min(t + dt / SECONDS, 1);
      paint();
    },
  };
  return cup;
}
