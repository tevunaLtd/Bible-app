# Graphical cPanel update guide

1. Back up the database through phpMyAdmin.
2. Upload and extract the new `shema-web.zip` into the existing frontend document root.
3. Upload and extract the new `shema-api.zip` into the API application root.
4. Click **Run NPM Install** only when `package.json` or `package-lock.json` changed.
5. Apply only the numbered SQL file named in the release notes through phpMyAdmin.
6. Confirm the cPanel environment variables are unchanged.
7. Click **Restart** in Setup Node.js App.
8. Verify `/health`, `/ready` and the frontend URL.

Do not replace production data with the complete baseline SQL, delete the private media directory, or upload local secret files.
