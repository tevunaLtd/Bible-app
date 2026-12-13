# Hosting compatibility audit

## Compatible with cPanel shared hosting

- Vite frontend as static files.
- Node.js/Express API through Setup Node.js App and Passenger-compatible startup.
- MySQL/MariaDB through the cPanel database user.
- JWT authentication, MySQL-backed refresh sessions, Stripe webhook handling and SMTP/API notifications.
- Bounded HTTP uploads up to the application's configured request limit when the host permits it.
- Cron-triggered scripts and explicit database migrations.

## Constraints

- The current application has no Redis queue, WebSocket server, FFmpeg binary or dedicated worker service. The in-process notification poller is not a reliable shared-host worker and is not a substitute for a queue.
- OpenAI transcription, Stripe, email, SMS and push notifications require external credentials and outbound HTTPS access.
- Large sermon video conversion and long transcription jobs should run on an external worker or object-storage pipeline. Do not run them synchronously on a cPanel request.
- Desktop Bible Voice remains an offline Electron application and must communicate only with the API; cPanel must never expose MySQL directly to it.
- Flutter Android/iOS builds are produced on a development/CI machine, not on cPanel.
- Production deployment has not been tested against the actual Namecheap account; the verification list distinguishes local tests from cPanel checks.

## Runtime discovered

- Frontend: Vite + React, entry `src/main.jsx`, output `dist/`.
- Backend: Express, `server/index.mjs`, Passenger wrapper `server.js`.
- Runtime: Node.js LTS; the local release was verified with Node `process.version` recorded in the manifest.
- Database: MySQL/MariaDB with `mysql2`; schema in `server/schema.mysql.sql`.
- Package manager: npm with `package-lock.json`.
- Native dependencies: none required by the API package; Electron dependencies are excluded from the backend release.
