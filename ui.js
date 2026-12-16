function formatUtcIso(timestampMs) {
  return new Date(timestampMs).toISOString().replace("T", " ").replace(".000Z", " UTC");
}

function createBadge(status) {
  const span = document.createElement("span");
  span.classList.add("badge");

  if (status === "OK") {
    span.classList.add("badge-ok");
  } else if (status === "BREACH") {
    span.classList.add("badge-breach");
  } else {
    span.classList.add("badge-gap");
  }

  span.textContent = status;
  return span;
}

export function renderTimelineTable(tbodyEl, countEl, timelineEvents, totalReadingsCount) {
  while (tbodyEl.firstChild) {
    tbodyEl.removeChild(tbodyEl.firstChild);
  }

  countEl.textContent = `${totalReadingsCount} Reading${totalReadingsCount === 1 ? "" : "s"}`;

  if (timelineEvents.length === 0) {
    const emptyRow = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.textContent = "No cold-chain readings recorded yet. Enter a sensor log above.";
    emptyRow.appendChild(cell);
    tbodyEl.appendChild(emptyRow);
    return;
  }

  for (const item of timelineEvents) {
    const tr = document.createElement("tr");

    if (item.entryType === "GAP_FAULT") {
      tr.classList.add("row-gap");

      const tdTime = document.createElement("td");
      tdTime.textContent = `${formatUtcIso(item.startMs)} -> ${formatUtcIso(item.endMs)}`;

      const tdClinic = document.createElement("td");
      tdClinic.textContent = item.clinicId;

      const tdBatch = document.createElement("td");
      tdBatch.textContent = item.batchId;

      const tdTemp = document.createElement("td");
      tdTemp.textContent = "—";

      const tdStatus = document.createElement("td");
      tdStatus.appendChild(createBadge("DATA INCOMPLETE"));

      const tdNotes = document.createElement("td");
      const hours = (item.gapMinutes / 60).toFixed(2);
      tdNotes.textContent = `Telemetry gap of ${hours} hrs (${item.gapMinutes} min) exceeds 4.00 hr maximum window.`;

      tr.append(tdTime, tdClinic, tdBatch, tdTemp, tdStatus, tdNotes);
    } else {
      if (item.status === "BREACH") {
        tr.classList.add("row-breach");
      }

      const tdTime = document.createElement("td");
      tdTime.textContent = formatUtcIso(item.timestampMs);

      const tdClinic = document.createElement("td");
      tdClinic.textContent = item.clinicId;

      const tdBatch = document.createElement("td");
      tdBatch.textContent = item.batchId;

      const tdTemp = document.createElement("td");
      tdTemp.textContent = `${item.temperatureC.toFixed(1)}°C`;

      const tdStatus = document.createElement("td");
      tdStatus.appendChild(createBadge(item.status));

      const tdNotes = document.createElement("td");
      tdNotes.textContent = item.notes || "—";

      tr.append(tdTime, tdClinic, tdBatch, tdTemp, tdStatus, tdNotes);
    }

    tbodyEl.appendChild(tr);
  }
}

export function showBanner(bannerEl, isValid, message) {
  bannerEl.classList.remove("hidden", "valid", "invalid");
  bannerEl.classList.add(isValid ? "valid" : "invalid");
  bannerEl.textContent = message;
}

export function showFormError(errorEl, message) {
  if (!message) {
    errorEl.classList.add("hidden");
    errorEl.textContent = "";
    return;
  }
  errorEl.classList.remove("hidden");
  errorEl.textContent = message;
}