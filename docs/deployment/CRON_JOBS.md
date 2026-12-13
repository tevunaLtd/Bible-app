# Cron jobs

The current repository has no standalone queue-worker or scheduled-maintenance script suitable for a cPanel Cron Job. Do not invent a cron command or schedule `server.js` a second time; Setup Node.js App owns the API process.

Notification delivery currently has an in-process poller. For reliable production delivery, move it to a bounded database-backed worker or an external worker before enabling high-volume notifications. Recommended future jobs include queue processing, session cleanup, temporary media cleanup, trial expiry reconciliation and subscription reconciliation.
