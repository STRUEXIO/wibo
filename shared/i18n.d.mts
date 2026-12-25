export function uiLocale(): "de-DE" | "en-GB";
export function uiText(source: string, ...values: unknown[]): string;
export function setLanguageReader(reader: () => string | undefined): void;
