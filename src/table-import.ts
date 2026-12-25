import { uiText } from "../shared/i18n.mjs";
export type TableDelimiter = "," | ";" | "\t";
export type TableOptions = {
  delimiter: TableDelimiter | "auto";
  skipHeader: boolean;
};
export const TABLE_FILE_LIMIT = 200000;
export const delimiterNames = {
  get ","() { return uiText("Komma"); },
  get ";"() { return uiText("Semikolon"); },
  get "\t"() { return uiText("Tabulator"); },
};

// Read only text: formula-like values, HTML and URLs never get evaluated.
export function parseTable(
  text: string,
  delimiter: TableDelimiter,
): string[][] {
  if (![",", ";", "\t"].includes(delimiter))
    throw new Error(uiText("Bitte ein unterstütztes Trennzeichen wählen."));
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [[]];
  let cell = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += char;
    } else if (char === delimiter || char === "\n") {
      rows.at(-1)!.push(cell);
      cell = "";
      closed = false;
      if (char === "\n") rows.push([]);
    } else if (char === '"' && !cell && !closed) quoted = true;
    else {
      if (closed)
        throw new Error(
          uiText("Zeile {0}: Nach einem schließenden Anführungszeichen muss ein Trennzeichen oder Zeilenumbruch folgen.", rows.length),
        );
      if (char === '"')
        throw new Error(
          uiText("Zeile {0}: Anführungszeichen innerhalb einer Zelle bitte verdoppeln und die ganze Zelle in Anführungszeichen setzen.", rows.length),
        );
      if (char === "\0")
        throw new Error(uiText("Die Tabelle enthält ungültige Nullzeichen."));
      cell += char;
    }
  }
  if (quoted)
    throw new Error(
      uiText("Eine Tabellenzelle hat ein nicht geschlossenes Anführungszeichen."),
    );
  rows.at(-1)!.push(cell);
  return rows;
}

export function readTable(text: string, delimiter: TableOptions["delimiter"]) {
  if (text.length > 50000)
    throw new Error(
      uiText("Maximal 50.000 Zeichen je Import. Bitte den Text aufteilen."),
    );
  if (text.includes("\0"))
    throw new Error(uiText("Die Tabelle enthält ungültige Nullzeichen."));
  if (delimiter !== "auto")
    return { rows: parseTable(text, delimiter), delimiter };
  const candidates = ([",", ";", "\t"] as const).flatMap((value) => {
    try {
      const rows = parseTable(text, value);
      const nonempty = rows.filter((row) => row.some((cell) => cell.trim()));
      const widths = nonempty.map((row) => row.length);
      return [
        {
          rows,
          delimiter: value,
          multiple: widths.some((width) => width > 1),
          regular:
            widths.length > 0 && widths.every((width) => width === widths[0]),
        },
      ];
    } catch {
      return [];
    }
  });
  const multiple = candidates.filter((candidate) => candidate.multiple);
  const regular = multiple.filter((candidate) => candidate.regular);
  const preferred = regular.length ? regular : multiple;
  if (preferred.length === 1) return preferred[0];
  if (preferred.length > 1)
    throw new Error(
      uiText("Das Trennzeichen ist nicht eindeutig. Bitte Komma, Semikolon oder Tabulator auswählen und die Vorschau prüfen."),
    );
  if (candidates.length) return candidates[0];
  throw new Error(
    uiText("Die Tabelle ist nicht lesbar. Bitte Trennzeichen auswählen und Anführungszeichen prüfen."),
  );
}

export function decodeTableFile(name: string, bytes: Uint8Array) {
  if (!/\.(csv|tsv)$/i.test(name))
    throw new Error(uiText("Bitte eine CSV- oder TSV-Datei auswählen."));
  if (bytes.byteLength > TABLE_FILE_LIMIT)
    throw new Error(uiText("Die Datei darf höchstens 200 kB groß sein."));
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(
      uiText("Die Datei ist nicht UTF-8-kodiert. Bitte als CSV UTF-8 oder TSV UTF-8 speichern."),
    );
  }
  if (text.includes("\0"))
    throw new Error(
      uiText("Die Datei enthält Nullzeichen. Bitte als CSV UTF-8 oder TSV UTF-8 speichern."),
    );
  if (text.length > 50000)
    throw new Error(
      uiText("Maximal 50.000 Zeichen je Import. Bitte die Datei aufteilen."),
    );
  return text;
}
