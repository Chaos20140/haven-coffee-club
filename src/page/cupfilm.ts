/**
 * Der Becher am Handy: ein gefilmter Becher in Fotoqualität, bildschirmbreit. Jeder der vier Schritte ist ein eigener kurzer Film, der auf
 * seinem letzten Bild von selbst stehen bleibt. Scrollen löst die Schritte nur aus, abspielen kann sie das Handy allein. Deshalb kann die Seite
 * nebenbei beschäftigt sein, ohne dass der Becher ruckelt.
 *
 * Zu jedem Schritt gehört ein Foto von seinem Ende. Damit wird übergeblendet, wo es keinen Film gibt: beim Zurückscrollen, beim Wechsel des
 * Getränks, bei „Bewegung reduzieren“, wenn das Handy im Stromsparmodus Filme verweigert und wenn ein Film bei schlechtem Netz nicht ankommt.
 */
import type { DrinkId } from "../content";
import { el } from "../dom";
import { wanted } from "./cupscript";

/** Bild am Ende von Eis, Milch, Getränk, Deckel. Was mehrere Getränke gemeinsam haben, liegt nur einmal da. */
export const TAKES: Record<DrinkId, readonly [string, string, string, string]> = {
  matcha: ["eis", "milch", "matcha", "matcha-zu"],
  latte: ["eis", "milch", "latte", "latte-zu"],
  sesam: ["eis", "sesammilch", "sesam", "sesam-zu"],
};
/** Zu diesen Schritten gibt es einen Film (public/seite/film). Fehlt einer hier, wird sein Foto eingeblendet. */
export const FILMS: ReadonlySet<string> = new Set(["eis", "milch", "matcha", "matcha-zu", "latte", "latte-zu", "sesammilch", "sesam", "sesam-zu"]);
const EMPTY = "leer";
/** So viele Schritte liegen höchstens zwischen Finger und Film, dann läuft er etwas schneller. */
const HURRY = 1.5;
/** Zeigt ein Film so lange nichts oder hängt er so viel länger als er dauert, kommt stattdessen das Foto. Sonst bliebe der Becher für immer stehen. */
const PATIENCE = 3500;

/** Was als Nächstes zu sehen sein soll: Schritt für Schritt vorwärts, zurück in einem Satz. */
export const nextStep = (shown: number, goal: number): number => (goal > shown ? shown + 1 : goal);

/** Ein Film wird erst ganz geladen und dann aus dem Speicher abgespielt. So kann er mitten im Eingießen nicht aufs Netz warten. */
type Clip = { video: HTMLVideoElement; ready: Promise<void> };

