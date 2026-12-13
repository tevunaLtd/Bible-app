# Backup and restore

Back up the dedicated MySQL database with cPanel/phpMyAdmin or the provider's database backup tool. Back up the private storage directory and the production `.env` separately, encrypted and outside public document roots. Keep at least one previous API/frontend release archive and its checksum.

Restore order: place the previous code release, restore the database backup only with explicit approval, restore private media, verify `.env`, restart the Node.js application, then check `/ready` and authenticated workflows. Never extract backups into `public_html` and never overwrite a live database automatically.
