// Trikot-Bühne: Das Scrollen führt von Haltepunkt zu Haltepunkt und dreht dabei das Trikot.
// Nur der Stoff und der Schriftzug am Anfang bewegen sich von selbst.
import crestUrl from '../../../ssvlogo_white.png';
import meshUrl from './trikot.bin?url';
import { createCloth, createJersey } from './gl.js';
import { createLettering } from './lettering.js';

const SPAN = 1.1;              // Scrollweg zum nächsten Haltepunkt in Bildschirmhöhen
const ENTER_SECONDS = 1.3;
const FINAL_HOLD = .3;         // so lange bleibt ein Endstand beim Scrollen stehen, in Bildschirmhöhen
const GOAL_SECONDS = .32;      // so lange ist jedes Tor mindestens zu sehen, auch bei schnellem Scrollen
const FRONT_ANGLE = -.3, HOLD_SWEEP = .6;   // Blickwinkel am Haltepunkt, Schwenk beim Verweilen

const KITS = {keeper:1, coach:2};   // sonst Feldtrikot

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (value, from, to) => { const t = clamp((value - from) / (to - from)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 3);

// Bewusst onload statt decode(): decode() wartet in verdeckten Tabs auf das nächste Bild.
const loadImage = url => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image); image.onerror = reject; image.src = url;
});

// Bilder für den Stoff; das eigene Wappen steht bei jedem Spiel. Fehlt eines: null.
// Nur die zuletzt gebrauchten bleiben im Speicher, der Rest kommt bei Bedarf aus dem Browser-Cache.
const clothImages = new Map(), MAX_CLOTH_IMAGES = 12;
function loadClothImage(url) {
  if (!url) return null;
  const image = clothImages.get(url) || loadImage(url).catch(() => null);
  clothImages.delete(url); clothImages.set(url, image);
  if (clothImages.size > MAX_CLOTH_IMAGES) clothImages.delete(clothImages.keys().next().value);
  return image;
}

// Das Wappen sitzt im Logo links im Kreis; für die Brust zählt nur das Schild.
async function loadCrest() {
  const image = await loadImage(crestUrl);
  const size = image.naturalHeight, crest = document.createElement('canvas');
  crest.width = Math.round(size * .47); crest.height = Math.round(size * .54);
  crest.getContext('2d').drawImage(image, -size * .265, -size * .23);
  return crest;
}

async function loadMesh() {
  const response = await fetch(meshUrl);
  if (!response.ok) throw Error(`Trikot-Netz: HTTP ${response.status}`);
  return response.arrayBuffer();
}

// Ohne WebGL oder Netz läuft die Seite weiter, nur ohne Trikot und Stoff.
async function createLayers(stage, layer) {
  const none = {drawCloth:() => {}, drawJersey:() => {}};
  try {
    const [crest, mesh] = await Promise.all([loadCrest(), loadMesh()]);
    return {
      drawCloth:createCloth(layer('cloth')) || none.drawCloth,
      drawJersey:createJersey(layer('jersey'), {name:stage.dataset.name, number:stage.dataset.number, crest, mesh}) || none.drawJersey,
    };
  } catch (error) { console.warn('Trikot nicht verfügbar:', error); return none; }
}

// Größe (halbe Trikothöhe) und Lage der Mitte, beides in Bildschirmhöhen.
function poseOf(name, aspect) {
  const portrait = aspect < .8, unit = Math.min(.29, aspect * .36);
  // Am Kragen aufgehängt; largest hält im Hochformat unten Platz für den Text frei.
  const hang = (zoom, collar, largest = 1) => { const size = Math.min(unit * zoom, largest); return {unit:size, height:.5 - collar - .8 * size}; };
  // hero: Der Kragen sitzt so tief, dass BERGHAUSEN dahinter lesbar bleibt.
  if (name === 'hero') return portrait ? hang(1.6, .365, .28) : hang(1.25, .42);
  if (name === 'away') return {unit, height:1.3};   // über dem Bildrand
  if (name === 'player') return portrait ? hang(1.25, .11) : hang(1.3, .1);
  return {unit, height:portrait ? .07 : .04};
}

