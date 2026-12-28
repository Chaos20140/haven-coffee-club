/** Helfer im Hintergrund: zeichnet die Bildfolge einer Leinwand, damit die Seite frei bleibt. Gegenstück zu film.ts. */
import { createPainter, type Back, type Order } from "./painter";

type Start = { canvas: OffscreenCanvas; back: Back };
const me = self as unknown as { onmessage: (e: MessageEvent<Order | Start>) => void; postMessage(answer: { able: boolean } | { restored: true }): void };
let paint: ReturnType<typeof createPainter> = null;
let next: Extract<Order, { strokes: unknown }> | null = null;

me.onmessage = ({ data }) => {
  if ("canvas" in data) paint = createPainter(data.canvas, data.back, () => me.postMessage({ restored: true }));
  else if (!("strokes" in data) || typeof requestAnimationFrame !== "function") paint?.(data);
  else {
    // Kommen Anweisungen schneller als gezeichnet werden kann, zählt nur die letzte.
    if (next) {
      if (next.video && !data.video) data.video = next.video;
      else if (next.video) (next.video as VideoFrame).close();
    } else {
      requestAnimationFrame(() => {
        const now = next!;
        next = null;
        paint?.(now);
      });
    }
    next = data;
  }
};
// Erst nachsehen, ob es hier überhaupt geht. Ist die Leinwand einmal übergeben, gibt es kein Zurück.
let able = false;
try { able = createPainter(new OffscreenCanvas(1, 1), null, () => {}) !== null; } catch { /* dann zeichnet die Seite selbst */ }
me.postMessage({ able });
