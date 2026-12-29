/**
 * Leinwand für Bildfolgen (Fahrt durch den Laden, Rundumblick). Wer zeichnet, hängt vom Browser ab:
 *
 * Chrome und Firefox: ein Helfer neben der Seite (film.worker.ts). Schon das Kopieren eines einzigen Bildes auf die Grafikkarte dauert
 * dort am Handy so lange, dass sonst das Scrollen stockt.
 *
 * Safari, also jeder Browser am iPhone: die Seite selbst. Im Quelltext von Safari nachgelesen: Was ein Helfer zeichnet, wird dort viermal
 * kopiert und erscheint irgendwann, nicht im Takt des Bildschirms, und der Takt des Helfers ist eine bloße Stoppuhr. Das ruckelt, auch wenn
 * jedes Bild rechtzeitig fertig ist. Dafür liegt ein ausgepacktes Bild in Safari schon auf der Grafikkarte, drawImage kostet fast nichts.
 *
 * Kann ein Browser weder das eine noch das andere, zeichnet ebenfalls die Seite. Ohne WebGL stehen nur die Leute im Laden still.
 */
import { createPainter, type Back, type Order, type Stroke } from "./painter";
import { onGraphicsBack } from "./shader";

/** Ein fertig ausgepacktes Bild. */
export type Picture = { readonly id: number; readonly width: number; readonly height: number; close(): void };
export type Area = { x: number; y: number; width: number; height: number };
export type Film = ReturnType<typeof createFilm>;
/** Nur gerade Bilder und Videos oder Flächen im Raum, für die es in jedem Fall WebGL braucht. */
export type Kind = "flat" | "room";
type Look = Partial<Pick<Stroke, "alpha" | "edge">>;
type Answer = { able: boolean } | { restored: true };

/** Safari auf dem Mac und alle Browser auf iPhone und iPad. */
const APPLE = typeof navigator !== "undefined" && navigator.vendor.startsWith("Apple");

/** Zeichnet gerade Bilder ohne WebGL. Videos kommen auf eine zweite Leinwand genau darüber, nur WebGL zeigt sie in den Farben der Bilder. */
function plain(canvas: HTMLCanvasElement, back: Back, withVideo: boolean): (o: Order) => void {
  const pen = canvas.getContext("2d", { alpha: !back });
  const images = new Map<number, ImageBitmap>();
  let above: { canvas: HTMLCanvasElement; draw: ReturnType<typeof createPainter> } | null = null;
  const showVideo = (order: Extract<Order, { strokes: unknown }>): void => {
    if (!above) {
      const over = document.createElement("canvas");
      over.setAttribute("aria-hidden", "true");
      canvas.after(over);
      above = { canvas: over, draw: createPainter(over, null, () => {}) };
    }
    if (above.canvas.width !== canvas.width || above.canvas.height !== canvas.height) above.draw?.({ size: [canvas.width, canvas.height] });
    above.canvas.hidden = false;
    above.draw?.(order);
  };
  return (o) => {
    if ("size" in o) [canvas.width, canvas.height] = o.size;
    else if ("image" in o) images.set(o.id, o.image);
    else if ("drop" in o) {
      images.get(o.drop)?.close();
      images.delete(o.drop);
    } else if (pen) {
      const { width, height } = canvas;
      pen.globalAlpha = 1;
      if (back) pen.fillStyle = `rgb(${back.join(" ")})`;
      pen[back ? "fillRect" : "clearRect"](0, 0, width, height);
      for (const { id, place, alpha } of o.strokes) {
        const image = images.get(id);
        if (!image) continue;
        const [a, , , , d, , e, f] = place as number[];
        pen.globalAlpha = alpha;
        pen.drawImage(image, ((e! + 1) * width) / 2, ((1 - f!) * height) / 2, (a! * width) / 2, (-d! * height) / 2);
      }
      const videos = o.strokes.filter((s) => s.id === 0);
      if (withVideo && videos.length) showVideo({ ...o, strokes: videos });
      else if (above && !above.canvas.hidden) above.canvas.hidden = true;
    }
  };
}

