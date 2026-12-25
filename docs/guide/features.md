# Feature map · Funktionsübersicht

[Handbook / Handbuch](README.md) · [Editor details](../EDITOR.en.md) · [Editor im Detail](../EDITOR.md)

Settings below use the application defaults unless a variable is listed. Some features require permissions or configuration in administration. See [operations](operations.md) and [Betrieb](operations.de.md) for variable scope.

Die Funktionen verwenden die Standardeinstellungen, sofern keine Variable angegeben ist. Einige setzen entsprechende Rechte oder Einstellungen in der Administration voraus.

| Feature / Funktion | What to do / Anwendung | Configuration / Einrichtung |
| --- | --- | --- |
| Teams and projects / Teams und Projekte | Group boards by audience, sort and star them / Boards nach Zielgruppe ordnen und favorisieren | Team roles / Teamrollen |
| Search / Suche | Find text, table cells, comments or filenames across boards / Inhalte boardübergreifend finden | Board access / Boardrechte |
| Templates / Vorlagen | Start from a workshop layout or save a team template with versions / Workshop starten oder Teamvorlagen versionieren | Team permissions / Teamrechte |
| Canvas / Zeichenfläche | Pan, zoom, use the minimap, align, distribute and group / Bewegen, zoomen, ausrichten, verteilen und gruppieren | — |
| Drawing / Zeichnen | Pens, erasers, shapes, outlines, connectors and arrows / Stifte, Radierer, Formen, Konturen, Verbinder und Pfeile | — |
| Text and notes / Text und Notizen | Paste notes, format ranges, rotate, link, search and replace / Einfügen, formatieren, drehen, verknüpfen und ersetzen | — |
| Layers and frames / Ebenen und Rahmen | Reorder, group, lock and scale / Sortieren, gruppieren, sperren und skalieren | Editing rights / Bearbeitungsrechte |
| Mind maps / Mindmaps | Add branches with Tab and siblings with Shift+Enter / Äste mit Tab, Nachbarn mit Umschalt+Enter | — |
| Tables and timelines / Tabellen und Zeitleisten | Paste spreadsheet ranges and schedule cards / Zellbereiche einfügen und Karten einplanen | — |
| Kanban | Convert a frame and drag tasks across columns / Rahmen umwandeln und Karten verschieben | — |
| Live editing / Live-Bearbeitung | See peers, follow a view, pause or reconnect / Präsenz, Folgen, Pausieren und Wiederverbinden | WIBO_URL, WebSockets |
| Facilitation / Moderation | Run agendas, timers, reactions and speaker queues / Agenda, Timer, Reaktionen und Wortmeldungen steuern | Workshop permissions / Workshoprechte |
| Dot voting / Punktabstimmung | Set a budget and select eligible items / Budget setzen und Objekte auswählen | Workshop permissions / Workshoprechte |
| Presentation / Präsentation | Present frames, switch windows, invite by QR and control transitions / Rahmen, Regieansicht, QR und Übergänge | WIBO_URL |
| Comments / Kommentare | Discuss, reply, mention people and export threads / Antworten, erwähnen und Diskussionen exportieren | Notifications / Benachrichtigungen |
| Images and PDFs / Bilder und PDFs | Place, resize, crop or import selected pages / Platzieren, skalieren, zuschneiden, Seiten wählen | WIBO_FILES_DIR |
| Audio and video / Audio und Video | Upload and play recordings / Aufzeichnungen hochladen und abspielen | Proxy limits / Proxygrenzen |
| File library / Dateiliste | Preview, filter, rename, download or archive / Vorschau, Filter, Umbenennen, Download und Archiv | WIBO_TEAM_STORAGE_MB, WIBO_STORAGE_RESERVE_MB |
| Saved versions / Gespeicherte Stände | Inspect and restore earlier board content / Frühere Inhalte prüfen und wiederherstellen | WIBO_STORAGE_CLEANUP |
| Import and export / Import und Export | Miro API, Mural CSV, board archives, SVG, PNG and PDF / Migration, Austausch und Druck | Miro token for imports / Miro-Token für Importe |
| Guests / Gäste | Share, review and revoke links / Links teilen, prüfen und widerrufen | WIBO_URL |
| Accounts / Konten | Profile, login methods, passkeys, sessions, team roles and exceptions / Profil, Anmeldeverfahren, Passkeys, Sitzungen und Rechte | HTTPS, OpenID Connect settings |
| Administration | Appearance, access, mail queue, activity log and health / Erscheinungsbild, Zugriff, Mailwarteschlange, Protokoll und Systemstatus | WIBO_SETUP_KEY, SMTP settings |
| Integrations / Schnittstellen | Personal tokens and signed webhooks / Persönliche Zugänge und signierte Webhooks | API settings, WIBO_WEBHOOK_ALLOW_PRIVATE off |
| Storage and recovery / Speicher und Wiederherstellung | Scheduled snapshots, verification, restore and optional S3 copy / Sicherung, Prüfung, Wiederherstellung und optionale S3-Kopie | TZ, BACKUP_TIME, BACKUP_KEEP_DAYS, WIBO_BACKUP_DIR |

## Examples · Beispiele

![Board library / Boardübersicht](../assets/overview.png)

![Design thinking](../assets/design.png)

![Mind map / Mindmap](../assets/mindmap.png)

![Workshop agenda](../assets/workshop.png)
