import { useSyncExternalStore } from "react";
import { english } from "./messages";

type Language = "de" | "en";
const key = "wibo.language";
const listeners = new Set<() => void>();
function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(key);
    if (saved === "de" || saved === "en") return saved;
  } catch { /* Storage may be disabled. */ }
  for (const locale of [...(navigator.languages || []), navigator.language]) {
    const base = locale.toLowerCase().split("-")[0];
    if (base === "de" || base === "en") return base;
  }
  return "de";
}
let current = initialLanguage();
document.documentElement.lang = current;
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function choose(next: Language) {
  current = next;
  document.documentElement.lang = next;
  try { localStorage.setItem(key, next); } catch { /* Keep the in-memory choice. */ }
  listeners.forEach(listener => listener());
}
export function useLanguage() {
  const language = useSyncExternalStore(subscribe, () => current);
  function t(text: keyof typeof english) {
    return language === "en" ? english[text] : text;
  }
  function message(text: string) {
    return Object.hasOwn(english, text) ? t(text as keyof typeof english) : text;
  }
  return { language, t, message };
}
export function LanguageChoice() {
  const { language, t } = useLanguage();
  return <label>{t("Sprache")}
    <select value={language} onChange={e => choose(e.target.value === "en" ? "en" : "de")}>
      <option lang="de" value="de">Deutsch</option>
      <option lang="en" value="en">English</option>
    </select>
  </label>;
}
