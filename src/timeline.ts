import { DRINKS } from "./content";
import path from "./path.json";

export type SceneId = 1 | 2 | 3 | 4 | 5;
/** wide öffnet den Bildwinkel: 0 = wie im Film, 1 = ganz offen. */
export type Look = { yaw: number; pitch: number; wide: number };
/**
 * seat ist nur am Sitzplatz gesetzt, t läuft dort von 0 bis 1.
 * real blendet an den Stationen vom Bild der Fahrt (0) zum schärferen Stationsbild (1) über.
 * drink ist die Nummer des Getränks, das gerade auf der Theke steht.
 * route ist der zurückgelegte Weg für die Linie in der Kopfzeile: 0 am Eingang, 1 an der Karte, 4 an den Spiegeln.
 */
export type State = { scene: SceneId; route: number; frame: number; real: number; drink: number | null; seat: (Look & { t: number }) | null };

export const FRAME_COUNT = path.count;
export const SCENES: SceneId[] = [1, 2, 3, 4, 5];

const first = (id: SceneId) => path.scenes[id - 1]!.first;
const SEAT_FRAME = first(5) - 1;
const LAST = FRAME_COUNT - 1;

/** Ein Standbild je Szene, für „Bewegung reduzieren“ und als Haltepunkt der Fahrt. */
export const STILLS: Record<SceneId, number> = { 1: 0, 2: first(3), 3: first(4), 4: SEAT_FRAME, 5: LAST };

const SCREENS_PER_FRAME = 0.032;
const DRINK_SCREENS = 1.1; // so lange bleibt jedes Getränk stehen
const FADE = 0.15; // so viele Bildschirmhöhen dauert die Überblendung zum fertigen Bild
type Segment = { from: number; to: number; length: number; scene?: SceneId; seat?: boolean };
const move = (from: number, to: number): Segment => ({ from, to, length: (to - from) * SCREENS_PER_FRAME });
const hold = (frame: number, scene: SceneId, length: number, seat = false): Segment =>
  ({ from: frame, to: frame, length, scene, seat });

const SEGMENTS: Segment[] = [
  hold(0, 1, 0.4),
  move(0, STILLS[2]),
  hold(STILLS[2], 2, 0.8),
  move(STILLS[2], STILLS[3]),
  hold(STILLS[3], 3, 2 * FADE + DRINKS.length * DRINK_SCREENS),
  move(STILLS[3], SEAT_FRAME),
  hold(SEAT_FRAME, 4, 3.8, true),
  move(first(5), LAST),
  hold(LAST, 5, 0.6),
];

/** Länge der ganzen Fahrt in Bildschirmhöhen. */
export const TOTAL_SCREENS = SEGMENTS.reduce((sum, s) => sum + s.length, 0);

export const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

// Blick am Sitzplatz: kurz auf den Tisch, dann die Tischreihe entlang zum Eingang, dann zu den Spiegeln.
const LOOKS: (Look & { t: number })[] = [
  { t: 0, ...path.seat, wide: 0 },
  { t: 0.14, ...path.seat, wide: 0 },
  { t: 0.44, yaw: -160, pitch: -1, wide: 1 },
  { t: 0.54, yaw: -160, pitch: -1, wide: 1 },
  { t: 0.93, ...path.mirror, wide: 0 }, // vor dem Ausblenden, sonst verrutscht das Bild dabei
  { t: 1, ...path.mirror, wide: 0 },
];

function lookAt(t: number): Look {
  const i = Math.max(LOOKS.findIndex((k) => k.t >= t), 1);
  const a = LOOKS[i - 1]!;
  const b = LOOKS[i]!;
  const s = smoothstep(a.t, b.t, t);
  const mix = (from: number, to: number) => from + (to - from) * s;
  return { yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch), wide: mix(a.wide, b.wide) };
}

function sceneOfFrame(frame: number): SceneId {
  return (path.scenes.filter((s) => frame >= s.first).pop()?.scene ?? 1) as SceneId;
}

/** Am Anfang und Ende der Seite wird nicht geblendet, dort bleibt das fertige Bild stehen. */
function realAt(s: Segment, done: number): number {
  if (!s.scene) return 0;
  const fadeIn = s === SEGMENTS[0] ? 1 : smoothstep(0, FADE, done);
  return Math.min(fadeIn, s === SEGMENTS.at(-1) ? 1 : smoothstep(0, FADE, s.length - done));
}

const drinkAt = (done: number): number => Math.min(Math.max(Math.floor((done - FADE) / DRINK_SCREENS), 0), DRINKS.length - 1);

export function at(progress: number): State {
  const p = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;
  let rest = p * TOTAL_SCREENS;
  for (const [i, s] of SEGMENTS.entries()) {
    if (rest < s.length) {
      const t = rest / s.length;
      const frame = s.from + (s.to - s.from) * t;
      const route = s.scene ? s.scene - 1 : (i - 1) / 2 + t; // Station und Weg wechseln sich ab
      return { scene: s.scene ?? sceneOfFrame(frame), route, frame, real: realAt(s, rest), drink: s.scene === 3 ? drinkAt(rest) : null, seat: s.seat ? { ...lookAt(t), t } : null };
    }
    rest -= s.length;
  }
  return { scene: 5, route: 4, frame: LAST, real: 1, drink: null, seat: null };
}

export function progressOfScene(scene: SceneId): number {
  if (scene === 1) return 0;
  const index = SEGMENTS.findIndex((s) => s.scene === scene);
  const target = SEGMENTS[index]!;
  // Etwas hinter den Anfang springen: Browser runden auf ganze Pixel, und am Platz
  // soll man sich sofort umsehen können.
  const inside = target.seat ? target.length * 0.12 : 0.25;
  return (SEGMENTS.slice(0, index).reduce((sum, s) => sum + s.length, 0) + inside) / TOTAL_SCREENS;
}

/** Dorthin springen, wo dieses Getränk gerade hereingeglitten ist. */
export const progressOfDrink = (index: number): number =>
  progressOfScene(3) + (Math.min(Math.max(index, 0), DRINKS.length - 1) * DRINK_SCREENS) / TOTAL_SCREENS;

/** Wie stark eigenes Umsehen am Sitzplatz wirkt: 0 an den Übergängen zum Film, sonst 1. */
export const lookFreedom = (t: number): number => smoothstep(0, 0.1, t) * (1 - smoothstep(0.84, 0.93, t));

/**
 * Welcher Teil bleibt, wenn das Bild oben und unten beschnitten wird: 0 = oberer Rand, 0,5 = Mitte.
 * Am Eingang zählt der Schriftzug über der Tür, beim Hineingehen wandert der Ausschnitt zur Mitte.
 */
export const cropAt = (frame: number): number => 0.5 * smoothstep(0, 45, frame);

/** Sichtbarer vertikaler Bildwinkel, wenn ein Bild die Fläche ganz füllt und dabei beschnitten wird. */
export function coverFov(fov: number, imageAspect: number, viewAspect: number): number {
  if (viewAspect <= imageAspect) return fov;
  const half = Math.tan((fov * Math.PI) / 360) * (imageAspect / viewAspect);
  return (Math.atan(half) * 360) / Math.PI;
}
