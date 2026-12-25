# Installation und Ersteinrichtung

[Handbook / Handbuch](README.md) · [English](install.md)

![overview](../assets/overview.png)

## Installation wählen

Verwende eine eigene Domain, einen HTTPS-Reverse-Proxy mit WebSocket-Unterstützung, Docker mit Compose v2 und dauerhaften Speicher für PostgreSQL, Anhänge und Sicherungen. Für lokale Builds brauchst du Git und OpenSSL. Plane Platz für mindestens eine weitere vollständige Sicherung ein.

## Aus dem Quellcode

Führe die Befehle im Projektverzeichnis aus. Ersetze zuerst die Adresse. Das Hilfsskript überschreibt keine vorhandene .env. Verwende dauerhaft denselben Projektnamen, damit Compose deine Volumes wiederfindet.

```sh
sh init-env.sh https://board.example.org
docker compose -p board -f docker-compose.build.yml build app
docker compose -p board -f docker-compose.build.yml up -d
docker compose -p board -f docker-compose.build.yml ps -a
```

files-init endet mit Status 0. Sobald PostgreSQL bereit ist, aktualisiert WiBo das Schema. Nach erfolgreicher Gesundheitsprüfung der Anwendung startet der Sicherungsdienst. Prüfe die erste Sicherung unter Administration → Systemstatus.

## Veröffentlichte Images und Portainer

Sobald ein passender Release existiert, lade docker-compose.yml und init-env.sh aus diesem Release herunter. Führe das Hilfsskript einmal aus. App, files-init und Backup müssen denselben Tag verwenden.

```sh
docker compose -p board config --quiet
docker compose -p board pull
docker compose -p board up -d
docker compose -p board ps -a
```

Wähle in Portainer eine Docker-Standalone-Umgebung und unter Stacks → Add stack den Webeditor. Füge docker-compose.yml ein und hinterlege die erzeugten Variablen in den Stack-Einstellungen. Sichere die Geheimnisse getrennt. Starte den Stack und prüfe die Dienstprotokolle. Eine zweite Instanz braucht einen eigenen Stacknamen, eine eigene Adresse, einen anderen Host-Port und eigene Schlüssel.

## Proxy und erster Zugang

Setze für Port 9080 WIBO_PORT=9080, erstelle die App neu und leite den Proxy an 127.0.0.1:9080 weiter. Der Container behält Port 3000. Bei einem externen Proxy nutze eine private Schnittstelle und beschränke die Firewall auf den Proxy. Reiche Host, X-Forwarded-Proto, X-Forwarded-For sowie die WebSocket-Header Upgrade und Connection weiter.

Öffne die HTTPS-Adresse. Gib Einrichtungsschlüssel, Namen, E-Mail und ein eigenes Passwort ein. Erstelle ein Testboard und öffne eine zweite Sitzung. Prüfe den Verbindungsstatus und ob Änderungen im zweiten Fenster erscheinen.

[HTTPS · Nginx, Caddy, Traefik](proxy.md)
