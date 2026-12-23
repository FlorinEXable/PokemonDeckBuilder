import { join } from 'node:path'
import { app, BrowserWindow, dialog } from 'electron'
import { createImageStore } from './cards/images'
import { getImageCard } from './db/cardQueries'
import { openDatabases, type Databases } from './db/databases'
import { getSavedImageFolder, moveOldPictures } from './imageFolder'
import { registerImageScheme, serveImages } from './imageProtocol'
import { registerIpc } from './ipc'

// Tests use their own folder, and development never touches the installed app's data.
const customDataFolder = process.env['DECK_BUILDER_DATA']
if (customDataFolder) app.setPath('userData', customDataFolder)
else if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')} (dev)`)

/** Tests must not disturb who uses the PC: their windows are beside the screen and never get the focus. */
const outOfSight = process.env['DECK_BUILDER_OUT_OF_SIGHT'] === '1'
// Otherwise Windows reports such a window as covered, and it stops drawing.
if (outOfSight) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

registerImageScheme()

let databases: Databases | undefined
let stopDownloads: (() => void) | undefined
let mainWindow: BrowserWindow | undefined

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    ...(outOfSight && { x: -20_000, y: -20_000, skipTaskbar: true }),
    webPreferences: {
      backgroundThrottling: !outOfSight,
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  mainWindow = window
  window.once('ready-to-show', () => (outOfSight ? window.showInactive() : window.show()))
  window.on('closed', () => (mainWindow = undefined))

  // The app is a single page: it never opens or moves to another site.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devServer = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devServer) void window.loadURL(devServer)
  else void window.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

async function start(): Promise<void> {
  await app.whenReady()
  try {
    databases = openDatabases(app.getPath('userData'))
  } catch (error) {
    dialog.showErrorBox(
      'Pokemon Deck Builder could not open its data',
      error instanceof Error ? error.message : String(error),
    )
    app.exit(1)
    return
  }
  const { cards, user } = databases
  const images = createImageStore(getSavedImageFolder(user, app.getPath('userData')), (id) =>
    getImageCard(cards, id),
  )
  serveImages(images.get)
  void moveOldPictures(images, user)
  stopDownloads = registerIpc(databases, images)
  createWindow()
}

// Two copies of the app must not write to the same databases.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore()
    mainWindow?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    stopDownloads?.()
    databases?.close()
  })
  void start()
} else {
  app.quit()
}
