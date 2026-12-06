import { app, BrowserWindow, dialog, ipcMain, net, shell, nativeTheme } from 'electron'
import { join } from 'path'
import { readFile } from 'fs/promises'
import { mapRepo, mapSources } from './pipeline'
import { readPythonFolder, folderRepoInfo } from './repo/local'
import { getApiKey, getSettings, saveSettings } from './settings'
import { AiRunner } from './ai'
import { Session } from './session'
import { startupGate, splashQuery } from './startup'
import type { LoadResult, RepoGraph } from '../shared/types'

// Where the Tree-sitter .wasm files live: the repo's resources/ folder while
// developing, and the installed app's resources folder once packaged.
const wasmDir = app.isPackaged ? join(process.resourcesPath, 'wasm') : join(__dirname, '../../resources')

// The repo on screen now, kept for the code viewer and the AI pass.
const session = new Session<{ graph: RepoGraph; sources: Map<string, string> }, AiRunner>()

// Loads one of the renderer's pages: the dev server while developing, the built files once packaged.
function loadPage(win: BrowserWindow, page: 'index' | 'splash', query: Record<string, string> = {}) {
  const dev = process.env['ELECTRON_RENDERER_URL']
  if (dev) {
    const url = new URL(page === 'index' ? '' : 'splash.html', dev.endsWith('/') ? dev : dev + '/')
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v)
    return win.loadURL(url.toString())
  }
  return win.loadFile(join(__dirname, `../renderer/${page}.html`), { query })
}

// The small loading window, like Discord's: shown at once, closed when the app is ready.
function createSplash(): BrowserWindow {
  const splash = new BrowserWindow({
    width: 320,
    height: 380,
    center: true,
    frame: false,
    transparent: true, // the page draws the rounded card itself
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    title: 'Foothold',
    icon: join(__dirname, '../../build/icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  splash.once('ready-to-show', () => !splash.isDestroyed() && splash.show())
  loadPage(splash, 'splash', splashQuery(getSettings().motion, nativeTheme.shouldUseDarkColors))
  return splash
}

// Closes the splash: a short fade with full motion, at once otherwise.
function closeSplash(splash: BrowserWindow) {
  if (splash.isDestroyed()) return
  if (getSettings().motion !== 'full') return splash.destroy()
  let opacity = 1
  const fade = setInterval(() => {
    opacity -= 0.2
    if (splash.isDestroyed()) return clearInterval(fade)
    if (opacity <= 0) {
      clearInterval(fade)
      splash.destroy()
    } else splash.setOpacity(opacity)
  }, 30)
}

// The main window stays hidden (no flash) until it has painted and React has
// rendered with the saved settings. If that takes over 10 s, it is shown anyway.
const READY_TIMEOUT_MS = 10_000

function launch() {
  const splash = createSplash()
  const win = createWindow()
  const gate = startupGate({
    timeoutMs: READY_TIMEOUT_MS,
    onReveal: () => {
      if (!win.isDestroyed()) {
        win.show()
        win.focus()
      }
      closeSplash(splash)
    }
  })
  win.once('ready-to-show', gate.painted)
  const onReady = (e: Electron.IpcMainEvent) => {
    if (!win.isDestroyed() && e.sender === win.webContents) gate.rendered()
  }
  ipcMain.on('app:ready', onReady)
  win.once('closed', () => {
    gate.cancel()
    ipcMain.removeListener('app:ready', onReady)
    if (!splash.isDestroyed()) splash.destroy()
  })
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: 'Foothold',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#2b3040' : '#e9ebf2',
    autoHideMenuBar: true,
    icon: join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  // Links open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })

  loadPage(win, 'index')
  return win
}

// Test hook: CODEMAP_TEST_ZIP_DIR=folder makes the app read "<owner>-<repo>.zip"
// from that folder instead of downloading. Only used for automated tests.
const testZipDir = process.env['CODEMAP_TEST_ZIP_DIR']
const fetchRepo = async (u: string): Promise<Response> => {
  if (!testZipDir) return net.fetch(u)
  const m = u.match(/codeload\.github\.com\/([^/]+)\/([^/]+)\//)
  try {
    return new Response(await readFile(join(testZipDir, `${m?.[1]}-${m?.[2]}.zip`)))
  } catch {
    return new Response(null, { status: 404 })
  }
}

ipcMain.handle('repo:load', async (event, url: string): Promise<LoadResult> => {
  const gen = session.begin()
  try {
    const result = await mapRepo({
      url,
      fetchFn: fetchRepo,
      wasmDir,
      onProgress: (p) => event.sender.send('repo:progress', p)
    })
    if (!session.finish(gen, result)) return { ok: false, error: 'A newer load replaced this one.' }
    return { ok: true, graph: result.graph }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
})

ipcMain.handle('repo:openFolder', async (event): Promise<LoadResult | null> => {
  const win = BrowserWindow.fromWebContents(event.sender)
  // Test hook: CODEMAP_TEST_FOLDER skips the dialog.
  const picked = process.env['CODEMAP_TEST_FOLDER']
    ? { canceled: false, filePaths: [process.env['CODEMAP_TEST_FOLDER']] }
    : await dialog.showOpenDialog(win!, { title: 'Choose a folder with Python code', properties: ['openDirectory'] })
  if (picked.canceled || !picked.filePaths[0]) return null
  const root = picked.filePaths[0]
  const gen = session.begin()
  try {
    event.sender.send('repo:progress', { stage: 'unzip', message: 'Finding Python files…' })
    const { files, skipped, warnings } = await readPythonFolder(root)
    const result = await mapSources({
      repo: folderRepoInfo(root),
      files,
      skipped,
      warnings,
      wasmDir,
      onProgress: (p) => event.sender.send('repo:progress', p)
    })
    if (!session.finish(gen, result)) return { ok: false, error: 'A newer load replaced this one.' }
    return { ok: true, graph: result.graph }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
})

ipcMain.handle('repo:source', (_e, fileId: string) => session.current?.sources.get(fileId) ?? null)

ipcMain.handle('settings:get', () => getSettings())
ipcMain.handle('settings:save', (_e, update) => {
  const s = saveSettings(update)
  nativeTheme.themeSource = s.theme
  return s
})

ipcMain.handle('ai:run', async (event) => {
  if (!session.current) return
  const key = getApiKey() ?? (process.env['CODEMAP_FAKE_AI'] ? 'fake' : null)
  const send = (ch: string, v: unknown) => !event.sender.isDestroyed() && event.sender.send(ch, v)
  if (!key) {
    send('ai:status', { state: 'error', message: 'Add your Claude API key in Settings first.', filesDone: 0, filesTotal: 0 })
    return
  }
  const settings = getSettings()
  const runner = new AiRunner(key, settings.model, settings.noteLength, join(app.getPath('userData'), 'ai-cache'))
  session.startRunner(runner)
  const target = session.current
  await runner.run(
    target.graph,
    target.sources,
    (notes) => session.isLive(runner) && send('ai:notes', notes),
    (s) => session.isLive(runner) && send('ai:status', s)
  )
})

ipcMain.handle('ai:cancel', () => {
  session.runner?.cancel()
})

app.whenReady().then(() => {
  nativeTheme.themeSource = getSettings().theme
  launch()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) launch()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
