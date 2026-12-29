/** Eine Leinwand, auf der Shader zeichnen. Ohne WebGL2 gibt es null. */
const CORNERS = "#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}";

export type Program = {
  use(): void;
  set(name: string, ...v: number[]): void;
  setAll(name: string, values: Float32Array): void;
  /** Eine 3-mal-3-Matrix, spaltenweise. */
  setMatrix(name: string, values: readonly number[]): void;
  /** Welche der gebundenen Texturen der Shader unter diesem Namen liest. */
  read(name: string, unit: number): void;
};

/**
 * Fällt die Grafikkarte aus, sind auch gemalte Leinwände und ausgepackte Bilder leer. Am iPhone passiert das zum Beispiel, wenn die Seite
 * lange im Hintergrund lag. Wer so etwas aufhebt, trägt sich hier ein und holt es neu.
 */
export const onGraphicsBack = new Set<() => void>();
let telling = 0;
function graphicsBack(): void {
  clearTimeout(telling); // jede Leinwand meldet sich einzeln
  telling = setTimeout(() => onGraphicsBack.forEach((f) => f()), 150) as unknown as number;
}

/** vertex: eigener Vertex-Shader, sonst füllt jeder Zug die ganze Fläche. */
export function createGraphics(canvas: HTMLCanvasElement | OffscreenCanvas, sources: readonly string[], { vertex = CORNERS, ...look }: WebGLContextAttributes & { vertex?: string } = {}) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power", ...look });
  if (!gl) return null;
  let built: WebGLProgram[] = [];
  const places = sources.map(() => new Map<string, WebGLUniformLocation | null>());

  function build(): boolean {
    built = [];
    for (const fragment of sources) {
      const p = gl!.createProgram();
      for (const [type, source] of [[gl!.VERTEX_SHADER, vertex], [gl!.FRAGMENT_SHADER, fragment]] as const) {
        const s = gl!.createShader(type);
        if (!s) return false;
        gl!.shaderSource(s, source);
        gl!.compileShader(s);
        gl!.attachShader(p, s);
        if (import.meta.env.DEV && !gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) console.error(gl!.getShaderInfoLog(s));
      }
      gl!.linkProgram(p);
      if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) return false;
      built.push(p);
    }
    gl!.bindVertexArray(gl!.createVertexArray());
    places.forEach((m) => m.clear());
    return true;
  }
  if (!build()) return null;

  const programs = sources.map((_, i): Program => {
    const place = (name: string) => {
      const known = places[i]!;
      if (!known.has(name)) known.set(name, gl.getUniformLocation(built[i]!, name));
      return known.get(name)!;
    };
    return {
      use: () => gl.useProgram(built[i]!),
      set(name, ...v) {
        const at = place(name);
        if (v.length === 1) gl.uniform1f(at, v[0]!);
        else if (v.length === 2) gl.uniform2f(at, v[0]!, v[1]!);
        else if (v.length === 3) gl.uniform3f(at, v[0]!, v[1]!, v[2]!);
        else gl.uniform4f(at, v[0]!, v[1]!, v[2]!, v[3]!);
      },
      setAll: (name, values) => gl.uniform4fv(place(name), values),
      setMatrix: (name, values) => gl.uniformMatrix3fv(place(name), false, values),
      read: (name, unit) => gl.uniform1i(place(name), unit),
    };
  });

  const graphics = {
    gl,
    programs,
    /** Nach einem Verlust der Grafik muss, wer Texturen hat, sie neu anlegen. */
    onRestore: () => {},
    resize(width: number, height: number): void {
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
    },
    /** Füllt die ganze Leinwand oder das gerade gebundene Zwischenbild. */
    fill(width: number, height: number): void {
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => {
    if (build()) graphics.onRestore();
    graphicsBack();
  });
  return graphics;
}
