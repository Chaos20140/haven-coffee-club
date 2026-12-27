/**
 * Die Leute im Laden bewegen sich auch dann weiter, wenn der Besucher an einer Station stehen bleibt.
 * Dafür liegt dort ein kurzes, stummes Video genau über dem Bild, am Rand weich ausgeblendet. Es beginnt und endet in der
 * Haltung des Bildes. Die Lage der Ausschnitte schreibt werkzeug/schleifen.py nach loops.json.
 */
import type { Format } from "./intro";
import places from "./loops.json";
import { smoothstep } from "./timeline";

/** Ausschnitt in Anteilen des ganzen Bildes: links, oben, Breite, Höhe. */
export type Box = readonly [number, number, number, number];
const PLACES = places as unknown as Record<Format, Record<string, Box>>;
const EDGE = 0.06; // so breit läuft der Rand aus, Anteil der kürzeren Seite
const FADE = 0.35; // Sekunden zum Ein- und Ausblenden

/** Deckkraft an einer Stelle: Am Bildrand selbst wird nicht ausgeblendet, dort liegt ja nichts mehr daneben. */
export function edgeAlpha(px: number, py: number, w: number, h: number, box: Box): number {
  const soft = Math.min(w, h) * EDGE;
  const far = [box[0] <= 0 ? Infinity : px, box[1] <= 0 ? Infinity : py, box[0] + box[2] >= 1 ? Infinity : w - px, box[1] + box[3] >= 1 ? Infinity : h - py];
  return smoothstep(0, soft, Math.min(...far));
}

function mask(w: number, h: number, box: Box): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const pen = c.getContext("2d")!;
  const data = pen.createImageData(w, h);
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) data.data[i] = 255 * edgeAlpha(x + 0.5, y + 0.5, w, h, box);
  pen.putImageData(data, 0, 0);
  return c;
}

export function createLoops(base: string) {
  let key = "";
  let video: HTMLVideoElement | null = null;
  let soft: HTMLCanvasElement | null = null;
  let layer: CanvasRenderingContext2D | null = null;
  let alpha = 0;
  let running = false;
  const broken = new Set<string>();

  function drop(): void {
    video?.pause();
    video?.removeAttribute("src");
    video?.load();
    video = soft = layer = null;
    alpha = 0;
    running = false;
    key = "";
  }

  function open(next: string): void {
    drop();
    key = next;
    const v = document.createElement("video");
    v.muted = v.playsInline = v.loop = true;
    v.preload = "auto";
    v.src = `${base}leben/${next}.mp4`;
    v.addEventListener("error", () => { broken.add(next); if (video === v) drop(); }, { once: true });
    video = v;
  }

  return {
    /** Je Bild einmal aufrufen. wanted: Station, an der jemand gerade stehen bleibt. true heißt: neu zeichnen. */
    update(format: Format, wanted: number | null, dt: number): boolean {
      const next = wanted && PLACES[format][wanted] ? `${format}-${wanted}` : "";
      if (next && next !== key && alpha === 0 && !broken.has(next)) open(next);
      const on = next !== "" && next === key;
      if (!video) return false;
      if (on && !running) {
        running = true;
        video.currentTime = 0;
        const v = video;
        // Energiesparen am Handy kann das Abspielen verbieten, dann bleibt es beim Bild.
        v.play().catch(() => { if (video === v) running = false; });
      }
      const visible = on && !video.paused && video.readyState >= 2;
      const before = alpha;
      alpha = Math.min(Math.max(alpha + (visible ? dt : -dt) / FADE, 0), 1);
      if (!on && alpha === 0 && running) {
        running = false;
        video.pause();
      }
      return alpha > 0 || before > 0;
    },
    /** Zeichnet den Ausschnitt an seine Stelle im ganzen Bild. */
    paint(ctx: CanvasRenderingContext2D, whole: { x: number; y: number; width: number; height: number }): void {
      if (!video || alpha === 0 || !video.videoWidth) return;
      const [format, id] = key.split("-") as [Format, string];
      const box = PLACES[format][id]!;
      const { videoWidth: w, videoHeight: h } = video;
      if (!layer || layer.canvas.width !== w) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        layer = c.getContext("2d")!;
        soft = mask(w, h, box);
      }
      layer.globalCompositeOperation = "copy";
      layer.drawImage(video, 0, 0);
      layer.globalCompositeOperation = "destination-in";
      layer.drawImage(soft!, 0, 0);
      ctx.globalAlpha = alpha;
      ctx.drawImage(layer.canvas, whole.x + box[0] * whole.width, whole.y + box[1] * whole.height, box[2] * whole.width, box[3] * whole.height);
      ctx.globalAlpha = 1;
    },
    drop,
  };
}
