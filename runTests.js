import {
  evaluateTemperatureStatus,
  buildAuditTimeline,
  validateAndBuildReading,
  createSignedExport,
  verifyExportChecksum
} from "../src/coldChainEngine.js";
import { putReading, getAllReadings, deleteReading } from "../src/storage.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

export async function runAllAcceptanceTests() {
  const results = [];

  // Test 1: Thermal Boundary Check
  try {
    assert(evaluateTemperatureStatus(2.0) === "OK", "2.0°C must be OK");
    assert(evaluateTemperatureStatus(8.0) === "OK", "8.0°C must be OK");
    assert(evaluateTemperatureStatus(1.9) === "BREACH", "1.9°C must be BREACH");
    assert(evaluateTemperatureStatus(8.1) === "BREACH", "8.1°C must be BREACH");
    results.push({ name: "Test 1: Thermal Boundary Check", passed: true });
  } catch (err) {
    results.push({ name: "Test 1: Thermal Boundary Check", passed: false, error: err.message });
  }

  // Test 2: Telemetry Gap Check
  try {
    const baseTime = 1_797_300_000_000;
    const withinWindow = [
      { clinicId: "C1", batchId: "B1", temperatureC: 4.0, timestampMs: baseTime, status: "OK" },
      {
        clinicId: "C1",
        batchId: "B1",
        temperatureC: 4.2,
        timestampMs: baseTime + 14_340_000, // 3h 59m
        status: "OK"
      }
    ];
    const timelineOk = buildAuditTimeline(withinWindow);
    assert(
      !timelineOk.some((e) => e.status === "DATA INCOMPLETE"),
      "3h 59m gap must NOT trigger DATA INCOMPLETE"
    );

    const breachWindow = [
      { clinicId: "C1", batchId: "B1", temperatureC: 4.0, timestampMs: baseTime, status: "OK" },
      {
        clinicId: "C1",
        batchId: "B1",
        temperatureC: 4.2,
        timestampMs: baseTime + 14_460_000, // 4h 01m
        status: "OK"
      }
    ];
    const timelineGap = buildAuditTimeline(breachWindow);
    assert(
      timelineGap.some((e) => e.status === "DATA INCOMPLETE"),
      "4h 01m gap MUST trigger DATA INCOMPLETE"
    );

    results.push({ name: "Test 2: Telemetry Gap Check", passed: true });
  } catch (err) {
    results.push({ name: "Test 2: Telemetry Gap Check", passed: false, error: err.message });
  }

  // Test 3: Input Validation Check
  try {
    const invalidPayloads = [
      { clinicId: "C1", batchId: "B1", temperatureC: NaN, timestampMs: Date.now() },
      { clinicId: "C1", batchId: "B1", temperatureC: "", timestampMs: Date.now() },
      { clinicId: "   ", batchId: "B1", temperatureC: 4.5, timestampMs: Date.now() },
      { clinicId: "C1", batchId: "B1", temperatureC: 999, timestampMs: Date.now() }
    ];

    for (const payload of invalidPayloads) {
      let threw = false;
      try {
        validateAndBuildReading(payload);
      } catch {
        threw = true;
      }
      assert(threw, `Invalid payload was not rejected: ${JSON.stringify(payload)}`);
    }

    results.push({ name: "Test 3: Input Validation Check", passed: true });
  } catch (err) {
    results.push({ name: "Test 3: Input Validation Check", passed: false, error: err.message });
  }

  // Test 4: Export Checksum Tamper Check
  try {
    const sample = [
      validateAndBuildReading({
        id: "test-export-1",
        clinicId: "BJM-CLINIC-01",
        batchId: "VAC-2026-04",
        temperatureC: 4.5,
        timestampMs: 1_797_300_000_000,
        notes: "Normal check"
      })
    ];
    const exported = await createSignedExport(sample, "2026-12-15T12:00:00.000Z");
    const initialValid = await verifyExportChecksum(exported);
    assert(initialValid === true, "Unmodified export must verify as true");

    const tampered = JSON.parse(JSON.stringify(exported));
    tampered.readings[0].temperatureC = 4.6;
    const tamperedValid = await verifyExportChecksum(tampered);
    assert(tamperedValid === false, "Tampered export must verify as false");

    results.push({ name: "Test 4: Export Checksum Tamper Check", passed: true });
  } catch (err) {
    results.push({ name: "Test 4: Export Checksum Tamper Check", passed: false, error: err.message });
  }

  // Test 5: IndexedDB Round-Trip & Cleanup
  const testId = `self-test-${crypto.randomUUID()}`;
  const beforeCount = (await getAllReadings()).length;
  try {
    const testRecord = validateAndBuildReading({
      id: testId,
      clinicId: "TEST-CLINIC",
      batchId: "TEST-BATCH",
      temperatureC: 5.0,
      timestampMs: Date.now(),
      notes: "<img src=x onerror=alert(1)>"
    });

    await putReading(testRecord);
    const all = await getAllReadings();
    const fetched = all.find((r) => r.id === testId);

    assert(Boolean(fetched), "Test record was not found in IndexedDB");
    assert(fetched.temperatureC === 5.0, "Temperature parity mismatch");
    assert(fetched.clinicId === "TEST-CLINIC", "Clinic ID parity mismatch");

    await deleteReading(testId);
    const afterAll = await getAllReadings();
    assert(!afterAll.some((r) => r.id === testId), "Test record was not deleted");
    assert(afterAll.length === beforeCount, "Store count did not return to baseline after cleanup");

    results.push({ name: "Test 5: IndexedDB Round-Trip & Cleanup", passed: true });
  } catch (err) {
    results.push({
      name: "Test 5: IndexedDB Round-Trip & Cleanup",
      passed: false,
      error: err.message
    });
  } finally {
    await deleteReading(testId).catch(() => {});
  }

  const passedCount = results.filter((r) => r.passed).length;
  const allPassed = passedCount === 5;
  const details = results
    .map((r) => `${r.passed ? "PASS" : "FAIL"} (${r.name}${r.error ? `: ${r.error}` : ""})`)
    .join(" | ");

  console.table(results);

  return {
    allPassed,
    passedCount,
    totalCount: 5,
    results,
    summary: `${passedCount}/5 Automated Tests Passed — ${details}`
  };
}