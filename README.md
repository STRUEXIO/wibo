![WiBo · Collaborative whiteboard](docs/assets/wibo.svg)

[Deutsch](README.de.md) · [Handbook](docs/guide/README.md) · [Operations](docs/guide/operations.md) · [Security](SECURITY.md)

# WiBo

Run a workshop on a whiteboard your team hosts. Gather ideas on sticky notes, group them into frames, vote and turn the results into a Kanban board. Guests can join through a shared link.

**Development preview** · AGPL-3.0-only · React and SVG · PostgreSQL 16

| Goal | Start here |
| --- | --- |
| Plan a retrospective | [Create a board, set a timer and vote](docs/guide/workshop.md) |
| Capture decisions | [Tables, mind maps, files and exports](docs/guide/boards.md) |
| Control access | [Teams, guests, passkeys and integrations](docs/guide/admin.md) |
| Run your instance | [Installation](docs/guide/install.md) · [Backups and recovery](docs/guide/operations.md) |

[Feature map](docs/guide/features.md) · [Proxy examples](docs/guide/proxy.md) · [Editor](docs/EDITOR.en.md)

![Sailboat retrospective](docs/images/en/retro.png)

| Collect ideas and vote | Plan work in Kanban |
| --- | --- |
| ![Voting](docs/images/en/voting.png) | ![Kanban](docs/images/en/board.png) |

Choose **English** or **Deutsch** at sign-in or in your account menu. [Set up WiBo](docs/getting-started.en.md) or [follow the illustrated workshop guide](docs/workspace.en.md).

The **Source code (AGPL)** link downloads the source archive for the running build.

## Run locally

From a checkout with Docker Compose, OpenSSL and an HTTPS reverse proxy, replace the example origin with your own.

```sh
sh init-env.sh https://board.example.org
docker compose -f docker-compose.build.yml build app
docker compose -f docker-compose.build.yml up -d
curl -fsS http://127.0.0.1:8090/api/health
```

Wait for PostgreSQL and WiBo to become healthy. Forward HTTPS and WebSockets to port 8090. Open the configured origin and use WIBO_SETUP_KEY from the protected .env file for the first account. Keep this key for recovery.

The default Compose file targets release images. Use it only with a published version. [Portainer, custom ports and prerequisites](docs/guide/install.md).

[Contributing](CONTRIBUTING.md) · [License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [STRUEX hosting](https://struex.com)
