# cPanel Setup Node.js App values

Use the graphical cPanel Node.js application manager:

| Setting | Value |
|---|---|
| Node.js version | 22.23.5 or the available Node 22 LTS release |
| Application mode | Production |
| Application root | `api.shema.jjmgloballtd.com` |
| Application URL | `api.shema.jjmgloballtd.com` |
| Startup file | `server.js` |
| Install action | Run NPM Install |

The API ZIP includes `package.json`, `package-lock.json`, `server.js` and the complete `server/` runtime folder. Passenger supplies `PORT`; do not create a conflicting manual `PORT` variable. Use **Restart** after changing environment variables or backend files.
