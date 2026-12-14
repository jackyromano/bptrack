import {
  createStore,
  fromDatetimeLocalValue,
  parseCsv,
  readingsToCsv,
  sanitizeDigits,
  shouldAutoAdvance,
  toDatetimeLocalValue,
} from './core.js';

const store = createStore(window.localStorage);

const entryForm = document.getElementById('entryForm');
const sysInput = document.getElementById('sysInput');
const diaInput = document.getElementById('diaInput');
const pulInput = document.getElementById('pulInput');
const saveBtn = document.getElementById('saveBtn');
const formError = document.getElementById('formError');

const timestampToggle = document.getElementById('timestampToggle');
const timestampLabel = document.getElementById('timestampLabel');
const customTimestampWrap = document.getElementById('customTimestampWrap');
const customTimestampInput = document.getElementById('customTimestampInput');
const resetTimestampBtn = document.getElementById('resetTimestampBtn');

const exportBtn = document.getElementById('exportBtn');
const importInput = document.getElementById('importInput');
const readingCount = document.getElementById('readingCount');
const historyList = document.getElementById('historyList');
const emptyState = document.getElementById('emptyState');
const toastEl = document.getElementById('toast');

const editDialog = document.getElementById('editDialog');
const editForm = document.getElementById('editForm');
const editSys = document.getElementById('editSys');
const editDia = document.getElementById('editDia');
const editPul = document.getElementById('editPul');
const editTimestamp = document.getElementById('editTimestamp');
const editError = document.getElementById('editError');
const cancelEditBtn = document.getElementById('cancelEditBtn');

let useCustomTimestamp = false;
let editingId = null;
let toastTimer = null;
const deleteTimers = new Map();

const FIELD_FLOW = [
  { el: sysInput, name: 'systolic', prev: null, next: diaInput },
  { el: diaInput, name: 'diastolic', prev: sysInput, next: pulInput },
  { el: pulInput, name: 'pulse', prev: diaInput, next: saveBtn },
];

function showToast(message, isError = false) {
  if (toastTimer) clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.toggle('toast-error', isError);
  toastEl.hidden = false;
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 3200);
}

function clearFormErrors() {
  formError.hidden = true;
  formError.textContent = '';
  for (const input of [sysInput, diaInput, pulInput]) {
    input.closest('.field')?.classList.remove('has-error');
  }
}

function showFormErrors(errors) {
  const fieldMap = {
    systolic: sysInput,
    diastolic: diaInput,
    pulse: pulInput,
  };
  const messages = [];
  for (const [key, msg] of Object.entries(errors)) {
    messages.push(msg);
    fieldMap[key]?.closest('.field')?.classList.add('has-error');
  }
  formError.textContent = messages[0] || 'Please check your numbers';
  formError.hidden = false;

  const firstBadField = ['systolic', 'diastolic', 'pulse'].find((k) => errors[k]);
  if (firstBadField && fieldMap[firstBadField]) {
    fieldMap[firstBadField].focus();
  }
}

function updateTimestampPill() {
  if (useCustomTimestamp && customTimestampInput.value) {
    const d = new Date(customTimestampInput.value);
    if (!Number.isNaN(d.getTime())) {
      timestampLabel.textContent = formatDisplayTime(d);
      return;
    }
  }
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  timestampLabel.textContent = `Now · ${timeStr}`;
}

function setCustomTimestampMode(enabled) {
  useCustomTimestamp = enabled;
  customTimestampWrap.hidden = !enabled;
  timestampToggle.setAttribute('aria-expanded', String(enabled));
  if (enabled) {
    if (!customTimestampInput.value) {
      customTimestampInput.value = toDatetimeLocalValue(new Date());
    }
  } else {
    customTimestampInput.value = '';
  }
  updateTimestampPill();
}

function formatDisplayTime(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);

  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const timePart = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today, ${timePart}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return `Yesterday, ${timePart}`;

  const datePart = d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
  return `${datePart}, ${timePart}`;
}

function renderHistory(readings = store.load()) {
  readingCount.textContent = String(readings.length);
  exportBtn.disabled = readings.length === 0;
  emptyState.hidden = readings.length > 0;

  historyList.textContent = '';
  const fragment = document.createDocumentFragment();

  for (const r of readings) {
    const li = document.createElement('li');
    li.className = 'history-item';
    li.dataset.id = r.id;

    const main = document.createElement('div');
    main.className = 'reading-main';

    const values = document.createElement('div');
    values.className = 'reading-values';

    const bp = document.createElement('span');
    bp.className = 'reading-bp';
    bp.innerHTML = `${r.systolic} / ${r.diastolic} <span class="reading-unit">mmHg</span>`;

    const pul = document.createElement('span');
    pul.className = 'reading-pul';
    pul.innerHTML = `${r.pulse} <span class="reading-unit">bpm</span>`;

    values.append(bp, pul);

    const time = document.createElement('div');
    time.className = 'reading-time';
    time.textContent = formatDisplayTime(r.timestamp);

    main.append(values, time);

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'icon-btn';
    editBtn.textContent = 'Edit';
    editBtn.setAttribute('aria-label', `Edit reading ${r.systolic}/${r.diastolic}`);
    editBtn.addEventListener('click', () => openEditDialog(r));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn';
    delBtn.textContent = 'Delete';
    delBtn.setAttribute('aria-label', `Delete reading ${r.systolic}/${r.diastolic}`);
    delBtn.addEventListener('click', () => handleDeleteClick(r.id, delBtn));

    actions.append(editBtn, delBtn);
    li.append(main, actions);
    fragment.append(li);
  }

  historyList.append(fragment);
}

