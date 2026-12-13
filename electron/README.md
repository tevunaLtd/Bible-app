# Shema Bible Voice Desktop Packaging

The desktop shell reuses the existing Vite web application. It provides a controlled Electron window for Windows and macOS without changing the browser build.

## Development

```bash
npm run desktop:dev
```

This starts Vite and opens the Electron shell against `http://localhost:3000`.

## Windows installer

```bash
npm run desktop:dist:win
```

The NSIS installer is written to `release/`.

## macOS installer

Run on macOS for a signed/notarized release workflow:

```bash
npm run desktop:dist:mac
```

Signing and notarization credentials must be configured before publishing. The application must not embed MySQL passwords, provider API keys or other secrets in the desktop bundle.

The desktop shell is the packaging layer. Offline Bible data, local service storage, offline reference detection and synchronization remain product capabilities that must be verified against the approved offline design before being advertised as complete.
