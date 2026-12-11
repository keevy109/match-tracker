// Pinselschrift, die sich Strich für Strich selbst schreibt. Die Buchstaben sind
// eigene Strichfolgen (x nach rechts, y nach unten, Höhe 1), keine Schriftart.
const GLYPHS = {
  S:{w:.74, s:[[[.72,.10],[.48,-.02],[.16,.08],[.10,.30],[.38,.46],[.66,.62],[.58,.90],[.28,1.02],[-.02,.88]]]},
  V:{w:.76, s:[[[.02,.02],[.18,.46],[.34,1.0]],[[.80,-.06],[.58,.42],[.34,1.02]]]},
  B:{w:.66, s:[[[.12,.0],[.10,.5],[.06,1.02]],[[-.04,.06],[.36,-.03],[.60,.16],[.46,.40],[.14,.48]],[[.14,.48],[.54,.50],[.68,.74],[.44,.98],[-.02,1.0]]]},
  E:{w:.58, s:[[[.12,.02],[.08,.5],[.06,.98]],[[.06,.04],[.34,.0],[.62,.0]],[[.08,.50],[.30,.47],[.50,.47]],[[.04,.98],[.32,.96],[.62,.92]]]},
  R:{w:.66, s:[[[.12,.0],[.09,.5],[.04,1.02]],[[-.02,.06],[.38,-.03],[.62,.18],[.44,.44],[.12,.52]],[[.26,.50],[.46,.74],[.72,1.02]]]},
  G:{w:.74, s:[[[.70,.12],[.46,-.02],[.14,.18],[.04,.58],[.24,.96],[.54,.94],[.68,.72],[.68,.56]],[[.40,.56],[.60,.54],[.84,.52]]]},
  H:{w:.68, s:[[[.10,.0],[.08,.5],[.04,1.02]],[[.66,-.02],[.63,.5],[.62,1.02]],[[.04,.54],[.34,.49],[.70,.47]]]},
  A:{w:.72, s:[[[.40,-.02],[.22,.46],[-.02,1.02]],[[.38,-.02],[.54,.48],[.70,1.02]],[[.10,.66],[.34,.62],[.64,.62]]]},
  U:{w:.68, s:[[[.08,.0],[.05,.5],[.14,.90],[.38,1.0],[.58,.82],[.64,.4],[.66,-.02]]]},
  N:{w:.72, s:[[[.10,1.02],[.10,.5],[.12,.0]],[[.12,.0],[.38,.5],[.64,1.0]],[[.64,1.0],[.67,.5],[.72,-.06]]]},
};
const GLYPH_DELAY = .15, STROKE_TIME = .34, BRISTLES = 26;

const random = seed => { const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
// Weiches Rauschen entlang des Strichs, damit Borsten in Schüben aussetzen.
const grain = (seed, t) => { const i = Math.floor(t), f = t - i; return random(seed + i) * (1 - f) + random(seed + i + 1) * f; };

function curve(points) {
  const at = i => points[Math.max(0, Math.min(points.length - 1, i))];
  const path = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let n = 0; n < 24; n++) {
      const t = n / 24, t2 = t * t, t3 = t2 * t;
      path.push([0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)));
    }
  }
  path.push(points.at(-1));
  return path;
}

// Striche eines Worts bei Schrifthöhe 1, mit Startzeit in Sekunden.
function layout(word, gap, salt) {
  const strokes = [];
  let x = 0, start = 0;
  [...word].forEach((letter, column) => {
    const glyph = GLYPHS[letter], wobble = (random(salt + column) - .5) * .09;
    glyph.s.forEach((points, n) => strokes.push({
      seed:(salt + strokes.length) * 97 + 13, start:start + n * STROKE_TIME * .55,
      path:curve(points.map(([px, py]) => [x + px - (py - .5) * .12, wobble + py])),
    }));
    x += glyph.w + gap;
    start += GLYPH_DELAY;
  });
  return {strokes, width:x - gap, duration:Math.max(...strokes.map(stroke => stroke.start)) + STROKE_TIME};
}

