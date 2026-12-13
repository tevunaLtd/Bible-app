# Troubleshooting

- `503 /ready`: verify MySQL host, database, user, password and privileges; inspect the cPanel Node.js application log.
- CORS error: ensure `CORS_ORIGINS` exactly matches the browser origin, including HTTPS and no trailing slash.
- SPA refresh returns 404: confirm `.htaccess` is in the Shema frontend document root and Apache overrides are enabled for that directory.
- API starts then exits: check required production environment variables and the assigned Passenger port.
- Media unavailable: verify `MEDIA_STORAGE_PATH` exists and is writable by the Node.js application user; do not make the directory public.
- Stripe webhook fails: confirm the live endpoint and signing secret, and do not proxy or parse the raw body before signature verification.
