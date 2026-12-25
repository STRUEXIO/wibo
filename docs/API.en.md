# WiBo API and webhooks

[German original](API.md) · [Handbook](guide/README.md)

WiBo uses JSON over HTTPS at `https://board.example.org/api`. Error responses contain an `error` field. Expect 400 for invalid input, 401 for missing authentication, 403 for denied access, 404 for missing resources, 409 for conflicting revisions, 413 or 507 for storage limits and 422 for rejected changes. Endpoints are not versioned.

## Authenticate with a personal token

Open **API-Zugänge** in your profile. Choose read-only or read/write access and a lifetime from 30 days to unlimited. Store the token when shown. Inject it as WIBO_TOKEN from a secret manager.

```sh
curl -fsS -H "Authorization: Bearer $WIBO_TOKEN" https://board.example.org/api/teams
```

Team membership and board exceptions apply. Read-only tokens permit GET requests. Tokens cannot administer the instance, manage accounts or change login settings, even when issued to an administrator. Do not mix cookies and tokens. A token request needs no Origin header. The limit is 600 requests per minute per token.

Revoke tokens in the profile. Administrators can disable all tokens under Administration → Anmeldung → API-Zugänge. Creation and revocation appear in the audit log.

## Common endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/teams` | List your teams and roles |
| GET | `/teams/{team}/boards` | List team boards |
| POST | `/teams/{team}/boards` | Create a board with `{"title":"Workshop","projectId":null}` |
| POST | `/teams/{team}/boards/import` | Upload a .wibo.tar file as application/x-tar. Optional query parameter title. |
| POST | `/teams/{team}/boards/import/miro` | Import a Miro board with board, token and title fields |
| GET | `/teams/{team}/templates` | List templates by category. POST to `/teams/{team}/templates/{template}/boards` with a title to create a board. |
| GET | `/search?q=…&team=…` | Search across boards, cells, comments and file names |
| GET | `/boards/{board}` | Read the scene, role and permissions |
| PATCH | `/boards/{board}` | Rename a board with `{"title":"Review"}` |
| PUT | `/boards/{board}/scene` | Send only changed elements and a files object. Increment each version, generate a fresh versionNonce and retain deletions as isDeleted tombstones. |
| GET | `/boards/{board}/archive` | Download the board archive with file access |
| GET/POST | `/boards/{board}/comments` | List discussions or create a comment with action=create, id, objectId and body |
| GET | `/boards/{board}/files` | List attachments |
| GET/PUT | `/boards/{board}/timer` | Read or update the shared timer |
| GET/PUT | `/boards/{board}/flow` | Read or update the shared start time and moderated agenda |

See shared/scene-schema.mjs for the object fields and allowed shapes.

## Webhooks

Team owners configure HTTPS destinations and events under Teammitglieder → Webhooks.

| Event | When |
|---|---|
| `board.created` | Board created (also from a template or import) |
| `board.renamed` | Board renamed |
| `board.updated` | Board contents changed – bundled, at most once per minute and board |
| `comment.created` | Discussion started or answered |
| `file.uploaded` | Image or media file uploaded |
| `ping` | ‘Send test’ |

Every service is a `POST` with JSON:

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

Verify X-WiBo-Signature against the raw body before parsing JSON. Store the signing secret when issued. Use X-WiBo-Delivery to deduplicate retries and X-WiBo-Event to select the handler.

```js
import { createHmac, timingSafeEqual } from "node:crypto";
const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
const sent = Buffer.from(req.headers["x-wibo-signature"] ?? "");
const ok = sent.length === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(expected), sent);
```

Respond with 2xx within ten seconds. Redirects are not followed. Retries occur after 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours. Delivery records are kept for 14 days. Private addresses and HTTP are blocked by default. Keep WIBO_WEBHOOK_ALLOW_PRIVATE disabled in production.
