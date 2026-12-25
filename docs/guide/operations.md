# Configuration, backups and recovery

[Handbook / Handbuch](README.md) · [Deutsch](operations.de.md)

## Configuration reference

The following settings apply to the Compose stack. Recreate affected containers after edits. Keep .env out of Git and out of shared logs.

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

Compose sets DB_HOST=postgres, DB_DATABASE=wibo and DB_USERNAME=wibo. For direct development use DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME and DB_PASSWORD in .env. WIBO_FILES_DIR points to /data/wibo and WIBO_BACKUP_DIR to /backups in the stack. Never change DB_PASSWORD on an initialized volume without changing the database credential as well.

Additional app-only settings require explicit mapping in the app environment. WIBO_STORAGE_CLEANUP=false disables automatic file cleanup. WIBO_DEMO_MODE=true disables email and does not reset data. Keep WIBO_WEBHOOK_ALLOW_PRIVATE off outside isolated tests.

## Back up and verify

Commands below assume the release Compose file and project board. For a local build add -f docker-compose.build.yml to Compose and --compose docker-compose.build.yml to create and restore. Run the CLI from a matching source checkout with Node 24.

```sh
docker compose -p board exec -T backup node server/backup-service.mjs once
docker compose -p board logs --tail=20 backup
docker compose -p board stop app backup
node scripts/backup.mjs create --project board --output backups/before-update
node scripts/backup.mjs verify --input backups/before-update
docker compose -p board up -d
```

Use a new output directory each time. Keep manifest.json, database.dump and files.wibo together. Store a separate protected copy of the original setup key. Move verified copies off host. A checksum detects corruption, not provenance.

## Restore rehearsal

Use a separate host or isolated project with empty volumes, an unused port, the original key and the same WiBo version. Disable outbound delivery and keep the proxy disconnected. Start only PostgreSQL and initialize file permissions. Wait until PostgreSQL is healthy.

```sh
docker compose -p rehearsal up -d postgres files-init
docker compose -p rehearsal ps -a
node scripts/backup.mjs restore --project rehearsal --input backups/before-update --confirm-empty
WIBO_PORT=9080 docker compose -p rehearsal up -d app
```

Verify login, a known board, text and downloaded attachment bytes. Before upgrades repeat the rehearsal, record the old image version and check the new release notes. Pull matching images and run up -d. If migration fails, preserve logs and restore into a fresh stack running the previous version. Never run down -v against data you need.

## Troubleshooting

- **502** · Check app health and the proxy destination from the proxy host.
- **Disconnected** · Check the exact origin, WebSocket upgrade and proxy timeouts.
- **413 or 507** · Compare proxy limits, file volume space, reserve and team quota.
- **No backup** · Check files-init, app health, backup logs, available space and clock settings.