// Liest die Haltepunkte aus dem HTML. Je Punkt: verweilen (hold), dann Weg zum nächsten (span).
function readStops(track) {
  let offset = 0, half = 0;
  return [...track.querySelectorAll('[data-stop]')].map((element, index) => {
    const data = element.dataset, hold = Number(data.hold || 0), span = Number(data.span || SPAN);
    half += index ? Number(data.turns || 1) : 0;
    const stop = {
      element, offset, hold, span, half, pose:data.pose || 'beat', digits:data.digits || '', countFrom:Number(data.countFrom || 0),
      scores:data.scores ? data.scores.split(' ') : null, own:data.own || '',
      kit:KITS[data.kit] || 0,
      print:data.printName ? {name:data.printName, number:data.printNumber} : undefined,
    };
    offset += hold + span;
    return stop;
  });
}

// started: Versprechen; bis es sich löst, wartet der Auftritt von Schriftzug und Trikot.
export async function init(stage, track, started = Promise.resolve()) {
  let waiting = true;
  started.then(() => { waiting = false; });
  const layer = name => stage.querySelector(`[data-layer="${name}"]`);
  const digits = layer('digits'), [left, right] = digits.children;
  await document.fonts.load('400 100px Anton', 'SSV26').catch(() => {});
  const {drawCloth, drawJersey} = await createLayers(stage, layer);

  // Beide Wörter stehen hinter dem Trikot.
  const top = layer('lettering-top'), bottom = layer('lettering-bottom');
  const ssv = createLettering(top, {word:'SSV', gap:.42, box:(w, h) => {
    const wide = w > h * .8, width = Math.min(w * .7, h * .8);
    return {x:(w - width) / 2, y:h * (wide ? .05 : .10), width, height:h * (wide ? .19 : .15)};
  }});
  const berghausen = createLettering(bottom, {word:'BERGHAUSEN', gap:.2, salt:20, box:(w, h) => {
    const wide = w > h * .8, width = Math.min(w * .92, h * 1.7);
    return {x:(w - width) / 2, y:h * (wide ? .28 : .275), width, height:h * (wide ? .22 : .13)};
  }});

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let stops = [], time = 0, begun = 0, last = 0, frame = 0, scroll = 0, speed = 0, lastTurn = 0, shownDigits = '', shownLayout = '';
  let counted = null, countStart = null, goalTime = 0;   // Haltepunkt, dessen Zahl gerade hochzählt, und seit wann

  const scrolled = () => Math.max(0, -track.getBoundingClientRect().top / stage.clientHeight);
  // Scrollstand → Haltepunkt, Weg zum nächsten (0…1) und Fortschritt beim Verweilen (0…1).
  function locate(y) {
    let index = stops.findLastIndex(stop => stop.offset <= y);
    index = clamp(index, 0, stops.length - 1);
    const stop = stops[index], inside = y - stop.offset;
    const part = index === stops.length - 1 ? 0 : clamp((inside - stop.hold) / stop.span);
    return {index, part, play:stop.hold ? clamp(inside / stop.hold) : 0};
  }

  // Bilder im Stoff, links und rechts. Fehlt eines, bleibt dort das eigene Wappen.
  function loadBadges(stop) {
    if (!stop.element.badges || stop.badgesRequested) return;
    stop.badgesRequested = true;
    Promise.all(stop.element.badges.map(loadClothImage)).then(images => { stop.badges = images; if (reduced.matches) render(); });
  }

  function load(stop) {
    if (stop.loaded) return;
    stop.loaded = true;
    loadBadges(stop);
    stop.element.querySelectorAll('img[data-src]').forEach(image => { image.src = image.dataset.src; image.removeAttribute('data-src'); });
  }
  // Weit entfernte Porträts und Wappen wieder loslassen, sonst sammeln sich alle im Speicher.
  function unload(stop) {
    if (!stop.loaded) return;
    stop.loaded = stop.badgesRequested = false;
    stop.badges = null;
    stop.element.querySelectorAll('img[data-original]').forEach(image => {
      if (!image.getAttribute('src')) return;
      image.dataset.src = image.getAttribute('src'); image.removeAttribute('src');
    });
  }

  // Zählt die Zahl hoch, sobald sie zu sehen ist; läuft nach Zeit, nicht nach Scrollstand.
  function countUp(stop, shown) {
    if (reduced.matches || !/^\d+(:\d+)?$/.test(stop.digits)) return stop.digits;
    if (shown <= 0) countStart = null;
    else if (countStart === null && shown > .35) countStart = time;
    const targets = stop.digits.split(':'), seconds = .9 + Math.min(80, Math.max(...targets)) / 80 * .8;
    const progress = countStart === null ? 0 : easeOut(clamp((time - countStart) / seconds));
    // Führende Null, damit zweistellige Zahlen links und rechts vom Trikot ihren Platz behalten.
    return targets.map(target => String(Math.round(mix(stop.countFrom, Number(target), progress))).padStart(targets.length > 1 ? 1 : target.length, '0')).join(':');
  }

  function showDigits(value, finalValue, own, nudge) {
    const layout = `${finalValue}|${own}`;
    if (value === shownDigits && layout === shownLayout) return;
    const score = value.includes(':'), half = Math.ceil(value.length / 2);
    const split = text => score ? text.split(':') : [text.slice(0, half), text.slice(half)];
    const sides = split(value);
    if (layout !== shownLayout) {
      digits.style.setProperty('--chars', Math.max(...split(finalValue).map(side => side.length)));
      digits.classList.toggle('is-score', score);
      left.classList.toggle('is-opponent', own === 'right');
      right.classList.toggle('is-opponent', own === 'left');
    }
    [left, right].forEach((side, i) => {
      // Ein neues Tor oder das Ende des Zählens stößt die Ziffern kurz an.
      if (nudge && layout === shownLayout && side.textContent !== sides[i] && !reduced.matches) {
        side.animate([{transform:'scale(1.07)'}, {transform:'none'}], {duration:260, easing:'ease-out'});
      }
      side.textContent = sides[i];
    });
    shownDigits = value; shownLayout = layout;
  }

  function showCaption(stop, opacity, offset) {
    // data-still: sofort deckend da, statt einzublenden. Ausgeblendet wird die ganze Gruppe (data-group) als ein Bild.
    // data-stay: bleibt so viele weitere Haltepunkte als Untergrund liegen.
    const solid = stop.element.hasAttribute('data-still');
    if (offset > 0) offset = Math.max(0, offset - Number(stop.element.dataset.stay || 0));
    if (solid) {
      opacity = offset > -.42 && offset < .42 ? 1 : 0;
      stop.element.closest('[data-group]').style.opacity = 1 - smooth(offset, .08, .42);
    }
    if (opacity <= 0 && stop.opacity === 0) return;
    stop.opacity = opacity;
    stop.element.style.opacity = opacity;
    // Kinder fahren von links ein und nach rechts aus (siehe --slide im CSS), alles andere von unten nach oben.
    const moving = opacity < 1 && !solid && !reduced.matches;
    if (stop.pose === 'player') stop.element.style.setProperty('--slide', reduced.matches ? 0 : offset.toFixed(4));
    else stop.element.style.transform = moving ? `translateY(${(-offset * 14).toFixed(2)}vh)` : 'none';
    stop.element.classList.toggle('is-near', opacity > 0);
    stop.element.classList.toggle('is-active', opacity > .5);
    if (stop.pose === 'away') stop.element.dispatchEvent(new CustomEvent('stage-opacity', {detail:{opacity, offset}}));
  }

  function render() {
    const still = reduced.matches;
    let {index, part, play} = locate(scroll), progress = play;
    // Ruhige Fassung: von Haltepunkt zu Haltepunkt springen, statt zu drehen.
    if (still) { if (part > .5) { index++; progress = 0; } part = 0; play = 1; }
    const stop = stops[index], next = stops[Math.min(index + 1, stops.length - 1)], at = index + part;
    const near = part > .5 ? next : stop, distance = part > .5 ? 1 - part : part;
    const enter = still ? 1 : easeOut(clamp((time - begun) / ENTER_SECONDS));

    const fade = 1 - smooth(at, .1, .42);
    if (fade > 0) { ssv.draw(still ? 99 : time - begun - .3); berghausen.draw(still ? 99 : time - begun - 1); }
    else { ssv.release(); berghausen.release(); }
    top.style.opacity = bottom.style.opacity = fade;
    top.style.visibility = bottom.style.visibility = fade > 0 ? 'visible' : 'hidden';
    top.style.transform = `translateY(${-Math.min(at, 1) * .24 * stage.clientHeight}px)`;
    bottom.style.transform = `translateY(${-Math.min(at, 1) * .12 * stage.clientHeight}px)`;
    drawCloth({
      time, stripe:smooth(at, .2, .6), open:smooth(at, .5, .9),
      badges:near.badges, badgeAlpha:near.badges ? 1 - smooth(distance, .2, .48) : 0, profile:near.pose === 'player',
    });

    // Ziffern treten hinter dem Trikot hervor und verschwinden wieder dahinter.
    const shown = near.digits ? 1 - smooth(distance, .2, .4) : 0;
    const entered = near !== counted;
    if (entered) { counted = near; countStart = null; }
    if (near.digits) {
      let value = near.scores ? near.digits : countUp(near, shown);
      if (near.scores) {
        // Beim Verweilen zählt das Ergebnis Tor für Tor hoch.
        const counting = clamp(play * stop.hold / Math.max(.01, stop.hold - FINAL_HOLD));
        const target = near === stop ? Math.min(near.scores.length - 1, Math.floor(counting * near.scores.length)) : 0;
        // Wer schneller scrollt, als man lesen kann, sieht die Tore trotzdem einzeln nacheinander.
        // Erst beim Verlassen des Spiels laufen die restlichen zügig durch.
        let goal = near.goal ?? target;
        if (entered || still) goal = target;
        else if (goal !== target && time - goalTime >= (part > 0 ? .05 : GOAL_SECONDS)) goal += Math.sign(target - goal);
        value = near.scores[goal];
        if (near.goal !== goal) {
          near.goal = goal;
          goalTime = time;
          near.element.classList.toggle('is-final', goal === near.scores.length - 1);
          near.element.dispatchEvent(new CustomEvent('goal', {detail:goal}));
        }
      }
      showDigits(value, near.digits, near.own, near.scores || value === near.digits);
    }
    digits.style.opacity = shown;
    digits.style.visibility = shown > 0 ? 'visible' : 'hidden';
    digits.style.setProperty('--spread', (1 - shown).toFixed(3));
    stops.forEach((item, i) => {
      const offset = at - i;
      showCaption(item, offset < 0 ? smooth(offset, -.42, -.12) : 1 - smooth(offset, .12, .42), offset);
      // Album und Impressionen steuern ihren Ablauf selbst und brauchen nur den Fortschritt.
      if (item.pose === 'away') {
        const now = i === index ? progress : Number(i < index);
        if (item.progress !== now) { item.progress = now; item.element.dispatchEvent(new CustomEvent('stage-progress', {detail:now})); }
      }
      if (Math.abs(offset) < 4) load(item); else if (Math.abs(offset) > 7) unload(item);
    });

    // Um die Haltepunkte dreht das Trikot langsamer, dazwischen schneller.
    const eased = part - .8 * Math.sin(part * Math.PI * 2) / (Math.PI * 2);
    const sweepOut = stop.hold ? HOLD_SWEEP * play : 0;
    const turn = FRONT_ANGLE + mix(stop.half * Math.PI + sweepOut, next.half * Math.PI, eased);
    const aspect = stage.clientWidth / stage.clientHeight, blend = smooth(part, .05, .8);
    const from = poseOf(stop.pose, aspect), to = poseOf(next.pose, aspect);
    drawJersey({
      largest:Math.max(...['hero', 'beat', 'player'].map(name => poseOf(name, aspect).unit)), time, alpha:enter, turn:turn - (1 - enter) * 1.4, swing:clamp(-speed * .04, -.22, .22),
      unit:mix(from.unit, to.unit, blend) * (.92 + .08 * enter), height:mix(from.height, to.height, blend),
      print:near.print, kit:[stop.kit, next.kit, smooth(part, .2, .8)],
    });
    return turn;
  }

  function tick(now) {
    const delta = Math.min(.25, (now - last) / 1000), target = scrolled();
    last = now;
    time += delta;
    if (waiting) begun = time;
    // Kurz nachlaufen lassen, damit das Mausrad nicht ruckelt; große Sprünge direkt übernehmen.
    const jump = Math.abs(target - scroll) > 2.5;
    scroll = jump ? target : mix(scroll, target, 1 - Math.exp(-delta * 10));
    const turn = render();
    speed = jump || !delta ? 0 : mix(speed, (turn - lastTurn) / delta, .12);
    lastTurn = turn;
    frame = requestAnimationFrame(tick);
  }
  function update() {
    if (!document.hidden && !reduced.matches) {
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
      return;
    }
    cancelAnimationFrame(frame);
    frame = 0;
    if (reduced.matches) { scroll = scrolled(); render(); }
  }
  // data-arrive: so weit im Haltepunkt ankommen (in Bildschirmhöhen), damit dort schon etwas zu sehen ist.
  // Negativ: kurz davor, damit der Auftritt von oben noch abläuft (Sammelalbum).
  const jumpTo = element => {
    const stop = stops.find(item => item.element === element || element.contains(item.element));
    if (stop) scrollTo({top:scrollY + track.getBoundingClientRect().top + (stop.offset + Number(stop.element.dataset.arrive || 0)) * stage.clientHeight + 1, behavior:'instant'});
  };
  // Zurück zum Anfang, und der Auftritt (Schriftzug und Trikot) läuft noch einmal von vorn.
  const replay = () => {
    jumpTo(stops[0].element);
    begun = time; scroll = scrolled(); speed = 0;
    lastTurn = render();
  };
  // Haltepunkt, der beim jetzigen Scrollstand gilt.
  const current = () => { const {index, part} = locate(scrolled()); return stops[Math.min(index + Number(part > .5), stops.length - 1)].element; };
  // Nach jeder Änderung an den Haltepunkten aufrufen; behält die sichtbare Stelle bei.
  function refresh() {
    const current = stops.length ? locate(scrolled()) : null, element = current && stops[current.index].element;
    stops = readStops(track);
    const end = stops.at(-1);
    track.style.height = `calc(var(--screen) * ${(end.offset + end.hold + 1).toFixed(3)})`;
    if (element?.isConnected && current.index) jumpTo(element);
    scroll = scrolled();
    render();
  }

  refresh();
  update();
  addEventListener('scroll', () => { if (reduced.matches) update(); }, {passive:true});
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  new ResizeObserver(() => render()).observe(stage);
  // Tastatur: Wer zu einem Link springt, sieht auch den passenden Haltepunkt.
  track.addEventListener('focusin', event => {
    const element = event.target.closest('[data-stop]');
    if (element && !element.classList.contains('is-active')) jumpTo(element);
  });
  // Scrollpositionen, an denen ein Klick auf die Pfeile hält: jeder Haltepunkt und das Ende längerer Abläufe.
  // data-marks nennt stattdessen eigene Stellen (Bildschirmhöhen ab dem Haltepunkt).
  // Für den automatischen Durchlauf: data-rest = Pause dort in Sekunden (ein Wert oder einer je Stelle),
  // data-pace = Tempo innerhalb des Haltepunkts in Bildschirmhöhen je Sekunde.
  const points = () => {
    const top = scrollY + track.getBoundingClientRect().top;
    return stops.flatMap(stop => {
      const marks = stop.element.dataset.marks?.split(' ').map(Number) ?? (stop.hold >= .45 ? [0, stop.hold - .02] : [0]);
      const rests = (stop.element.dataset.rest || '2.4').split(' ').map(Number), pace = Number(stop.element.dataset.pace || .55);
      return marks.map((mark, i) => ({top:top + (stop.offset + mark) * stage.clientHeight + 1, rest:rests[i] ?? rests.at(-1), pace, element:stop.element}));
    });
  };
  return {refresh, jumpTo, replay, points, current};
}
