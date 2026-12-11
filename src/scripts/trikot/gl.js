// Zwei kleine WebGL2-Ebenen: das drehende Trikot und der wehende Stoff dahinter.

function program(gl, vertex, fragment) {
  const result = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(result, shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result));
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(result, gl.ACTIVE_UNIFORMS); i++) {
    const {name} = gl.getActiveUniform(result, i);
    uniforms[name] = gl.getUniformLocation(result, name);
  }
  return {program:result, uniforms};
}

function fit(canvas, density) {
  const width = Math.round(canvas.clientWidth * density), height = Math.round(canvas.clientHeight * density);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
}

// ── Aufdrucke ────────────────────────────────────────────────────
// Ausschnitt der Textur in Trikot-Einheiten: x -0.7…0.7, y -1…0.9.
const PRINT = {width:1024, height:1390, scale:1024 / 1.4};
// Eine Leinwand für alle Aufdrucke: Safari gibt alte Leinwände erst spät frei, und es wird bei jedem Kind neu gedruckt.
let sharedPrint;
function printCanvas(draw) {
  const canvas = sharedPrint ??= document.createElement('canvas');
  canvas.width = PRINT.width; canvas.height = PRINT.height;   // leert sie auch
  const ctx = canvas.getContext('2d');
  ctx.translate(PRINT.width / 2, 0.9 * PRINT.scale);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  draw(ctx, PRINT.scale);
  return canvas;
}

function drawFront(ctx, s, crest) {
  ctx.font = `900 ${0.062 * s}px "Arial Black", Arial, sans-serif`;
  ctx.fillText('JAKO', -0.185 * s, -0.315 * s);
  const height = 0.185 * s, width = height * crest.width / crest.height;
  ctx.drawImage(crest, 0.185 * s - width / 2, -0.325 * s - height / 2, width, height);
}

function drawBack(ctx, s, name, number) {
  const text = name.toUpperCase();
  let size = (number ? 0.11 : 0.16) * s;   // ohne Nummer steht der Name allein und etwas größer
  const font = () => { ctx.font = `400 ${size}px Anton, Impact, sans-serif`; };
  font();
  ctx.letterSpacing = `${0.008 * s}px`;
  while (ctx.measureText(text).width > 0.56 * s) { size *= 0.97; font(); }
  ctx.fillText(text, 0, -0.45 * s);
  ctx.letterSpacing = '0px';
  ctx.font = `400 ${0.56 * s}px Anton, Impact, sans-serif`;
  ctx.fillText(number, 0, -0.07 * s);
}

// ── Trikot ───────────────────────────────────────────────────────
const JERSEY_VERTEX = `
in vec3 aPosition, aNormal; in vec2 aLight, aEdge;
uniform float uTurn, uTime, uTilt, uSwing, uShift; uniform vec2 uScale;
out vec3 vRest, vRestNormal, vNormal, vView; out vec2 vLight, vEdge;
vec3 turn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, c*p.z - s*p.x); }
vec3 tilt(vec3 p) { float c = cos(uTilt), s = sin(uTilt); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }
void main() {
  float loose = smoothstep(.45, -1., aPosition.y);
  // Der Saum schwingt leicht und hinkt jeder Drehung etwas nach.
  float lag = loose*(uSwing + .02*sin(uTime*1.7));
  float wave = .010*loose*sin(aPosition.y*5. + aPosition.x*4. - uTime*2.6) + .005*sin(aPosition.y*7. + uTime*2.1)*smoothstep(.5, .72, abs(aPosition.x));
  // Auslenkung hängt nur vom Ort ab, damit doppelte Stofflagen zusammenbleiben.
  vec3 p = tilt(turn(aPosition + vec3(.4, 0., 1.)*wave, uTurn + lag));
  vNormal = tilt(turn(aNormal, uTurn + lag));
  vRest = aPosition; vRestNormal = aNormal; vLight = aLight; vEdge = aEdge*${(60 * .00255).toFixed(4)};
  vec3 eye = vec3(0., 0., 5.6);
  vView = eye - p;
  float w = (eye.z - p.z)/eye.z;
  // Perspektive wie von der Bildmitte aus gesehen, die Zeichenfläche folgt aber der Trikotmitte.
  gl_Position = vec4((p.xy + vec2(0., uShift*(1. - w)))*uScale, -p.z*.2*w, w);
}`;

