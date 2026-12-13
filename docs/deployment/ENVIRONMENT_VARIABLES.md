# Shema production environment variables

Configure these in cPanel **Setup Node.js App → Environment variables**. Do not commit them, place them in the frontend document root, or include production secrets in a ZIP.

Required:

- `NODE_ENV=production`
- `PUBLIC_APP_URL=https://shema.jjmgloballtd.com`
- `CORS_ORIGINS=https://shema.jjmgloballtd.com`
- `MYSQL_HOST=localhost`
- `MYSQL_PORT=3306`
- `MYSQL_DATABASE=jjmgscmu_shema`
- `MYSQL_USER=jjmgscmu_vicky`
- `MYSQL_PASSWORD=<cPanel database password>`
- `MYSQL_CREATE_DATABASE=false`
- `JWT_SECRET=<random secret, separate from the encryption key>`
- `PLATFORM_ENCRYPTION_KEY=<separate random secret of at least 32 characters>`

Recommended:

- `APP_BASE_URL=https://shema.jjmgloballtd.com`
- `SHEMA_SCHEMA_AUTO_APPLY=false`
- `SHEMA_REPORTING_TIMEZONE=Africa/Lagos`
- `MEDIA_STORAGE_PATH=/home/jjmgscmu/shema-private-storage/media`

Optional providers include `STRIPE_*`, `SMTP_*`, `RESEND_API_KEY`, `TWILIO_*`, `PUSH_PROVIDER_*` and `OPENAI_API_KEY`. The application reports provider-specific configuration errors instead of pretending that an unconfigured integration succeeded.

`SHEMA_BOOTSTRAP_ADMIN_TOKEN` is temporary only. Add it to use the browser-based first-Superadmin form, then remove it and restart the application.
