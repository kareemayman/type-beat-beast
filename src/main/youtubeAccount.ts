// The YouTube sign-in: the Google key file, Google's sign-in in the user's browser, and the login the app keeps. All
// of it stays in the main process; the page only hears whether it's connected, and to which channel.
//
// Google refuses sign-ins inside app windows, so the sign-in happens in the user's own browser. Meanwhile the main
// process listens on 127.0.0.1 (this PC only) for one request, like a one-route Express server: Google sends the
// browser back there with a code, which the app swaps for a login (a refresh token). PKCE ties that code to a secret
// only this sign-in knows, so the code alone is no use to anything else that sees it.
import { app, dialog, safeStorage, shell, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import type { YouTubeAccount, YouTubeChannel } from '../shared/api'

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const REVOKE = 'https://oauth2.googleapis.com/revoke'
const API = 'https://www.googleapis.com/youtube/v3'
export const SCOPE = 'https://www.googleapis.com/auth/youtube' // the channel's videos and playlists

const OFFLINE = "Couldn't reach Google. Check the internet connection, then try again."
const ENDED = 'Google ended the sign-in (they last 7 days for now). Connect again.'
const KEY_REFUSED = 'Google turned down the key file. Connect again and pick a new one.'
const NOT_A_KEY = "That isn't a Google key file. It's the client_secret_….json from the Desktop app client in Google Cloud."
// Google's reasons for turning down the key file itself, rather than the login.
const KEY_REASONS = ['invalid_client', 'unauthorized_client', 'deleted_client']

// The two values of the key file the sign-in needs.
interface Key {
  clientId: string
  clientSecret: string
}

// A login: the refresh token, the channel it reaches, and when Google ends it (ms since 1970; null for never).
interface Login {
  refreshToken: string
  channel: YouTubeChannel
  until: number | null
}

// Both live in one file in the app's data folder, encrypted with Electron's safeStorage: Windows keeps its key for
// this Windows user (DPAPI), so a copy of the file is no use on another PC or account. Never in settings.json,
// which the page reads.
interface Saved {
  key?: Key
  login?: Login
}

const file = () => join(app.getPath('userData'), 'youtube.bin')

async function load(): Promise<Saved> {
  try {
    return JSON.parse(safeStorage.decryptString(await readFile(file()))) as Saved
  } catch {
    return {} // nothing saved yet (or saved by another Windows user)
  }
}

async function save(saved: Saved): Promise<void> {
  await mkdir(dirname(file()), { recursive: true })
  await writeFile(file(), safeStorage.encryptString(JSON.stringify(saved)))
}

// Reads the key file Google Cloud gives a Desktop app client (client_secret_….json): its two values, or why the
// file won't do.
export function readKeyFile(text: string): Key | string {
  let json: { installed?: { client_id?: unknown; client_secret?: unknown }; web?: unknown }
  try {
    json = JSON.parse(text)
  } catch {
    return NOT_A_KEY
  }
  if (json?.web) return "That key file is for a website. The app needs the Desktop app client's."
  const clientId = json?.installed?.client_id
  const clientSecret = json?.installed?.client_secret
  if (typeof clientId !== 'string' || !clientId.endsWith('.apps.googleusercontent.com')) return NOT_A_KEY
  if (typeof clientSecret !== 'string' || !clientSecret) return NOT_A_KEY
  return { clientId, clientSecret }
}

// PKCE: a random secret for this sign-in (the verifier), and its SHA-256 for the sign-in address (the challenge).
// Google only swaps the code it sends back for a login together with the verifier.
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }
}

// Google's sign-in page for the app: YouTube access, with the browser sent back to the app's listener.
export function signInUrl(clientId: string, redirectUri: string, challenge: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPE,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state, // a random value the answer must bring back, so only the answer to this sign-in counts
    access_type: 'offline', // a refresh token, so the login outlasts the hour an access token works
    prompt: 'consent', // and a new one on every sign-in, not only the first
  })
  return `${AUTH}?${params}`
}

// Google's answer to a sign-in or a refresh.
export interface Tokens {
  access_token: string
  expires_in: number // seconds
  refresh_token?: string // sign-ins only
  refresh_token_expires_in?: number // seconds; only while the Google app is in "Testing"
  scope: string // what the user allowed, space-separated
}

// What the app keeps from a sign-in's answer: the refresh token, and when Google ends it (7 days while the Google
// app is in "Testing"; a published app's logins don't end by themselves). Or why it can't keep one.
export function loginFrom(tokens: Tokens, now: number): { refreshToken: string; until: number | null } | string {
  if (!tokens.scope.split(' ').includes(SCOPE)) return "Google didn't give the app access to YouTube. Connect again and allow it."
  if (!tokens.refresh_token) return "Google didn't send a login the app can keep. Connect again."
  return { refreshToken: tokens.refresh_token, until: tokens.refresh_token_expires_in ? now + tokens.refresh_token_expires_in * 1000 : null }
}

