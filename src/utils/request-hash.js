
import { createHash } from "node:crypto";

function sortObject(value) {
  if (Array.isArray(value)) {
    return value.map(sortObject);
  }

  if (value !== null && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = sortObject(value[key]);
        return result;
      }, {});
  }

  return value;
}

export function createRequestHash(data) {
  const normalizedData = {
    name: data.name,
    payload: data.payload,
    priority: data.priority,
    maxRetries: data.maxRetries,
    timeoutMs: data.timeoutMs,
    scheduledAt: data.scheduledAt
      ? new Date(data.scheduledAt).toISOString()
      : null,
  };

  const canonicalData = JSON.stringify(sortObject(normalizedData));

  return createHash("sha256")
    .update(canonicalData)
    .digest("hex");
}
