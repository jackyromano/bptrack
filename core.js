export const STORAGE_KEY = 'bptrack.readings.v1';

export const BOUNDS = {
  systolic: { min: 40, max: 300, label: 'Systolic' },
  diastolic: { min: 25, max: 200, label: 'Diastolic' },
  pulse: { min: 25, max: 250, label: 'Pulse' },
};

/**
 * Keep only ASCII digits up to maxLen.
 */
export function sanitizeDigits(raw, maxLen = 3) {
  return String(raw ?? '')
    .replace(/\D+/g, '')
    .slice(0, maxLen);
}

/**
 * Decide whether typing into a field has completed a full reading value
 * and should auto-advance focus to the next input (or Save button).
 */
export function shouldAutoAdvance(field, digits) {
  if (!digits || digits.length < 2) return false;
  if (digits.length >= 3) return true;

  const first = digits[0];
  switch (field) {
    case 'systolic':
      // Systolic >= 300 is invalid; values 30-99 are complete at 2 digits.
      return first >= '3' && first <= '9';
    case 'diastolic':
      // Diastolic >= 200 is invalid; values 20-99 are complete at 2 digits.
      return first >= '2' && first <= '9';
    case 'pulse':
      // Pulse >= 300 is invalid; values 30-99 are complete at 2 digits.
      return first >= '3' && first <= '9';
    default:
      return false;
  }
}

/**
 * Format a Date as local ISO-8601 with timezone offset, e.g. 2026-12-14T16:30:00+02:00.
 */
export function formatLocalISO(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid date');
  }

  const pad = (n) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());

  // getTimezoneOffset() returns minutes behind UTC (e.g. -120 for UTC+2).
  const offsetMinutes = -d.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const offsetHours = pad(Math.floor(Math.abs(offsetMinutes) / 60));
  const offsetMins = pad(Math.abs(offsetMinutes) % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMins}`;
}

/**
 * Convert an ISO timestamp (or Date) into an HTML <input type="datetime-local"> string (YYYY-MM-DDTHH:MM).
 */
export function toDatetimeLocalValue(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Convert a datetime-local string (YYYY-MM-DDTHH:MM) into a local ISO string.
 */
export function fromDatetimeLocalValue(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(value).trim());
  if (!match) return null;
  const [, y, m, d, hh, mm, ss = '00'] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss), 0);
  if (Number.isNaN(date.getTime())) return null;
  return formatLocalISO(date);
}

/**
 * Validate and normalize a reading payload.
 */
export function validateReading({ systolic, diastolic, pulse, timestamp }) {
  const errors = {};
  const parsed = {};

  for (const field of ['systolic', 'diastolic', 'pulse']) {
    const raw = { systolic, diastolic, pulse }[field];
    const str = String(raw ?? '').trim();
    if (!str) {
      errors[field] = `${BOUNDS[field].label} is required`;
      continue;
    }
    const num = Number(str);
    if (!Number.isInteger(num) || String(num) !== str.replace(/^0+(?=\d)/, '')) {
      errors[field] = `${BOUNDS[field].label} must be a whole number`;
      continue;
    }
    const { min, max, label } = BOUNDS[field];
    if (num < min || num > max) {
      errors[field] = `${label} must be between ${min} and ${max}`;
      continue;
    }
    parsed[field] = num;
  }

  if (!errors.systolic && !errors.diastolic && parsed.systolic <= parsed.diastolic) {
    errors.diastolic = 'Diastolic must be lower than systolic';
  }

  let normalizedTimestamp;
  if (timestamp == null || timestamp === '') {
    normalizedTimestamp = formatLocalISO(new Date());
  } else {
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) {
      errors.timestamp = 'Invalid date/time';
    } else {
      normalizedTimestamp = typeof timestamp === 'string' && /[+-]\d{2}:\d{2}|Z$/.test(timestamp)
        ? timestamp
        : formatLocalISO(d);
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    reading: {
      timestamp: normalizedTimestamp,
      systolic: parsed.systolic,
      diastolic: parsed.diastolic,
      pulse: parsed.pulse,
    },
  };
}

/**
 * Generate a unique ID for a reading.
 */
export function createId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `bp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Sort readings newest-first by timestamp.
 */
