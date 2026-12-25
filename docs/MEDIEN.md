# Audio und Video · ab v0.3.0

Im Board **+ → Audio einfügen** oder **Video einfügen** wählen, Datei und Darstellung auswählen und **Hochladen und platzieren** drücken. Der Upload zeigt Fortschritt und kann abgebrochen werden. Zum Hochladen und sofortigen Platzieren sind Datei- und Inhaltsrechte erforderlich. Bereits gespeicherte Medien lassen sich über **Dateien → Dateiaktionen → Auf Board platzieren** erneut verwenden; dafür genügen Inhaltsrechte.

Die Auswahlleiste eines Medienobjekts enthält **Playerdarstellung**:

- **Schmale Leiste:** kompakte Audiosteuerung. Bei Videos wird der Ton wiedergegeben; der Vergrößern-Knopf öffnet das Video im großen Dialog.
- **Playerfenster:** Video direkt auf dem Board; Audio mit Symbol und Wiedergabeleiste. Größe über die Ecken ändern, Position über die Kopfzeile verschieben.
- **Im Dialog öffnen:** kompakte Karte mit einem Knopf für den großen Player. Der Dialog passt sich auch schmalen Bildschirmen an.

**Player laden** lädt die Medieninformationen; anschließend startet die native Wiedergabetaste. Es gibt kein automatisches Abspielen. Zeit, Pause und Lautstärke gelten nur für die jeweilige Person. Darstellung, Größe, Titel und Position werden mit dem Board geteilt. Beim Wechsel der Playerdarstellung kann die lokale Wiedergabeposition zurückgesetzt werden. Die Modusänderung unterstützt Rückgängig/Wiederholen und beide Sperrarten. Eine Objektsperre verhindert Änderungen am Boardobjekt, nicht das Abspielen.

## Formate und Grenzen

Audio: MP3, WAV, Ogg, M4A und WebM. Video: MP4/M4V und WebM. Maximal **250 MiB je Mediendatei** (in der Oberfläche als 250 MB bezeichnet). Ein Datei-Upload pro Dialog. Der Server prüft zulässigen Medientyp und Containersignatur, dekodiert oder transkodiert die Datei aber nicht. Ein korrekter Container garantiert daher keinen im jeweiligen Browser unterstützten Codec. MP4 mit H.264/AAC ist ein verbreitetes Austauschformat; tatsächliche Browser-/Geräteunterstützung prüfen. Bei Wiedergabefehlern bietet der Player erneutes Laden und Download an.

Die bisherigen 5-MiB-Grenzen für allgemeine Anhänge und Bildquellen bleiben erhalten. Große Medien über die beiden neuen Einträge unter **+** hochladen, nicht über den allgemeinen Anhang-Upload. Dateiliste und Filter erkennen Audio/Video. Einzelne Medien-Downloads werden direkt dem Browser übergeben und lassen sich dort abbrechen; der bestehende ZIP-Download bleibt insgesamt auf 50 MiB begrenzt.

## Speicherung und Rechte

Binäre Uploads werden mit einer Größenbegrenzung direkt auf das vorhandene `wibo-files`-Volume geschrieben, gehasht und vor dem Datenbankeintrag dauerhaft gespeichert. Keine Base64-Kopie großer Dateien im Anwendungsspeicher. Rechte werden nach einem längeren Upload erneut geprüft. Abgebrochene Streams entfernen ihre temporäre Datei. Bei unterbrochener Bestätigung zuerst unter **Dateien** prüfen, ob der Upload bereits angekommen ist. Bestätigte Dateien bleiben erhalten, auch wenn das anschließende Platzieren nicht möglich war. Unreferenzierte fertige Objekte werden wie bisher nicht automatisch gelöscht.

Native Player rufen die Dateien mit autorisierten HTTP-Range-Anfragen ab. Für Gäste wird per vorhandenem Gast-Header ein maximal eine Stunde gültiger, Board-spezifischer HttpOnly-Cookie vergeben, während geladener Wiedergabe alle 30 Minuten erneuert. Jede neue Medienanfrage prüft erneut die aktuellen Boardrechte und Ablauf/Widerruf des Gastlinks. Gastschlüssel stehen weder in Player-URLs noch in Boarddaten. Bereits heruntergeladene oder gepufferte Inhalte können technisch nicht zurückgerufen werden. Nach App-Neustart gegebenenfalls **Erneut laden** verwenden; die kurzlebigen Gastfreigaben liegen nur im App-Prozess.

Vorlagen, gespeicherte Stände und Kopien übernehmen Dateiverweise und Medientyp. Identische Inhalte bleiben eine Datei im Volume; Kopien erhalten eigene Metadateneinträge. Eine Vorlage enthält höchstens 20, ein Stand höchstens 40 verschiedene platzierte Dateien; jeweils bis 1 GiB insgesamt. Bilder-, Audio- und Videoreferenzen einschließlich Undo-Verlauf schützen die Datei vor dem Löschen. Statische SVG/PNG/PDF-Exporte und Vorlagen-/Standvorschauen zeigen beschriftete Medienplatzhalter.

## Deployment und Sicherung

Keine neuen Dienste, Volumes oder Umgebungsvariablen. Vor einem Update Datenbank und Dateivolume zusammen nach [OPERATIONS.md](OPERATIONS.md) sichern. **Datenbank und `wibo-files` erhalten** und alle drei WiBo-Dienste auf dieselbe Release-Version setzen. Der Start ergänzt idempotent Medientyp-Spalten für Vorlagen und Stände und erlaubt dort fehlende Pixelabmessungen. Er ändert keine bestehenden Boardinhalte.

Backupformat 2 sichert Medien mit denselben Prüfsummen wie Bilder. Kein isoliertes Datenbank-Backup verwenden. Ältere Apps vor v0.3.0 verstehen die neuen Objektarten nicht; ein Rückstieg benötigt einen passenden vollständigen Stand vor der Mediennutzung. Bei Reverse-Proxys eigene Body-Size- oder Timeout-Limits berücksichtigen.

Technische Referenzen: [HTTP-Range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests), [native Videoelemente](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video). Browserprüfung mit dem öffentlichen MDN-Beispielvideo `flower.mp4` und einem lokal erzeugten WAV-Testton; beide Testdateien liegen ausschließlich in der ignorierten lokalen Testablage.
