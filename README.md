# Cold-Chain Telemetry Logger (`cold-chain-logger`)

An offline-first medical cold-chain ledger designed for clinics storing vaccines and blood units that must stay strictly between **+2.0°C and +8.0°C**. It works without relying on external libraries or cloud databases and detects both temperature excursions and missing log windows.

---

## Operator Quick-Start Guide (No Technical Experience Needed)

### 1. Logging Temperature Readings
1. Open the live HTTPS link in Chrome, Edge, Firefox, or Safari.
2. Type the **Clinic / Unit ID** (example: `BJM-CLINIC-01`) and **Batch ID** (example: `VAC-2026-04`).
3. Enter the thermometer reading in **Temperature (°C)** and verify the date/time (or click **Set Time to Now**).
4. Click **Record Reading**.
   - **Green (`OK`)**: Temperature is safely between `+2.0°C` and `+8.0°C`.
   - **Red (`BREACH`)**: Temperature went below `+2.0°C` or above `+8.0°C`.
   - **Amber (`DATA INCOMPLETE`)**: More than **4 hours** passed between two readings for the same batch.
5. **Offline & Refresh Test**: Turn off Wi-Fi and press `Ctrl + Shift + R` (hard refresh). Readings stored in IndexedDB remain saved in the browser.

### 2. How to Test Tamper Detection (5-Minute Verification Exercise)
1. Log **3 temperature readings** (for example: `4.2`, `5.0`, and `3.8`).
2. Click **Download Signed JSON Log** to save the `.json` audit file to your computer.
3. Under **Verify Exported JSON File**, select the file you just downloaded. A **green `VALID` banner** will appear.
4. Open that same `.json` file in Notepad or TextEdit, change **one single number** in a temperature (for example, change `5.0` to `5.1`), and save the file.
5. Upload the edited `.json` file back into **Verify Exported JSON File**.
6. Watch the system immediately flag a **red `CORRUPTED / TAMPERED` warning**.

### 3. Running the Automated Self-Test Gate
Click **Run Self-Tests (5/5)** in the top-right corner of the page. It runs all 5 verification checks and automatically cleans up its temporary test entry.

---

## Defensive Threat Model

1. **Strict Input Validation (`src/coldChainEngine.js`)**
   - Blocks `NaN`, empty strings, whitespace-only clinic/batch IDs, and physically impossible sensor values (`< -50.0°C` or `> 60.0°C`) before any write transaction touches IndexedDB.
2. **XSS Neutralization (`src/ui.js`)**
   - Prohibits `innerHTML` across the entire codebase. Every user-supplied field (`clinicId`, `batchId`, `notes`) is rendered exclusively via `document.createElement` and `textContent`, neutralizing script payloads such as `<img src=x onerror=alert(1)>` into harmless plain text.
3. **Transit Integrity Verification (`src/coldChainEngine.js`)**
   - Exports use recursive canonical JSON key sorting hashed with Web Crypto `SHA-256`. Any single-character modification, deleted record, or altered timestamp produces a digest mismatch (`CORRUPTED / TAMPERED`).

---

## Architecture Decision Record (ADR) Summary

- **ADR-01 — Vanilla ES6 Modules & Zero External Dependencies:** Eliminates CDN failure modes, supply-chain vulnerabilities, and build-step fragility in low-connectivity environments.
- **ADR-02 — IndexedDB (`ColdChainDB v1`) over `localStorage`:** Avoids synchronous main-thread blocking and the 5 MB `localStorage` ceiling while maintaining structured indexes (`timestampMs`, `clinicId`) across hard browser refreshes.
- **ADR-03 — Pure Functional Domain Core (`coldChainEngine.js`):** Isolates temperature rules, gap math, and cryptographic hashing from browser storage and DOM rendering so the engine can be ported directly to Node.js, Electron, or cloud servers without rewriting business rules.