const JERSEY_FRAGMENT = `
in vec3 vRest, vRestNormal, vNormal, vView; in vec2 vLight, vEdge;
uniform sampler2D uFront, uBack; uniform float uAlpha; uniform vec3 uKit;   // uKit: bisheriges Trikot, nächstes Trikot (0 Feld, 1 Tor, 2 Trainer), Fortschritt
out vec4 color;
float hash(vec2 p) { p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float line(float d, float w) { float f = fwidth(d); return (1. - smoothstep(w, w + f*1.5, abs(d)))*min(1., w*3./f); }
float disc(vec2 p, float r) { float d = length(p), f = fwidth(d); return 1. - smoothstep(r - f, r + f, d); }
void main() {
  vec3 N = normalize(vNormal), V = normalize(vView);
  bool inner = !gl_FrontFacing;
  if (inner) N = -N;

  float ax = abs(vRest.x), collar = vEdge.x, hem = vEdge.y;
  // Das nächste Trikot wischt beim Wechsel von oben nach unten über das bisherige.
  float border = vRest.y + vRest.x*.25 - mix(1.25, -1.35, uKit.z);
  float wiped = smoothstep(0., fwidth(border), border);
  float keeper = mix(step(abs(uKit.x - 1.), .5), step(abs(uKit.y - 1.), .5), wiped);
  float coach = mix(step(abs(uKit.x - 2.), .5), step(abs(uKit.y - 2.), .5), wiped);
  vec3 base = pow(mix(mix(vec3(1., .262, .02), vec3(.67, .98, .07), keeper), vec3(.63, .635, .65), coach), vec3(2.2));
  vec2 uv = vec2(vRest.x/1.4 + .5, (.9 - vRest.y)/1.9);
  vec4 front = texture(uFront, uv), back = texture(uBack, vec2(1. - uv.x, uv.y));
  float print = mix(back.a, front.a, smoothstep(-.1, .1, vRestNormal.z))*step(ax, .42);

  // Weiße Punkte entlang der Außenseite des Ärmels.
  vec2 arm = vec2((.50 - vRest.y)/.93, vRest.z + .015);
  float dots = disc(arm, .034) - disc(arm - vec2(.004, 0.), .014);
  dots += disc(arm - vec2(.088, 0.), .024) + disc(arm - vec2(.162, 0.), .022)
        + disc(arm - vec2(.232, 0.), .020) + disc((arm - vec2(.297, 0.))*vec2(.75, 1.), .014);
  dots *= (1. - coach)*step(.47, ax)*step(.2, vRestNormal.x*sign(vRest.x));
  // Schwarze Balken des Torwarttrikots laufen vom Kragen über die Schulter den Ärmel hinab.
  float along = dot(vec2(ax, -vRest.y), normalize(vec2(.62, .78)))/.062, fine = fwidth(along);
  float bars = smoothstep(.25 - fine, .25 + fine, abs(fract(along) - .5));
  bars *= 1. - smoothstep(.066, .070, abs(vRest.z + .015));
  bars *= smoothstep(.25, .35, dot(vRestNormal, normalize(vec3(sign(vRest.x)*.62, .78, 0.))))*step(.06, collar)*step(.07, hem);
  bars *= max(step(.53, ax), step(.35, vRest.y));   // nicht auf die Seiten des Rumpfs
  bars = max(bars, 1. - smoothstep(.046, .048, collar));
  print = clamp(max(print, mix(dots, bars, keeper)), 0., 1.);
  float darkInk = keeper + coach;
  vec3 ink = mix(vec3(.95), vec3(.012), darkInk);
  if (inner) print = 0.;

  float seam = clamp(line(collar - .046, .0022) + line(hem - .052, .0018)*.8, 0., 1.);

  // Feines Strickbild; der Kragen ist gerippt. Beides verschwindet mit der Entfernung.
  vec2 cell = vec2(abs(vRestNormal.z) > .5 ? vRest.x : vRest.z, vRest.y)*vec2(190., 150.);
  float near = 1. - smoothstep(.35, 1., max(fwidth(cell.x), fwidth(cell.y)));
  float weave = 1. + near*(.12 + .30*coach)*(hash(floor(cell)) - .5)*(1. - print*.7);
  float angle = atan(vRest.x, vRest.z + .06)*64.;
  weave *= 1. - .10*step(collar, .046)*(1. - smoothstep(.4, 1.6, fwidth(angle)))*(.5 + .5*sin(angle));

  // Studiolicht: großes weiches Hauptlicht links oben, Streiflicht von rechts hinten.
  vec3 key = normalize(vec3(-.72, .50, .62)), side = normalize(vec3(.95, .25, .12));
  float k = clamp(dot(N, key)*.90 + .10, 0., 1.);
  float diffuse = k*k*(1.6 - .6*k);
  float graze = pow(clamp(dot(N, side), 0., 1.), 1.6);
  float facing = clamp(dot(N, V), 0., 1.);
  float fuzz = pow(1. - facing, 3.5);
  float sheen = pow(clamp(dot(N, normalize(key + V)), 0., 1.), 9.);
  float open = inner ? vLight.y : vLight.x;
  open = open*open;

  vec3 cloth = mix(base, ink, print)*weave*(1. - .36*seam);
  vec3 light = vec3(1.50, 1.44, 1.36)*diffuse*mix(.30, 1., open)
             + (vec3(.42, .40, .42)*graze + vec3(.085, .085, .10)*(.9 + .5*N.y))*open;
  vec3 lit = cloth*light + mix(mix(base, vec3(1.), .25), vec3(.25), print*darkInk)*(sheen*.06 + fuzz*.10*(diffuse + graze))*open;
  if (inner) lit = base*weave*(.02 + .55*open)*(.55 + .45*facing);
  lit = lit/(1. + lit*.18);
  vec3 shade = pow(lit, vec3(1./2.2));
  shade += (hash(gl_FragCoord.xy) - .5)*.022;
  color = vec4(clamp(shade, 0., 1.)*uAlpha, uAlpha);
}`;

