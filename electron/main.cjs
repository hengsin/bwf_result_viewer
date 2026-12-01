const { app, BrowserWindow, Menu, Notification, ipcMain, net, session, shell } = require('electron')
const { readFile } = require('node:fs/promises')
const http = require('node:http')
const path = require('node:path')
const pkg = require('../package.json')
const { createUpdateChecker } = require('./updater.cjs')

if (process.platform === 'win32') {
  app.setAppUserModelId('com.bwflocaltime.app')
}

const APP_VERSION = (pkg && typeof pkg.version === 'string' && pkg.version) || app.getVersion()
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0]
const MIN_ZOOM_FACTOR = ZOOM_STEPS[0]
const MAX_ZOOM_FACTOR = ZOOM_STEPS[ZOOM_STEPS.length - 1]
const updateChecker = createUpdateChecker({
  currentVersion: APP_VERSION,
  fetchImpl: (url, init) => net.fetch(url, init),
})

const BWF_CORS_URLS = [
  'https://extranet-lv.bwfbadminton.com/*',
  'https://bwfworldtour.bwfbadminton.com/*',
  'https://match-centre.bwfbadminton.com/*',
  'https://bwfbadminton.com/*',
]

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
}

function getInitialUrl() {
  const fromEnv = (process.env.BWF_INPUT_URL || process.env.VITE_INPUT_URL || '').trim()
  for (const arg of process.argv.slice(1)) {
    if (arg.startsWith('--url=')) {
      return arg.slice('--url='.length).trim()
    }
  }
  return fromEnv
}

function createLocalServer(distDir) {
  const initialUrl = getInitialUrl()
  const distRoot = path.resolve(distDir)

  const server = http.createServer((req, res) => {
    void (async () => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')

        if (reqUrl.pathname === '/bwf-config.js') {
          res.statusCode = 200
          res.setHeader('content-type', 'application/javascript; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.setHeader('x-content-type-options', 'nosniff')
          res.end(
            `window.__BWF_INITIAL_URL__ = ${JSON.stringify(initialUrl)};\n` +
              `window.__BWF_DESKTOP__ = true;\n` +
              `window.__BWF_APP_VERSION__ = ${JSON.stringify(APP_VERSION)};\n`,
          )
          return
        }

        if (reqUrl.pathname === '/__bwf_update_check') {
          if (req.method !== 'GET') {
            res.statusCode = 405
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.setHeader('x-content-type-options', 'nosniff')
            res.end(JSON.stringify({ error: 'Method Not Allowed' }))
            return
          }
          const force = reqUrl.searchParams.get('force') === '1'
          const result = await updateChecker.checkForUpdates({ force })
          res.statusCode = 200
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.setHeader('x-content-type-options', 'nosniff')
          res.end(JSON.stringify(result))
          return
        }

        const safePath = decodeURIComponent(reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname)
        const resolved = path.resolve(distRoot, `.${safePath}`)
        if (resolved !== distRoot && !resolved.startsWith(`${distRoot}${path.sep}`)) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }

        let filePath = resolved
        let data
        try {
          data = await readFile(filePath)
        } catch {
          filePath = path.join(distRoot, 'index.html')
          data = await readFile(filePath)
        }

        const ext = path.extname(filePath).toLowerCase()
        res.statusCode = 200
        res.setHeader('content-type', MIME_TYPES[ext] || 'application/octet-stream')
        res.end(data)
      } catch (err) {
        res.statusCode = 500
        res.end(String(err))
      }
    })()
  })

  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve({ server, url: `http://127.0.0.1:${address.port}/` })
    })
  })
}

let localServer = null
let allowedLocalOrigin = null

function installBwfCorsHeaders() {
  session.defaultSession.webRequest.onHeadersReceived({ urls: BWF_CORS_URLS }, (details, callback) => {
    const responseHeaders = { ...(details.responseHeaders || {}) }
    if (allowedLocalOrigin) {
      const existingKey = Object.keys(responseHeaders).find(
        (key) => key.toLowerCase() === 'access-control-allow-origin',
      )
      if (!existingKey) {
        responseHeaders['Access-Control-Allow-Origin'] = [allowedLocalOrigin]
      }
    }
    callback({ responseHeaders })
  })
}

function clampZoomFactor(factor) {
  if (typeof factor !== 'number' || !Number.isFinite(factor)) {
    return 1
  }
  return Math.min(MAX_ZOOM_FACTOR, Math.max(MIN_ZOOM_FACTOR, Math.round(factor * 100) / 100))
}

