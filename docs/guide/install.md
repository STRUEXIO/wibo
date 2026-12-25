# Install and open WiBo

[Handbook / Handbuch](README.md) · [Deutsch](install.de.md)

![overview](../assets/overview.png)

## Choose a deployment

Use a dedicated DNS name, an HTTPS reverse proxy with WebSocket support, Docker with Compose v2 and persistent storage for PostgreSQL, attachments and backups. For local builds, install Git and OpenSSL. Leave room for an additional complete backup.

## From a checkout

Run the following from the project root. Replace the origin first. The helper refuses to overwrite an existing .env. Set a project name consistently so that future commands find the same volumes.

```sh
sh init-env.sh https://board.example.org
docker compose -p board -f docker-compose.build.yml build app
docker compose -p board -f docker-compose.build.yml up -d
docker compose -p board -f docker-compose.build.yml ps -a
```

files-init exits with status 0. PostgreSQL must become healthy before WiBo migrates its schema. The backup service starts after the application health check succeeds. Check the first snapshot in Administration → Systemstatus.

## Published images and Portainer

Only after a corresponding release exists, download docker-compose.yml and init-env.sh from the same release. Run the helper once, then use the following commands. The app, files-init and backup must use the same tag.

```sh
docker compose -p board config --quiet
docker compose -p board pull
docker compose -p board up -d
docker compose -p board ps -a
```

In Portainer choose a Docker Standalone environment, Stacks → Add stack, paste docker-compose.yml and enter the generated variables in the stack settings. Save the secrets separately. Deploy and check the service logs. For a second instance use a different stack name, origin, host port and independent secrets.

## Proxy and first login

For port 9080 set WIBO_PORT=9080, recreate the app and forward the proxy to 127.0.0.1:9080. Leave container port 3000 unchanged. For a proxy on another host bind to a private interface and restrict the firewall to that proxy. Preserve Host, X-Forwarded-Proto, X-Forwarded-For and the WebSocket Upgrade and Connection headers.

Open the HTTPS origin. Enter the setup key, name, email and a unique password. Create a test board and open a second session. Check that the connection indicator becomes live and that edits appear in the other window.

[HTTPS · Nginx, Caddy, Traefik](proxy.md)