export function sortNewestFirst(readings) {
  return [...readings].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

/**
 * Sort readings oldest-first by timestamp (ideal for CSV time-series plotting).
 */
export function sortOldestFirst(readings) {
  return [...readings].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

function escapeCsvCell(value) {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Serialize readings into CSV (chronological order, standard header).
 */
export function readingsToCsv(readings) {
  const header = 'timestamp,systolic,diastolic,pulse';
  const rows = sortOldestFirst(readings).map((r) =>
    [r.timestamp, r.systolic, r.diastolic, r.pulse].map(escapeCsvCell).join(',')
  );
  return [header, ...rows].join('\n') + '\n';
}

function splitCsvLine(line) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parse a CSV exported by BPTrack (or matching timestamp,systolic,diastolic,pulse columns).
 * Returns { imported: Reading[], skipped: number }.
 */
export function parseCsv(csvText) {
  const lines = String(csvText ?? '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { imported: [], skipped: 0 };
  }

  const firstCells = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  let startIndex = 0;
  let idxMap = { timestamp: 0, systolic: 1, diastolic: 2, pulse: 3 };

  if (firstCells.includes('systolic') && firstCells.includes('diastolic')) {
    startIndex = 1;
    idxMap = {
      timestamp: firstCells.indexOf('timestamp'),
      systolic: firstCells.indexOf('systolic'),
      diastolic: firstCells.indexOf('diastolic'),
      pulse: firstCells.indexOf('pulse'),
    };
  }

  if (idxMap.timestamp < 0 || idxMap.systolic < 0 || idxMap.diastolic < 0 || idxMap.pulse < 0) {
    throw new Error('CSV must include timestamp, systolic, diastolic, and pulse columns');
  }

  const imported = [];
  let skipped = 0;

  for (let i = startIndex; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]);
    const result = validateReading({
      timestamp: cells[idxMap.timestamp],
      systolic: cells[idxMap.systolic],
      diastolic: cells[idxMap.diastolic],
      pulse: cells[idxMap.pulse],
    });
    if (result.valid) {
      imported.push({ id: createId(), ...result.reading });
    } else {
      skipped += 1;
    }
  }

  return { imported, skipped };
}

/**
 * Create a localStorage-backed store for readings.
 */
export function createStore(storage, key = STORAGE_KEY) {
  function load() {
    try {
      const raw = storage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return sortNewestFirst(
        parsed.filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.timestamp === 'string' &&
            Number.isFinite(item.systolic) &&
            Number.isFinite(item.diastolic) &&
            Number.isFinite(item.pulse)
        )
      );
    } catch {
      return [];
    }
  }

  function saveAll(readings) {
    const sorted = sortNewestFirst(readings);
    storage.setItem(key, JSON.stringify(sorted));
    return sorted;
  }

  function add(payload) {
    const check = validateReading(payload);
    if (!check.valid) return check;
    const entry = { id: createId(), ...check.reading };
    const readings = saveAll([entry, ...load()]);
    return { valid: true, entry, readings };
  }

  function update(id, payload) {
    const check = validateReading(payload);
    if (!check.valid) return check;
    const existing = load();
    const index = existing.findIndex((r) => r.id === id);
    if (index === -1) {
      return { valid: false, errors: { form: 'Reading not found' } };
    }
    const updated = { id, ...check.reading };
    existing[index] = updated;
    const readings = saveAll(existing);
    return { valid: true, entry: updated, readings };
  }

  function remove(id) {
    const readings = saveAll(load().filter((r) => r.id !== id));
    return readings;
  }

  function importEntries(entries) {
    const current = load();
    const seen = new Set(
      current.map((r) => `${new Date(r.timestamp).getTime()}|${r.systolic}|${r.diastolic}|${r.pulse}`)
    );
    let added = 0;
    let duplicates = 0;

    for (const item of entries) {
      const sig = `${new Date(item.timestamp).getTime()}|${item.systolic}|${item.diastolic}|${item.pulse}`;
      if (seen.has(sig)) {
        duplicates += 1;
        continue;
      }
      seen.add(sig);
      current.push(item);
      added += 1;
    }

    const readings = saveAll(current);
    return { added, duplicates, readings };
  }

  function clear() {
    storage.setItem(key, JSON.stringify([]));
    return [];
  }

  return { load, add, update, remove, importEntries, clear };
}
