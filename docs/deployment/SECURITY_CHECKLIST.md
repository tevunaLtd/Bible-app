# Production security checklist

- [ ] Unique long `JWT_SECRET` and separate `PLATFORM_ENCRYPTION_KEY` configured.
- [ ] Dedicated MySQL database and user; no root credentials in `.env`.
- [ ] `MYSQL_CREATE_DATABASE=false` and `SHEMA_SCHEMA_AUTO_APPLY=false`.
- [ ] HTTPS enabled for both subdomains and exact `CORS_ORIGINS` configured.
- [ ] Private media path is outside public document roots.
- [ ] Stripe webhook signature secret configured separately for live mode.
- [ ] SMTP/provider credentials stored in cPanel secrets, not archives.
- [ ] cPanel backups and release archives stored outside public URLs.
- [ ] Superadmin access, workspace entry and audit logs tested.
- [ ] No stack traces or credentials exposed in production error responses.
