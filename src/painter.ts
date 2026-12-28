/**
 * Zeichnet Bildfolgen nach kurzen Anweisungen. Läuft im Helfer nebenher (film.worker.ts) oder, wo das nicht geht, direkt auf der Seite (film.ts).
 * Jedes Bild kommt nur einmal auf die Grafikkarte und bleibt dort, bis es weg darf.
 */
import { createGraphics } from "./shader";

type Four = readonly [number, number, number, number];
/** Ein Bild (0 ist das laufende Video) an einer Stelle. MASK statt eines Bildes: Alles bisher Gezeichnete behält nur so viel Deckkraft (alpha, edge). */
export const MASK = -1;
export type Stroke = {
  id: number;
  /** 3-mal-3-Matrix, spaltenweise: macht aus einer Stelle im Bild (0 bis 1, links oben beginnend) die Stelle auf der Leinwand (-1 bis 1, y nach oben). */
  place: readonly number[];
  alpha: number;
  /** Zum Bild darunter addieren statt es zu verdecken. */
  add: boolean;
  /** So breit laufen die Kanten aus (links, oben, rechts, unten), als Anteil des Bildes. 0: harte Kante. */
  edge: Four;
  /** Nur ein Teil des Bildes: von der ersten Höhe (0 oben, 1 unten) unsichtbar bis zur zweiten ganz da. Vertauscht ergibt es genau den Rest. */
  cut?: readonly [number, number];
};
export type Order =
  | { size: readonly [number, number] }
  | { id: number; image: ImageBitmap }
  | { drop: number }
  | { strokes: Stroke[]; video?: VideoFrame | HTMLVideoElement };
export type Back = readonly [number, number, number] | null;

const PLACE = `#version 300 es
uniform mat3 uPlace; out vec2 uv;
void main(){uv=vec2(gl_VertexID&1,gl_VertexID>>1);vec3 p=uPlace*vec3(uv,1);gl_Position=vec4(p.xy,p.z-.1,p.z);}`; // was hinter dem Auge liegt, fällt weg
const SHOW = `#version 300 es
precision highp float;
uniform sampler2D uPicture; uniform float uAlpha; uniform vec4 uEdge; uniform vec2 uCut; in vec2 uv; out vec4 color;
void main(){
  vec4 far=vec4(uv,1.-uv)*uEdge+vec4(lessThan(uEdge,vec4(.5)));
  color=texture(uPicture,uv)*uAlpha*smoothstep(0.,1.,min(min(far.x,far.y),min(far.z,far.w)));
  if(uCut.x!=uCut.y)color*=smoothstep(0.,1.,(uv.y-uCut.x)/(uCut.y-uCut.x));
}`;

/** null, wenn die Grafikkarte nicht mitmacht. */
export function createPainter(canvas: HTMLCanvasElement | OffscreenCanvas, back: Back, onRestore: () => void) {
  const g = createGraphics(canvas, [SHOW], { vertex: PLACE, alpha: !back, failIfMajorPerformanceCaveat: true });
  if (!g) return null;
  const { gl } = g;
  const show = g.programs[0]!;
  const own = new Map<number, WebGLTexture>(); // 0 ist das Video
  let gone: number[] = []; // erst nach dem nächsten Zeichnen löschen, so lange kann ein Bild noch gebraucht werden

  function put(id: number, from: TexImageSource): void {
    const known = own.get(id);
    const t = known ?? gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
    if (known) return;
    own.set(id, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  function white(): void {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    own.set(MASK, t);
  }
  white();
  function clean(): void {
    for (const id of gone) {
      gl.deleteTexture(own.get(id) ?? null);
      own.delete(id);
    }
    gone = [];
  }
  function paint(strokes: readonly Stroke[]): void {
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (back) gl.clearColor(back[0] / 255, back[1] / 255, back[2] / 255, 1);
    else gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    show.use();
    for (const s of strokes) {
      const t = own.get(s.id);
      if (!t) continue;
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (s.id === MASK) gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
      else gl.blendFunc(gl.ONE, s.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      show.setMatrix("uPlace", s.place);
      show.set("uAlpha", s.alpha);
      show.set("uEdge", ...(s.edge.map((e) => (e > 0 ? 1 / e : 0)) as unknown as Four));
      show.set("uCut", ...(s.cut ?? [0, 0]));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    clean();
  }
  g.onRestore = () => {
    own.clear();
    white();
    gone = [];
    onRestore();
  };

  return (o: Order): void => {
    if ("size" in o) g.resize(...(o.size as [number, number]));
    else if ("image" in o) {
      put(o.id, o.image);
      o.image.close();
    } else if ("drop" in o) {
      gone.push(o.drop);
      if (gone.length > 8) clean(); // es wird gerade nichts gezeichnet
    } else {
      if (o.video) {
        put(0, o.video);
        if (!("play" in o.video)) o.video.close();
      }
      paint(o.strokes);
    }
  };
}
