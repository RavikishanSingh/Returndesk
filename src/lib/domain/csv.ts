/**
 * Escapes a single cell according to RFC-4180 and neutralizes spreadsheet
 * formula injection (=, +, -, @, tab, CR) on untrusted string fields.
 */
export function formatCsvCell(
  value: string | number | null | undefined,
  options?: { isNumeric?: boolean }
): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  if (!options?.isNumeric && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes typed grid rows into a CRLF-terminated RFC-4180 CSV document.
 */
export function buildCsvDocument(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<{ value: string | number | null | undefined; isNumeric?: boolean }>>
): string {
  const headerLine = headers.map((h) => formatCsvCell(h)).join(',');
  const dataLines = rows.map((row) =>
    row
      .map((cell) => formatCsvCell(cell.value, { isNumeric: cell.isNumeric }))
      .join(',')
  );
  return [headerLine, ...dataLines].join('\r\n') + '\r\n';
}