// box(breite, höhe) liefert den Rahmen des Worts in der Bühne, in Pixeln: {x, y, width, height}.
// Die Leinwand ist nur ein Streifen rund um diesen Rahmen, nicht die ganze Bühne.
// Das Wort füllt die Breite; fehlt Höhe, wird es schmaler, nie umgebrochen.
export function createLettering(canvas, {word, gap = .3, salt = 0, box}) {
  const ctx = canvas.getContext('2d');
  const {strokes, width, duration} = layout(word, gap, salt);
  let drawn = [], key = '', latest = 0;
  const draw = seconds => {
    const density = Math.min(devicePixelRatio || 1, 2);
    const {clientWidth:width0, clientHeight:height0} = canvas.parentElement, w = Math.round(width0 * density);
    const frame = box(w, height0 * density), space = frame.height * .25, above = Math.max(0, Math.floor(frame.y - space));
    const h = Math.ceil(frame.y + frame.height + space) - above;
    // Neue Größe oder zurückgestellte Uhr: Leinwand leeren und von vorn schreiben.
    if (key !== `${w}x${h}` || seconds < latest) { key = `${w}x${h}`; canvas.width = w; canvas.height = h; canvas.style.top = `${above / density}px`; canvas.style.height = `${h / density}px`; drawn = strokes.map(() => 0); }
    latest = seconds;
    // Auf schmalen Displays werden die Buchstaben höher als breit, damit sie kräftig bleiben.
    const tall = Math.min(frame.height, frame.width / width * 1.75), wide = Math.min(frame.width / width, tall);
    const ox = frame.x + (frame.width - width * wide) / 2, oy = frame.y - above + (frame.height - tall) / 2;
    const brush = Math.sqrt(tall * wide) * .165;
    ctx.strokeStyle = '#f6f1e8';
    ctx.lineCap = 'round';
    strokes.forEach((stroke, i) => {
      const raw = Math.min(1, Math.max(0, (seconds - stroke.start) / STROKE_TIME));
      const count = stroke.path.length - 1, end = Math.floor((1 - Math.pow(1 - raw, 2)) * count);
      if (end <= drawn[i]) return;
      for (let b = 0; b < BRISTLES; b++) {
        const across = b / (BRISTLES - 1) * 2 - 1;
        const edge = Math.abs(across);
        ctx.lineWidth = brush / BRISTLES * (1.5 + random(stroke.seed + b));
        ctx.beginPath();
        for (let n = drawn[i]; n < end; n++) {
          const along = n / count;
          // Zum Strichende und am Rand geht dem Pinsel die Farbe aus.
          const dry = .05 + .20 * edge * edge + .62 * Math.pow(along, 3.2) * (.35 + .65 * random(stroke.seed + b * 3));
          if (grain(stroke.seed + b * 41, along * 11) < dry) continue;
          const p = stroke.path[n], q = stroke.path[n + 1];
          const before = stroke.path[Math.max(0, n - 2)], after = stroke.path[Math.min(count, n + 3)];
          const angle = Math.atan2((after[1] - before[1]) * tall, (after[0] - before[0]) * wide);
          const press = brush * .5 * (.82 + .18 * Math.sin(Math.PI * Math.min(1, along * 1.2)));
          const nx = -Math.sin(angle) * across * press, ny = Math.cos(angle) * across * press;
          ctx.moveTo(ox + p[0] * wide + nx, oy + p[1] * tall + ny);
          ctx.lineTo(ox + q[0] * wide + nx, oy + q[1] * tall + ny);
        }
        ctx.stroke();
      }
      drawn[i] = end;
    });
  };
  // Nicht mehr zu sehen: Speicher freigeben. Beim nächsten draw() entsteht die Schrift in einem Zug neu.
  const release = () => { if (key) { key = ''; canvas.width = canvas.height = 1; } };
  return {draw, release, duration};
}
