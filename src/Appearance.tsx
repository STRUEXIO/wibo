import { useLanguage } from "./language";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "./api";
export type Appearance = {
  name: string;
  logo: string;
  primary: string;
  accent: string;
  theme: string;
};
const defaults: Appearance = {
  name: "WiBo",
  logo: "",
  primary: "#285c4e",
  accent: "#dfe8d8",
  theme: "system",
};
const Context = createContext({
  appearance: defaults,
  setAppearance: (_: Appearance) => {},
  preference: "default",
  setPreference: (_: string) => {},
});
export function contrastText(hex: string) {
  const c = [1, 3, 5]
    .map((n) => parseInt(hex.slice(n, n + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722 > 0.179
    ? "#10251e"
    : "#ffffff";
}
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState(defaults),
    [preference, setPreference] = useState(() => {
      try {
        return localStorage.getItem("wibo:theme") || "default";
      } catch {
        return "default";
      }
    });
  useEffect(() => {
    const refresh = () => {
      void api<Appearance>("/appearance")
        .then(setAppearance)
        .catch(() => {});
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const mode = preference === "default" ? appearance.theme : preference;
      document.documentElement.dataset.theme =
        mode === "system" ? (query.matches ? "dark" : "light") : mode;
    };
    apply();
    query.addEventListener("change", apply);
    document.documentElement.style.setProperty("--brand", appearance.primary);
    document.documentElement.style.setProperty(
      "--brand-ink",
      contrastText(appearance.primary),
    );
    document.documentElement.style.setProperty("--accent", appearance.accent);
    document.documentElement.style.setProperty(
      "--accent-ink",
      contrastText(appearance.accent),
    );
    document.title = appearance.name;
    try {
      localStorage.setItem("wibo:theme", preference);
    } catch {}
    return () => query.removeEventListener("change", apply);
  }, [appearance, preference]);
  return (
    <Context.Provider
      value={{ appearance, setAppearance, preference, setPreference }}
    >
      {children}
    </Context.Provider>
  );
}
export const useAppearance = () => useContext(Context);
export function Brand({ compact = false }: { compact?: boolean }) {
  const { appearance } = useAppearance();
  return (
    <span className={`brand custom-brand ${compact ? "compact" : ""}`}>
      {appearance.logo ? (
        <img src={appearance.logo} alt={appearance.name} />
      ) : (
        <>
          {compact ? appearance.name.slice(0, 1) + "." : appearance.name}
          <span>●</span>
        </>
      )}
    </span>
  );
}
export function ThemeChoice() {
  const { t } = useLanguage();
  const { preference, setPreference } = useAppearance();
  return (
    <label>
      {t("Darstellung")}
      <select
        value={preference}
        onChange={(e) => setPreference(e.target.value)}
      >
        <option value="default">{t("Vorgabe der Instanz")}</option>
        <option value="light">{t("Hell")}</option>
        <option value="dark">{t("Dunkel")}</option>
        <option value="system">{t("Wie mein Gerät")}</option>
      </select>
    </label>
  );
}
