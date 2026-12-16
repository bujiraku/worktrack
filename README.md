# WorkTrack

WorkTrack is a personal, offline-first work management system (PWA) for tracking daily tasks, follow-ups, projects, documents, students/participants, calendar events, and recurring work. All data is stored locally in your browser using IndexedDB.

## Features
- Dashboard: today's focus, overdue, upcoming (7 days), waiting, recent activity, follow-up summary
- Tasks: full CRUD, list + kanban views, search/filter/sort, bulk actions, archive
- Subtasks: per-task checklist with progress bar (main task is not auto-completed)
- Follow-ups: track company/contact, next follow-up date, status, and communication history log
- Projects: link tasks/documents, automatic progress from task completion
- Documents: status tracking, due dates, checklist, external file/folder link reference
- Students/participants: configurable stages, linked tasks and documents (no sensitive personal data)
- Calendar: month/week/day views with tasks, follow-ups, project deadlines, events, recurring markers
- Recurring tasks: daily/weekly/monthly/custom interval; generates real task instances (no duplicates)
- Reminders: browser notifications for task reminders, follow-ups, and events (checked while app is open)
- Daily review: morning and end-of-day review with saved notes
- Activity log: automatic audit trail
- Backup/restore: export full JSON backup, restore (merge or replace), export tasks CSV
- PWA: installable, offline app-shell caching

## Tech
- HTML5, CSS3, Vanilla JavaScript (ES6 modules)
- IndexedDB (primary storage), localStorage not used for app data
- Service Worker + Web App Manifest

## Run locally
Because the app uses ES modules and a service worker, run it via a local HTTP server (not `file://`).

### Option 1: Python (recommended)
```bash
# from the project folder
python -m http.server 8080
```
Then open: http://localhost:8080

### Option 2: Node (if installed)
```bash
npx serve .
```

## Data & privacy
- Data stays on this device (IndexedDB).
- Use **Settings > Backup & restore** to export a JSON backup.
- "Restore" supports **Merge** or **Replace** (replace asks for confirmation).
- Document "files" are stored as external links/references only (no file upload into the database).

## Notes on notifications
Browser notifications work when permission is granted and the app is open. The app checks reminders on load, when it becomes visible again, and periodically while running. Notifications may not fire when the browser is fully closed (no push server).

## Project structure
```text
WorkTrack/
  index.html
  manifest.json
  service-worker.js
  css/
    styles.css
  js/
    app.js      # UI + app logic
    db.js       # IndexedDB wrapper
    utils.js    # helpers
  icons/
    icon-192.png
    icon-512.png
    apple-touch-icon.png
```
