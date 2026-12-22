// CSV stays text throughout: preserve leading zeroes, case, punctuation and URLs.
export function parseExistingQrCodes(
  raw: string,
  format: "text" | "csv" = "text",
): string[] {
  if (raw.length > 10 * 1024 * 1024)
    throw new Error("Choose a file or paste list no larger than 10 MB.");
  raw = raw.replace(/^\uFEFF/, "");
  let rows: string[][];
  if (format === "text") rows = raw.split(/\r?\n/).map((line) => [line]);
  else {
    rows = [];
    let row: string[] = [],
      field = "",
      quoted = false,
      closed = false;
    const finishField = () => {
      row.push(field);
      field = "";
      closed = false;
    };
    const finishRow = () => {
      finishField();
      rows.push(row);
      row = [];
    };
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (quoted) {
        if (c === '"' && raw[i + 1] === '"') {
          field += '"';
          i++;
        } else if (c === '"') {
          quoted = false;
          closed = true;
        } else field += c;
      } else if (c === "," || c === "\n" || c === "\r") {
        if (c === ",") finishField();
        else {
          if (c === "\r" && raw[i + 1] === "\n") i++;
          finishRow();
        }
      } else if (c === '"') {
        if (field || closed)
          throw new Error(
            "Invalid CSV quoting. Use one code column with a code header.",
          );
        quoted = true;
      } else {
        if (closed)
          throw new Error("Unexpected text after a quoted CSV value.");
        field += c;
      }
    }
    if (quoted) throw new Error("The CSV contains an unclosed quote.");
    if (field || row.length || closed) finishRow();
    if (
      rows.length &&
      rows[0].length === 1 &&
      /^(code|qr_code|value)$/i.test(rows[0][0].trim())
    )
      rows.shift();
  }
  const values: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.length !== 1)
      throw new Error(
        "Use a single code column. Extra CSV columns are not supported.",
      );
    const value = row[0];
    if (!value.trim()) continue;
    if (value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value))
      throw new Error(
        "Each QR value must be a single line of at most 2,048 characters.",
      );
    if (seen.has(value))
      throw new Error(
        "Duplicate QR values found. List each shared batch code once; repeats on physical items do not need separate records.",
      );
    seen.add(value);
    values.push(value);
    if (values.length > 100000)
      throw new Error("Import at most 100,000 codes per batch.");
  }
  return values;
}
