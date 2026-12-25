/** Quoted UTF-8 CSV cell; formula-like values remain text in spreadsheet imports. */
export function csvCell(value: string) {
  const safe =
    /^[\s\u0000-\u001f]*[=+\-@]/u.test(value) || /^[\t\r\n]/.test(value)
      ? `'${value}`
      : value;
  return `"${safe.replace(/"/g, '""')}"`;
}