function handleDeleteClick(id, btn) {
  if (btn.dataset.confirm === 'true') {
    const timer = deleteTimers.get(id);
    if (timer) clearTimeout(timer);
    deleteTimers.delete(id);
    const updated = store.remove(id);
    renderHistory(updated);
    showToast('Reading deleted');
    return;
  }

  btn.dataset.confirm = 'true';
  btn.classList.add('confirm-delete');
  btn.textContent = 'Confirm?';
  const timer = setTimeout(() => {
    deleteTimers.delete(id);
    btn.dataset.confirm = 'false';
    btn.classList.remove('confirm-delete');
    btn.textContent = 'Delete';
  }, 3500);
  deleteTimers.set(id, timer);
}

function openEditDialog(reading) {
  editingId = reading.id;
  editSys.value = String(reading.systolic);
  editDia.value = String(reading.diastolic);
  editPul.value = String(reading.pulse);
  editTimestamp.value = toDatetimeLocalValue(reading.timestamp);
  editError.hidden = true;
  editError.textContent = '';
  editDialog.showModal();
}

for (const { el, name, prev, next } of FIELD_FLOW) {
  el.addEventListener('focus', () => {
    if (el.value.length > 0) {
      el.setSelectionRange(0, el.value.length);
    }
  });

  el.addEventListener('input', () => {
    const cleaned = sanitizeDigits(el.value, 3);
    if (el.value !== cleaned) {
      el.value = cleaned;
    }
    clearFormErrors();

    if (shouldAutoAdvance(name, cleaned) && next) {
      next.focus();
      if (next === saveBtn) {
        saveBtn.classList.add('ready-pulse');
      }
    }
  });

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && el.value === '' && prev) {
      e.preventDefault();
      prev.focus();
      return;
    }
    if (e.key === 'Enter') {
      if (next && next !== saveBtn) {
        e.preventDefault();
        next.focus();
      }
    }
  });
}

timestampToggle.addEventListener('click', () => {
  setCustomTimestampMode(!useCustomTimestamp);
});

customTimestampInput.addEventListener('change', updateTimestampPill);

resetTimestampBtn.addEventListener('click', () => {
  setCustomTimestampMode(false);
});

entryForm.addEventListener('submit', (e) => {
  e.preventDefault();
  clearFormErrors();
  saveBtn.classList.remove('ready-pulse');

  let timestamp = null;
  if (useCustomTimestamp && customTimestampInput.value) {
    timestamp = fromDatetimeLocalValue(customTimestampInput.value);
    if (!timestamp) {
      showFormErrors({ timestamp: 'Please pick a valid date and time' });
      return;
    }
  }

  const result = store.add({
    systolic: sysInput.value,
    diastolic: diaInput.value,
    pulse: pulInput.value,
    timestamp,
  });

  if (!result.valid) {
    showFormErrors(result.errors);
    return;
  }

  sysInput.value = '';
  diaInput.value = '';
  pulInput.value = '';
  setCustomTimestampMode(false);
  renderHistory(result.readings);

  const { systolic, diastolic, pulse } = result.entry;
  showToast(`Saved ${systolic}/${diastolic} · ${pulse} bpm`);
  sysInput.focus();
});

for (const input of [editSys, editDia, editPul]) {
  input.addEventListener('input', () => {
    input.value = sanitizeDigits(input.value, 3);
  });
}

cancelEditBtn.addEventListener('click', () => {
  editDialog.close();
});

editForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!editingId) return;

  const ts = fromDatetimeLocalValue(editTimestamp.value);
  if (!ts) {
    editError.textContent = 'Please select a valid date and time';
    editError.hidden = false;
    return;
  }

  const result = store.update(editingId, {
    systolic: editSys.value,
    diastolic: editDia.value,
    pulse: editPul.value,
    timestamp: ts,
  });

  if (!result.valid) {
    editError.textContent = Object.values(result.errors)[0] || 'Invalid reading';
    editError.hidden = false;
    return;
  }

  editDialog.close();
  renderHistory(result.readings);
  showToast('Reading updated');
});

async function handleExportCsv() {
  const readings = store.load();
  if (readings.length === 0) {
    showToast('No readings to export', true);
    return;
  }

  const csv = readingsToCsv(readings);
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `bptrack-${dateTag}.csv`;
  const file = new File([csv], filename, { type: 'text/csv;charset=utf-8' });

  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'BPTrack Readings CSV',
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${readings.length} reading${readings.length === 1 ? '' : 's'}`);
}

exportBtn.addEventListener('click', handleExportCsv);

importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  importInput.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const { imported, skipped } = parseCsv(text);
    if (imported.length === 0) {
      showToast('No valid readings found in CSV', true);
      return;
    }
    const { added, duplicates, readings } = store.importEntries(imported);
    renderHistory(readings);
    const parts = [`Imported ${added}`];
    if (duplicates > 0) parts.push(`${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped`);
    if (skipped > 0) parts.push(`${skipped} invalid skipped`);
    showToast(parts.join(' · '));
  } catch (err) {
    showToast(err?.message || 'Could not import CSV', true);
  }
});

if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

updateTimestampPill();
setInterval(updateTimestampPill, 15000);
renderHistory();
