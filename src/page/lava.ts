/**
 * Die Lavalampe in Kaffeebraun: weiche Kugeln, die ineinanderlaufen. Eine zweite Leinwand in der Fußzeile zeigt den See, aus dem sie aufsteigen.
 * Große Schrift liegt mit im Bild. Zieht eine Kugel darüber, wird die Schrift darin hell und wölbt sich wie unter einer Linse.
 *
 * Damit das auch am Handy flüssig läuft, wird in zwei Schritten gerechnet: Erst entsteht ein kleines Zwischenbild, das nur sagt,
 * wie weit der nächste Rand weg ist und wohin er zeigt. Das ist überall weich, ein Punkt je CELL Pixel reicht. Farbe, Glanz, Kante
 * und Schrift kommen danach in voller Schärfe. Gemessen braucht das ein Viertel der Zeit bei gleichem Bild.
 */
import { createGraphics } from "../shader";

/** Lage und Größe in CSS-Pixeln, tone von 0 (Espresso) bis 1 (Milchkaffee). */
export type Blob = { x: number; y: number; r: number; tone: number };
export const BLOBS = 10;
const CELL = 3;

const SHAPE = `#version 300 es
precision highp float;
uniform float uTime, uPool;
uniform vec4 uBlobs[${BLOBS}];
layout(location=0) out vec4 shape; layout(location=1) out vec4 look;
// d: Abstand zum Rand (innen negativ), g: wohin der Rand zeigt, rad: Größe der Kugel an dieser Stelle
void join(inout float d,inout vec2 g,inout float tone,inout float rad,float e,vec2 to,float t,float r){
  float k=max(18.,min(rad,r)*.62),h=clamp(.5+.5*(d-e)/k,0.,1.);
  d=mix(d,e,h)-k*h*(1.-h);g=mix(g,to,h);tone=mix(tone,t,h);rad=mix(rad,r,h);
}
void main(){
  vec2 p=gl_FragCoord.xy*${CELL}.,g=vec2(0);
  float d=2e3,tone=0.,rad=100.,light=1.; // light: was der weiche Schatten aller Kugeln übrig lässt
  for(int i=0;i<${BLOBS};i++){
    vec4 b=uBlobs[i];if(b.z<1.)continue;
    vec2 v=p-b.xy;float far=length(v),e=far-b.z;
    light*=1.-.8*exp(-max(e,0.)/(min(b.z,130.)*.3+8.));
    join(d,g,tone,rad,e,v/max(far,1.),b.w,b.z);
  }
  if(uPool<1e4){
    float a=p.x*.0061+uTime*.3,b=p.x*.0127-uTime*.42,e=uPool+6.*sin(a)+3.5*sin(b)-p.y;
    light*=1.-.8*exp(-max(e,0.)/47.);
    join(d,g,tone,rad,e,vec2(.037*cos(a)+.044*cos(b),-1),0.,130.);
  }
  shape=vec4(d,g,tone);look=vec4(clamp(-d/(rad*.96),0.,1.),light,0,1);
}`;

