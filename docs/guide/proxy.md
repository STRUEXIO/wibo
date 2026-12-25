# HTTPS and WebSockets · HTTPS und WebSockets

Use one example. Replace board.example.org with the DNS name in WIBO_URL. Keep WiBo on loopback when the proxy runs directly on the host. Only expose the proxy. The examples assume the default port 8090. Configure WIBO_TRUST_PROXY for the actual proxy path, for example 1 for exactly one trusted hop with no direct client access.

Wähle ein Beispiel. Ersetze board.example.org durch den DNS-Namen aus WIBO_URL. Läuft der Proxy auf dem Host, bleibt WiBo an Loopback gebunden. Nur der Proxy ist öffentlich erreichbar. Die Beispiele verwenden Port 8090. Setze WIBO_TRUST_PROXY passend zur Kette, zum Beispiel 1 bei genau einem vertrauenswürdigen Proxy ohne direkten Clientzugriff.

## Nginx

Put the map in the http context and adjust the certificate paths. Use your existing TLS configuration. / Setze map in den http-Kontext und passe die Zertifikatspfade an. Nutze deine vorhandene TLS-Konfiguration.

```nginx
map $http_upgrade $wibo_connection {
    default upgrade;
    '' close;
}
server {
    listen 443 ssl;
    server_name board.example.org;
    ssl_certificate /etc/letsencrypt/live/board.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/board.example.org/privkey.pem;
    client_max_body_size 260m;
    location / {
        proxy_pass http://127.0.0.1:8090;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $wibo_connection;
        proxy_read_timeout 3600s;
    }
}
```

## Caddy

With public DNS and ports 80 and 443 routed to Caddy, add this to the Caddyfile. / Bei öffentlichem DNS und an Caddy weitergeleiteten Ports 80 und 443 ergänze die Caddyfile.

```caddyfile
board.example.org {
    reverse_proxy 127.0.0.1:8090
}
```

## Traefik

Dynamic file provider configuration for a host-based Traefik instance with an existing websecure entry point and le certificate resolver. In a container use a shared proxy network and http://app:3000 instead of host loopback. Keep the database on the internal network.

Dynamische Datei für Traefik auf dem Host mit vorhandenem Einstiegspunkt websecure und Zertifikatsresolver le. Im Container verwende ein gemeinsames Proxy-Netz und http://app:3000. Die Datenbank bleibt im internen Netz.

```yaml
http:
  routers:
    wibo:
      rule: "Host(`board.example.org`)"
      entryPoints: [websecure]
      service: wibo
      tls:
        certResolver: le
  services:
    wibo:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:8090
```

## Check · Prüfung

Run curl -fsS https://board.example.org/api/health. Verify that two sessions see the same changes, the WebSocket receives HTTP 101 and seeking in a video works. A 413 response often means the proxy upload limit is lower than the WiBo limit.

Prüfe mit curl -fsS https://board.example.org/api/health die Erreichbarkeit. Vergleiche Änderungen in zwei Sitzungen, prüfe HTTP 101 für WebSockets und springe in einem Video vor. Bei HTTP 413 kontrolliere das Uploadlimit des Proxys.
