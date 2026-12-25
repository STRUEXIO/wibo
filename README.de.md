![WiBo · Gemeinsames Whiteboard](docs/assets/wibo.svg)

[English](README.md) · [Handbuch](docs/guide/README.md) · [Editor](docs/EDITOR.md) · [Sicherheit](SECURITY.md)

# WiBo

Mit WiBo moderierst du Workshops auf deinem eigenen Server. Sammelt Ideen auf Notizen, gruppiert sie in Rahmen und stimmt gemeinsam ab. Aus den Ergebnissen entsteht direkt auf dem Board ein Kanban-Plan. Gäste können über einen Freigabelink teilnehmen.

**Entwicklungsvorschau** · AGPL-3.0-only · React und SVG · PostgreSQL 16

| Ziel | Einstieg |
| --- | --- |
| Retrospektive moderieren | [Board, Timer und Abstimmung](docs/guide/workshop.de.md) |
| Entscheidungen sichern | [Tabellen, Mindmaps, Dateien und Export](docs/guide/boards.de.md) |
| Zugriff verwalten | [Teams, Gäste, Passkeys und Schnittstellen](docs/guide/admin.de.md) |
| Instanz betreiben | [Installation](docs/guide/install.de.md) · [Sicherung und Wiederherstellung](docs/guide/operations.de.md) |

[Alle Funktionen](docs/guide/features.md) · [Proxy-Beispiele](docs/guide/proxy.md) · [Editor](docs/EDITOR.md)

![Retrospektive](docs/assets/retro.png)

| Ideen sammeln und abstimmen | Aufgaben in Kanban planen |
| --- | --- |
| ![Voting](docs/assets/voting.png) | ![Kanban](docs/assets/kanban.png) |

Die Anwendung liefert unter **Quellcode (AGPL)** den Quellstand des Builds als Archiv.

## Lokal starten

Du brauchst einen Checkout, Docker Compose, OpenSSL und einen HTTPS-Reverse-Proxy. Ersetze die Beispieldomain durch deine Adresse.

```sh
sh init-env.sh https://board.example.org
docker compose -f docker-compose.build.yml build app
docker compose -f docker-compose.build.yml up -d
curl -fsS http://127.0.0.1:8090/api/health
```

Warte, bis Datenbank und App bereit sind. Leite HTTPS und WebSockets an Port 8090 weiter. Öffne deine Adresse und richte das erste Konto mit WIBO_SETUP_KEY aus der geschützten .env ein. Bewahre diesen Schlüssel für die Wiederherstellung auf.

Die Standard-Compose-Datei setzt ein veröffentlichtes Image voraus. [Portainer, andere Ports und Voraussetzungen](docs/guide/install.de.md).

[Mitwirken](CONTRIBUTING.md) · [Lizenz](LICENSE) · [Drittanbieter](THIRD_PARTY_NOTICES.md) · [Hosting bei STRUEX](https://struex.com)
