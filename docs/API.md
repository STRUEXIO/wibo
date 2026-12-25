# WiBo-Schnittstelle (API) und Webhooks

Die Schnittstelle ist dieselbe, die die WiBo-Oberfläche nutzt; sie ist JSON über HTTPS unter `https://<instanz>/api`. Fehler kommen als `{ "error": "…" }` mit passendem HTTP-Status (400 Eingabe, 401 nicht angemeldet, 403 keine Rechte, 404, 409 Änderungsstand veraltet, 413/507 Speicher, 422 fachlich unzulässig).

> Hinweis: Die Endpunkte sind nicht versioniert. Feldnamen können sich bis zur Freigabe für den Mitgliederbetrieb noch ändern.

## Anmeldung mit persönlichem API-Zugang

1. Im Profil unter **API-Zugänge** einen Zugang anlegen: *Nur lesen* oder *Lesen und Schreiben*, Gültigkeit 30 Tage bis unbegrenzt. Der Zugang (`wibo_pat_…`) wird nur einmal angezeigt.
2. Bei jeder Anfrage mitsenden:

```bash
curl -H "Authorization: Bearer wibo_pat_…" https://wibo.example.de/api/teams
```

Regeln:

- Ein Zugang handelt mit den Rechten der Person in ihren Teams und Boards (Teamrolle und Board-Ausnahmen gelten unverändert).
- *Nur lesen* erlaubt nur `GET`.
- Administration (`/api/admin/…`), Benutzerverwaltung (`/api/users/…`) und Kontoeinstellungen (`/api/account/…`, Anmeldung, Passwort) sind mit Zugängen nie erreichbar – unabhängig von Groß-/Kleinschreibung oder Kodierung des Pfads. Ein Zugang eines Administrationskontos hat keine Administrationsrechte und arbeitet wie ein normales Teammitglied.
- Anfragen mit Zugang brauchen keinen `Origin`-Header und keine Cookies (Cookies und Zugang nicht mischen).
- Limit: 600 Anfragen pro Minute und Zugang.
- Widerrufen im Profil wirkt sofort. Die Administration kann alle Zugänge unter *Administration → Anmeldung → API-Zugänge* abschalten.
- Anlegen und Widerrufen stehen im Administrationsprotokoll.

## Wichtige Endpunkte

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/teams` | Eigene Teams mit Rolle |
| GET | `/teams/{team}/boards` | Boards eines Teams |
| POST | `/teams/{team}/boards` | Board anlegen `{ "title": "…", "projectId": null }` |
| POST | `/teams/{team}/boards/import` | Boardarchiv (`.wibo.tar`, Body = Datei, `Content-Type: application/x-tar`) als neues Board einlesen; optional `?title=` |
| POST | `/teams/{team}/boards/import/miro` | Miro-Board übernehmen `{ "board": "<Link oder ID>", "token": "<Miro-Token>", "title": "…" }` |
| GET | `/teams/{team}/templates` | Vorlagen mit Bereich (`category`: `workshop`, `ideas`, `strategy`, `projects`, `education`, `team`; eigene Teamvorlagen `custom`); `POST /teams/{team}/templates/{vorlage}/boards` legt ein Board daraus an |
| GET | `/search?q=…&team=…` | Boardübergreifende Suche (Titel, Objekte, Tabellenzellen, Kommentare, Dateinamen) |
| GET | `/boards/{board}` | Board mit Szene (`scene.elements`), Rolle und Rechten |
| PATCH | `/boards/{board}` | Umbenennen `{ "title": "…" }` |
| PUT | `/boards/{board}/scene` | Objekte speichern `{ "elements": [...], "files": {} }` – nur geänderte Objekte schicken, jedes mit um 1 erhöhter `version` und neuer `versionNonce`; gelöschte Objekte mit `isDeleted: true` (bleiben als Tombstone) |
| GET | `/boards/{board}/archive` | Boardarchiv herunterladen (benötigt Dateirechte) |
| GET/POST | `/boards/{board}/comments` | Diskussionen lesen bzw. `{ "action": "create", "id": "<uuid>", "objectId": null, "body": "…" }` |
| GET | `/boards/{board}/files` | Dateien des Boards |
| GET/PUT | `/boards/{board}/timer` | Workshop-Timer |
| GET/PUT | `/boards/{board}/flow` | Gemeinsame Startzeit und moderierter Ablauf |

Objektformat: siehe `shared/scene-schema.mjs` (Typen `rectangle` = Notizzettel, `box`, `ellipse`, `diamond`, `text`, `frame`, `line`, `arrow`, `pen`, `image`, `audio`, `video`, `table`).

## Webhooks

Besitzerinnen und Besitzer eines Teams legen unter **Teammitglieder → Webhooks** Zieladressen (https) an und wählen Ereignisse:

| Ereignis | Wann |
|---|---|
| `board.created` | Board angelegt (auch aus Vorlage oder Import) |
| `board.renamed` | Board umbenannt |
| `board.updated` | Boardinhalt geändert – gebündelt, höchstens einmal pro Minute und Board |
| `comment.created` | Diskussion begonnen oder beantwortet |
| `file.uploaded` | Bild oder Mediendatei hochgeladen |
| `ping` | „Test senden“ |

Jede Zustellung ist ein `POST` mit JSON:

```json
{
  "id": "6b0f…",
  "event": "comment.created",
  "createdAt": "2026-11-11T15:06:29.115Z",
  "team": { "id": "…", "name": "Klimateam" },
  "data": {
    "board": { "id": "…", "title": "Workshop", "url": "https://wibo.example.de/?board=…" },
    "comment": { "threadId": "…", "objectId": null, "body": "Gute Idee!", "author": "Anna", "reply": false }
  }
}
```

Kopfzeilen: `X-WiBo-Event`, `X-WiBo-Delivery` (eindeutige ID, zum Erkennen von Wiederholungen) und `X-WiBo-Signature: sha256=<hex>` – HMAC-SHA256 des unveränderten Bodys mit dem Signatur-Geheimnis (`whsec_…`, wird beim Anlegen bzw. „Neues Geheimnis“ einmal angezeigt).

Prüfung in Node.js:

```js
import { createHmac, timingSafeEqual } from "node:crypto";
const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
const sent = Buffer.from(req.headers["x-wibo-signature"] ?? "");
const ok = sent.length === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(expected), sent);
```

Zustellung: Antwort 2xx gilt als zugestellt (Zeitlimit 10 s, Weiterleitungen werden nicht verfolgt). Sonst bis zu fünf Wiederholungen nach 1 min, 5 min, 30 min, 2 h und 6 h. Die letzten Zustellungen stehen in der Webhook-Liste; Einträge werden nach 14 Tagen gelöscht. Adressen in internen Netzen (localhost, 10.x, 192.168.x, 169.254.x, fc00::/7 …) werden abgelehnt – auch wenn ein Name dorthin auflöst. Für Testumgebungen erlaubt `WIBO_WEBHOOK_ALLOW_PRIVATE=true` interne Ziele und http.
