// French Coach desktop shell (Electron). Serves the bundled web app from a private app:// address so
// fetch(), localStorage and speech synthesis work exactly as on the website - fully offline.
const { app, BrowserWindow, protocol, net, shell, Menu, session } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
// Windows: portable mode - progress is saved in a "data" folder next to the .exe (not on C:\ AppData),
// so the app can live on any drive or a USB stick.
if (process.platform === 'win32') {
  const portable = path.join(path.dirname(process.execPath), 'data');
  try { require('fs').mkdirSync(portable, { recursive: true }); app.setPath('userData', portable); } catch (e) { /* read-only folder: use the default */ }
}
if (!app.requestSingleInstanceLock()) app.quit();

const ROOT = path.join(__dirname, 'app');
function create() {
  const win = new BrowserWindow({
    width: 480, height: 860, minWidth: 360, minHeight: 560,
    title: 'French Coach - For my Christine', backgroundColor: '#f6f7fb',
    icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  Menu.setApplicationMenu(null);
  win.loadURL('app://frenchcoach/index.html');
  // external links open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}
app.whenReady().then(() => {
  protocol.handle('app', req => {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (p === '/' || p === '') p = '/index.html';
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'media' || perm === 'audioCapture' || perm === 'geolocation'));
  create();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
});
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