// So weit reicht das Trikot samt Schwung und Perspektive, in halben Trikothöhen ab der Mitte.
const REACH = {x:.95, y:1.2};

// mesh: Binärdatei aus scripts/trikot-mesh.mjs (16 Byte je Punkt, danach 16-Bit-Indizes).
export function createJersey(canvas, {name, number, crest, mesh}) {
  const gl = canvas.getContext('webgl2', {alpha:true, antialias:true, premultipliedAlpha:true});
  if (!gl) return null;
  const {program:shader, uniforms} = program(gl, JERSEY_VERTEX, JERSEY_FRAGMENT);
  const [points, count] = new Uint32Array(mesh, 0, 2);
  gl.useProgram(shader);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(mesh, 8, points * 16), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh, 8 + points * 16, count), gl.STATIC_DRAW);
  [['aPosition', 3, gl.SHORT, 0], ['aLight', 2, gl.UNSIGNED_BYTE, 6], ['aNormal', 3, gl.BYTE, 8], ['aEdge', 2, gl.UNSIGNED_BYTE, 12]].forEach(([attribute, size, type, offset]) => {
    const location = gl.getAttribLocation(shader, attribute);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, type, true, 16, offset);
  });

  const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
  [(ctx, s) => drawFront(ctx, s, crest), (ctx, s) => drawBack(ctx, s, name, number)].forEach((draw, unit) => {
    const source = printCanvas(draw);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisotropic) gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  });
  gl.uniform1i(uniforms.uFront, 0);
  gl.uniform1i(uniforms.uBack, 1);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);

  // Rücken neu bedrucken: gleiche Textur, anderer Name und andere Nummer.
  let printed = `${name}|${number}`;
  function printBack(next) {
    const key = `${next.name}|${next.number}`;
    if (key === printed) return;
    printed = key;
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, printCanvas((ctx, s) => drawBack(ctx, s, next.name, next.number)));
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  // height: Lage der Trikotmitte über der Bildmitte, in Bildschirmhöhen.
  // largest: größte vorkommende halbe Trikothöhe; danach richtet sich die Zeichenfläche, damit sie nicht ständig ihre Größe ändert.
  return ({turn, time, alpha = 1, unit, largest, height = 0, swing = 0, kit = [0, 0, 0], print = {name, number}}) => {
    // Ganz aus dem Bild (Album, Impressionen): Die geglättete Zeichenfläche ist der größte Speicherposten der Seite.
    if (Math.abs(height) - unit * 1.15 > .5) { if (canvas.width > 1) canvas.width = canvas.height = 1; return; }
    const {clientWidth:stageWidth, clientHeight:stageHeight} = canvas.parentElement;
    const high = Math.round(largest * REACH.y * 2 * stageHeight), wide = Math.min(stageWidth, Math.round(largest * REACH.x * 2 * stageHeight));
    if (canvas.clientWidth !== wide || canvas.clientHeight !== high) { canvas.style.width = `${wide}px`; canvas.style.height = `${high}px`; }
    canvas.style.transform = `translate(${(stageWidth - wide) / 2}px, ${((.5 - height) * stageHeight - high / 2).toFixed(2)}px)`;
    fit(canvas, Math.min(devicePixelRatio || 1, 2));
    printBack(print);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (alpha <= 0) return;
    // unit: halbe Trikothöhe in Bildschirmhöhen.
    gl.uniform2f(uniforms.uScale, unit * 2 * stageHeight / wide, unit * 2 * stageHeight / high);
    gl.uniform1f(uniforms.uTurn, turn);
    gl.uniform1f(uniforms.uTime, time);
    gl.uniform1f(uniforms.uTilt, 0.07);
    gl.uniform1f(uniforms.uSwing, swing);
    gl.uniform1f(uniforms.uShift, height / unit);
    gl.uniform1f(uniforms.uAlpha, alpha);
    gl.uniform3f(uniforms.uKit, ...kit);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  };
}

