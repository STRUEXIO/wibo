# Audio and video

[German reference](MEDIEN.md) · [Handbook](guide/README.md)

Choose **+ → Audio einfügen** or **+ → Video einfügen**, then select a file and a display mode. Choose **Hochladen und platzieren**. You can cancel while the progress indicator is visible.

## Player modes

- Compact bar plays audio, including the soundtrack of a video. Use the magnifier to open the full player.
- Inline player shows a video or audio controls on the canvas. Drag the header to move it and the corners to resize it.
- Dialog mode displays a compact card that opens a larger player.

Select **Player laden** to fetch metadata, then use the native play button. Playback position, pause and volume are local. Playback does not start automatically.

## Formats and limits

Audio accepts MP3, WAV, Ogg, M4A and WebM. Video accepts MP4/M4V and WebM. Upload one recording at a time, up to 250 MiB. The server checks the container signature and media type without transcoding. Confirm codec support in each target browser.

Regular attachments and image sources retain the 5 MiB limit. Use the dedicated media commands for recordings. Filter by media type in the file list. Individual downloads run through the browser and can be cancelled there. ZIP downloads have a 50 MiB total limit.

## Storage and access

The upload is streamed to the wibo-files volume, hashed and stored before the database record is created. Permissions are checked again after long uploads. Range requests support seeking. Each request checks current board rights and guest link validity. Revocation cannot recall downloaded or buffered content. Reload after an app restart to renew temporary playback access.

Templates, saved versions and copies preserve media references. Identical bytes share storage. A template supports up to 20 distinct placed files and a saved version up to 40, each with a total limit of 1 GiB. Live references and undo history protect files from deletion. Static SVG, PNG and PDF exports and previews display labeled placeholders.

## Deployment and recovery

No extra service or volume is required. Preserve PostgreSQL and wibo-files together. Backup format 2 includes checksums for recordings. Versions before 0.3.0 cannot interpret these objects. Restore a compatible snapshot when rolling back. Check upload limits, proxy timeouts and [range requests](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests). See [operations](guide/operations.md).
