// Sammelalbum: klappt beim Scrollen auf, klebt die Sticker ein und blättert einmal um.
// Das Buch liegt schräg auf dem Stoff. Zwei Blätter drehen sich um den Bund: Umschlag | Seite 1, Seite 2 | Seite 3; Seite 4 liegt fest rechts.
import { createPile } from './pile.js';

const POSITIONS = {TW:'Tor', AB:'Abwehr', MF:'Mittelfeld', ST:'Sturm'};
const PAGE_1 = 6, PAGE_2 = 9;          // Kinder je Seite; der Rest kommt auf Seite 3
const STICKER_STEP = .15, STICKER_TIME = .34;   // Abstand und Dauer je Sticker, in Bildschirmhöhen

const clamp = value => Math.min(1, Math.max(0, value));
const ease = t => t * t * (3 - 2 * t);

const image = photo => `<img data-src="${photo.small}" data-original="${photo.original}" alt="" width="640" height="640">`;
function slot({number, name, label, photo, kind = ''}, escape) {
  return `<div class="slot ${kind}"><div class="slot-empty"><small>SSV</small><b>${escape(number)}</b><span>${escape(name)}</span></div>
    <div class="sticker"><i>${escape(number)}</i>${photo ? image(photo) : ''}<p><b>${escape(name)}</b><small>${escape(label)}</small></p></div></div>`;
}
const slogan = '<p class="album-slogan"><span>We are</span> Berghausen</p>';

