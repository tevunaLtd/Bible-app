const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('shemaDesktop', {
  isDesktop: true,
  platform: process.platform,
  version: process.versions.electron,
  apiBase: process.env.SHEMA_API_URL || (process.env.SHEMA_DESKTOP_DEV === '1' ? null : 'http://localhost:4000/api'),
});