// Waits for Google to send the browser back to http://127.0.0.1:<a port Windows picks>, shows the browser a short
// page, and hands over the code: null when the app stops waiting (Cancel, or Connect pressed again). Any other
// request, like the browser asking for a tab icon, gets a 404 and the wait goes on.
export async function listenForCode(state: string, limit = 10 * 60_000): Promise<{ redirectUri: string; code: Promise<string | null>; stop(): void }> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  let finish: (result: string | null | Error) => void = () => {}
  const code = new Promise<string | null>((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Google sign-in took too long. Connect again when you're ready.")), limit)
    finish = (result) => {
      clearTimeout(timer)
      server.close()
      if (result instanceof Error) reject(result)
      else resolve(result)
    }
    server.on('request', (request, response) => {
      const params = new URL(request.url ?? '/', redirectUri).searchParams
      if (params.get('state') !== state) {
        response.writeHead(404).end()
        return
      }
      const received = params.get('code')
      const error = params.get('error')
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
      response.end(received ? page('Signed in', 'Type Beat Beast takes it from here. You can close this tab.') : page('Not signed in', 'Go back to Type Beat Beast to try again.'))
      finish(received ?? new Error(error === 'access_denied' ? 'Google sign-in was cancelled.' : `Google sign-in failed (${error}).`))
    })
  })
  code.catch(() => {}) // a failure nobody waits for any more isn't an error
  return { redirectUri, code, stop: () => finish(null) }
}

// The page the browser shows when Google sends it back: plain HTML in the app's colors, nothing loaded from outside.
function page(title: string, text: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Type Beat Beast</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b192c; color: #f4f7fb; font: 700 16px/1.5 'Segoe UI', sans-serif; }
  main { max-width: 440px; padding: 24px 30px; border: 3px solid #000; border-radius: 18px 22px 16px 20px; background: #1e3e62; box-shadow: 6px 6px 0 #000; }
  h1 { margin: 0 0 6px; color: #ff6500; font-size: 26px; }
  p { margin: 0; }
</style>
</head>
<body><main><h1>${title}</h1><p>${text}</p></main></body>
</html>`
}

// Every request to Google gives up after this long, so a stuck connection can't leave Settings waiting.
const timeLimit = () => AbortSignal.timeout(30_000)

// Google's token endpoint: swaps the sign-in's code, or the saved refresh token, for an access token. When Google
// says no, `error` is its reason (invalid_grant, invalid_client…), or "offline" when it couldn't be reached.
async function askGoogle(form: Record<string, string>): Promise<Tokens | { error: string }> {
  try {
    const response = await fetch(TOKEN, { method: 'POST', body: new URLSearchParams(form), signal: timeLimit() })
    const answer = (await response.json().catch(() => ({}))) as Partial<Tokens> & { error?: string }
    return response.ok && answer.access_token ? (answer as Tokens) : { error: answer.error ?? `HTTP ${response.status}` }
  } catch {
    return { error: 'offline' }
  }
}

// A request's options, with its headers as a plain object.
export type Init = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> }

// Sends a request to YouTube with an access token. Throws with a message for the user when YouTube can't be reached
// or takes too long; one stopped by its own signal (the run's Stop) throws as it is.
async function send(url: string, accessToken: string, init: Init): Promise<Response> {
  try {
    return await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${accessToken}` } })
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'TimeoutError') throw new Error('YouTube took too long to answer. Retry.')
    if (name === 'AbortError') throw error
    throw new Error(OFFLINE)
  }
}

// YouTube's answer, read as JSON, or an error with YouTube's reason when it said no.
export async function answerOf(response: Response): Promise<unknown> {
  const answer = (await response.json().catch(() => ({}))) as { error?: { message?: string } }
  if (!response.ok) throw new Error(`YouTube said no: ${answer.error?.message ?? `HTTP ${response.status}`}`)
  return answer
}

// A GET from the YouTube API: its answer, or an error saying why there isn't one.
async function apiGet(accessToken: string, path: string): Promise<unknown> {
  return answerOf(await send(`${API}/${path}`, accessToken, { signal: timeLimit() }))
}

// The channel the login reaches. When the Google account has several, Google asks which one during the sign-in.
async function myChannel(accessToken: string): Promise<YouTubeChannel> {
  const answer = (await apiGet(accessToken, 'channels?part=snippet&mine=true')) as { items?: { id: string; snippet: { title: string } }[] }
  const channel = answer.items?.[0]
  if (!channel) throw new Error('That Google account has no YouTube channel. Connect again and pick the one your beats go to.')
  return { id: channel.id, title: channel.snippet.title }
}

// Windows' file dialog for the key file (client_secret_….json, in Downloads unless it was moved). Answers with the
// key, why the file won't do, or null if the dialog was closed.
async function pickKeyFile(parent: BrowserWindow | null): Promise<Key | string | null> {
  const options: OpenDialogOptions = {
    title: 'Pick your Google key file (client_secret_….json)',
    defaultPath: app.getPath('downloads'),
    filters: [{ name: 'Google key file', extensions: ['json'] }],
    properties: ['openFile'],
  }
  const { canceled, filePaths } = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
  if (canceled || !filePaths[0]) return null
  return readKeyFile(await readFile(filePaths[0], 'utf8').catch(() => ''))
}