export function createFilm(canvas: HTMLCanvasElement, back: Back, kind: Kind) {
  let { width, height } = canvas;
  let count = 0;
  let strokes: Stroke[] | null = null;
  let video: HTMLVideoElement | null = null;
  let moves = false;
  let remote = false;
  // Solange nicht feststeht, wer zeichnet, warten die Anweisungen.
  let waiting: Order[] | null = [];
  let send = (o: Order, _move: Transferable[] = []): void => { waiting!.push(o); };

  const flat = ({ x, y, width: w, height: h }: Area) => [(2 * w) / width, 0, 0, 0, (-2 * h) / height, 0, (2 * x) / width - 1, 1 - (2 * y) / height, 1];
  let decide = (_gl: boolean): void => {};
  let uploads: Promise<void> = Promise.resolve();

  const film = {
    /** Wahr, sobald feststeht, dass die Grafikkarte zeichnet, falsch beim einfachen Ersatz. */
    ready: new Promise<boolean>((done) => { decide = done; }),
    /** Erfüllt, wenn alle bisher übergebenen Bilder zu sehen wären. */
    get settled() { return uploads; },
    get width() { return width; },
    get height() { return height; },
    /** Kann Videos zeigen. */
    get moves() { return moves; },
    /** Nach einem Verlust der Grafik sind alle Bilder weg und müssen neu geholt werden. */
    onRestore: () => {},
    resize(w: number, h: number): void {
      width = w;
      height = h;
      send({ size: [w, h] });
    },
    /** Übernimmt ein ausgepacktes Bild, das Original wird dabei frei. */
    keep(image: ImageBitmap): Picture {
      const id = ++count;
      const picture = { id, width: image.width, height: image.height, close: () => send({ drop: id }) };
      send({ id, image }, [image]);
      return picture;
    },
    begin(): void { strokes = []; },
    /** Ein Bild an eine Stelle, in Bildpunkten der Leinwand. */
    draw: (what: { id: number }, area: Area, look?: Look): void => film.drawAt(what, flat(area), look),
    /** Ein Bild irgendwo im Raum, siehe Stroke.place. */
    drawAt({ id }: { id: number }, place: readonly number[], { alpha = 1, edge = [0, 0, 0, 0] }: Look = {}): void {
      strokes?.push({ id, place, alpha, edge });
    },
    /** Das laufende Video. fresh: Es zeigt etwas Neues, sonst bleibt das letzte Bild. */
    drawVideo: (from: HTMLVideoElement, fresh: boolean, area: Area, look?: Look): void => film.drawVideoAt(from, fresh, flat(area), look),
    drawVideoAt(from: HTMLVideoElement, fresh: boolean, place: readonly number[], look?: Look): void {
      if (!moves) return;
      if (fresh) video = from;
      film.drawAt({ id: 0 }, place, look);
    },
    /** Schickt ab, was seit begin() dazukam. */
    end(): void {
      if (!strokes) return;
      const order: Order = { strokes };
      const move: Transferable[] = [];
      if (video && remote) {
        try {
          const now = new VideoFrame(video);
          order.video = now;
          move.push(now);
        } catch { /* noch kein Bild da */ }
      } else if (video) order.video = video;
      strokes = video = null;
      send(order, move);
    },
  };

  /** Die Seite zeichnet selbst. */
  function here(gl: boolean): (o: Order) => void {
    if (kind === "flat" && gl && APPLE) {
      moves = true;
      onGraphicsBack.add(() => film.onRestore());
      return plain(canvas, back, true);
    }
    const painter = createPainter(canvas, back, () => film.onRestore());
    moves = painter !== null;
    if (!painter) return plain(canvas, back, false);
    return (o) => {
      if ("drop" in o) return void (uploads = uploads.then(() => painter(o))); // nicht vor dem Bild, das vielleicht noch wartet
      if (!("image" in o)) return painter(o);
      // Ein großes Bild auf die Grafikkarte zu kopieren hält die Seite kurz auf. Also je Bild des Bildschirms höchstens eines.
      uploads = uploads.then(() => new Promise((done) => requestAnimationFrame(() => { painter(o); done(); })));
    };
  }

  function settle(able: boolean, helper?: Worker): void {
    if (!waiting) return;
    const early = waiting;
    waiting = null;
    if (able && helper) {
      const off = canvas.transferControlToOffscreen();
      helper.postMessage({ canvas: off, back }, [off]);
      send = (o, move = []) => helper.postMessage(o, move);
      remote = true;
      moves = typeof VideoFrame !== "undefined";
      decide(true);
    } else {
      helper?.terminate();
      send = here(typeof WebGL2RenderingContext !== "undefined");
      decide(moves);
    }
    for (const o of early) send(o, "image" in o ? [o.image] : []);
  }

  if (APPLE || typeof Worker === "undefined" || !("transferControlToOffscreen" in canvas)) settle(false);
  else {
    try {
      const helper = new Worker(new URL("./film.worker.ts", import.meta.url), { type: "module" });
      helper.onmessage = ({ data }: MessageEvent<Answer>) => {
        if ("able" in data) settle(data.able, helper);
        else film.onRestore();
      };
      helper.onerror = () => settle(false, helper);
      setTimeout(() => settle(false, helper), 4000);
    } catch {
      settle(false);
    }
  }
  return film;
}
