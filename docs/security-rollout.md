# Umstellung: Anmeldung statt PIN, Schreibschutz für die Datenbank

## Was sich ändert

| | Vorher | Nachher |
|---|---|---|
| Zugang Admin & Reporter | PIN `1909` im Client-Code (öffentliches Repo) | Firebase-Konto (E-Mail + Passwort) |
| Schreiben in die Datenbank | jeder, ohne Anmeldung (auch `PATCH` auf die Wurzel) | nur angemeldete Konten, die unter `admins/{uid}` freigeschaltet sind |
| Lesen (Website, Ticker) | öffentlich | **unverändert öffentlich** |
| Zuschauer-Ticker `?ticker=` | ohne Anmeldung | **unverändert ohne Anmeldung** |
| Dev-Modus `?dev=1`, Scoreboard | lokal, ohne Anmeldung | unverändert |

Regeln: [`database.rules.json`](../database.rules.json). Anmeldung: [`public/access-guard.js`](../public/access-guard.js).

## Reihenfolge (wichtig, sonst sperrt ihr euch aus)

Die Schritte 1–3 ändern nichts am laufenden Betrieb. Erst Schritt 5 schließt die Lücke.

1. **Anmeldung aktivieren** – Firebase-Konsole → Authentication → Sign-in method → *E-Mail/Passwort* einschalten.
2. **Konten anlegen** – Authentication → Users → *Nutzer hinzufügen* (je Admin/Reporter ein Konto). Die angezeigte **User UID** notieren.
3. **Konten freischalten** – Realtime Database → Daten → an der Wurzel Knoten `admins` anlegen, darunter je Konto `<UID>: true`.
4. **Code ausrollen** – Branch nach `main` mergen (GitHub Pages veröffentlicht). Danach in Admin und Reporter einmal anmelden und z. B. einen Spielplan-Eintrag speichern: muss klappen.
   Bis Schritt 5 sind die Regeln noch offen; Schreiben funktioniert also auch mit dem neuen Code.
5. **Regeln veröffentlichen** – entweder
   - Konsole → Realtime Database → Regeln → Inhalt von `database.rules.json` einfügen → *Veröffentlichen*, oder
   - `npx firebase-tools login` und `npx firebase-tools deploy --only database`.
6. **Prüfen**
   - Zuschauer-Ticker eines Spiels öffnen: Stand und Ereignisse erscheinen.
   - Website: Kader, Spielplan, News erscheinen.
   - Admin: speichern klappt nach Anmeldung.
   - Ohne Anmeldung schreiben muss scheitern, z. B.
     `curl -X PUT -d '"x"' "https://match-tracker-891ac-default-rtdb.europe-west1.firebasedatabase.app/app/securityProbe.json"` → `Permission denied`.

## Zurückrollen

Falls nach Schritt 5 etwas klemmt: Regeln in der Konsole wieder auf den alten Stand setzen (die Konsole zeigt den Verlauf), oder vorübergehend
`{"rules": {".read": true, ".write": true}}`. Der neue Code funktioniert mit beiden Regelständen.

## Hinweise

- Reporter-Geräte mit altem, zwischengespeichertem Stand einmal neu laden, sonst schreiben sie ohne Anmeldung und werden nach Schritt 5 abgewiesen.
- Der Firebase-Web-API-Schlüssel im Code ist kein Geheimnis; Schutz kommt ausschließlich aus den Regeln.
- Lesen bleibt bewusst öffentlich (Website, Ticker). Kinderfotos sind abgestimmt. Offene Punkte für später:
  - Kinderportraits aus dem Git-Repo nehmen (sind dort und in der Historie öffentlich), z. B. nur noch aus der Datenbank/einem Speicher laden.
  - Lesezugriff je Pfad enger fassen (z. B. `trainingSessions` nur angemeldet), sobald klar ist, was Website und Ticker brauchen.
  - Rollen trennen (Reporter dürfen nur `matches*` schreiben, Admins alles).
