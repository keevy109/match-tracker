// Impressionen: Beim Scrollen fallen die Bilder wie Abzüge nacheinander auf einen Stapel.
const STEP = .36, QUICK = .16, LEAD = .05, TAIL = .4;   // Scrollweg je Bild, je Serienbild, vor dem ersten und nach dem letzten, in Bildschirmhöhen
const clamp = value => Math.min(1, Math.max(0, value));

export function buildGallery(section) {
  const deep = Math.min(screen.width, screen.height) < 700 ? 5 : 7;   // so viele Bilder liegen höchstens sichtbar übereinander
  const prints = [...section.querySelectorAll('.print')];
  const quick = prints.map(print => print.hasAttribute('data-quick'));   // Serienbilder fallen schnell hintereinander, fast wie ein Daumenkino
  const steps = quick.map(fast => fast ? QUICK : STEP), starts = [];
  const length = steps.reduce((from, step) => { starts.push(from); return from + step; }, LEAD) + TAIL;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  section.dataset.hold = length.toFixed(2);
  // Pfeile und Durchlauf spielen eine Serie am Stück; Videos und das letzte Bild bleiben im Durchlauf länger liegen.
  const marked = prints.map((print, i) => i).filter(i => !(quick[i] && quick[i + 1]));
  section.dataset.marks = marked.map(i => (starts[i] + .8 * steps[i]).toFixed(2)).join(' ');
  section.dataset.rest = marked.map(i => prints[i].querySelector('video') ? 5 : i === prints.length - 1 ? 3 : 1.3).join(' ');

  // Erst kurz vorher laden, damit die Seite am Anfang schlank bleibt.
  function load(print) {
    const media = print.firstElementChild;
    if (!media.dataset.photo) return;
    if (media.dataset.poster) {
      media.poster = media.dataset.poster;
      // Auch dahinter: Safari nimmt das Standbild beim Start weg, bevor das erste Videobild da ist.
      print.style.background = `url(${media.dataset.poster}) center / cover`;
    }
    media.src = media.dataset.photo;
    delete media.dataset.photo;
  }
  // Weit entfernte Bilder wieder loslassen: 42 große Fotos auf einmal sind für ein Handy zu viel.
  function unload(print) {
    const media = print.firstElementChild;
    if (media.dataset.photo) return;
    media.dataset.photo = media.getAttribute('src');
    media.removeAttribute('src');
    if (media.poster) { media.removeAttribute('poster'); print.style.background = ''; }
    media.load?.();   // nur Videos: hält den Decoder an
  }
  function show(progress, visible) {
    const way = progress * length, current = Math.max(0, starts.findLastIndex(start => start <= way));
    const at = current + (way - starts[current]) / steps[current];   // 0 … Anzahl: welches Bild gerade fällt
    prints.forEach((print, i) => {
      if (at > i - 3 && at < i + deep + 2) load(print); else if (at < i - 5 || at > i + deep + 4) unload(print);
      let t = clamp((at - i) / .7);
      if (reduced.matches) t = Math.round(t);
      const fall = Math.pow(1 - t, 2), side = i % 2 ? 1 : -1, rest = side * (1.2 + i * 3 % 4 * .7);
      print.style.visibility = t > 0 && at < i + deep ? 'visible' : 'hidden';
      print.style.transform = `translate(${(side * fall * 115 + side * (i * 5 % 3) * .5).toFixed(2)}vw, ${(-fall * 24 + (i * 7 % 5 - 2) * .5).toFixed(2)}vh) rotate(${(rest + side * fall * 16).toFixed(2)}deg) scale(${(1 + fall * .25).toFixed(3)})`;
      const video = print.querySelector('video');
      if (!video) return;
      // Das Video läuft nur, solange es obenauf liegt.
      const run = visible && t > .4 && at < i + 1.6 && !reduced.matches;
      if (run && video.paused) video.play().catch(() => {});
      if (!run && !video.paused) video.pause();
    });
  }
  section.querySelectorAll('video').forEach(video => { video.controls = reduced.matches; });
  section.addEventListener('stage-progress', event => show(event.detail, event.detail > 0 && event.detail < 1));
  show(0, false);
}
