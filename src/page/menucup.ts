/**
 * Der Haven-Becher neben der Speisekarte. Er bleibt stehen, beim Wechsel steigt das neue Getränk von unten hoch.
 * Die Bilder kommen aus Blender (blender/ideen/becher_fuellen.py, „karte“), die kalten sind die vollen Becher aus dem Abschnitt darüber.
 */
import { el } from "../dom";
import { onGraphicsBack } from "../shader";
import { smoothstep } from "../timeline";
import { fetchImage, unpack } from "../unpack";

/** Ausschnitt des Bildes, der gezeigt wird: links, oben, Breite, Höhe als Anteil. Dazu die Größe in Bildpunkten. */
type View = { x: number; y: number; w: number; h: number; width: number; height: number };
const CUT = { x: 0.05, y: 0.3, w: 0.9, h: 0.7 };
export const CUP_SIZE = { width: Math.round(600 * CUT.w), height: Math.round(844 * CUT.h) };
const CUTOUT: View = { ...CUT, ...CUP_SIZE };
/** Die Fotos für das Handy (blender/ideen/becher_film.py, „karte“) werden ganz gezeigt. */
export const PHOTO: View = { x: 0, y: 0, w: 1, h: 1, width: 1080, height: 900 };
const SECONDS = 0.85;

/** Wo eine Füllhöhe (0 Boden, 1 Oberkante) am rechten Rand des Bechers liegt, als Anteil des Ausschnitts von links und von unten. */
export function onCup(level: number): { side: number; up: number } {
  const y = 0.8791 - 0.4207 * level;
  const half = 0.1893 + 0.0857 * Math.min(level, 1);
  return { side: (0.5 + half - CUT.x) / CUT.w, up: 1 - (y - CUT.y) / CUT.h };
}

/** Dasselbe für die Fotos. */
export function onPhoto(level: number): { side: number; up: number } {
  return { side: 0.622 + 0.056 * Math.min(level, 1), up: 0.165 + 0.565 * level };
}

const SOFT = 0.11; // so breit ist die weiche Kante, als Anteil der Höhe: Erst blendet das neue Getränk ein, danach darunter das alte aus (Masken in page.css)
const ROOM = 1.3; // so viel höher als der Becher ist der Ausschnitt, damit er auch schräg alles bedeckt (Breite in page.css)

/**
 * Zwei Ausschnitte mit gemeinsamer Kante: oben das alte Getränk, unten das neue. Zum Wechseln wandert die Kante nach oben, die Bilder darin
 * laufen genau entgegengesetzt und bleiben dadurch stehen. Das spielt der Browser allein ab, auch wenn die Seite gerade beschäftigt ist (siehe cup.ts).
 */
export function createMenuCup(folder: string, view = CUTOUT) {
  const { width, height } = view;
  const above = el("div", "above", el("div"));
  const below = el("div", "below", el("div"));
  const element = el("div", "pour", above, below);
  const files = new Map<string, Promise<HTMLCanvasElement>>();
  const cups = new Map<string, HTMLCanvasElement>();
  let wanted = "";
  let shown = "";
  let running = false;

  function load(name: string): Promise<HTMLCanvasElement> {
    let f = files.get(name);
    if (!f) {
      f = fetchImage(`${folder}${name}.webp`).then((file) => unpack(file)).then((image) => {
        const cut = Object.assign(el("canvas"), { width, height });
        cut.getContext("2d")!.drawImage(image, image.width * view.x, image.height * view.y, image.width * view.w, image.height * view.h, 0, 0, width, height);
        image.close();
        cups.set(name, cut);
        return cut;
      });
      f.catch(() => files.delete(name)); // beim nächsten Antippen neu versuchen
      files.set(name, f);
    }
    return f;
  }

  /** Lage der Kante, e als Anteil der Höhe von oben, und wie schräg sie steht. Innen läuft alles umgekehrt. */
  const outer = (e: number, turn: number) => `translateY(${((e / ROOM) * 100).toFixed(3)}%) rotate(${turn.toFixed(4)}rad)`;
  const inner = (e: number, turn: number) => `rotate(${(-turn).toFixed(4)}rad) translateY(${(-e * 100).toFixed(3)}%)`;
  const at = (t: number) => ({ e: 1.04 - 1.12 * smoothstep(0, 1, t), turn: -0.7 * Math.atan(1.8 * Math.sin(t * 9) * (1 - t)) }); // schwappt beim Steigen

  function next(): void {
    const fresh = cups.get(wanted);
    if (running || !fresh || wanted === shown) return;
    const old = cups.get(shown);
    above.firstElementChild!.replaceChildren(...(old ? [old] : []));
    below.firstElementChild!.replaceChildren(fresh);
    shown = wanted;
    if (!old || quiet) return;
    running = true;
    rise ??= prepareRise();
    for (const move of rise) move.play();
  }
  /** Der Wechsel sieht immer gleich aus. Einmal ausgerechnet, kostet er mitten im Scrollen fast nichts mehr. */
  let rise: Animation[] | null = null;
  function prepareRise(): Animation[] {
    const moves: Animation[] = [];
    const frames = Math.round(SECONDS * 60);
    const steps = Array.from({ length: frames + 1 }, (_, i) => at(i / frames));
    const timing = { duration: SECONDS * 1000 };
    const lower = steps.map(({ e, turn }) => [e - SOFT / 2, turn] as const); // hier beginnt das neue weich
    const upper = steps.map(({ e, turn }) => [e + SOFT / 2, turn] as const); // bis hier reicht das alte darunter
    for (const [box, way] of [[above, upper], [below, lower]] as const) {
      moves.push(box.animate(way.map(([e, turn]) => ({ transform: outer(e, turn) })), timing),
        box.firstElementChild!.animate(way.map(([e, turn]) => ({ transform: inner(e, turn) })), timing));
    }
    for (const move of moves) move.cancel();
    moves.at(-1)!.onfinish = () => {
      running = false;
      above.firstElementChild!.replaceChildren();
      next(); // inzwischen ein anderes gewählt
    };
    return moves;
  }
  let quiet = false;

  onGraphicsBack.add(() => {
    files.clear();
    cups.clear();
    shown = "";
    if (wanted) load(wanted).then(next, () => {});
  });
  return {
    element,
    prepare(names: readonly string[]): void {
      rise ??= prepareRise();
      names.forEach((n) => void load(n).catch(() => {}));
    },
    /** still: ohne Bewegung wechseln. */
    show(name: string, still: boolean): void {
      quiet = still;
      wanted = name;
      load(name).then(next, () => {});
    },
  };
}
