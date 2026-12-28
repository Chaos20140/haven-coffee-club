/**
 * Die Leute im Laden bewegen sich auch dann weiter, wenn der Besucher an einer Station stehen bleibt.
 * Dafür liegt dort ein kurzes, stummes Video genau über dem Bild, am Rand weich ausgeblendet. Es beginnt und endet in der
 * Haltung des Bildes. Die Lage der Ausschnitte schreibt werkzeug/schleifen.py nach loops.json.
 */
import type { Area, Film } from "./film";
import type { Format } from "./intro";
import places from "./loops.json";

/** Ausschnitt in Anteilen des ganzen Bildes: links, oben, Breite, Höhe. */
export type Box = readonly [number, number, number, number];
const PLACES = places as unknown as Record<Format, Record<string, Box>>;
const EDGE = 0.06; // so breit läuft der Rand aus, Anteil der kürzeren Seite
const FADE = 0.35; // Sekunden zum Ein- und Ausblenden

/** Wo der Ausschnitt weich ausläuft (links, oben, rechts, unten). Am Bildrand selbst nicht, dort liegt ja nichts mehr daneben. */
export function edgesOf(box: Box, w: number, h: number): [number, number, number, number] {
  const soft = Math.min(w, h) * EDGE;
  return [box[0] <= 0 ? 0 : soft / w, box[1] <= 0 ? 0 : soft / h, box[0] + box[2] >= 1 ? 0 : soft / w, box[1] + box[3] >= 1 ? 0 : soft / h];
}

export function createLoops(base: string) {
  let key = "";
  let video: HTMLVideoElement | null = null;
  let alpha = 0;
  let running = false;
  let fresh = false; // nur dann ein neues Bild aus dem Video holen, das ist am Handy teuer
  const broken = new Set<string>();

  function drop(): void {
    video?.pause();
    video?.removeAttribute("src");
    video?.load();
    video = null;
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
      fresh = visible;
      alpha = Math.min(Math.max(alpha + (visible ? dt : -dt) / FADE, 0), 1);
      if (!on && alpha === 0 && running) {
        running = false;
        video.pause();
      }
      return alpha > 0 || before > 0;
    },
    /** Zeichnet den Ausschnitt an seine Stelle im ganzen Bild. */
    paint(film: Film, whole: Area): void {
      if (!video || alpha === 0 || !video.videoWidth) return;
      const [format, id] = key.split("-") as [Format, string];
      const box = PLACES[format][id]!;
      const area = { x: whole.x + box[0] * whole.width, y: whole.y + box[1] * whole.height, width: box[2] * whole.width, height: box[3] * whole.height };
      film.drawVideo(video, fresh, area, { alpha, edge: edgesOf(box, video.videoWidth, video.videoHeight) });
    },
    drop,
  };
}