function stepZoomFactor(currentFactor, action) {
  if (action === 'reset') {
    return 1
  }
  if (action === 'in') {
    const next = ZOOM_STEPS.find((step) => step > currentFactor + 0.001)
    return next ?? MAX_ZOOM_FACTOR
  }
  if (action === 'out') {
    for (let i = ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
      if (ZOOM_STEPS[i] < currentFactor - 0.001) {
        return ZOOM_STEPS[i]
      }
    }
    return MIN_ZOOM_FACTOR
  }
  return clampZoomFactor(currentFactor)
}

function applyZoomFactor(webContents, factor) {
  const next = clampZoomFactor(factor)
  webContents.setZoomFactor(next)
  webContents.send('bwf:zoom-changed', next)
  return next
}

function adjustWindowZoom(win, action) {
  if (!win || win.isDestroyed()) {
    return 1
  }
  const current = win.webContents.getZoomFactor()
  const next = stepZoomFactor(current, action)
  return applyZoomFactor(win.webContents, next)
}

function buildApplicationMenu() {
  const isMac = process.platform === 'darwin'
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        {
          label: 'Actual Size',
          accelerator: 'CmdOrCtrl+0',
          click: (_item, focusedWindow) => {
            adjustWindowZoom(focusedWindow, 'reset')
          },
        },
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+=',
          click: (_item, focusedWindow) => {
            adjustWindowZoom(focusedWindow, 'in')
          },
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+-',
          click: (_item, focusedWindow) => {
            adjustWindowZoom(focusedWindow, 'out')
          },
        },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ]
  return Menu.buildFromTemplate(template)
}

function getZoomActionFromInput(input) {
  if (input.type !== 'keyDown' || input.alt) {
    return null
  }
  const primaryPressed = process.platform === 'darwin' ? input.meta && !input.control : input.control && !input.meta
  if (!primaryPressed) {
    return null
  }
  if (input.key === '+' || input.key === '=' || input.code === 'Equal' || input.code === 'NumpadAdd') {
    return 'in'
  }
  if (
    input.key === '-' ||
    input.key === '_' ||
    (input.code === 'Minus' && !input.shift) ||
    input.code === 'NumpadSubtract'
  ) {
    return 'out'
  }
  if ((input.key === '0' && !input.shift) || input.code === 'Numpad0') {
    return 'reset'
  }
  return null
}

async function createWindow() {
  const distDir = path.join(__dirname, '..', 'dist')
  const started = await createLocalServer(distDir)
  localServer = started.server
  allowedLocalOrigin = new URL(started.url).origin

  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 420,
    minHeight: 600,
    title: 'BWF Match Schedule',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icons', 'icon-512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  })

  win.webContents.on('did-finish-load', () => {
    void win.webContents.setVisualZoomLevelLimits(1, 5)
  })

  win.webContents.on('before-input-event', (event, input) => {
    const action = getZoomActionFromInput(input)
    if (!action) {
      return
    }
    event.preventDefault()
    adjustWindowZoom(win, action)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(started.url)) {
      event.preventDefault()
      if (/^https?:\/\//i.test(url)) {
        void shell.openExternal(url)
      }
    }
  })

  await win.loadURL(started.url)
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(buildApplicationMenu())
  installBwfCorsHeaders()

  ipcMain.handle('bwf:get-zoom', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    return win ? clampZoomFactor(win.webContents.getZoomFactor()) : 1
  })

  ipcMain.handle('bwf:zoom', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || !['in', 'out', 'reset'].includes(action)) {
      return 1
    }
    return adjustWindowZoom(win, action)
  })

  ipcMain.handle('bwf:set-zoom', (event, factor) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) {
      return 1
    }
    return applyZoomFactor(win.webContents, factor)
  })

  ipcMain.handle('bwf:notify-supported', () => Notification.isSupported())

  ipcMain.handle('bwf:notify', (event, payload) => {
    if (!Notification.isSupported() || !payload || typeof payload !== 'object') {
      return false
    }
    const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 200) : ''
    const body = typeof payload.body === 'string' ? payload.body.trim().slice(0, 500) : ''
    if (!title) {
      return false
    }
    const win = BrowserWindow.fromWebContents(event.sender)
    const notification = new Notification({
      title,
      body,
      icon: path.join(__dirname, 'icons', 'icon-256.png'),
    })
    notification.on('click', () => {
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) {
          win.restore()
        }
        win.show()
        win.focus()
      }
    })
    notification.show()
    return true
  })

  void createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (localServer) {
    localServer.close()
    localServer = null
  }
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
