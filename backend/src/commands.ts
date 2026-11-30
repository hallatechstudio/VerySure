import { createHash } from "node:crypto";
// Stable UUID namespaced to the actor and operation; supports retrying an existing
// command without adding a new table or retaining client keys in public DTOs.
export function commandId(actor: string, operation: string, key: string) {
  const h = createHash("sha256")
    .update(`${operation}:${actor}:${key}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