export function buildAlbum(section, {players, coaches, photoOf, base, escape}) {
  const crest = `<img src="${base}icons/icon-512.png" alt="" width="512" height="512">`;
  const kids = players.map(player => slot({number:player.num, name:player.name, label:POSITIONS[player.position] || 'E-Jugend', photo:photoOf(player.photo)}, escape));
  const staff = coaches.map(coach => slot({number:'T', name:coach.name, label:coach.role || 'Trainer', photo:photoOf(coach.photo), kind:'is-coach'}, escape));
  // Papierkanten eines halben Buchs: unten, außen und am Rücken.
  const block = '<div class="sheet"></div><div class="sheet"></div><div class="edge is-bottom"></div><div class="edge is-outer"></div><div class="edge is-spine"></div>';
  const gloss = '<div class="gloss"><i></i></div>';
  const page = (number, content) => `<div class="page page-${number}">${content}${gloss}</div>`;
  section.querySelector('.album').innerHTML = `
    <canvas class="album-pile"></canvas><canvas class="album-pile"></canvas>
    <div class="book"><div class="album-shadow"></div>
    <div class="back"><div class="board"></div>${block}</div>
    ${page(4, `<div class="slot is-wide"><div class="slot-empty"><small>SSV</small><b>&nbsp;</b><span>Mannschaft</span></div><div class="sticker is-team"><img data-src="${base}uploads/hinrunde/mannschaftsfoto.webp" alt="" width="1400" height="788"></div></div>${staff.join('')}${slogan}`)}
    <div class="leaf">${page(2, kids.slice(PAGE_1, PAGE_1 + PAGE_2).join(''))}${page(3, kids.slice(PAGE_1 + PAGE_2).join('') + `<div class="slot is-crest"><div class="slot-empty"><small>SSV</small><b>&nbsp;</b><span>Wappen</span></div><div class="sticker is-foil">${crest}</div></div>`)}</div>
    <div class="leaf"><div class="board"></div>${block}<div class="page cover">${crest}<p class="cover-title">Sammelalbum</p>${gloss}</div>${page(1, slogan + kids.slice(0, PAGE_1).join(''))}</div></div>`;

  const album = section.querySelector('.album'), book = album.querySelector('.book'), [second, first] = album.querySelectorAll('.leaf'), last = album.querySelector('.page-4');
  const pages = Object.fromEntries(['cover', 'page-1', 'page-2', 'page-3', 'page-4'].map(name => [name, album.querySelector(`.${name}`)]));
  const stickersOf = number => [...album.querySelectorAll(`.page-${number} .sticker`)];
  // Ablauf in Bildschirmhöhen: aufklappen, Seite 1 und 2 füllen, umblättern, Seite 3 und 4 füllen.
  const stickers = [], turns = [], pans = [], marks = [0];
  let at = .6;
  const turn = leaf => { turns.push({leaf, start:at, time:.75}); pans.push({start:at, time:.75, to:1, wide:0}); at += .85; };
  const pan = () => { pans.push({start:at, time:.45, to:-1, wide:0}); at += .3; };
  const fill = number => { stickersOf(number).forEach(element => { stickers.push({element, start:at}); at += STICKER_STEP; }); at += STICKER_TIME; marks.push(at); };
  turn(first); fill(1); pan(); fill(2);
  turn(second); fill(3); pan(); fill(4);
  // Zum Schluss klappt das Buch zu und rutscht nach oben vom Tisch; der Blick steigt dabei senkrecht über den Haufen.
  at += .35;
  const closing = {start:at, time:.85}, exit = {start:at + 1, time:1.1};
  pans.push({...closing, to:-1, wide:-1});
  const length = exit.start + exit.time;
  section.dataset.hold = length.toFixed(2);
  section.dataset.marks = marks.map(mark => mark.toFixed(2)).join(' ');
  section.dataset.rest = '2.6 .9 .9 .9 1.6';   // zuerst, bis der Haufen geworfen und das Buch gelandet ist

  const single = matchMedia('(max-width: 700px), (max-aspect-ratio: 4/5)'), reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = 0, landed = 0;
  const partAt = (now, {start, time}) => { const t = clamp((now - start) / time); return reduced.matches ? Math.round(t) : t; };
  // Wie weit ein Blatt umgeschlagen ist (0 rechts, 1 links). Beim Zuklappen geht das innere Blatt knapp voraus.
  const opened = (now, i) => ease(partAt(now, turns[i])) * (1 - ease(partAt(now, {start:closing.start - i * .03, time:closing.time})));
  // Blick auf den Tisch: Geschlossen liegt der Umschlag mittig, auf schmalen Displays wandert er von Seite zu Seite.
  function view(now) {
    let side = -1;
    pans.forEach(item => {
      side += ((single.matches ? item.to : item.wide) - side) * ease(partAt(now, item));
    });
    const closed = 1 - opened(now, 0), slope = 1 - ease(partAt(now, exit));
    return {x:side * 25, y:-3, rotation:`rotateX(${((single.matches ? 26 : 34) * slope).toFixed(2)}deg) rotateY(${(16 * closed * slope).toFixed(2)}deg)`};
  }

  // Bildschirmecken auf die Tischebene zurückgerechnet, über alle Blickwinkel der Animation. Passt so für jedes Format.
  function coveredArea() {
    const depth = parseFloat(getComputedStyle(section).perspective), em = album.offsetWidth / 80;
    const centre = {x:album.offsetLeft + album.offsetWidth / 2 - section.clientWidth / 2, y:album.offsetTop + album.offsetHeight / 2 - section.clientHeight / 2};
    const xs = [], ys = [];
    for (let i = 0; i <= 60; i++) {
      const {x, y, rotation} = view(i / 60 * length), m = new DOMMatrix(rotation);
      const origin = [centre.x + x / 100 * album.offsetWidth, centre.y + y / 100 * album.offsetHeight, 0];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const right = [m.m11, m.m12, m.m13], down = [m.m21, m.m22, m.m23], normal = [m.m31, m.m32, m.m33];
      for (const cx of [-.5, .5]) for (const cy of [-.5, .5]) {
        const ray = [cx * section.clientWidth, cy * section.clientHeight, -depth];
        const reach = dot(normal, [origin[0], origin[1], -depth]) / dot(normal, ray);
        const point = [ray[0] * reach - origin[0], ray[1] * reach - origin[1], depth + ray[2] * reach];
        xs.push(dot(point, right) / em + 40); ys.push(dot(point, down) / em + album.offsetHeight / em / 2);
      }
    }
    const x = Math.min(...xs) - 2, y = Math.min(...ys) - 2;
    return {em, x, y, width:Math.max(...xs) + 2 - x, height:Math.max(...ys) + 2 - y};
  }
  const pile = createPile(album, coveredArea);

  // Beim Ankommen von oben fliegen erst die Sticker auf den Tisch, dann landet das Album darauf.
  let present = false, arrival = 0, leaving = 0;
  const land = value => { arrival++; landed = value; show(shown); };
  async function arrive() {
    land(0);
    const mine = arrival;
    await pile.toss();
    const begin = performance.now() + pile.duration * .62;
    const step = now => {
      if (mine !== arrival) return;
      const t = clamp((now - begin) / 560);
      // Fällt beschleunigt, federt einmal kurz nach.
      const next = t < .68 ? Math.pow(t / .68, 2) : 1 - .045 * Math.sin((t - .68) / .32 * Math.PI);
      if (next !== landed) { landed = t === 1 ? 1 : next; show(shown); }
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  section.addEventListener('stage-opacity', ({detail:{opacity, offset}}) => {
    if (!present && opacity > 0) {
      present = true;
      clearTimeout(leaving);
      if (offset < 0 && !reduced.matches) arrive(); else { land(1); pile.fill(); }
    } else if (present && opacity <= 0) {
      present = false;
      // Erst abräumen, wenn die kurze Ausblendung (siehe CSS) vorbei ist.
      leaving = setTimeout(() => { land(0); pile.clear(); }, 220);
    }
  });

  function show(progress) {
    shown = progress;
    const now = progress * length, part = item => partAt(now, item);
    turns.forEach((item, i) => {
      const t = opened(now, i);
      // Liegt immer knapp über dem Blatt darunter, rechts wie links. Die Seite, die gerade beklebt wird, liegt
      // am höchsten; sonst schneidet die Nachbarseite die anfliegenden Sticker am Bund ab.
      // Das einzelne Blatt biegt sich beim Umschlagen leicht durch.
      const lift = i ? (1 + 3 * ease(part(pans[1]))) * (1 - t) + 3 * t : 2, bend = i ? Math.sin(t * Math.PI) * -5 : 0;
      item.leaf.style.transform = `translateZ(calc(var(--thick) + ${lift.toFixed(2)}px)) rotateY(${-180 * t}deg) skewY(${bend.toFixed(2)}deg)`;
      item.leaf.style.setProperty('--shade', (Math.sin(t * Math.PI) * .5).toFixed(3));
    });
    // Seite 4 sinkt wieder ab, bevor das Buch zuklappt.
    const raised = 5 * ease(part(pans[3])) * (1 - part({start:closing.start - .35, time:.3}));
    last.style.transform = `translateZ(calc(var(--thick) + ${raised.toFixed(2)}px))`;
    // Zugeklappte und verdeckte Seiten ganz weglassen: Jede Seite ist eine eigene große Grafikebene.
    const open = opened(now, 0), over = opened(now, 1);
    Object.entries({
      cover:open < .7, 'page-1':open > .3 && over < 1, 'page-2':open > 0 && over < .7, 'page-3':over > .3, 'page-4':over > 0,
    }).forEach(([name, visible]) => { pages[name].style.display = visible ? '' : 'none'; });
    // Das umschlagende Blatt wirft Schatten: erst auf die rechte, dann auf die linke Seite.
    const flip = opened(now, 1), cast = Math.sin(flip * Math.PI) * .8;
    book.style.setProperty('--cast-right', (flip < .5 ? cast : cast * .3).toFixed(3));
    book.style.setProperty('--cast-left', (flip > .5 ? cast : cast * .3).toFixed(3));
    album.style.setProperty('--glare', `${(Math.sin(now * 1.15 - .9) * 100).toFixed(1)}%`);
    const closed = 1 - opened(now, 0), gone = part(exit), {x, y, rotation} = view(now);
    album.style.transform = `translate(${x.toFixed(2)}%, ${y}%) ${rotation}`;
    // Beim Umblättern dreht sich das Buch auf dem Stickerhaufen nach rechts und bleibt so liegen.
    const tilt = single.matches ? 3 : 5;
    // Beim Ankommen fällt es von oben auf die Sticker; der Schatten bleibt auf dem Tisch.
    const air = 1 - landed;
    book.style.visibility = landed > 0 && gone < 1 ? 'visible' : 'hidden';
    book.style.setProperty('--air', `${(42 * air).toFixed(2)}em`);
    book.style.setProperty('--near', landed.toFixed(3));
    book.style.transform = `translate3d(0, ${(-58 * air + (pile.top() - 66) * gone).toFixed(2)}em, ${(42 * air).toFixed(2)}em) rotateX(${(-24 * air).toFixed(2)}deg) rotateZ(${(-tilt - 5 * closed + 2 * tilt * ease(part(turns[1])) - 16 * air).toFixed(2)}deg)`;
    album.style.setProperty('--open', (1 - closed).toFixed(3));
    stickers.forEach((item, i) => {
      const t = part({start:item.start, time:STICKER_TIME});
      if (item.t === t) return;
      item.t = t;
      const fall = 1 - ease(t), tilt = (i % 2 ? 1 : -1) * (9 + i * 7 % 11), rest = (i * 5 % 7 - 3) * .35;
      item.element.style.opacity = clamp(t * 9);
      item.element.style.transform = `translate(${(-tilt * .35 * fall).toFixed(2)}em, ${(-15 * fall).toFixed(2)}em) rotate(${(tilt * fall + rest).toFixed(2)}deg) scale(${(1 + .75 * fall).toFixed(3)})`;
      item.element.parentElement.classList.toggle('is-flying', t > 0 && t < 1);
    });
  }
  section.addEventListener('stage-progress', event => show(event.detail));
  single.addEventListener('change', () => show(shown));
  show(0);
}
