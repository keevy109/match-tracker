// Hintergrundmusik in Dauerschleife mit Ton-Schalter in der Kopfzeile.
// Browser lassen Ton erst nach einem Tipp, Klick oder Tastendruck zu, deshalb beginnt die Musik mit der Wahl im Startfenster.
// Klappt ein Start nicht (z. B. nach der Rückkehr aus einem anderen Tab), geht es mit der nächsten Eingabe weiter.
// Ob jemand die Musik ausgeschaltet hat, merkt sich der Browser.
const KEY = 'hinrunde_musik';
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown', 'wheel'];   // je nach Browser zählt erst das Loslassen

const isMuted = () => { try { return localStorage.getItem(KEY) === 'aus'; } catch { return false; } };
const setMuted = muted => { try { if (muted) localStorage.setItem(KEY, 'aus'); else localStorage.removeItem(KEY); } catch {} };

export function initMusic(button, url) {
  const audio = new Audio();
  audio.preload = 'none'; audio.loop = true; audio.src = url;
  let wanted = false;

  // Der Schalter zeigt, was wirklich zu hören ist, nicht nur, was gewünscht ist.
  function show() {
    const on = !audio.paused;
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-label', on ? 'Musik ausschalten' : 'Musik einschalten');
    button.title = button.getAttribute('aria-label');
  }
  function unlock(event) { if (!event.target.closest?.('.sound')) play(); }
  const listen = on => GESTURES.forEach(type => (on ? addEventListener : removeEventListener)(type, unlock, {passive:true}));
  async function play() {
    try { await audio.play(); listen(false); } catch { if (wanted && audio.paused) listen(true); }
    show();
  }

  function set(on) {
    wanted = on;
    setMuted(!on);
    if (on) play(); else { listen(false); audio.pause(); }
  }
  button.addEventListener('click', () => set(audio.paused));
  ['play', 'pause'].forEach(type => audio.addEventListener(type, show));
  // Anderer Tab oder Handy gesperrt: Pause, danach geht es an derselben Stelle weiter.
  document.addEventListener('visibilitychange', () => { if (document.hidden) audio.pause(); else if (wanted) play(); });

  show();
  button.hidden = false;
  return {set, muted:isMuted()};
}
