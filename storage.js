const DB_NAME = "ColdChainDB";
const DB_VERSION = 1;
const READINGS_STORE = "readings";
const AUDIT_META_STORE = "auditMeta";

export function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(READINGS_STORE)) {
        const readingsStore = db.createObjectStore(READINGS_STORE, { keyPath: "id" });
        readingsStore.createIndex("timestampMs", "timestampMs", { unique: false });
        readingsStore.createIndex("clinicId", "clinicId", { unique: false });
      }
      if (!db.objectStoreNames.contains(AUDIT_META_STORE)) {
        db.createObjectStore(AUDIT_META_STORE, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Failed to open ColdChainDB."));
  });
}

export async function putReading(reading) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([READINGS_STORE, AUDIT_META_STORE], "readwrite");
    tx.objectStore(READINGS_STORE).put(reading);
    tx.objectStore(AUDIT_META_STORE).put({
      key: "lastWriteUtc",
      value: new Date().toISOString()
    });

    tx.oncomplete = () => {
      db.close();
      resolve(reading);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Failed to write reading to IndexedDB."));
    };
  });
}

export async function getAllReadings() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(READINGS_STORE, "readonly");
    const request = tx.objectStore(READINGS_STORE).getAll();

    request.onsuccess = () => {
      db.close();
      const sorted = (request.result || []).sort((a, b) => a.timestampMs - b.timestampMs);
      resolve(sorted);
    };
    request.onerror = () => {
      db.close();
      reject(request.error || new Error("Failed to read logs from IndexedDB."));
    };
  });
}

export async function deleteReading(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(READINGS_STORE, "readwrite");
    tx.objectStore(READINGS_STORE).delete(id);

    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Failed to delete reading from IndexedDB."));
    };
  });
}