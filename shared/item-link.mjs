import { uiText } from "./i18n.mjs";
/** Canonical absolute web URL, or undefined to remove a link. Never resolves or fetches it. */
export function normalizeItemLink(input) {
  if (typeof input !== "string" || /[\u0000-\u001f\u007f]/.test(input))
    throw new Error(
      uiText("Bitte eine gültige Webadresse ohne Steuerzeichen eingeben."),
    );
  const value = input.trim();
  if (!value) return undefined;
  if (
    value.length > 2048 ||
    /\s|\\/.test(value) ||
    !/^https?:\/\//i.test(value)
  )
    throw new Error(
      uiText("Bitte eine vollständige Adresse mit https:// oder http:// eingeben (höchstens 2.048 Zeichen)."),
    );
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(uiText("Die Webadresse ist ungültig."));
  }
  if (
    !url.hostname ||
    url.username ||
    url.password ||
    !["https:", "http:"].includes(url.protocol)
  )
    throw new Error(
      uiText("Bitte eine Webadresse ohne eingebettete Zugangsdaten verwenden."),
    );
  if (url.href.length > 2048)
    throw new Error(uiText("Die Webadresse ist zu lang (höchstens 2.048 Zeichen)."));
  return url.href;
}
export function validItemLink(value) {
  try {
    return !!value && normalizeItemLink(value) === value;
  } catch {
    return false;
  }
}
