import { uiText } from "../shared/i18n.mjs";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rename, rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

// File format: "WIBOENC1" | 12-byte IV | AES-256-GCM ciphertext | 16-byte tag.
const magic = Buffer.from("WIBOENC1");
const ivLength = 12,
  tagLength = 16,
  headerLength = magic.length + ivLength;

/** Backups leaving the server are encrypted with a key derived from WIBO_SETUP_KEY. */
export function offsiteKey(setupKey) {
  if (!setupKey || setupKey.length < 16)
    throw Error(uiText("WIBO_SETUP_KEY fehlt oder ist zu kurz."));
  return createHash("sha256")
    .update("wibo-offsite-backup-v1:" + setupKey)
    .digest();
}

export async function* encryptFile(file, key) {
  const iv = randomBytes(ivLength);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  yield Buffer.concat([magic, iv]);
  for await (const chunk of createReadStream(file, {
    highWaterMark: 1 << 20,
  })) {
    const out = cipher.update(chunk);
    if (out.length) yield out;
  }
  const last = cipher.final();
  if (last.length) yield last;
  yield cipher.getAuthTag();
}

export const encryptedSize = (bytes) => headerLength + bytes + tagLength;

/** Decrypts `input` to `output`; the output only appears if authentication succeeds. */
export async function decryptFile(input, output, key) {
  const { size } = await stat(input);
  if (size < headerLength + tagLength)
    throw Error(uiText("Keine verschlüsselte WiBo-Sicherung: {0}", input));
  const handle = await open(input, "r");
  const header = Buffer.alloc(headerLength),
    tag = Buffer.alloc(tagLength);
  try {
    await handle.read(header, 0, headerLength, 0);
    await handle.read(tag, 0, tagLength, size - tagLength);
  } finally {
    await handle.close();
  }
  if (!header.subarray(0, magic.length).equals(magic))
    throw Error(uiText("Keine verschlüsselte WiBo-Sicherung: {0}", input));
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    header.subarray(magic.length),
  );
  decipher.setAuthTag(tag);
  const partial = `${output}.partial`;
  try {
    await pipeline(
      createReadStream(input, {
        start: headerLength,
        end: size - tagLength - 1,
      }),
      decipher,
      createWriteStream(partial, { flags: "wx", mode: 0o600 }),
    );
  } catch (error) {
    await rm(partial, { force: true });
    throw /auth/i.test(error.message)
      ? Error(
          uiText("Entschlüsselung fehlgeschlagen: falscher WIBO_SETUP_KEY oder beschädigte Datei."),
        )
      : error;
  }
  await rename(partial, output);
}
