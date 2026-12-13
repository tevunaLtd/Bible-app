# Shema cPanel graphical deployment guide

This release is designed for deployment through cPanel File Manager, phpMyAdmin and Setup Node.js App. No SSH, PuTTY or terminal command is required.

## Production addresses

- Frontend: `https://shema.jjmgloballtd.com`
- API: `https://api.shema.jjmgloballtd.com`
- API health check: `https://api.shema.jjmgloballtd.com/health`
- API readiness check: `https://api.shema.jjmgloballtd.com/ready`

## Files to upload

From the release folder use:

- `shema-web.zip` — extract into the document root for `shema.jjmgloballtd.com`.
- `shema-api.zip` — extract into the application root for `api.shema.jjmgloballtd.com`.
- `shema-database.sql` — import once into the empty Shema database with phpMyAdmin.
- `database-updates/` — use only for later releases or an older database.
- `.env.example` — reference only; do not upload it as `.env` unless you have replaced every placeholder and stored it outside public web roots.

## First installation

### 1. Frontend

1. Open cPanel **File Manager**.
2. Open the document root shown for `shema.jjmgloballtd.com`, currently `/home/jjmgscmu/shema.jjmgloballtd.com`.
3. Upload `shema-web.zip`.
4. Extract it in that folder.
5. If extraction creates a nested folder, move `index.html`, `assets/` and `.htaccess` up so they are directly inside the document root.

The frontend is already compiled. Do not run npm, Vite or any build command on cPanel.

### 2. Database

1. Open **phpMyAdmin** from cPanel.
2. Select `jjmgscmu_shema`.
3. Open the **Import** tab.
4. Select `shema-database.sql`.
5. Keep the format as SQL and click **Import**.

The file contains the current tables, keys, foreign keys, reference permissions, subscription plans and schema tracking table. It contains no demo users or plaintext credentials. Do not run the complete baseline against a database containing production data.

### 3. Backend files

1. In File Manager open `/home/jjmgscmu/api.shema.jjmgloballtd.com`.
2. Upload `shema-api.zip`.
3. Extract it so `server.js`, `package.json`, `package-lock.json` and the `server/` folder are directly inside the application root.
4. Do not upload `.env` or any local secret file.

### 4. Setup Node.js App

Open the existing application for `API.SHEMA.JJMGLOBALLTD.COM` and use:

- Node.js version: `22.23.5` (Node 22 LTS; use the exact available 22.x version).
- Application mode: `Production`.
- Application root: `api.shema.jjmgloballtd.com`.
- Application URL: `api.shema.jjmgloballtd.com` with no path.
- Application startup file: `server.js`.

Click **Run NPM Install**. cPanel reads `package-lock.json` and installs the production dependencies. Then click **Restart** or **Start App**.

### 5. Environment variables

Use **Add Variable** in Setup Node.js App. Add the variables from `.env.example`, using the production values below. Do not add a `PORT`; Passenger supplies it automatically.

```text
NODE_ENV=production
PUBLIC_APP_URL=https://shema.jjmgloballtd.com
APP_BASE_URL=https://shema.jjmgloballtd.com
CORS_ORIGINS=https://shema.jjmgloballtd.com
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_DATABASE=jjmgscmu_shema
MYSQL_USER=jjmgscmu_vicky
MYSQL_PASSWORD=the-cPanel-database-password
MYSQL_CREATE_DATABASE=false
SHEMA_SCHEMA_AUTO_APPLY=false
SHEMA_REPORTING_TIMEZONE=Africa/Lagos
MEDIA_STORAGE_PATH=/home/jjmgscmu/shema-private-storage/media
JWT_SECRET=your-generated-secret
PLATFORM_ENCRYPTION_KEY=your-separate-generated-key
```

Optional provider variables can be left blank until their services are configured: Stripe, SMTP, Resend, Twilio, push notifications and OpenAI transcription.

### 6. First Superadmin without terminal

1. In Setup Node.js App temporarily add `SHEMA_BOOTSTRAP_ADMIN_TOKEN` with a long random value.
2. Click **Save** and **Restart**.
3. Open `https://api.shema.jjmgloballtd.com/api/setup/first-superadmin` in a browser.
4. Enter the temporary token, administrator name, email and a password of at least 12 characters.
5. Submit the form and confirm the success message.
6. Remove `SHEMA_BOOTSTRAP_ADMIN_TOKEN` from cPanel and click **Restart** again.

The setup page automatically becomes unavailable after the first Superadmin exists. Never reuse the temporary token.

## Verification

1. Open `/health`; it should return a healthy API response.
2. Open `/ready`; it should report the MySQL database as healthy.
3. Open `https://shema.jjmgloballtd.com` and sign in with the Superadmin account.
4. If the API stops, check the cPanel application log. A schema mismatch is reported explicitly and is fixed by importing the documented SQL update through phpMyAdmin.

## Subsequent releases

1. Back up the database in phpMyAdmin.
2. Upload the new `shema-web.zip` and extract it into the frontend document root.
3. Upload the new `shema-api.zip` into a temporary backend folder or the existing API root.
4. Run **Run NPM Install** only when the release notes say dependencies changed.
5. Import only the numbered SQL file required from `database-updates/`.
6. Confirm the environment variables are still present; cPanel retains them outside the ZIP.
7. Click **Restart**.
8. Verify `/health`, `/ready` and the frontend.

Never overwrite the private media directory, never replace the environment variables with ZIP contents, and never import the complete baseline into an existing production database.