const COLOR = `#version 300 es
precision highp float;
uniform vec2 uSize, uGrid; uniform float uScale, uTextAlpha, uLens, uOpen;
uniform vec4 uTextBox; uniform vec3 uBack; uniform sampler2D uShape, uLook, uText;
out vec4 color;
const vec3 C0=vec3(42,18,10)/255., C1=vec3(84,42,23)/255., C2=vec3(140,78,45)/255., C3=vec3(196,138,86)/255., C4=vec3(236,205,163)/255., CREAM=vec3(255,247,232)/255.;
vec3 ramp(float t){t=clamp(t,0.,1.)*4.;vec3 c=mix(C0,C1,clamp(t,0.,1.));c=mix(c,C2,clamp(t-1.,0.,1.));c=mix(c,C3,clamp(t-2.,0.,1.));return mix(c,C4,clamp(t-3.,0.,1.));}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uSize.y*uScale-gl_FragCoord.y)/uScale,at=p/(uGrid*${CELL}.),bend=vec2(0);
  vec4 s=texture(uShape,at);vec2 k=texture(uLook,at).xy;
  float inside=smoothstep(.75,-.75,s.x*uScale),edge=1.-k.x;
  vec2 g=s.yz/max(length(s.yz),.35);
  if(s.x<=0.)bend=g*edge*(1.-edge)*uLens; // am Rand der Kugel null, sonst wäre dort jeder Buchstabe zerschnitten
  float m=0.;
  if(uTextAlpha>0.){vec2 q=(p-bend-uTextBox.xy)/uTextBox.zw;if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)m=texture(uText,q).a*uTextAlpha;}
  vec3 c=vec3(0);
  const vec3 SHADE=vec3(.93,.83,.70);
  // Außen: Grund mit weichem Schatten. Offen (uOpen) bleibt der Grund durchsichtig, nur der Schatten liegt darauf und läuft oben aus.
  float veil=uOpen>0.?(1.-k.y)*smoothstep(0.,uOpen,p.y):1.;
  if(uOpen>0.)c=uBack*SHADE*veil;
  else if(inside<1.)c=mix(uBack*mix(SHADE,vec3(1),k.y),C0,m);
  // Innen: gewölbt, Licht von links oben, warmer Schein von unten
  if(inside>0.){
    const vec3 L=vec3(-.4352,-.7253,.5319),H=vec3(-.2486,-.4144,.8755); // H: halb zwischen Licht und Auge
    vec3 n=normalize(vec3(g*edge,sqrt(max(1.-edge*edge,.0025))));
    float shine=max(dot(n,H),0.),tone=s.w;
    vec3 ball=ramp(tone+(dot(n,L)*.5+.5-.766)*mix(.52,.34,tone));
    ball+=vec3(1.,.9,.74)*(pow(shine,90.)*.5+pow(shine,14.)*.1)*edge;
    ball+=vec3(.62,.27,.09)*max(dot(n,vec3(.35,.86,.1)),0.)*edge*edge*mix(.5,.12,tone);
    c=mix(c,mix(ball,mix(CREAM,C0,smoothstep(.56,.64,tone)),m),inside); // auf hellen Kugeln dunkle Schrift
  }
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  color=vec4(c,mix(veil,1.,inside));
}`;

/** Große Schrift, die im Bild mitläuft. Die Zeilen stehen auch als echter Text in der Seite, dort nur durchsichtig. */
type Words = { box: HTMLElement; lines: HTMLElement[]; texture: WebGLTexture | null; pad: number; width: number; height: number };

