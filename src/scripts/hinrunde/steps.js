// Pfeile am linken Rand: Bedienung ohne Scrollen. Ein Klick fährt zum nächsten oder vorigen Punkt und spielt
// die Animation dazwischen ab, gedrückt halten lässt die Seite gleichmäßig laufen.
// Der Knopf dazwischen spielt die ganze Seite ab: fahren, kurz stehen bleiben, weiter – bis jemand selbst eingreift.
const HOLD_DELAY = 350, HOLD_SPEED = 1.1;   // Millisekunden; Bildschirmhöhen je Sekunde
const TRAVEL_SPEED = .55, INTRO_SECONDS = 3.4;   // Durchlauf: Tempo zwischen zwei Haltepunkten; so lange läuft der Auftritt am Anfang
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const ease = t => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);

export function initSteps(nav, stage) {
  const buttons = [...nav.querySelectorAll('[value]')], playButton = nav.querySelector('.play'), reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const limit = () => document.documentElement.scrollHeight - innerHeight;
  const go = top => scrollTo({top, behavior:'instant'});
  let run = 0, target = null, heading = 0;
  let playing = false, wakeLock = null;

  const stop = () => { run++; target = null; heading = 0; if (playing) setPlaying(false); };
  function setPlaying(value) {
    playing = value;
    playButton.classList.toggle('is-playing', value);
    playButton.setAttribute('aria-label', value ? 'Anhalten' : 'Automatisch abspielen');
    // Das Handy soll während des Durchlaufs nicht dunkel werden.
    wakeLock?.then(lock => lock?.release());
    wakeLock = value && navigator.wakeLock ? navigator.wakeLock.request('screen').catch(() => null) : null;
  }

  function glide(direction) {
    // Wer während der Fahrt noch einmal klickt, überspringt den laufenden Punkt.
    const from = target !== null && heading === direction ? target : scrollY, points = stage.points().map(point => point.top);
    const next = direction > 0 ? points.find(point => point > from + 12) ?? limit() : points.findLast(point => point < from - 12) ?? 0;
    stop();
    if (reduced.matches) return go(next);
    target = next; heading = direction;
    const mine = run, start = scrollY, begin = performance.now();
    const time = clamp(Math.abs(next - start) / innerHeight, .9, 6) * 1000;
    const step = now => {
      if (mine !== run) return;
      const t = clamp((now - begin) / time, 0, 1);
      go(start + (next - start) * ease(t));
      if (t < 1) requestAnimationFrame(step); else stop();
    };
    requestAnimationFrame(step);
  }

  function cruise(direction) {
    stop();
    const mine = run, start = scrollY, begin = performance.now();
    const step = now => {
      if (mine !== run) return;
      go(clamp(start + direction * HOLD_SPEED * innerHeight * Math.max(0, now - begin) / 1000, 0, limit()));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function autoplay() {
    stop();
    setPlaying(true);
    const mine = run;
    let last = performance.now(), leg = null, rest = 0;
    // Am Ende der Seite geht es wieder von vorn los.
    if (scrollY >= limit() - 4) { stage.replay(); rest = INTRO_SECONDS; }
    let expected = scrollY;
    const step = now => {
      if (mine !== run) return;
      // Steht die Seite woanders als erwartet, hat jemand selbst gescrollt (z. B. am Scrollbalken).
      if (Math.abs(scrollY - expected) > 3) return stop();
      // Nach einer Unterbrechung (verdeckter Tab) weitermachen, statt zu springen.
      const delta = clamp((now - last) / 1000, 0, .1);
      last = now;
      if (rest > 0) rest -= delta;
      else if (!leg) {
        const points = stage.points(), index = points.findIndex(point => point.top > scrollY + 12), next = points[index];
        if (!next || scrollY >= limit() - 4) return stop();
        // Innerhalb eines Haltepunkts gleichmäßig (Tore, Sticker), dazwischen sanft anfahren und abbremsen.
        const inside = points[index - 1]?.element === next.element, to = Math.min(next.top, limit());
        leg = {from:scrollY, to, at:0, time:Math.max(.3, (to - scrollY) / innerHeight / (inside ? next.pace : TRAVEL_SPEED)), curve:inside ? t => t : ease, rest:next.rest};
      }
      if (leg) {
        leg.at += delta;
        const t = reduced.matches ? 1 : clamp(leg.at / leg.time, 0, 1);
        go(leg.from + (leg.to - leg.from) * leg.curve(t));
        if (t === 1) { rest = leg.rest; leg = null; }
      }
      expected = scrollY;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  playButton.addEventListener('click', () => { if (playing) stop(); else autoplay(); });

  buttons.forEach(button => {
    const direction = Number(button.value);
    let timer = 0, held = false;
    button.addEventListener('pointerdown', event => {
      if (event.button) return;
      held = false;
      timer = setTimeout(() => { held = true; cruise(direction); }, HOLD_DELAY);
    });
    const release = () => { clearTimeout(timer); if (held) stop(); };
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => button.addEventListener(type, release));
    button.addEventListener('contextmenu', event => event.preventDefault());
    button.addEventListener('click', () => { if (!held) glide(direction); held = false; });
  });

  // Eigenes Scrollen und Klicks ins Menü haben immer Vorrang; der Ton-Schalter unterbricht den Durchlauf nicht.
  addEventListener('wheel', stop, {passive:true});
  nav.addEventListener('pointercancel', stop);   // Wischen, das auf einem Knopf beginnt
  addEventListener('pointerdown', event => { if (!event.target.closest?.('.steps, .sound')) stop(); }, {passive:true});
  addEventListener('keydown', event => { if (!event.target.closest?.('.steps, .sound') || !['Enter', ' ', 'Tab', 'Shift'].includes(event.key)) stop(); });
  const update = () => buttons.forEach(button => {
    const done = button.value === '1' ? scrollY >= limit() - 4 : scrollY <= 4;
    button.classList.toggle('is-done', done);
    button.setAttribute('aria-disabled', done);
  });
  addEventListener('scroll', update, {passive:true});
  addEventListener('resize', update);
  update();
  nav.hidden = false;
}
