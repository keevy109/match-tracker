// Hintergrundmusik in Dauerschleife mit Ton-Schalter in der Kopfzeile.
// Browser lassen Ton erst nach einem Tipp, Klick oder Tastendruck zu (Scrollen zählt nicht). Klappt der Start beim Laden
// nicht, beginnt die Musik deshalb mit der ersten Eingabe. Wer sie ausschaltet, hat auch beim nächsten Besuch Ruhe.
const KEY = 'hinrunde_musik', GESTURES = ['pointerup', 'click', 'keydown'];

const remembered = () => { try { return localStorage.getItem(KEY) !== 'aus'; } catch { return true; } };
const remember = on => { try { localStorage.setItem(KEY, on ? 'an' : 'aus'); } catch {} };

export function initMusic(button, url) {
  const audio = new Audio();
  audio.preload = 'none'; audio.loop = true; audio.src = url;
  let wanted = remembered();

  // Der Schalter zeigt, was wirklich zu hören ist, nicht nur, was gewünscht ist.
  function show() {
    const on = !audio.paused;
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-label', on ? 'Musik ausschalten' : 'Musik einschalten');
    button.title = button.getAttribute('aria-label');
  }
  function unlock(event) { if (!event.target.closest?.('.sound')) play(); }
  const listen = on => GESTURES.forEach(type => (on ? addEventListener : removeEventListener)(type, unlock));
  async function play() {
    try { await audio.play(); listen(false); } catch { if (wanted && audio.paused) listen(true); }
    show();
  }

  button.addEventListener('click', () => {
    wanted = audio.paused;
    remember(wanted);
    if (wanted) play(); else { listen(false); audio.pause(); }
  });
  ['play', 'pause'].forEach(type => audio.addEventListener(type, show));
  // Anderer Tab oder Handy gesperrt: Pause, danach geht es an derselben Stelle weiter.
  document.addEventListener('visibilitychange', () => { if (document.hidden) audio.pause(); else if (wanted) play(); });

  show();
  button.hidden = false;
  if (wanted && !document.hidden) play();
}