export function createCupFilm(base: string) {
  const element = el("div", "take");
  const stills = new Map<string, HTMLImageElement>();
  const clips = new Map<string, Clip>();
  let drink: DrinkId = "matcha";
  let shown = 0; // so viele Schritte sind zu sehen
  let goal = 0;
  let busy = false;
  let top = 0; // das zuletzt gezeigte Bild liegt oben
  let run = 0; // jeder neue Schritt entwertet, was vom vorigen noch nachkommt
  let refused = false; // Filme gehen auf diesem Gerät gerade nicht
  let prepared = false;
  let direct = false; // dieser Browser spielt nichts aus dem Speicher, nur von der Adresse

  const nameAt = (step: number): string => (step === 0 ? EMPTY : TAKES[drink][step - 1]!);

  const addressOf = (name: string): string => `${base}seite/film/${name}.mp4`;
  function still(name: string): HTMLImageElement {
    let i = stills.get(name);
    if (!i) {
      i = el("img");
      i.alt = "";
      i.decoding = "async";
      i.draggable = false;
      i.src = `${base}seite/film/${name}.webp`;
      stills.set(name, i);
      element.append(i);
    }
    return i;
  }
  /** Manche Browser spielen nichts aus dem Speicher, dann eben von der Adresse. Gleich alle Filme, sonst wartet jeder Schritt von Neuem. */
  function goDirect(): void {
    direct = true;
    for (const [name, { video }] of clips) if (video.src.startsWith("blob:")) {
      URL.revokeObjectURL(video.src);
      video.src = addressOf(name);
    }
  }
  function clip(name: string): Clip | null {
    if (!FILMS.has(name)) return null;
    let c = clips.get(name);
    if (!c) {
      const video = el("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.disableRemotePlayback = true;
      video.tabIndex = -1;
      element.append(video);
      // Zeigt sich schon beim Vorbereiten, nicht erst, wenn der Film laufen soll
      video.addEventListener("error", () => { if (video.src.startsWith("blob:") && video.paused) goDirect(); });
      const ready = fetch(addressOf(name)).then(async (answer) => {
        if (!answer.ok) throw new Error(String(answer.status));
        const film = await answer.blob(); // liegt danach auf jeden Fall im Zwischenspeicher des Browsers
        video.src = direct ? addressOf(name) : URL.createObjectURL(film);
      });
      ready.catch(() => { // beim nächsten Mal neu versuchen
        clips.delete(name);
        video.remove();
      });
      c = { video, ready };
      clips.set(name, c);
    }
    return c;
  }

  /** Legt ein Bild nach oben und blendet es ein. */
  function lift(layer: HTMLElement, ms: number): Promise<unknown> {
    layer.style.zIndex = String(++top);
    layer.style.opacity = "1";
    if (ms <= 0) return Promise.resolve();
    const fade = layer.animate({ opacity: [0, 1] }, { duration: ms, easing: "ease-in-out" });
    return fade.finished.catch(() => undefined);
  }
  /** Alles unter dem obersten Bild wird nicht mehr gebraucht. */
  function clear(keep: HTMLElement): void {
    for (const layer of [...stills.values(), ...[...clips.values()].map((c) => c.video)]) if (layer !== keep) layer.style.opacity = "0";
    for (const { video } of clips.values()) if (video !== keep) video.pause();
  }

  async function fadeTo(name: string, ms: number): Promise<void> {
    const mine = ++run;
    busy = true;
    const image = still(name);
    await image.decode().catch(() => undefined);
    if (mine !== run) return;
    await lift(image, ms);
    if (mine !== run) return;
    clear(image);
    busy = false;
  }

  /** Spielt den Film eines Schritts. Sein erstes Bild gleicht dem letzten davor, deshalb erscheint er ohne Übergang. */
  async function play(name: string, { video, ready }: Clip): Promise<void> {
    const mine = ++run;
    busy = true;
    const giveUp = () => { if (mine === run) void fadeTo(name, 700); };
    let guard = setTimeout(giveUp, PATIENCE);
    try {
      await ready;
    } catch {
      clearTimeout(guard);
      return giveUp();
    }
    if (mine !== run) return clearTimeout(guard);
    video.currentTime = 0;
    video.playbackRate = goal > shown ? HURRY : 1;
    video.onended = () => {
      clearTimeout(guard);
      if (mine !== run) return;
      clear(video);
      busy = false;
    };
    const visible = () => {
      clearTimeout(guard);
      if (mine !== run) return;
      void lift(video, 0);
      guard = setTimeout(giveUp, (video.duration / video.playbackRate) * 1000 + PATIENCE);
    };
    if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(visible);
    else (video as HTMLVideoElement).addEventListener("timeupdate", visible, { once: true });
    try {
      await video.play().catch((error: DOMException) => {
        if (error.name !== "NotSupportedError" || !video.src.startsWith("blob:")) throw error;
        goDirect();
        return video.play();
      });
    } catch (error) {
      clearTimeout(guard);
      if (mine !== run) return;
      refused = (error as DOMException).name === "NotAllowedError";
      giveUp();
    }
  }

  function advance(calm: boolean): void {
    if (busy || goal === shown) return;
    const next = nextStep(shown, goal);
    const film = next > shown && !calm && !refused ? clip(nameAt(next)) : null;
    const forth = next > shown;
    shown = next;
    const name = nameAt(next);
    if (film) void play(name, film);
    else void fadeTo(name, calm ? 0 : forth ? 700 : 380);
  }

  lift(still(EMPTY), 0);
  // Der Stromsparmodus kann jederzeit enden, dann noch einmal versuchen
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refused = false; });

  return {
    element,
    /** So viele Schritte sind schon zu sehen, 0 bis 4. */
    get shown() { return shown; },
    /** Weit weg vom Bildschirm: nicht mitzeichnen. Statt des Films liegt dann sein Foto da, das ist beim Zurückkommen sicher noch zu sehen. */
    rest(away: boolean): void {
      element.style.visibility = away ? "hidden" : "";
      if (away && !busy && shown > 0) void fadeTo(nameAt(shown), 0);
    },
    prepare(): void {
      if (prepared) return;
      prepared = true;
      for (const name of TAKES[drink]) {
        still(name);
        clip(name);
      }
    },
    pick(id: DrinkId, calm: boolean): void {
      if (id === drink) return;
      const before = nameAt(shown);
      drink = id;
      if (prepared) for (const name of TAKES[id]) {
        still(name);
        clip(name);
      }
      if (nameAt(shown) !== before) void fadeTo(nameAt(shown), calm ? 0 : 480);
    },
    update(progress: number, calm: boolean): void {
      goal = wanted(progress, shown);
      if (busy && goal < shown) { // mitten im Film zurück: gleich zum Bild davor, nicht erst zu Ende sehen
        shown = goal;
        void fadeTo(nameAt(shown), calm ? 0 : 380);
      } else advance(calm);
    },
  };
}
export type CupFilm = ReturnType<typeof createCupFilm>;
