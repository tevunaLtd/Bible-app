# Desktop Bible Voice configuration

Build Windows and macOS installers on a release machine. Configure `SHEMA_API_URL=https://api.shema.jjmgloballtd.com/api` for online account, church-context and sermon synchronisation features. The desktop must never receive MySQL credentials. Offline Bible Voice functionality remains local and does not require the cPanel API.

Use `npm run desktop:dist:win` on Windows and `npm run desktop:dist:mac` on macOS. macOS signing/notarisation and Windows code signing are release-owner responsibilities.
