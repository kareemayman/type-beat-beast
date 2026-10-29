// Main process: the app's "server". It runs Node.js, owns the windows, and has full access to the PC.
import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron'
import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { savedPart } from '../shared/settings'
import { beatStarsSession, logInToBeatStars, logOutOfBeatStars } from './browser'
import { findFlStudio, pickFlStudio } from './flStudio'
import { closeNotes, openNotes } from './notes'
import { closeInterruptedRuns, loadHistory } from './history'
import { readProject } from './project'
import { restoreExportChoices } from './render'
import { cleanRunRequest, clearLeftoverRuns, isRealStep, runStep, showBeatStars, startRun, stopAllRuns, stopRun, stopRunsOf } from './run'
import { loadSettings, saveSettings } from './settings'
import { CAPTION_BUTTONS, createWindow } from './windows'
import { cancelYouTubeSignIn, connectYouTube, disconnectYouTube, youTubeAccount } from './youtubeAccount'
import { readChannelSchedule, readLatestVideoDetails } from './youtubeChannel'

// While FL renders, the user's own Export choices wait in this file (see render.ts).
const exportBackupFile = () => join(app.getPath('userData'), 'fl-export-backup.json')

function createMainWindow(): void {
  const window = createWindow('index.html', { width: 1280, height: 800, minWidth: 1100, minHeight: 700, title: 'Type Beat Beast' })
  // Notes belongs to the main window, so it closes with it (and then the app quits).
  window.on('closed', closeNotes)
  // A reload (in development, when Vite reloads the whole page) starts the React app over, without the runs it had
  // going, so those stop: FL closes and their temporary files go.
  const page = window.webContents.id
  window.webContents.on('did-navigate', () => stopRunsOf(page))
}

// IPC routes: the main-process side of `window.api` (see src/preload/index.ts). Like Express routes, they
// check what the page sends before using it.
ipcMain.handle('project:read', (_event, path: unknown) => {
  if (typeof path !== 'string' || !path.toLowerCase().endsWith('.flp')) {
    return { ok: false, error: "That isn't an FL Studio project." }
  }
  return readProject(path)
})

// Settings: each window loads them once and sends each change. saveSettings checks every value, and the other
// windows hear what changed, so a theme switch in the main window shows in Notes at once.
ipcMain.handle('settings:load', () => loadSettings())
ipcMain.handle('settings:save', async (event, change: unknown) => {
  const settings = await saveSettings(change)
  const changed = savedPart(change, settings)
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.webContents !== event.sender) window.webContents.send('settings:changed', changed)
  }
  return settings
})

// FL Studio: found on its own, or pointed to by the user in a file dialog opened over the asking window.
ipcMain.handle('fl:find', () => findFlStudio())
ipcMain.handle('fl:pick', (event) => pickFlStudio(BrowserWindow.fromWebContents(event.sender)))

// Output folder: Windows' folder dialog. Only the answer goes back; the page saves it like any other setting.
ipcMain.handle('output:pick', async (event) => {
  const parent = BrowserWindow.fromWebContents(event.sender)
  const options: OpenDialogOptions = {
    title: 'Where should beat folders go?',
    defaultPath: (await loadSettings())?.outputFolder || undefined,
    properties: ['openDirectory'],
  }
  const { canceled, filePaths } = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
  return canceled ? null : (filePaths[0] ?? null)
})

// A beat's run: the page starts it, then asks for one real step at a time (renders, stems, BeatStars, tidy), or
// stops it. "Open in browser" on the BeatStars review brings up that step's Chrome window.
ipcMain.handle('run:start', (event, request: unknown) => {
  const clean = cleanRunRequest(request)
  return clean ? startRun(clean, exportBackupFile(), event.sender.id) : { ok: false, error: "That isn't a beat the app can run." }
})
ipcMain.handle('run:step', (_event, id: unknown, step: unknown) =>
  typeof id === 'string' && isRealStep(step) ? runStep(id, step) : { ok: false, error: 'Unknown step.' },
)
ipcMain.on('run:stop', (_event, id: unknown) => {
  if (typeof id === 'string') void stopRun(id)
})
ipcMain.handle('run:show', (_event, id: unknown) => (typeof id === 'string' ? showBeatStars(id) : { ok: false, error: 'Unknown run.' }))
// History: every run so far, newest first, as the main process recorded it.
ipcMain.handle('history:list', () => loadHistory())

// BeatStars: the session in the app's own Chrome profile. Logging in happens in a normal Chrome window.
ipcMain.handle('beatstars:session', () => beatStarsSession())
ipcMain.handle('beatstars:login', () => logInToBeatStars())
ipcMain.handle('beatstars:logout', () => logOutOfBeatStars())

// YouTube: Google's sign-in happens in the user's browser; the key file and the login stay in the main process.
ipcMain.handle('youtube:account', () => youTubeAccount())
ipcMain.handle('youtube:connect', (event) => connectYouTube(BrowserWindow.fromWebContents(event.sender)))
ipcMain.on('youtube:cancel', () => cancelYouTubeSignIn())
ipcMain.handle('youtube:disconnect', () => disconnectYouTube())
// The latest video's tags, category and playlists. Only the answer goes back; the page saves it like any setting.
ipcMain.handle('youtube:details', () => readLatestVideoDetails())
// The channel's live and scheduled videos, for the Schedule screen and the next free day.
ipcMain.handle('youtube:schedule', () => readChannelSchedule())

// "Open folder": Explorer opens with the file selected. Only full paths to things that exist get through.
ipcMain.on('shell:show', (_event, path: unknown) => {
  if (typeof path === 'string' && isAbsolute(path) && existsSync(path)) shell.showItemInFolder(path)
})

// Notes: the rail's button opens the Notes window, or brings it to the front.
ipcMain.on('notes:open', (event) => {
  const main = BrowserWindow.fromWebContents(event.sender)
  if (main) openNotes(main)
})

// Each window recolors its own caption buttons when its page switches theme.
ipcMain.on('window:theme', (event, theme: unknown) => {
  if (theme !== 'dark' && theme !== 'light') return
  BrowserWindow.fromWebContents(event.sender)?.setTitleBarOverlay(CAPTION_BUTTONS[theme])
})

// The installed app's taskbar id, the installer's appId (electron-builder.yml), so its shortcuts and its windows group
// together. In development the windows belong to Electron's own exe instead.
if (app.isPackaged) app.setAppUserModelId('com.kriko.typebeatbeast')

app.whenReady().then(() => {
  // If the app closed in the middle of a render, FL still has the render's Export choices: put the user's back. The
  // runs it never got to stop lose their temporary files, and History marks them stopped.
  restoreExportChoices(exportBackupFile()).catch((error) => console.error("Couldn't restore FL's Export choices:", error))
  clearLeftoverRuns().catch((error) => console.error("Couldn't clear leftover run folders:", error))
  closeInterruptedRuns().catch((error) => console.error("Couldn't update History:", error))
  createMainWindow()

  // macOS habit: clicking the dock icon with no windows open creates one.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

// On Windows, closing the last window quits the app.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// Quitting mid-run stops the run first, as Stop does: FL and the BeatStars window close (the draft stays), and its
// temporary files go. The quit waits for that, 10 seconds at most, then goes ahead.
let runsStopped = false
app.on('before-quit', (event) => {
  if (runsStopped) return
  event.preventDefault()
  void Promise.race([stopAllRuns(), new Promise((resolve) => setTimeout(resolve, 10_000))]).finally(() => {
    runsStopped = true
    app.quit()
  })
})
