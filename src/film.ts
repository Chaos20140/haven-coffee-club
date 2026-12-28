/**
 * Leinwand für Bildfolgen (Fahrt durch den Laden, Becher). Gezeichnet wird in einem Helfer neben der Seite: Schon das Kopieren
 * eines einzigen Bildes auf die Grafikkarte dauert am Handy so lange, dass sonst das Scrollen stockt.
 * Kann der Browser das nicht, zeichnet die Seite selbst, notfalls auch ohne WebGL. Dann stehen nur die Leute im Laden still.
 */
import { createPainter, MASK, type Back, type Order, type Stroke } from "./painter";

/** Ein fertig ausgepacktes Bild. */
export type Picture = { readonly id: number; readonly width: number; readonly height: number; close(): void };
export type Area = { x: number; y: number; width: number; height: number };
export type Film = ReturnType<typeof createFilm>;
type Look = Partial<Pick<Stroke, "alpha" | "add" | "edge" | "cut">>;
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
      for (const { id, place, alpha, add, cut } of o.strokes) {
        if (id === MASK) {
          pen.globalAlpha = alpha;
          pen.globalCompositeOperation = "destination-in";
          pen.fillRect(0, 0, width, height);
          continue;
        }
        const image = images.get(id);
        if (!image) continue;
        pen.globalAlpha = alpha;
        pen.globalCompositeOperation = add ? "lighter" : "source-over";
        const [a, b, , c, d, , e, f] = place as number[];
        const half = cut ? Math.min(Math.max((cut[0] + cut[1]) / 2, 0), 1) : 0; // hier genügt eine harte Kante
        const [from, long] = cut && cut[0] > cut[1] ? [0, half] : [half, 1 - half];
        pen.setTransform((a! * width) / 2, (-b! * height) / 2, (c! * width) / 2, (-d! * height) / 2, ((e! + 1) * width) / 2, ((1 - f!) * height) / 2);
        if (long > 0) pen.drawImage(image, 0, from * image.height, image.width, long * image.height, 0, from, 1, long);
        pen.resetTransform();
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
    drawAt({ id }: { id: number }, place: readonly number[], { alpha = 1, add = false, edge = [0, 0, 0, 0], cut }: Look = {}): void {
      strokes?.push({ id, place, alpha, add, edge, ...(cut ? { cut } : {}) });
    },
    /** Nimmt allem bisher Gezeichneten Deckkraft: 1 lässt es stehen, 0 löscht es. edge blendet zusätzlich die Ränder der Leinwand aus. */
    fade: (alpha: number, edge?: Look["edge"]): void => film.draw({ id: MASK }, { x: 0, y: 0, width, height }, { alpha, ...(edge ? { edge } : {}) }),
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
