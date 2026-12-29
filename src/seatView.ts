import type { DrinkId } from "./content";
import type { Film, Picture } from "./film";
import loops from "./loops.json";
import path from "./path.json";
import { fetchImage, unpack } from "./unpack";

/** Blickrichtung in Grad (yaw nach rechts, pitch nach oben), fov senkrecht, aspect Breite durch Höhe. */
type View = { yaw: number; pitch: number; fov: number; aspect: number };

export type SeatView = {
  /** Stellt das gewählte Getränk auf den Tisch. */
  setCup(id: DrinkId): void;
  /** Lässt die Leute im Blick sich bewegen oder anhalten. Je Bild einmal aufrufen, true heißt: neu zeichnen. */
  live(on: boolean, dt: number): boolean;
  /** Zeichnet den Blick. Winkel in Grad, fov vertikal. */
  render(yaw: number, pitch: number, fov: number): void;
};

// Dieselben Blickrichtungen wie render_seat() in blender/render_blockout.py.
const FACES = [
  ["vorne", 0, 0], ["rechts", 90, 0], ["hinten", 180, 0],
  ["links", -90, 0], ["oben", 0, 90], ["unten", 0, -90],
] as const;
const SOFT = [0.16, 0.16, 0.16, 0.16] as const; // so weich laufen Becher und Gäste am Rand aus

const rad = (deg: number) => (deg * Math.PI) / 180;
/** Erst nach oben, dann zur Seite drehen. Zeilen der Drehmatrix. */
function turn(yaw: number, pitch: number): number[][] {
  const [c, s, cp, sp] = [Math.cos(rad(yaw)), -Math.sin(rad(yaw)), Math.cos(rad(pitch)), Math.sin(rad(pitch))];
  return [[c, s * sp, s * cp], [0, cp, -sp], [-s, c * sp, c * cp]];
}

/**
 * Wo eine Fläche im Bild liegt, die vom Platz aus genau dort hängt, wo ihr Foto aufgenommen wurde.
 * Das Ergebnis (spaltenweise) macht aus einer Stelle der Fläche (0 bis 1, 0 bis 1, 1) die Stelle auf dem Bildschirm.
 */
export function placeOf(pane: View, eye: View): number[] {
  const high = Math.tan(rad(pane.fov) / 2);
  const wide = high * pane.aspect;
  const lens = 1 / Math.tan(rad(eye.fov) / 2);
  const p = turn(pane.yaw, pane.pitch);
  const e = turn(eye.yaw, eye.pitch);
  // Spalten der Drehung von der Fläche zum Auge
  const r = [0, 1, 2].map((col) => [0, 1, 2].map((row) => e[0]![row]! * p[0]![col]! + e[1]![row]! * p[1]![col]! + e[2]![row]! * p[2]![col]!));
  const see = ([x, y, z]: number[]) => [(x! * lens) / eye.aspect, y! * lens, -z!];
  const sum = (a: number, b: number, c: number) => see([0, 1, 2].map((k) => a * r[0]![k]! + b * r[1]![k]! + c * r[2]![k]!));
  return [...sum(2 * wide, 0, 0), ...sum(0, -2 * high, 0), ...sum(-wide, high, -1)];
}

/**
 * Rundumblick am Sitzplatz. Liefert null, wenn das Gerät kein WebGL kann oder Bilder fehlen.
 * onAvailable meldet, wenn das System die Grafik entzieht (false) oder zurückgibt (true), und wenn es Neues zu zeigen gibt.
 */
export async function createSeatView(film: Film, base: string, onAvailable: (ok: boolean) => void): Promise<SeatView | null> {
  if (!(await film.ready)) return null;
  const picture = async (url: string) => {
    const image = film.keep(await unpack(await fetchImage(`${base}${url}.webp`)));
    await film.settled; // vorher wäre es noch nicht zu sehen
    return image;
  };
  let faces: { image: Picture; view: View }[] = [];
  const fill = async () => {
    faces = await Promise.all(FACES.map(async ([name, yaw, pitch]) => ({ image: await picture(`seat/${name}`), view: { yaw, pitch, fov: 90, aspect: 1 } })));
  };
  // Das Getränk auf dem Tisch: ein eigenes, schärferes Bild je Sorte, vom selben Punkt aus aufgenommen.
  // Es liegt deckungsgleich auf dem Rundumblick und läuft am Rand weich aus.
  let cup: Picture | null = null;
  let wanted: DrinkId | null = null;
  // Die Gäste und der Barista: ein Video an derselben Stelle wie im Rundumblick.
  let people: HTMLVideoElement | null = null;
  let noPeople = !loops.raum || !film.moves;
  let strength = 0;
  let fresh = false;

  const view: SeatView = {
    setCup(id) {
      if (id === wanted) return;
      wanted = id;
      picture(`becher/${id}`).then((image) => {
        if (id !== wanted) return image.close();
        cup?.close();
        cup = image;
        onAvailable(true);
      }, () => { wanted = null; });
    },
    live(on, dt) {
      if (on && !people && !noPeople) {
        people = document.createElement("video");
        people.muted = people.playsInline = people.loop = true;
        people.src = `${base}leben/raum.mp4`;
        people.addEventListener("error", () => { noPeople = true; people = null; strength = 0; }, { once: true });
      }
      if (!people) return false;
      if (on && people.paused) void people.play().catch(() => {}); // Energiesparen am Handy: dann bleibt es beim Bild
      fresh = on && !people.paused && people.readyState >= 2;
      const before = strength;
      strength = Math.min(Math.max(before + (fresh ? dt : -dt) / 0.35, 0), 1);
      if (!on && strength === 0 && !people.paused) {
        people.pause();
        people.currentTime = 0;
      }
      return strength > 0 || before > 0;
    },
    render(yaw, pitch, fov) {
      const eye = { yaw, pitch, fov, aspect: film.width / film.height };
      film.begin();
      for (const f of faces) film.drawAt(f.image, placeOf(f.view, eye));
      if (cup) film.drawAt(cup, placeOf({ ...path.cup, aspect: 1 }, eye), { edge: SOFT });
      if (people && strength > 0) film.drawVideoAt(people, fresh, placeOf(path.room, eye), { alpha: strength, edge: SOFT });
      film.end();
    },
  };
  film.onRestore = () => { // die Bilder waren nur auf der Grafikkarte
    const id = wanted;
    wanted = cup = null;
    onAvailable(false);
    fill().then(() => { if (id) view.setCup(id); onAvailable(true); }, () => {});
  };
  try {
    await fill();
    view.render(path.seat.yaw, path.seat.pitch, path.fov.hoch); // damit die Leinwand beim ersten Zeigen nicht leer ist
    return view;
  } catch (error) {
    console.warn("Rundumblick nicht verfügbar, es bleibt beim Standbild.", error);
    return null;
  }
}
