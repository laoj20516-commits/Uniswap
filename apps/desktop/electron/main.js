const { app, BrowserWindow } = require('electron')
const path = require('path')

const isDev = process.env.NODE_ENV !== 'production'
const WEB_APP_URL = process.env.WEB_APP_URL || (isDev ? 'http://localhost:3000' : null)

let mainWindow = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  })

  if (WEB_APP_URL) {
    mainWindow.loadURL(WEB_APP_URL)
  } else {
    // 优先桌面自己的 build，否则用 web 的 build（apps/web/build）
    const desktopBuild = path.join(__dirname, '..', 'build', 'index.html')
    const webBuild = path.join(__dirname, '..', '..', 'web', 'build', 'index.html')
    mainWindow.loadFile(desktopBuild).catch(() => {
      mainWindow.loadFile(webBuild).catch(() => {
        mainWindow.loadURL('http://localhost:3000')
      })
    })
  }

  if (isDev) {
    mainWindow.webContents.openDevTools()
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (mainWindow === null) createWindow()
})
