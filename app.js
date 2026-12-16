import {
  validateAndBuildReading,
  buildAuditTimeline,
  createSignedExport,
  verifyExportChecksum
} from "./coldChainEngine.js";
import { putReading, getAllReadings } from "./storage.js";
import { renderTimelineTable, showBanner, showFormError } from "./ui.js";
import { runAllAcceptanceTests } from "../tests/runTests.js";

const form = document.getElementById("reading-form");
const clinicInput = document.getElementById("clinic-id");
const batchInput = document.getElementById("batch-id");
const tempInput = document.getElementById("temperature-c");
const timeInput = document.getElementById("timestamp-local");
const notesInput = document.getElementById("notes");
const formErrorEl = document.getElementById("form-error");
const resetTimeBtn = document.getElementById("reset-time-btn");

const tbodyEl = document.getElementById("readings-tbody");
const countEl = document.getElementById("record-count");

const exportBtn = document.getElementById("export-json-btn");
const verifyInput = document.getElementById("verify-file-input");
const verifyBannerEl = document.getElementById("verification-banner");

const runTestsBtn = document.getElementById("run-tests-btn");
const testBannerEl = document.getElementById("test-results-banner");

function setDefaultDateTimeLocal() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  const localIso = new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
  timeInput.value = localIso;
}

async function refreshLedger() {
  const readings = await getAllReadings();
  const timeline = buildAuditTimeline(readings);
  renderTimelineTable(tbodyEl, countEl, timeline, readings.length);
}

resetTimeBtn.addEventListener("click", () => {
  setDefaultDateTimeLocal();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showFormError(formErrorEl, "");

  try {
    const parsedTimeMs = timeInput.value ? new Date(timeInput.value).getTime() : NaN;
    const reading = validateAndBuildReading({
      clinicId: clinicInput.value,
      batchId: batchInput.value,
      temperatureC: tempInput.value,
      timestampMs: parsedTimeMs,
      notes: notesInput.value
    });

    await putReading(reading);
    tempInput.value = "";
    notesInput.value = "";
    setDefaultDateTimeLocal();
    await refreshLedger();
  } catch (err) {
    showFormError(formErrorEl, err.message);
  }
});

exportBtn.addEventListener("click", async () => {
  try {
    const readings = await getAllReadings();
    const signedPayload = await createSignedExport(readings);
    const jsonString = JSON.stringify(signedPayload, null, 2);

    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = signedPayload.exportedAt.replace(/[:.]/g, "-");
    a.href = url;
    a.download = `cold-chain-audit-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    showBanner(verifyBannerEl, false, `Export failed: ${err.message}`);
  }
});

verifyInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const isValid = await verifyExportChecksum(parsed);

    if (isValid) {
      showBanner(
        verifyBannerEl,
        true,
        `VALID — SHA-256 Checksum Verified (${parsed.readings.length} readings, Exported ${parsed.exportedAt})`
      );
    } else {
      showBanner(
        verifyBannerEl,
        false,
        "CORRUPTED / TAMPERED — Cryptographic SHA-256 signature does not match file contents."
      );
    }
  } catch {
    showBanner(
      verifyBannerEl,
      false,
      "CORRUPTED / TAMPERED — File is not valid JSON or has been structurally altered."
    );
  } finally {
    verifyInput.value = "";
  }
});

runTestsBtn.addEventListener("click", async () => {
  const report = await runAllAcceptanceTests();
  showBanner(testBannerEl, report.allPassed, report.summary);
  await refreshLedger();
});

setDefaultDateTimeLocal();
refreshLedger();