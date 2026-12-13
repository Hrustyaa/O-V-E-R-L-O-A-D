const { app, BrowserWindow, session } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const entry = path.join(__dirname, '..', 'dist', 'index.html')
function openGame() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: 'OVERLOAD',
    backgroundColor: '#0b1015',
    autoHideMenuBar: true,
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== pathToFileURL(entry).href) event.preventDefault()
  })
  win.loadFile(entry)
}
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_web, _request, cb) => cb(false))
  openGame()
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) openGame()
  })
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
