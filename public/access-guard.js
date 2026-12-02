/* Gemeinsame Anmeldung für Reporter-Ansicht und Admin (Firebase Authentication).
 *
 * Ersetzt die frühere PIN-Sperre. Schreibzugriffe auf die Datenbank sind nur mit
 * gültigem Anmelde-Token erlaubt (siehe database.rules.json); Lesen bleibt öffentlich,
 * damit Ticker und Website ohne Konto funktionieren.
 *
 * - Reporter (match-tracker.html): nutzt das Firebase-SDK (check({auth: firebase.auth()})),
 *   die Datenbank-Schreibzugriffe des SDK sind dann automatisch angemeldet.
 * - Admin (REST): meldet sich über die Identity-Toolkit-REST-API an; token() liefert
 *   das ID-Token für den Parameter ?auth= an der Datenbank-REST-API.
 */
(function(root) {
  // Öffentlicher Web-API-Schlüssel des Firebase-Projekts (kein Geheimnis, steht auch
  // in match-tracker.html). Der Schutz kommt aus den Datenbankregeln, nicht aus ihm.
  const API_KEY = 'AIzaSyBwou6b9PdygoYVI9uh2zpe41SFcfvnQ80';
  const KEY = 'mt_session_v2';
  const REFRESH_MARGIN_MS = 2 * 60 * 1000;
  let sdkAuth = null;

  function load() {
    try { return JSON.parse(root.sessionStorage.getItem(KEY) || 'null'); } catch (_) { return null; }
  }
  function store(session) {
    try {
      if (session) root.sessionStorage.setItem(KEY, JSON.stringify(session));
      else root.sessionStorage.removeItem(KEY);
    } catch (_) {}
  }
  // Alte PIN-Freigabe aufräumen, sie gilt nicht mehr.
  try { root.sessionStorage.removeItem('mt_auth'); } catch (_) {}

  function restMessage(data) {
    const code = String(data && data.error && data.error.message || '');
    if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL|MISSING_PASSWORD/.test(code)) return 'E-Mail oder Passwort falsch.';
    if (/TOO_MANY_ATTEMPTS/.test(code)) return 'Zu viele Versuche. Bitte später erneut versuchen.';
    if (/USER_DISABLED/.test(code)) return 'Dieses Konto ist gesperrt.';
    return 'Anmeldung fehlgeschlagen.';
  }
  function sdkMessage(error) {
    const code = String(error && error.code || '');
    if (/invalid-credential|wrong-password|user-not-found|invalid-email|missing-password|invalid-login/.test(code)) return 'E-Mail oder Passwort falsch.';
    if (/too-many-requests/.test(code)) return 'Zu viele Versuche. Bitte später erneut versuchen.';
    if (/user-disabled/.test(code)) return 'Dieses Konto ist gesperrt.';
    if (/network-request-failed/.test(code)) return 'Keine Verbindung. Bitte Netz prüfen.';
    return 'Anmeldung fehlgeschlagen.';
  }

  async function restSignIn(email, password) {
    const res = await root.fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email, password, returnSecureToken: true}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(restMessage(data));
    const session = {
      idToken: data.idToken, refreshToken: data.refreshToken, uid: data.localId, email: data.email,
      expiresAt: Date.now() + Number(data.expiresIn || 3600) * 1000,
    };
    store(session);
    return session;
  }

  async function refresh(session) {
    const res = await root.fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(session.refreshToken)}`,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { store(null); throw new Error('Sitzung abgelaufen. Bitte neu anmelden.'); }
    const next = {
      ...session, idToken: data.id_token, refreshToken: data.refresh_token || session.refreshToken,
      expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
    };
    store(next);
    return next;
  }

  // ID-Token für Schreibzugriffe; null, wenn niemand angemeldet ist.
  async function token() {
    if (sdkAuth) return sdkAuth.currentUser ? sdkAuth.currentUser.getIdToken() : null;
    let session = load();
    if (!session || !session.refreshToken) return null;
    if (!session.idToken || session.expiresAt - Date.now() < REFRESH_MARGIN_MS) session = await refresh(session);
    return session.idToken;
  }

  function sdkUser(auth) {
    return new Promise(resolve => {
      let off = null, done = false;
      off = auth.onAuthStateChanged(user => {
        if (done) return;
        done = true;
        if (off) off();
        resolve(user);
      });
      // Falls der Callback sofort (synchron) kam, erst jetzt abmelden.
      if (done && off) off();
    });
  }

  // Anmeldeformular; ruft submit(email, password) auf, bis es klappt oder abgebrochen wird.
  function showForm(submit) {
    return new Promise(resolve => {
      const doc = root.document;
      const overlay = doc.createElement('div');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'mtLoginTitle');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,12,14,.92);font-family:system-ui,sans-serif';
      const form = doc.createElement('form');
      form.style.cssText = 'width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px;padding:24px;border-radius:14px;background:#181b1f;color:#f2f2f2;box-shadow:0 10px 40px rgba(0,0,0,.5)';
      const title = doc.createElement('h2');
      title.id = 'mtLoginTitle';
      title.textContent = 'Anmelden';
      title.style.cssText = 'margin:0;font-size:20px';
      const field = (label, type, autocomplete) => {
        const wrap = doc.createElement('label');
        wrap.textContent = label;
        wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:14px';
        const input = doc.createElement('input');
        input.type = type; input.required = true; input.autocomplete = autocomplete;
        input.style.cssText = 'padding:10px;border-radius:8px;border:1px solid #444;background:#0f1113;color:inherit;font-size:16px';
        wrap.append(input); form.append(wrap);
        return input;
      };
      form.append(title);
      const email = field('E-Mail', 'email', 'username');
      const password = field('Passwort', 'password', 'current-password');
      const status = doc.createElement('p');
      status.setAttribute('role', 'alert');
      status.style.cssText = 'margin:0;min-height:1.2em;color:#ff8a65;font-size:14px';
      const actions = doc.createElement('div');
      actions.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
      const cancel = doc.createElement('button');
      cancel.type = 'button'; cancel.textContent = 'Abbrechen';
      cancel.style.cssText = 'padding:10px 14px;border-radius:8px;border:1px solid #444;background:transparent;color:inherit';
      const ok = doc.createElement('button');
      ok.type = 'submit'; ok.textContent = 'Anmelden';
      ok.style.cssText = 'padding:10px 14px;border-radius:8px;border:0;background:#ff6a1a;color:#fff;font-weight:600';
      actions.append(cancel, ok);
      form.append(status, actions);
      overlay.append(form);
      doc.body.append(overlay);
      email.focus();
      const finish = result => { overlay.remove(); resolve(result); };
      cancel.addEventListener('click', () => finish(false));
      form.addEventListener('submit', async event => {
        event.preventDefault();
        ok.disabled = true; status.textContent = 'Anmeldung läuft …';
        try { await submit(email.value.trim(), password.value); finish(true); }
        catch (error) { status.textContent = error.message; password.value = ''; password.focus(); }
        finally { ok.disabled = false; }
      });
    });
  }

  // Liefert true, sobald jemand angemeldet ist. options.auth: Firebase-SDK-Auth (Reporter).
  // options.askCredentials: Ersatz für das Formular (Tests).
  async function check(options = {}) {
    sdkAuth = options.auth || null;
    if (sdkAuth) {
      if (await sdkUser(sdkAuth)) return true;
    } else if (load()) {
      try { if (await token()) return true; } catch (_) {}
    }
    const submit = async (email, password) => {
      if (!email || !password) throw new Error('Bitte E-Mail und Passwort eingeben.');
      if (sdkAuth) {
        try { await sdkAuth.signInWithEmailAndPassword(email, password); }
        catch (error) { throw new Error(sdkMessage(error)); }
      } else {
        await restSignIn(email, password);
      }
    };
    return (options.askCredentials || showForm)(submit);
  }

  async function signOut() {
    store(null);
    if (sdkAuth) await sdkAuth.signOut();
  }

  function deny() {
    root.document.body.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100vh;color:#888;font-family:sans-serif;font-size:18px">Zugang verweigert.</div>';
  }

  root.MatchTrackerAccess = {check, token, signOut, deny};
})(globalThis);
