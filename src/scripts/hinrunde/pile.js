// Haufen loser Sticker, auf dem das Album liegt: Händeweise auf den Tisch geworfen, bis der Bildschirm voll ist.
// Alles in em (1/40 Albumseite), gemessen ab der linken oberen Ecke des Albums. Liegende Sticker bleiben in einer
// festen Textur, nur die fliegenden werden je Bild neu gezeichnet.
const CARD = {width:11.1, height:15.4, pad:1.6}, STEP = {x:7, y:9};
const HANDFULS = 8, HANDFUL_GAP = 115, SPREAD = 190, FLIGHT = 430;   // Millisekunden
const MAX_PIXELS = Math.min(screen.width, screen.height) < 700 ? 2.6e6 : 6.5e6;   // auf dem Handy sparsam: Safari beendet Seiten, die zu viel Speicher belegen
const COLOURS = [['#fff3dd', '#ffc98f', '#eb6230'], ['#eb6230', '#ffb027', '#f7f2ea'], ['#2a1c15', '#eb6230', '#ffb027'], ['#ffb027', '#fff3dd', '#17110f']];

// Fester Zufall: Der Haufen sieht bei jedem Besuch gleich aus.
function randomFrom(seed) {
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function drawCard({image, number, name}, [light, accent, ink], scale) {
  const {width:w, height:h, pad} = CARD, inset = .42, canvas = document.createElement('canvas'), context = canvas.getContext('2d');
  canvas.width = (w + 2 * pad) * scale; canvas.height = (h + 2 * pad) * scale;
  context.setTransform(scale, 0, 0, scale, pad * scale, pad * scale);
  context.shadowColor = '#000c'; context.shadowBlur = 1.1 * scale;
  context.fillStyle = '#fff';
  context.beginPath(); context.roundRect(0, 0, w, h, .5); context.fill();
  context.shadowColor = 'transparent';
  context.save();
  context.beginPath(); context.rect(inset, inset, w - 2 * inset, h - 2 * inset); context.clip();
  context.fillStyle = light; context.fillRect(0, 0, w, h);
  context.fillStyle = accent; context.beginPath(); context.moveTo(w, h * .3); context.lineTo(w, h); context.lineTo(0, h); context.lineTo(0, h * .62); context.fill();
  context.fillStyle = ink; context.font = '4px Anton, sans-serif'; context.fillText(number, 1, 4.6);
  const side = w - 2 * inset, ratio = image.naturalHeight / image.naturalWidth;
  if (image.src.startsWith('data:')) context.drawImage(image, 3.2, 3.4, 7, 7 * ratio);
  else context.drawImage(image, inset, h - 2.6 - side, side, side * ratio);
  context.fillStyle = '#17110f'; context.fillRect(0, h - 2.7, w, 2.7);
  context.fillStyle = '#f7f2ea'; context.font = '1.5px Anton, sans-serif'; context.fillText(name, 1, h - 1);
  // Glanz der Folie, dann abdunkeln, damit das Album vorne steht.
  const gloss = context.createLinearGradient(0, 0, w, h * .8);
  gloss.addColorStop(0, '#fff6'); gloss.addColorStop(.34, '#fff1'); gloss.addColorStop(.35, '#fff0');
  context.fillStyle = gloss; context.fillRect(0, 0, w, h);
  context.restore();
  context.globalCompositeOperation = 'source-atop';
  context.fillStyle = 'rgba(14, 9, 7, .4)'; context.fillRect(-pad, -pad, w + 2 * pad, h + 2 * pad);
  return canvas;
}

// coveredArea liefert den Ausschnitt der Tischebene, den der Bildschirm im Lauf der Animation zeigt, und 1em in Pixeln.
export function createPile(album, coveredArea) {
  const [resting, flying] = album.querySelectorAll('.album-pile'), images = [...album.querySelectorAll('.slot:not(.is-wide, .is-crest) .sticker img')];
  const lying = resting.getContext('2d'), moving = flying.getContext('2d');
  let area, em, scale, sprites = [], spots = [], run = 0, filled = false, prepared = '';

  const loaded = () => Promise.race([
    Promise.all(images.map(image => image.getAttribute('src') && image.complete && image.naturalWidth ? null : new Promise(done => image.addEventListener('load', done, {once:true})))),
    new Promise(done => setTimeout(done, 1500)),
  ]).then(() => document.fonts.ready);

  // Aufwendig, deshalb nur einmal je Bildschirmgröße und möglichst schon vor dem Wurf.
  function prepare() {
    const size = `${album.parentElement.clientWidth}x${album.parentElement.clientHeight}`;
    if (size === prepared) return;
    prepared = size;
    area = coveredArea();
    em = area.em;
    scale = Math.min(em * Math.min(devicePixelRatio, 2), Math.sqrt(MAX_PIXELS / (area.width * area.height)));
    sprites = images.filter(image => image.getAttribute('src') && image.complete && image.naturalWidth).flatMap((image, i) => {
      const sticker = image.parentElement, number = sticker.querySelector('i').textContent;
      const card = {image, number:/^\d+$/.test(number) ? number : '', name:sticker.querySelector('p b').textContent};
      return [drawCard(card, COLOURS[i % 4], scale), drawCard(card, COLOURS[(i + 2) % 4], scale)];
    });
    // Raster mit Versatz, rundum eine Reihe über den Rand hinaus: So bleibt keine Ecke frei.
    const random = randomFrom(1927);
    spots = [];
    for (let y = -STEP.y / 2; y < area.height + STEP.y; y += STEP.y) for (let x = -STEP.x / 2; x < area.width + STEP.x; x += STEP.x) {
      spots.push({x:x + (random() - .5) * 3.4, y:y + (random() - .5) * 3.4, angle:(random() - .5) * 2.1, spin:(random() - .5) * 5, order:random(), late:random()});
    }
    spots.sort((a, b) => a.order - b.order);
    // Jede Handvoll kommt vom vorderen Tischrand, abwechselnd von links und rechts.
    spots.forEach((spot, i) => {
      const handful = Math.floor(i / spots.length * HANDFULS);
      spot.sprite = sprites[i * 7 % sprites.length];
      spot.start = handful * HANDFUL_GAP + spot.late * SPREAD;
      spot.from = {x:area.width * (handful % 2 ? .78 : .22), y:area.height + 14};
    });
  }

  // Große Leinwände gibt es nur, solange sie gebraucht werden; das Setzen der Größe leert sie auch.
  function open(canvas) {
    canvas.width = area.width * scale; canvas.height = area.height * scale;
    // Kleiner angelegt und per CSS vergrößert: Safari zeichnet die Ebene sonst in voller Displayauflösung statt in der der Leinwand.
    const zoom = Math.max(1, devicePixelRatio * em / scale);
    Object.assign(canvas.style, {display:'', left:`${area.x}em`, top:`${area.y}em`, width:`${area.width / zoom}em`, height:`${area.height / zoom}em`, transform:`translateZ(-2px) scale(${zoom})`});
  }
  const close = canvas => { canvas.width = canvas.height = 1; canvas.style.display = 'none'; };

  function place(context, spot, height = 0, x = spot.x, y = spot.y, angle = spot.angle) {
    if (!spot.sprite) return;
    const size = scale * (1 + height * 1.1), {width:w, height:h, pad} = CARD;
    if (height > 0) {
      // Der Schatten bleibt auf dem Tisch und läuft beim Landen mit dem Sticker zusammen.
      context.setTransform(scale, 0, 0, scale, (x + height * 5) * scale, (y + height * 9) * scale);
      context.rotate(angle);
      context.fillStyle = `rgba(0, 0, 0, ${.32 * (1 - height * .7)})`; context.fillRect(-w / 2, -h / 2, w, h);
    }
    context.setTransform(size, 0, 0, size, x * scale, y * scale);
    context.rotate(angle);
    context.drawImage(spot.sprite, -w / 2 - pad, -h / 2 - pad, w + 2 * pad, h + 2 * pad);
  }

  const wipe = context => { context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, context.canvas.width, context.canvas.height); };

  // Liegt der Haufen, sind die einzelnen Sticker überflüssig.
  const forget = () => { sprites.forEach(canvas => { canvas.width = canvas.height = 0; }); sprites = []; spots = []; prepared = ''; };

  async function fill() {
    const mine = ++run;
    filled = true;
    await loaded();
    if (mine !== run) return;
    prepare(); open(resting); close(flying);
    spots.forEach(spot => place(lying, spot));
    forget();
  }

  async function toss() {
    const mine = ++run;
    filled = true;
    await loaded();
    if (mine !== run) return;
    prepare(); open(resting); open(flying);
    const begin = performance.now();
    let waiting = spots.slice();
    const step = now => {
      if (mine !== run) return;
      const time = now - begin;
      wipe(moving);
      waiting = waiting.filter(spot => {
        const t = (time - spot.start) / FLIGHT;
        if (t >= 1) { place(lying, spot); return false; }
        if (t > 0) {
          const way = 1 - Math.pow(1 - t, 2.4);
          place(moving, spot, Math.sin(Math.PI * Math.min(1, .3 + t * .7)), spot.from.x + (spot.x - spot.from.x) * way, spot.from.y + (spot.y - spot.from.y) * way, spot.angle + spot.spin * (1 - way));
        }
        return true;
      });
      if (waiting.length) requestAnimationFrame(step); else { close(flying); forget(); }
    };
    requestAnimationFrame(step);
  }

  function clear() { run++; filled = false; close(resting); close(flying); }

  images[0]?.addEventListener('load', () => loaded().then(() => { if (!filled) prepare(); }), {once:true});

  close(resting); close(flying);
  let timer = 0;
  new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(() => { if (filled) fill(); }, 200); }).observe(album.parentElement);
  // Oberkante des sichtbaren Tischs in em: So weit muss das Album rutschen, bis es aus dem Bild ist.
  return {toss, fill, clear, top:() => area?.y ?? -60, duration:HANDFULS * HANDFUL_GAP + SPREAD + FLIGHT};
}
