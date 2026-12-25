# Access and integrations

[Handbook / Handbuch](README.md) · [Deutsch](admin.de.md)

## Roles and sessions

Create a team for each group that shares access. Use board exceptions for restricted work, then check access as an ordinary member. Guest links grant access to the shared board. Use read access for observers and revoke individual links after a session. Review active sessions and audit events when someone leaves.

Keep a tested local administrator account before enabling single sign-on. Copy the callback address displayed in the SSO settings to the OpenID Connect provider. Enter the issuer and client credentials and test a second session before enforcing policies. Add passkeys in the profile on a trusted device using the final HTTPS domain.

## Mail and backups

Configure SMTP in administration. Match port and TLS mode to the mail provider, enter sender and credentials and send a test message. Check the queue before resending. The setup key protects saved secrets. For S3-compatible backup storage configure a dedicated destination and test download, decryption and verification in isolation.

## API and webhooks

In the profile create a read-only API token with a limited lifetime. Save it immediately. Supply WIBO_TOKEN through a secret manager in the shell. List teams first and use a returned ID for the second request.

```sh
base=https://board.example.org/api
curl -fsS -H "Authorization: Bearer $WIBO_TOKEN" "$base/teams"
curl -fsS -H "Authorization: Bearer $WIBO_TOKEN" "$base/teams/$TEAM_ID/boards"
```

A write token still obeys board permissions. Revoke tokens in the profile. For webhooks configure a public HTTPS endpoint as a team owner. Verify X-WiBo-Signature against the raw request body with HMAC-SHA256, deduplicate X-WiBo-Delivery and return 2xx promptly. Inspect recent deliveries after a failure.
