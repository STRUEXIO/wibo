import type { Appearance } from "./Appearance";

export type SettingsSection = "appearance" | "smtp";
export type SMTP = {
  enabled: boolean;
  host: string;
  port: number;
  security: string;
  user: string;
  from: string;
  fromName: string;
  hasPassword: boolean;
};
export type Settings = { appearance: Appearance; smtp: SMTP; revision: number };
export type SettingsGuard = {
  appearance: boolean;
  smtp: boolean;
  busy: boolean;
};
export const cleanSettingsGuard: SettingsGuard = {
  appearance: false,
  smtp: false,
  busy: false,
};

export function settingsChanges(
  draft: Settings | undefined,
  saved: Settings | undefined,
  password = "",
  clearPassword = false,
) {
  if (!draft || !saved) return { appearance: false, smtp: false };
  return {
    appearance: (Object.keys(saved.appearance) as (keyof Appearance)[]).some(
      (key) => draft.appearance[key] !== saved.appearance[key],
    ),
    smtp:
      Boolean(password || (clearPassword && saved.smtp.hasPassword)) ||
      (Object.keys(saved.smtp) as (keyof SMTP)[]).some(
        (key) => draft.smtp[key] !== saved.smtp[key],
      ),
  };
}

// A successful save advances the shared revision without replacing the other form's draft.
export function acceptSettingsSave(
  draft: Settings,
  response: Settings,
  section: SettingsSection,
): Settings {
  return section === "appearance"
    ? { ...response, smtp: draft.smtp }
    : { ...response, appearance: draft.appearance };
}