// ── Stoff ────────────────────────────────────────────────────────
const CLOTH_FRAGMENT = `
uniform vec2 uSize, uCrestSize; uniform float uTime, uStripe, uOpen, uBand; uniform sampler2D uCrest;
uniform sampler2D uHome, uAway; uniform vec4 uBadges; uniform vec2 uBadgeAlpha;   // Bilder im Stoff: Abstand zur Mitte (x, y), Größe, Faltenwurf; Deckkraft links, rechts
out vec4 color;
float hash(vec2 p) { p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
// Schräg gezogene, langsam wandernde Faltenhöhe.
float height(vec2 p) {
  vec2 q = mat2(.80, .60, -.60, .80)*p;
  vec2 warp = vec2(noise(q*.9 + uTime*.10), noise(q*.9 + 7.3 - uTime*.08));
  vec2 r = vec2(q.x*.55, q.y*2.1) + (warp - .5)*1.7;
  float h = noise(r + vec2(-uTime*.22, uTime*.34))*.62;
  h += noise(r*vec2(1.5, 2.2) + vec2(uTime*.2, uTime*.46) + 11.)*.24;
  return h + noise(r*vec2(2.4, 4.3) + 23. + uTime*.3)*.075;
}
void main() {
  vec2 px = gl_FragCoord.xy, p = px/uSize.y*2.2;
  // Hintergrund der Bühne: oben in der Mitte etwas heller. Hier statt im CSS, das spart eine bildschirmgroße Ebene.
  vec2 middle = uSize*vec2(.5, .55);
  vec3 ground = mix(vec3(.1137, .0863, .0784), vec3(.0706, .0549, .0510), min(1., length(px - middle)/(.7*length(middle)))) + (hash(px) - .5)*.004;
  // Band wischt von oben nach unten auf, danach öffnet sich der Stoff zur Seite.
  float wipe = step(1. - uStripe, px.y/uSize.y);
  float reach = mix(uBand, uSize.x*.5 + 2., uOpen);
  float alpha = wipe*(1. - smoothstep(reach - 1., reach + 1., abs(px.x - uSize.x*.5)));
  float x = (px.x - uSize.x*.5)/uBand;           // -1 … 1 innerhalb des Streifenbands
  float edge = fwidth(x);
  if (alpha <= 0. || uStripe <= 0.) { color = vec4(ground, 1.); return; }
  float e = .012, h = height(p);
  vec3 N = normalize(vec3(h - height(p + vec2(e, 0.)), h - height(p + vec2(0., e)), e*1.15));
  float light = clamp(dot(N, normalize(vec3(-.5, .62, .6))), 0., 1.);
  float shine = pow(clamp(dot(N, normalize(vec3(-.36, .46, .95))), 0., 1.), 14.);

  float band = 1. - smoothstep(1. - edge, 1. + edge, abs(x));
  vec3 dark = vec3(.170, .138, .128);
  vec3 stripe = mix(vec3(.93, .27, .035), vec3(.012), smoothstep(-edge, edge, x));
  // Übergroßes Wappen, weich in den Stoff gewebt: Es verzieht sich mit den Falten.
  vec2 ripple = N.xy*.018 + (h - .45)*vec2(.05, -.05);
  vec2 crestUv = (px - uSize*vec2(.5, .5))/uCrestSize + ripple;
  crestUv = vec2(crestUv.x + .5, .5 - crestUv.y);
  bool away = px.x > uSize.x*.5;
  float badgeAlpha = away ? uBadgeAlpha.y : uBadgeAlpha.x;
  float crest = textureLod(uCrest, crestUv, 2.).a*(1. - badgeAlpha);
  dark = mix(dark, vec3(.46, .365, .325), crest*.6);
  // Farbige Bilder links und rechts: Vereinswappen oder Seitenprofil (Farben mit Deckkraft vormultipliziert).
  vec3 glow = vec3(0.);
  if (badgeAlpha > 0.) {
    vec2 uv = (px - uSize*.5 - vec2(away ? uBadges.x : -uBadges.x, uBadges.y))/uBadges.z + ripple*uBadges.w;
    uv = vec2(uv.x + .5, .5 - uv.y);
    vec4 badge = (away ? textureLod(uAway, uv, 1.5) : textureLod(uHome, uv, 1.5))*badgeAlpha*.7;
    dark = dark*(1. - badge.a) + badge.rgb;
    // Grundhelligkeit, damit tiefe Falten nichts verschlucken; Gesichter brauchen mehr davon.
    glow = badge.rgb*(1. - band)*mix(.42, .14, uBadges.w);
  }
  vec3 cloth = mix(dark, stripe, band);
  vec3 lit = cloth*(.10 + 1.25*light*light) + mix(vec3(.11, .085, .075)*(1. + crest*.8), vec3(.10), band)*shine + vec3(.030, .023, .020)*crest*(1. - band) + glow;
  color = vec4(mix(ground, lit, alpha), 1.);
}`;