/** open: Der Grund bleibt durchsichtig, so viele Pixel läuft der Schatten oben aus. 0: Die Leinwand malt den Grund selbst. */
export function createLava(canvas: HTMLCanvasElement, open = 0) {
  const s = createGraphics(canvas, [SHAPE, COLOR], { alpha: open > 0 });
  if (!s) return null;
  const { gl } = s;
  const [shape, color] = s.programs as [(typeof s.programs)[0], (typeof s.programs)[0]];
  const data = new Float32Array(BLOBS * 4);
  const words: Words[] = [];
  let width = 1;
  let height = 1;
  let scale = 1;
  let quality = 1; // kleiner, wenn das Gerät nicht mitkommt

  // ---- Zwischenbild: Texturen 0 und 1, die Schrift liegt auf 2 ----
  let grid = [0, 0] as [number, number];
  let between: WebGLFramebuffer | null = null;
  let layers: WebGLTexture[] = [];
  const smooth = () => {
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  };
  function lay(): boolean {
    const next: [number, number] = [Math.ceil(width / CELL) + 1, Math.ceil(height / CELL) + 1];
    if (between && next[0] === grid[0] && next[1] === grid[1]) return true;
    grid = next;
    layers.forEach((t) => gl.deleteTexture(t));
    between ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, between);
    layers = [0, 1].map((i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, ...grid);
      smooth();
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      return t;
    });
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok;
  }
  const allow = () => gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
  if (!allow() || !lay()) return null;

  /** Malt die Zeilen genau dorthin, wo sie in der Seite stehen. */
  function write(w: Words): void {
    const box = w.box.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    w.width = box.width;
    w.height = box.height;
    w.pad = Math.ceil(box.height * 0.12);
    const c = document.createElement("canvas");
    const limit = Math.min(scale, 4000 / (box.width + 2 * w.pad));
    c.width = Math.ceil((box.width + 2 * w.pad) * limit);
    c.height = Math.ceil((box.height + 2 * w.pad) * limit);
    const pen = c.getContext("2d")!;
    pen.scale(limit, limit);
    for (const line of w.lines) {
      const r = line.getBoundingClientRect();
      const look = getComputedStyle(line);
      pen.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
      if ("letterSpacing" in pen) pen.letterSpacing = look.letterSpacing;
      const text = line.textContent ?? "";
      const size = pen.measureText(text);
      pen.save();
      pen.translate(r.left - box.left + w.pad, r.top - box.top + w.pad + (r.height + size.fontBoundingBoxAscent - size.fontBoundingBoxDescent) / 2);
      pen.scale(size.width > 0 ? r.width / size.width : 1, 1);
      pen.fillText(text, 0, 0);
      pen.restore();
    }
    w.texture ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, w.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    smooth();
    w.box.classList.add("poured");
  }

  function size(): void {
    // Höchstens 2,4 Millionen Bildpunkte, das schaffen auch Handys flüssig.
    scale = Math.min(devicePixelRatio, 2, Math.sqrt(2.4e6 / (width * height))) * quality;
    s!.resize(Math.round(width * scale), Math.round(height * scale));
  }
  s.onRestore = () => {
    between = null;
    layers = [];
    allow();
    lay();
    words.forEach((w) => { w.texture = null; write(w); });
  };

  return {
    addWords: (box: HTMLElement, lines: HTMLElement[]) => void words.push({ box, lines, texture: null, pad: 0, width: 0, height: 0 }),
    resize(w: number, h: number): void {
      width = w;
      height = h;
      size();
      lay();
      words.forEach(write);
    },
    rewrite: () => words.forEach(write),
    /** 1 ist volle Schärfe. Weniger sieht man den weichen Kugeln kaum an. */
    setQuality(q: number): void {
      quality = q;
      size();
    },
    /** text: welche Schrift wo liegt (links oben), oder null. */
    draw(blobs: readonly Blob[], o: { time: number; pool: number; back: readonly number[]; text: { index: number; x: number; y: number; alpha: number } | null; lens: number }): void {
      if (gl.isContextLost()) return;
      for (let i = 0; i < BLOBS; i++) {
        const b = blobs[i];
        data.set(b ? [b.x, b.y, b.r, b.tone] : [0, 0, 0, 0], i * 4);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, between);
      shape.use();
      shape.set("uTime", o.time);
      shape.set("uPool", o.pool < height + 200 ? o.pool : 1e5);
      shape.setAll("uBlobs[0]", data);
      s.fill(...grid);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      color.use();
      color.read("uShape", 0);
      color.read("uLook", 1);
      color.read("uText", 2);
      color.set("uSize", width, height);
      color.set("uGrid", ...grid);
      color.set("uScale", canvas.height / height);
      color.set("uBack", o.back[0]! / 255, o.back[1]! / 255, o.back[2]! / 255);
      color.set("uLens", o.lens);
      color.set("uOpen", open);
      const w = o.text ? words[o.text.index] : undefined;
      if (o.text && w?.texture && o.text.alpha > 0) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, w.texture);
        color.set("uTextBox", o.text.x - w.pad, o.text.y - w.pad, w.width + 2 * w.pad, w.height + 2 * w.pad);
        color.set("uTextAlpha", o.text.alpha);
      } else color.set("uTextAlpha", 0);
      s.fill(canvas.width, canvas.height);
    },
  };
}
