import { english } from "./english.mjs";

// Browsers use the document language. Servers supply a request-local reader.
let readLanguage = () => globalThis.document?.documentElement?.lang;
export function setLanguageReader(reader) {
  readLanguage = reader;
}
export function uiLocale() {
  return readLanguage() === "en" ? "en-GB" : "de-DE";
}
export function uiText(source, ...values) {
  const pattern = readLanguage() === "en" && Object.hasOwn(english, source)
    ? english[source] : source;
  return values.length ? pattern.replace(/\{(\d+)\}/g, (_, n) => String(values[n])) : pattern;
}