// Vereinswappen als Umriss mit ausgesparten Streifen, nachgezeichnet im Raster 900 × 900.
const CREST = {
  size:512, box:960, left:20, top:5,
  path:'M201 104Q455 230 708 106C770 190 814 300 814 410C814 560 760 640 690 712C630 770 540 820 474 866Q458 872 442 866C360 818 270 775 205 712C140 648 108 570 108 482C190 478 228 440 228 386C228 330 190 292 120 292Z'
    + 'M262 160V690Q300 735 346 766L340 188Q298 178 262 160ZM460 210V838Q530 800 572 757V196Q520 208 460 210ZM697 158V656C745 600 776 510 776 410C776 310 745 225 697 158Z',
};
function crestCanvas() {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.width = canvas.height = CREST.size;
  ctx.scale(CREST.size / CREST.box, CREST.size / CREST.box);
  ctx.translate(CREST.left, -CREST.top);
  ctx.fillStyle = '#fff';
  ctx.fill(new Path2D(CREST.path), 'evenodd');
  return canvas;
}

// Vereinswappen mittig in ein Quadrat, mit Rand, damit am Texturrand nichts verschmiert.
let sharedBadge;
function badgeCanvas(image) {
  const canvas = sharedBadge ??= document.createElement('canvas'), size = canvas.width = canvas.height = 512;
  const scale = size * .94 / Math.max(image.naturalWidth, image.naturalHeight);
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  return canvas;
}