const notConnected = (saved: Saved, note?: string): YouTubeAccount => ({ ok: true, connected: false, hasKey: !!saved.key, note })
const connected = (login: Login): YouTubeAccount => ({ ok: true, connected: true, channel: login.channel, until: login.until })

let access: { token: string; expires: number } | null = null // the latest access token (each works for an hour)
let waiting: { stop(): void } | null = null // a sign-in waiting for the browser

// Checks the saved login by getting an access token with it (one with a minute left is reused). Google ends a login
// 7 days after the sign-in while the Google app is in "Testing", or when the user removes the app's access in their
// Google account; then the app forgets it, and Settings asks to connect again.
export async function youTubeAccount(): Promise<YouTubeAccount> {
  const saved = await load()
  const { key, login } = saved
  if (!key || !login) return notConnected(saved)
  if (access && access.expires > Date.now() + 60_000) return connected(login)
  if (login.until !== null && login.until <= Date.now()) return forget({ key }, ENDED)
  const tokens = await askGoogle({ client_id: key.clientId, client_secret: key.clientSecret, refresh_token: login.refreshToken, grant_type: 'refresh_token' })
  if ('error' in tokens) {
    if (tokens.error === 'invalid_grant') return forget({ key }, ENDED)
    if (KEY_REASONS.includes(tokens.error)) return forget({}, KEY_REFUSED)
    return { ok: false, error: tokens.error === 'offline' ? OFFLINE : `Google said no (${tokens.error}). Try again later.` }
  }
  access = { token: tokens.access_token, expires: Date.now() + tokens.expires_in * 1000 }
  return connected(login)
}

// The access token for a request: the latest one, or a fresh one from the saved login when it's running out.
async function accessToken(): Promise<string> {
  const account = await youTubeAccount()
  if (!account.ok) throw new Error(account.error)
  if (!account.connected || !access) throw new Error('Connect YouTube in Settings first.')
  return access.token
}

// A GET from the YouTube API with the saved login, for reading the channel (youtubeChannel.ts). Throws with a message
// for the user when it can't.
export async function youTubeGet(path: string): Promise<unknown> {
  return apiGet(await accessToken(), path)
}

// Any request to YouTube with the saved login, for the upload (youtubeUpload.ts). Throws with a message for the user
// when there's no login or YouTube can't be reached; what YouTube answers is the caller's to read (answerOf).
export async function withLogin(url: string, init: Init = {}): Promise<Response> {
  return send(url, await accessToken(), init)
}

// Keeps only what's left once Google has ended something, and says why.
async function forget(left: Saved, note?: string): Promise<YouTubeAccount> {
  access = null
  await save(left)
  return notConnected(left, note)
}

// Connect: the key file the first time (then it's kept), and Google's sign-in in the default browser, which comes
// back to the app's listener with the code. Pressing Connect again, or Cancel, stops the wait.
export async function connectYouTube(parent: BrowserWindow | null): Promise<YouTubeAccount> {
  waiting?.stop()
  const saved = await load()
  let key = saved.key
  if (!key) {
    const picked = await pickKeyFile(parent)
    if (typeof picked === 'string') return { ok: false, error: picked }
    if (!picked) return notConnected(saved)
    key = picked
    await save({ ...saved, key })
  }
  const { verifier, challenge } = pkcePair()
  const state = randomBytes(16).toString('base64url')
  const listener = await listenForCode(state)
  waiting = listener
  try {
    await shell.openExternal(signInUrl(key.clientId, listener.redirectUri, challenge, state))
    const code = await listener.code
    if (code === null) return youTubeAccount()
    const tokens = await askGoogle({
      client_id: key.clientId,
      client_secret: key.clientSecret,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: listener.redirectUri,
    })
    if ('error' in tokens) {
      if (KEY_REASONS.includes(tokens.error)) {
        await save({})
        return { ok: false, error: KEY_REFUSED }
      }
      return { ok: false, error: tokens.error === 'offline' ? OFFLINE : `Google didn't finish the sign-in (${tokens.error}). Connect again.` }
    }
    const kept = loginFrom(tokens, Date.now())
    if (typeof kept === 'string') return { ok: false, error: kept }
    const channel = await myChannel(tokens.access_token)
    const login = { ...kept, channel }
    await save({ key, login })
    access = { token: tokens.access_token, expires: Date.now() + tokens.expires_in * 1000 }
    if (parent && !parent.isDestroyed()) parent.focus() // back from the browser
    return connected(login)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  } finally {
    listener.stop()
    if (waiting === listener) waiting = null
  }
}

// Cancel: stops waiting for the browser.
export function cancelYouTubeSignIn(): void {
  waiting?.stop()
}

// Disconnect: Google forgets the login too, so it leaves the account's list of connected apps. Offline, the app
// forgets it anyway (it runs out by itself). The key file stays for the next Connect.
export async function disconnectYouTube(): Promise<YouTubeAccount> {
  waiting?.stop()
  const saved = await load()
  if (saved.login) await fetch(REVOKE, { method: 'POST', body: new URLSearchParams({ token: saved.login.refreshToken }), signal: timeLimit() }).catch(() => {})
  return forget({ key: saved.key })
}
