// Startfenster: sagt kurz, was kommt, und fragt nach der Musik. Es erscheint bei jedem Laden, denn der Klick darin
// ist zugleich die Eingabe, ohne die Browser keinen Ton abspielen.
// Das Versprechen löst sich, sobald das Fenster zu ist; erst dann tritt das Trikot auf.
export function initIntro(dialog, music) {
  return new Promise(resolve => {
    if (!dialog.showModal) return resolve();
    dialog.classList.toggle('is-muted', music.muted);   // hebt die Wahl vom letzten Besuch hervor
    dialog.addEventListener('close', resolve, {once:true});
    dialog.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
      music.set(button.value === 'an');
      dialog.close();
    }));
    dialog.showModal();
    dialog.focus();
  });
}
