export const MIN_SAFE_TEMP_C = 2.0;
export const MAX_SAFE_TEMP_C = 8.0;
export const PHYSICAL_MIN_TEMP_C = -50.0;
export const PHYSICAL_MAX_TEMP_C = 60.0;
export const MAX_GAP_MS = 14_400_000; // 4 hours in milliseconds

export function evaluateTemperatureStatus(tempC) {
  if (typeof tempC !== "number" || !Number.isFinite(tempC)) {
    throw new TypeError("Temperature must be a finite number.");
  }
  return tempC >= MIN_SAFE_TEMP_C && tempC <= MAX_SAFE_TEMP_C ? "OK" : "BREACH";
}

export function validateAndBuildReading(rawInput) {
  if (!rawInput || typeof rawInput !== "object") {
    throw new Error("Invalid reading payload.");
  }

  const clinicId = typeof rawInput.clinicId === "string" ? rawInput.clinicId.trim() : "";
  const batchId = typeof rawInput.batchId === "string" ? rawInput.batchId.trim() : "";
  const notes = typeof rawInput.notes === "string" ? rawInput.notes.trim() : "";

  if (!clinicId) {
    throw new Error("Clinic ID is required and cannot be blank.");
  }
  if (!batchId) {
    throw new Error("Batch ID is required and cannot be blank.");
  }

  if (
    rawInput.temperatureC === "" ||
    rawInput.temperatureC === null ||
    typeof rawInput.temperatureC === "boolean"
  ) {
    throw new Error("Temperature must be a valid numeric value.");
  }

  const temperatureC = Number(rawInput.temperatureC);
  if (!Number.isFinite(temperatureC)) {
    throw new Error("Temperature cannot be NaN or Infinity.");
  }
  if (temperatureC < PHYSICAL_MIN_TEMP_C || temperatureC > PHYSICAL_MAX_TEMP_C) {
    throw new Error(
      `Temperature (${temperatureC}°C) is outside physical sensor bounds (${PHYSICAL_MIN_TEMP_C}°C to ${PHYSICAL_MAX_TEMP_C}°C).`
    );
  }

  const timestampMs = Number(rawInput.timestampMs);
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    throw new Error("Valid UTC timestamp in milliseconds is required.");
  }

  const id =
    typeof rawInput.id === "string" && rawInput.id.trim()
      ? rawInput.id.trim()
      : `${timestampMs}-${crypto.randomUUID()}`;

  return {
    id,
    clinicId,
    batchId,
    temperatureC,
    timestampMs,
    status: evaluateTemperatureStatus(temperatureC),
    notes
  };
}

export function buildAuditTimeline(readings) {
  if (!Array.isArray(readings) || readings.length === 0) {
    return [];
  }

  const streams = new Map();
  for (const r of readings) {
    const key = `${r.clinicId}::${r.batchId}`;
    if (!streams.has(key)) {
      streams.set(key, []);
    }
    streams.get(key).push(r);
  }

  const builtStreams = [];

  for (const [, streamReadings] of streams.entries()) {
    const sorted = [...streamReadings].sort((a, b) => a.timestampMs - b.timestampMs);
    const orderedEvents = [];

    for (let i = 0; i < sorted.length; i++) {
      const current = sorted[i];

      if (i > 0) {
        const prev = sorted[i - 1];
        const deltaMs = current.timestampMs - prev.timestampMs;
        if (deltaMs > MAX_GAP_MS) {
          orderedEvents.push({
            entryType: "GAP_FAULT",
            status: "DATA INCOMPLETE",
            clinicId: current.clinicId,
            batchId: current.batchId,
            startMs: prev.timestampMs,
            endMs: current.timestampMs,
            gapMinutes: Math.round(deltaMs / 60_000)
          });
        }
      }

      orderedEvents.push({
        entryType: "READING",
        ...current
      });
    }

    builtStreams.push({
      startMs: sorted[0].timestampMs,
      events: orderedEvents
    });
  }

  builtStreams.sort((a, b) => a.startMs - b.startMs);
  return builtStreams.flatMap((stream) => stream.events);
}

export function canonicalStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const sortedKeys = Object.keys(value).sort();
  const entries = sortedKeys.map(
    (key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`
  );
  return `{${entries.join(",")}}`;
}

export async function computeSha256Hex(canonicalText) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto Subtle API requires a Secure Context (HTTPS or localhost).");
  }
  const encoder = new TextEncoder();
  const data = encoder.encode(canonicalText);
  const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createSignedExport(readings, exportedAtIso = new Date().toISOString()) {
  const orderedReadings = [...readings].sort((a, b) => a.timestampMs - b.timestampMs);
  const unsignedPayload = {
    schemaVersion: "1.0",
    exportedAt: exportedAtIso,
    readings: orderedReadings
  };

  const canonical = canonicalStringify(unsignedPayload);
  const checksumSha256 = await computeSha256Hex(canonical);

  return {
    ...unsignedPayload,
    checksumSha256
  };
}

export async function verifyExportChecksum(exportObject) {
  if (!exportObject || typeof exportObject !== "object") {
    return false;
  }
  const { schemaVersion, exportedAt, readings, checksumSha256 } = exportObject;
  if (
    schemaVersion !== "1.0" ||
    typeof exportedAt !== "string" ||
    !Array.isArray(readings) ||
    typeof checksumSha256 !== "string"
  ) {
    return false;
  }

  const unsignedPayload = {
    schemaVersion,
    exportedAt,
    readings
  };

  const canonical = canonicalStringify(unsignedPayload);
  const expectedHash = await computeSha256Hex(canonical);
  return expectedHash === checksumSha256.toLowerCase();
}