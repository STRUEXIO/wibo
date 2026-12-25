# Zugriff und Integrationen

[Handbook / Handbuch](README.md) · [English](admin.md)

## Rollen und Sitzungen

Erstelle ein Team je gemeinsamem Zugriffsbereich. Schränke vertrauliche Boards über Board-Ausnahmen ein und prüfe sie als normales Mitglied. Gastlinks gelten für das geteilte Board. Vergib Leserechte an Beobachter und widerrufe einzelne Links nach dem Termin. Prüfe bei Austritten Sitzungen und Administrationsprotokoll.

Behalte vor der Aktivierung von Single Sign-on ein getestetes lokales Administratorkonto. Übernimm die Rücksprungadresse aus den SSO-Einstellungen beim OpenID-Connect-Anbieter. Hinterlege Aussteller und Client-Zugangsdaten. Teste eine zweite Sitzung vor dem Aktivieren von Vorgaben. Registriere Passkeys im Profil auf einem vertrauenswürdigen Gerät unter der endgültigen HTTPS-Domain.

## Mail und Sicherungen

Richte SMTP im Administrationsbereich ein. Stimme Port und TLS-Modus auf den Anbieter ab, trage Absender und Zugangsdaten ein und sende eine Testmail. Prüfe vor Wiederholungen die Warteschlange. Der Einrichtungsschlüssel schützt gespeicherte Geheimnisse. Richte für S3-kompatible Sicherungen ein separates Ziel ein und teste Download, Entschlüsselung und Prüfung isoliert.

## API und Webhooks

Lege im Profil einen befristeten API-Zugang mit Leserecht an. Sichere den einmal angezeigten Wert. Setze WIBO_TOKEN in der Shell über einen Passwortmanager. Frage zuerst die Teams ab und verwende eine erhaltene ID im zweiten Aufruf.

```sh
base=https://board.example.org/api
curl -fsS -H "Authorization: Bearer $WIBO_TOKEN" "$base/teams"
curl -fsS -H "Authorization: Bearer $WIBO_TOKEN" "$base/teams/$TEAM_ID/boards"
```

Auch Schreibzugänge unterliegen den Boardrechten. Widerrufe Zugänge im Profil. Hinterlege als Teaminhaber für Webhooks einen öffentlichen HTTPS-Endpunkt. Prüfe X-WiBo-Signature mit HMAC-SHA256 am unveränderten Request-Body, erkenne Wiederholungen über X-WiBo-Delivery und bestätige zeitnah mit 2xx. Prüfe nach Fehlern die letzten Zustellungen.
