import { AsyncLocalStorage } from "node:async_hooks";
import { setLanguageReader } from "../shared/i18n.mjs";

const language = new AsyncLocalStorage();
setLanguageReader(() => language.getStore());

export function languageMiddleware(req, res, next) {
  const selected = req.acceptsLanguages("de", "en") || "de";
  res.vary("Accept-Language");
  res.set("Content-Language", selected);
  return language.run(selected, next);
}
