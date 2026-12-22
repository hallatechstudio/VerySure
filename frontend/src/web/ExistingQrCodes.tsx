import React, { useState } from "react";
import { parseExistingQrCodes } from "../existingCodes";
export function ExistingQrCodes({
  onCodes,
  onBusy,
  initialRaw = "",
  onRawChange,
}: {
  initialRaw?: string;
  onRawChange?: (raw: string) => void;
  onCodes: (codes: string[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [reading, setReading] = useState(false);
  const [raw, setRaw] = useState(initialRaw);
  const [values, setValues] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  function update(text: string, format: "csv" | "text") {
    setRaw(text);
    onRawChange?.(text);
    setError("");
    setValues([]);
    onCodes([]);
    try {
      const parsed = parseExistingQrCodes(text, format);
      if (format === "csv") {
        setRaw(parsed.join("\n"));
        onRawChange?.(parsed.join("\n"));
      }
      setValues(parsed);
      onCodes(parsed);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="pw-editor">
      <h3>Register codes already on your packaging</h3>
      <p className="ad-muted">
        Paste one existing QR / barcode value per line, or upload a TXT/CSV file. A CSV
        can have a single code column. Up to 100,000 distinct code values per batch, file
        limit 10 MB. Leading zeroes, letter case and URL values are preserved. No
        new label or QR replacement is required.
      </p>
      <label>
        Existing code values
        <textarea
          disabled={reading}
          rows={6}
          value={raw}
          spellCheck={false}
          placeholder={"000012345678\nhttps://labels.example.com/item/AbC123"}
          onChange={(e) => {
            setFileName("");
            update(e.target.value, "text");
          }}
        />
      </label>
      <label>
        Or import a code list
        <input
          disabled={reading}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setError("");
            setValues([]);
            onCodes([]);
            setRaw("");
            setFileName(file.name);
            if (file.size > 10 * 1024 * 1024) {
              setError("Choose a TXT or CSV file no larger than 10 MB.");
              return;
            }
            setReading(true);
            onBusy(true);
            try {
              update(
                await file.text(),
                file.name.toLowerCase().endsWith(".csv") ? "csv" : "text",
              );
            } catch {
              setError("The selected file could not be read.");
            } finally {
              setReading(false);
              onBusy(false);
            }
          }}
        />
      </label>
      {!!fileName && <small>{fileName}</small>}
      {!!error && (
        <div role="alert" className="ad-notice">
          {error}
        </div>
      )}
      {!!values.length && (
        <div className="ad-help">
          <strong>{values.length.toLocaleString()} existing codes ready</strong>
          <p>
            These are linked to this product and batch. Their printed values
            will not be replaced.
          </p>
          {values.slice(0, 5).map((value) => (
            <div
              key={value}
              style={{
                overflowWrap: "anywhere",
                fontFamily: "monospace",
                whiteSpace: "pre-wrap",
              }}
            >
              {value}
            </div>
          ))}
          {values.length > 5 && <small>And {values.length - 5} more.</small>}
        </div>
      )}
    </div>
  );
}
