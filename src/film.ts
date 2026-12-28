/**
 * Leinwand für Bildfolgen (Fahrt durch den Laden, Becher). Gezeichnet wird in einem Helfer neben der Seite: Schon das Kopieren
 * eines einzigen Bildes auf die Grafikkarte dauert am Handy so lange, dass sonst das Scrollen stockt.
 * Kann der Browser das nicht, zeichnet die Seite selbst, notfalls auch ohne WebGL. Dann stehen nur die Leute im Laden still.
 */
import { createPainter, type Back, type Order, type Stroke } from "./painter";

/** Ein fertig ausgepacktes Bild. */
export type Picture = { readonly id: number; readonly width: number; readonly height: number; close(): void };
export type Area = { x: number; y: number; width: number; height: number };
export type Film = ReturnType<typeof createFilm>;
type Look = Partial<Pick<Stroke, "alpha" | "add" | "edge">>;
type Answer = { able: boolean } | { restored: true };

/** Einfacher Ersatz ohne WebGL. */
function plain(canvas: HTMLCanvasElement, back: Back): (o: Order) => void {
  const pen = canvas.getContext("2d", { alpha: !back });
  const images = new Map<number, ImageBitmap>();
  return (o) => {
    if ("size" in o) [canvas.width, canvas.height] = o.size;
    else if ("image" in o) images.set(o.id, o.image);
    else if ("drop" in o) {
      images.get(o.drop)?.close();
      images.delete(o.drop);
    } else if (pen) {
      const { width, height } = canvas;
      pen.globalAlpha = 1;
      pen.globalCompositeOperation = "source-over";
      if (back) pen.fillStyle = `rgb(${back.join(" ")})`;
      pen[back ? "fillRect" : "clearRect"](0, 0, width, height);
      for (const { id, place, alpha, add } of o.strokes) {
        const image = images.get(id);
        if (!image) continue;
        pen.globalAlpha = alpha;
        pen.globalCompositeOperation = add ? "lighter" : "source-over";
        pen.drawImage(image, ((place[6]! + 1) / 2) * width, ((1 - place[7]!) / 2) * height, (place[0]! / 2) * width, (-place[4]! / 2) * height);
      }
    }
  };
}

export function createFilm(canvas: HTMLCanvasElement, back: Back = null) {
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

  const film = {
    /** Wahr, sobald feststeht, dass die Grafikkarte zeichnet, falsch beim einfachen Ersatz. */
    ready: new Promise<boolean>((done) => { decide = done; }),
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
    drawAt({ id }: { id: number }, place: readonly number[], { alpha = 1, add = false, edge = [0, 0, 0, 0] }: Look = {}): void {
      strokes?.push({ id, place, alpha, add, edge });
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
      const painter = createPainter(canvas, back, () => film.onRestore());
      const draw = painter ?? plain(canvas, back);
      send = (o) => draw(o);
      moves = painter !== null;
      decide(moves);
    }
    for (const o of early) send(o, "image" in o ? [o.image] : []);
  }

  if (typeof Worker === "undefined" || !("transferControlToOffscreen" in canvas)) settle(false);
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
