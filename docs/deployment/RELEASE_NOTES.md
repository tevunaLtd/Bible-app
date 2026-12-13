# Shema cPanel GUI release 0.1.0

## Deployment model

This release is prepared for File Manager, phpMyAdmin and cPanel Setup Node.js App only. It does not require SSH, PuTTY or terminal commands.

## Included

- Vite frontend compiled locally for `https://shema.jjmgloballtd.com`.
- SPA `.htaccess` included in the web ZIP.
- Standalone Node.js backend with `server.js` startup entry, `package.json` and `package-lock.json`.
- Production MySQL baseline in `shema-database.sql`.
- Additive SQL updates in `database-updates/`.
- Browser-based one-time Superadmin provisioning at `/api/setup/first-superadmin`.
- Production startup schema compatibility diagnostics.
- No automatic schema changes during API startup.

## Database update

For a fresh installation, import `shema-database.sql`.

For an existing database, apply only the required numbered SQL file. For the initial 0.1.0 compatibility update, use `database-updates/001_0.1.0_compatibility.sql`.

## External services

Stripe, SMTP/email, Resend, Twilio, push notifications and OpenAI transcription remain optional integrations. They require their own provider credentials and service availability; cPanel deployment alone cannot provide those external services.