export function createCloth(canvas) {
  const gl = canvas.getContext('webgl2', {alpha:true, antialias:false, premultipliedAlpha:true});
  if (!gl) return null;
  const {program:shader, uniforms} = program(gl, 'in vec2 aCorner; void main() { gl_Position = vec4(aCorner, 0., 1.); }', CLOTH_FRAGMENT);
  gl.useProgram(shader);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(shader, 0, 'aCorner');
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const texture = source => {
    const id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return id;
  };
  texture(crestCanvas());
  gl.uniform1i(uniforms.uHome, 1);
  gl.uniform1i(uniforms.uAway, 2);
  const badgeTextures = new Map(), MAX_BADGES = 6;   // mehr bleiben nicht im Grafikspeicher
  let shownBadges = null;
  function bindBadges(images) {
    if (images === shownBadges) return;
    shownBadges = images;
    images.forEach((image, side) => {
      if (!image) return;
      gl.activeTexture(gl.TEXTURE1 + side);
      const known = badgeTextures.get(image) || texture(badgeCanvas(image));
      badgeTextures.delete(image); badgeTextures.set(image, known);   // zuletzt benutzt steht hinten
      gl.bindTexture(gl.TEXTURE_2D, known);
    });
    for (const [image, old] of badgeTextures) {
      if (badgeTextures.size <= MAX_BADGES) break;
      gl.deleteTexture(old); badgeTextures.delete(image);
    }
  }

  // badges: geladene Bilder [links, rechts] (auch null), badgeAlpha blendet sie statt des eigenen Wappens ein.
  // profile: rechts steht ein Kind im Seitenprofil statt eines Wappens.
  return ({time, stripe, open, badges, badgeAlpha = 0, profile = false}) => {
    fit(canvas, 1);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.uSize, canvas.width, canvas.height);
    // Das Wappen füllt die Höhe, auf schmalen Displays die Breite.
    const crest = Math.min(canvas.height * 1.36, canvas.width * 1.36);
    gl.uniform2f(uniforms.uCrestSize, crest, crest);
    if (badges) bindBadges(badges);
    gl.uniform2f(uniforms.uBadgeAlpha, badges?.[0] ? badgeAlpha : 0, badges?.[1] ? badgeAlpha : 0);
    // Querformat: groß neben dem Trikot. Hochformat: unter den Ziffern, beiderseits des Streifens.
    const {width, height} = canvas, portrait = width < height * .8;
    if (profile) {
      const size = portrait ? width * 1.15 : Math.min(height * 1.35, width * .85);
      gl.uniform4f(uniforms.uBadges, width * (portrait ? .31 : .32), (portrait ? .02 : .42) * height - size / 2, size, .35);
    } else if (portrait) gl.uniform4f(uniforms.uBadges, width * .29, -height * .16, width * .5, 1);
    else gl.uniform4f(uniforms.uBadges, Math.min(width * .3, height * .56), 0, Math.min(height * .92, width * .5), 1);
    gl.uniform1f(uniforms.uTime, time);
    gl.uniform1f(uniforms.uStripe, stripe);
    gl.uniform1f(uniforms.uOpen, open);
    gl.uniform1f(uniforms.uBand, Math.min(canvas.height * 0.105, canvas.width * 0.13));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
