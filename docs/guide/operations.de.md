# Konfiguration, Sicherung und Wiederherstellung

[Handbook / Handbuch](README.md) · [English](operations.md)

## Konfiguration

Diese Werte gelten für den Compose-Stack. Erstelle betroffene Container nach Änderungen neu. Halte .env aus Git und aus geteilten Protokollen heraus.

| Variable | Default / Standard | Purpose / Bedeutung |
| --- | --- | --- |
| WIBO_URL | required | Exact HTTPS origin without trailing slash / externe HTTPS-Adresse ohne abschließenden Schrägstrich |
| WIBO_SETUP_KEY | required | First account and encryption / erstes Konto und Verschlüsselung |
| DB_PASSWORD | required | PostgreSQL password on initialization / Datenbankpasswort bei Ersteinrichtung |
| WIBO_BIND_IP, WIBO_PORT | 127.0.0.1, 8090 | Published endpoint / Hostadresse und Port |
| WIBO_TRUST_PROXY | empty | Trusted proxy hops or CIDRs / vertrauenswürdige Proxy-Hops oder Netze |
| WIBO_TEAM_STORAGE_MB | 0 | Team quota, zero disables it / Teamkontingent, 0 unbegrenzt |
| WIBO_STORAGE_RESERVE_MB | 1024 | Free space reserve / freie Speicherreserve |
| TZ, BACKUP_TIME | Europe/Berlin, 02:30 | Local schedule / lokaler Zeitplan |
| BACKUP_KEEP_DAYS | 14 | Retention / Aufbewahrung in Tagen |

Compose setzt DB_HOST=postgres, DB_DATABASE=wibo und DB_USERNAME=wibo. Bei direkter Entwicklung konfigurierst du DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME und DB_PASSWORD in .env. WIBO_FILES_DIR zeigt im Stack auf /data/wibo und WIBO_BACKUP_DIR auf /backups. Bei einer bestehenden Datenbank erfordert ein Passwortwechsel auch die Änderung in PostgreSQL.

Zusätzliche App-Optionen müssen im environment des App-Dienstes ausdrücklich eingetragen werden. WIBO_STORAGE_CLEANUP=false deaktiviert die Dateibereinigung. WIBO_DEMO_MODE=true sperrt den Mailversand und setzt keine Daten zurück. Lasse WIBO_WEBHOOK_ALLOW_PRIVATE außerhalb isolierter Tests deaktiviert.

## Sichern und prüfen

Die Befehle verwenden das Release-Compose und das Projekt board. Für lokale Builds ergänze bei Compose -f docker-compose.build.yml und bei create sowie restore --compose docker-compose.build.yml. Starte die CLI unter Node 24 im passenden Quellbaum.

```sh
docker compose -p board exec -T backup node server/backup-service.mjs once
docker compose -p board logs --tail=20 backup
docker compose -p board stop app backup
node scripts/backup.mjs create --project board --output backups/before-update
node scripts/backup.mjs verify --input backups/before-update
docker compose -p board up -d
```

Verwende jedes Mal einen neuen Zielordner. Halte manifest.json, database.dump und files.wibo zusammen. Sichere den ursprünglichen Einrichtungsschlüssel getrennt. Lagere geprüfte Kopien extern. Eine Prüfsumme erkennt Beschädigungen und belegt keine Herkunft.

## Wiederherstellung proben

Nutze einen getrennten Host oder ein isoliertes Projekt mit leeren Volumes, freiem Port, ursprünglichem Schlüssel und derselben WiBo-Version. Sperre ausgehende Zustellungen und lasse den Proxy getrennt. Starte zunächst nur PostgreSQL und initialisiere die Dateirechte. Warte auf eine gesunde Datenbank.

```sh
docker compose -p rehearsal up -d postgres files-init
docker compose -p rehearsal ps -a
node scripts/backup.mjs restore --project rehearsal --input backups/before-update --confirm-empty
WIBO_PORT=9080 docker compose -p rehearsal up -d app
```

Prüfe Anmeldung, ein bekanntes Board, Texte und den Inhalt eines heruntergeladenen Anhangs. Wiederhole die Probe vor Updates, dokumentiere die alte Version und prüfe die Versionshinweise. Lade die passenden Images und starte mit up -d. Sichere bei Migrationsfehlern die Protokolle und stelle auf einem neuen Stack mit der vorherigen Version wieder her. Vermeide down -v bei benötigten Daten.

## Fehlersuche

- **502** · Prüfe App-Status und Erreichbarkeit vom Proxy aus.
- **Verbindungsabbruch** · Prüfe Adresse, WebSocket-Upgrade und Proxy-Zeitlimits.
- **413 oder 507** · Vergleiche Proxygrenzen, freien Speicher, Reserve und Teamkontingent.
- **Keine Sicherung** · Prüfe files-init, App-Status, Backup-Protokoll, Platz und Zeitplan.
