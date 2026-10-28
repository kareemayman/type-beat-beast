import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { listenForCode, loginFrom, pkcePair, readKeyFile, SCOPE, signInUrl } from './youtubeAccount'

describe('readKeyFile', () => {
  // Shaped like the client_secret_….json Google Cloud gives a Desktop app client (made-up values).
  const desktop = {
    installed: {
      client_id: '1234567890-abcdef.apps.googleusercontent.com',
      project_id: 'type-beat-beast',
      auth_uri: 'https://accounts.google.com/o/oauth2/auth',
      token_uri: 'https://oauth2.googleapis.com/token',
      client_secret: 'GOCSPX-made-up',
      redirect_uris: ['http://localhost'],
    },
  }

  it("reads a Desktop app client's key", () => {
    expect(readKeyFile(JSON.stringify(desktop))).toEqual({ clientId: '1234567890-abcdef.apps.googleusercontent.com', clientSecret: 'GOCSPX-made-up' })
  })

  it("says why other files won't do", () => {
    expect(readKeyFile(JSON.stringify({ web: desktop.installed }))).toMatch(/for a website/)
    for (const text of [
      '',
      'not json',
      'null',
      '{}',
      JSON.stringify({ installed: { ...desktop.installed, client_secret: '' } }),
      JSON.stringify({ installed: { ...desktop.installed, client_id: 'someone@example.com' } }),
    ]) {
      expect(readKeyFile(text)).toMatch(/isn't a Google key file/)
    }
  })
})

describe('pkcePair', () => {
  it('pairs a random verifier with its SHA-256', () => {
    const { verifier, challenge } = pkcePair()
    expect(verifier).toMatch(/^[\w-]{43}$/)
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
    expect(pkcePair().verifier).not.toBe(verifier)
  })
})

describe('signInUrl', () => {
  it("asks Google for YouTube access and a refresh token, sent back to the app's listener", () => {
    const url = new URL(signInUrl('id.apps.googleusercontent.com', 'http://127.0.0.1:51234', 'the-challenge', 'the-state'))
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'id.apps.googleusercontent.com',
      redirect_uri: 'http://127.0.0.1:51234',
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/youtube',
      code_challenge: 'the-challenge',
      code_challenge_method: 'S256',
      state: 'the-state',
      access_type: 'offline',
      prompt: 'consent',
    })
  })
})

describe('loginFrom', () => {
  const now = Date.parse('2026-10-26T18:00:00Z')
  // A sign-in's answer while the Google app is in "Testing": the login ends in 7 days (less a second).
  const tokens = { access_token: 'access', expires_in: 3599, refresh_token: 'refresh', refresh_token_expires_in: 604_799, scope: SCOPE }

  it('keeps the refresh token and when Google ends it', () => {
    expect(loginFrom(tokens, now)).toEqual({ refreshToken: 'refresh', until: Date.parse('2026-11-02T17:59:59Z') })
    // A published Google app's logins don't end by themselves.
    expect(loginFrom({ ...tokens, refresh_token_expires_in: undefined }, now)).toEqual({ refreshToken: 'refresh', until: null })
  })

  it('turns down a sign-in without YouTube access or a refresh token', () => {
    expect(loginFrom({ ...tokens, scope: 'openid email' }, now)).toMatch(/access to YouTube/)
    expect(loginFrom({ ...tokens, refresh_token: undefined }, now)).toMatch(/login the app can keep/)
  })
})

describe('listenForCode', () => {
  it('hands over the code Google sends the browser back with, and shows the browser a page', async () => {
    const listener = await listenForCode('state-1')
    expect(listener.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    const page = await fetch(`${listener.redirectUri}/?state=state-1&code=4%2F0Ab-made-up&scope=${encodeURIComponent(SCOPE)}`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('Signed in')
    await expect(listener.code).resolves.toBe('4/0Ab-made-up')
  })

  it("ignores requests that aren't Google's answer to this sign-in, until the app stops waiting", async () => {
    const listener = await listenForCode('state-2')
    expect((await fetch(`${listener.redirectUri}/favicon.ico`)).status).toBe(404)
    expect((await fetch(`${listener.redirectUri}/?state=another-sign-in&code=x`)).status).toBe(404)
    listener.stop()
    await expect(listener.code).resolves.toBeNull()
  })

  it("reports a sign-in cancelled on Google's page", async () => {
    const listener = await listenForCode('state-3')
    const page = await fetch(`${listener.redirectUri}/?state=state-3&error=access_denied`)
    expect(await page.text()).toContain('Not signed in')
    await expect(listener.code).rejects.toThrow('Google sign-in was cancelled.')
  })

  it('gives up after its time limit', async () => {
    const listener = await listenForCode('state-4', 50)
    await expect(listener.code).rejects.toThrow(/took too long/)
  })
})
