import type { DrinkId } from "./content";
import loops from "./loops.json";
import path from "./path.json";
import { smoothstep } from "./timeline";
import { fetchImage, unpack } from "./unpack";

export type SeatView = {
  /** Stellt das gewählte Getränk auf den Tisch. */
  setCup(id: DrinkId): void;
  /** Lässt die Leute im Blick sich bewegen oder anhalten. Je Bild einmal aufrufen, true heißt: neu zeichnen. */
  live(on: boolean, dt: number): boolean;
  /** Zeichnet den Blick. Winkel in Grad, fov vertikal. */
  render(yaw: number, pitch: number, fov: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
};

// Dieselben Blickrichtungen wie render_seat() in blender/render_blockout.py.
const FACES = [
  ["vorne", 0, 0], ["rechts", 90, 0], ["hinten", 180, 0],
  ["links", -90, 0], ["oben", 0, 90], ["unten", 0, -90],
] as const;

/** Deckkraft: innen voll, zum Rand hin auf null. */
function softEdge(T: typeof import("three")): import("three").Texture {
  const n = 128;
  const edge = document.createElement("canvas");
  edge.width = edge.height = n;
  const pen = edge.getContext("2d")!;
  const data = pen.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const near = Math.min(i % n, n - 1 - (i % n), Math.floor(i / n), n - 1 - Math.floor(i / n)) / n;
    data.data.fill(255 * smoothstep(0.01, 0.16, near), i * 4, i * 4 + 3);
    data.data[i * 4 + 3] = 255;
  }
  pen.putImageData(data, 0, 0);
  return new T.CanvasTexture(edge);
}

/** Eine Fläche, die vom Platz aus genau dort liegt, wo ihr Bild aufgenommen wurde. fov ist senkrecht, in Grad. */
function pane(T: typeof import("three"), view: { yaw: number; pitch: number; fov: number; aspect: number }) {
  const rad = T.MathUtils.degToRad;
  const high = 2 * Math.tan(rad(view.fov) / 2);
  const mesh = new T.Mesh(new T.PlaneGeometry(high * view.aspect, high), new T.MeshBasicMaterial({ transparent: true, depthTest: false, toneMapped: false, alphaMap: softEdge(T) }));
  mesh.rotation.order = "YXZ";
  mesh.rotation.set(rad(view.pitch), rad(-view.yaw), 0);
  mesh.translateZ(-1);
  mesh.renderOrder = 1;
  mesh.visible = false;
  return mesh;
}

/**
 * Rundumblick am Sitzplatz. Liefert null, wenn das Gerät kein WebGL kann oder Bilder fehlen.
 * onAvailable meldet, wenn das System die Grafik entzieht (false) oder zurückgibt (true).
 */
export async function createSeatView(canvas: HTMLCanvasElement, base: string, onAvailable: (ok: boolean) => void): Promise<SeatView | null> {
  let cleanUp = () => {};
  try {
    const T = await import("three");
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false });
    cleanUp = () => renderer.dispose();
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(42, 1, 0.1, 10);
    camera.rotation.order = "YXZ";
    /** Lädt ein Bild auf die Grafikkarte und gibt den Speicher davor gleich wieder frei. */
    const picture = async (file: Promise<Blob>) => {
      const bitmap = await unpack(await file, { imageOrientation: "flipY", premultiplyAlpha: "none" });
      const map = new T.Texture(bitmap);
      map.colorSpace = T.SRGBColorSpace;
      map.generateMipmaps = false;
      map.minFilter = T.LinearFilter;
      map.needsUpdate = true;
      renderer.initTexture(map);
      bitmap.close();
      return map;
    };
    const faces = FACES.map(([, yaw, pitch]) => {
      const face = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ toneMapped: false }));
      face.rotation.order = "YXZ";
      face.rotation.set(T.MathUtils.degToRad(pitch), T.MathUtils.degToRad(-yaw), 0);
      face.translateZ(-1);
      scene.add(face);
      return face;
    });
    /** Alle sechs Flächen, eine nach der anderen mit Pausen. Alle zusammen würden die Seite kurz anhalten. */
    const fill = async () => {
      const files = FACES.map(([name]) => fetchImage(`${base}seat/${name}.webp`));
      for (const f of files) f.catch(() => {}); // gemeldet wird der erste Fehler unten
      for (const [i, face] of faces.entries()) {
        face.material.map?.dispose();
        face.material.map = await picture(files[i]!);
        face.material.needsUpdate = true;
        await new Promise((r) => setTimeout(r, 40));
      }
    };
    await fill();
    // Das Getränk auf dem Tisch: ein eigenes, schärferes Bild je Sorte, vom selben Punkt aus aufgenommen.
    // Es liegt deckungsgleich auf dem Rundumblick und läuft am Rand weich aus.
    const cup = pane(T, { ...path.cup, aspect: 1 });
    scene.add(cup);
    // Die Gäste und der Barista: ein Video an derselben Stelle wie im Rundumblick.
    const room = pane(T, path.room);
    room.material.opacity = 0;
    scene.add(room);
    let film: HTMLVideoElement | null = null;
    let noFilm = !loops.raum;
    let wanted: DrinkId | null = null;

    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); onAvailable(false); });
    canvas.addEventListener("webglcontextrestored", () => { // die Bilder waren nur auf der Grafikkarte
      const id = wanted;
      wanted = null;
      void fill().then(() => { if (id) view.setCup(id); onAvailable(true); }, () => {});
    });
    const view: SeatView = {
      setCup(id) {
        if (id === wanted) return;
        wanted = id;
        void picture(fetchImage(`${base}becher/${id}.webp`)).then((map) => {
          if (id !== wanted) return map.dispose();
          cup.material.map?.dispose();
          cup.material.map = map;
          cup.material.needsUpdate = true;
          cup.visible = true;
          onAvailable(true); // neu zeichnen
        }, () => { wanted = null; });
      },
      live(on, dt) {
        if (on && !film && !noFilm) {
          film = document.createElement("video");
          film.muted = film.playsInline = film.loop = true;
          film.src = `${base}leben/raum.mp4`;
          film.addEventListener("error", () => { noFilm = true; film = null; room.visible = false; }, { once: true });
          const map = new T.VideoTexture(film);
          map.colorSpace = T.SRGBColorSpace;
          room.material.map = map;
          room.material.needsUpdate = true;
        }
        if (!film) return false;
        if (on && film.paused) void film.play().catch(() => {}); // Energiesparen am Handy: dann bleibt es beim Bild
        const goal = on && !film.paused && film.readyState >= 2;
        const before = room.material.opacity;
        const now = Math.min(Math.max(before + (goal ? dt : -dt) / 0.35, 0), 1);
        room.material.opacity = now;
        room.visible = now > 0;
        if (!on && now === 0 && !film.paused) {
          film.pause();
          film.currentTime = 0;
        }
        return now > 0 || before > 0;
      },
      render(yaw, pitch, fov) {
        camera.rotation.set(T.MathUtils.degToRad(pitch), T.MathUtils.degToRad(-yaw), 0);
        camera.fov = fov;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      },
      resize(width, height, pixelRatio) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
      },
    };
    return view;
  } catch (error) {
    cleanUp();
    console.warn("Rundumblick nicht verfügbar, es bleibt beim Standbild.", error);
    return null;
  }
}
