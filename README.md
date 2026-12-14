# BPTrack — Personal Blood Pressure & Pulse Tracker

A lightweight, offline-first Progressive Web App (PWA) for personal blood pressure (systolic/diastolic) and pulse tracking. Designed for one-handed iPhone use and desktop browsers, with minimal keystrokes and one-tap CSV export.

---

## Finalized Requirements

- **Platform:** Progressive Web App (PWA)
  - Runs directly in any **PC web browser**.
  - Installs to the **iPhone Home Screen** via Safari (`Share -> Add to Home Screen`) for full-screen app behavior and offline support without App Store or Xcode provisioning.
- **Minimal-Keystroke Entry:**
  - Three large numeric fields (`Systolic`, `Diastolic`, `Pulse`) with `inputmode="numeric"` for the iPhone numeric keypad.
  - **Smart auto-advance:**
    - *Systolic:* Auto-advances after 2 digits when starting with `3–9` (e.g., `95`), or after 3 digits when starting with `1–2` (e.g., `120`).
    - *Diastolic:* Auto-advances after 2 digits when starting with `2–9` (e.g., `80`), or after 3 digits when starting with `1` (e.g., `105`).
    - *Pulse:* Auto-focuses the **Save** button after 2 digits when starting with `3–9` (e.g., `72`), or after 3 digits when starting with `1–2` (e.g., `108`).
    - Pressing `Backspace` in an empty box moves focus back to the previous box.
  - **Automatic timestamp:** Defaults to the current local date and time (with an unobtrusive tap-to-edit option if logging an earlier reading).
- **Local Storage & CSV Export:**
  - Readings are stored locally on the device (`localStorage`, offline-first).
  - **Export CSV:** One-tap export generates a standard `.csv` file (`timestamp,systolic,diastolic,pulse`) ready for Excel, Python, R, or Google Sheets.
    - Uses the **iOS Share Sheet** (`navigator.share`) when supported on iPhone (to send via AirDrop, Mail, Messages, or Save to Files).
    - Falls back to standard browser file download on PC.
  - **Import CSV:** Allows restoring a previously exported CSV file or transferring data between PC and iPhone.
- **Minimal History Management:**
  - Clean list of saved readings with quick edit and delete actions to correct typos.

---

## Data Format (CSV & Local Schema)

```csv
timestamp,systolic,diastolic,pulse
2026-12-14T16:30:00+02:00,120,80,72
```

| Field | Type | Description |
| --- | --- | --- |
| `id` | String | Unique local identifier (stored in local JSON, omitted or optional in CSV) |
| `timestamp` | ISO 8601 String | Local date and time with timezone offset |
| `systolic` | Integer (mmHg) | Upper blood pressure reading (`40–300`) |
| `diastolic` | Integer (mmHg) | Lower blood pressure reading (`25–200`) |
| `pulse` | Integer (bpm) | Heart rate (`25–250`) |

---

## Deployment & Usage

### Live Deployment (GitHub Pages)
- **App URL:** https://jackyromano.github.io/bptrack/
- **Repository:** https://github.com/jackyromano/bptrack (deploys from `main` branch `/`)

### Installing on iPhone
1. Open **https://jackyromano.github.io/bptrack/** in **Safari** on your iPhone.
2. Tap the **Share** button and select **Add to Home Screen**.
3. Launch **BPTrack** from your Home Screen—it works offline and stores readings locally on your iPhone.

### Local / PC Browser
Because Service Workers and PWA installation require HTTP/HTTPS (not `file://`), serve the directory with any static server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

### Running Tests
```bash
node --test tests/bptrack.test.mjs
```
