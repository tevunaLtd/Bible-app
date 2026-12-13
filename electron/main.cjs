const { app, BrowserWindow, Menu, shell, session } = require('electron');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');
const { URL } = require('node:url');

const DEV_URL = 'http://localhost:3000';
let productionServer;
let productionServerPromise;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function startProductionServer() {
  if (productionServer) return Promise.resolve(productionServer.url);
  if (productionServerPromise) return productionServerPromise;
  const root = path.resolve(__dirname, '..', 'dist');
  productionServerPromise = new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
    const requestedPath = decodeURIComponent(requestUrl.pathname);
    const candidate = path.resolve(root, `.${requestedPath}`);
    const insideRoot = candidate === root || candidate.startsWith(`${root}${path.sep}`);
    const filePath = insideRoot && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
      ? candidate
      : path.join(root, 'index.html');
    const extension = path.extname(filePath).toLowerCase();
    response.setHeader('Content-Type', CONTENT_TYPES[extension] || 'application/octet-stream');
    fs.createReadStream(filePath).on('error', () => {
      response.statusCode = 500;
      response.end('Unable to load Shema Bible Voice.');
    }).pipe(response);
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      productionServer = { server, url: `http://127.0.0.1:${address.port}` };
      resolve(productionServer.url);
    });
  });
  return productionServerPromise;
}

function isDev() {
  return process.argv.includes('--dev') || !app.isPackaged;
}

function waitForDevServer(url, attempts = 60) {
  return new Promise((resolve, reject) => {
    const probe = (remaining) => {
      const request = http.get(url, (response) => {
        response.resume();
        if (response.statusCode && response.statusCode < 500) return resolve();
        retry(remaining);
      });
      request.on('error', () => retry(remaining));
      request.setTimeout(1000, () => {
        request.destroy();
        retry(remaining);
      });
    };
    const retry = (remaining) => {
      if (remaining <= 0) return reject(new Error(`Vite development server did not start at ${url}`));
      setTimeout(() => probe(remaining - 1), 250);
    };
    probe(attempts);
  });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: 'Shema Bible Voice',
    backgroundColor: '#07111b',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  const load = async () => {
    try {
      if (isDev()) await waitForDevServer(DEV_URL);
      const appUrl = isDev() ? DEV_URL : await startProductionServer();
      await window.loadURL(appUrl);
    } catch (error) {
      window.webContents.openDevTools({ mode: 'detach' });
      await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
        <main style="font-family: sans-serif; padding: 40px; color: #f5ead6; background: #07111b; min-height: 100vh">
          <h1>Shema Bible Voice</h1>
          <p>The application could not start.</p>
          <pre>${String(error.message || error)}</pre>
        </main>
      `)}`);
    }
  };
  load();
  return window;
}

app.whenReady().then(() => {
  process.env.SHEMA_DESKTOP_DEV = isDev() ? '1' : '0';
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'media');
  });
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (productionServer) productionServer.server.close();
  if (process.platform !== 'darwin') app.quit();
});
