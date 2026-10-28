import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Init } from './youtubeAccount'
import { addToPlaylist, uploadDetails, uploadVideo, type Send, type VideoUpload } from './youtubeUpload'

const UPLOAD_ADDRESS = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=made-up'

// A stand-in for YouTube that answers like the real one and keeps what it was sent.
function fakeYouTube(answers: Response[]): { send: Send; sent: { url: string; init: Init }[] } {
  const sent: { url: string; init: Init }[] = []
  return {
    sent,
    send: async (url, init) => {
      sent.push({ url, init })
      const answer = answers.shift()
      if (!answer) throw new Error(`Unexpected request: ${url}`)
      return answer
    },
  }
}

describe('uploadDetails', () => {
  it('schedules the video: private until its time, not made for kids', () => {
    const upload: VideoUpload = { file: 'x.mp4', title: 'T', description: 'D', tags: ['type beat'], categoryId: '10', publishAt: new Date('2026-10-29T17:00:00Z') }
    expect(uploadDetails(upload)).toEqual({
      snippet: { title: 'T', description: 'D', tags: ['type beat'], categoryId: '10' },
      status: { privacyStatus: 'private', publishAt: '2026-10-29T17:00:00.000Z', selfDeclaredMadeForKids: false },
    })
  })
})

describe('uploadVideo', () => {
  let folder = ''
  let upload: VideoUpload

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'tbb-upload-test-'))
    const file = join(folder, 'late nights.mp4')
    await writeFile(file, 'made-up video bytes')
    upload = {
      file,
      title: '[FREE] Rich Amiri Type Beat - "Late Nights"',
      description: '💰 Download/Purchase | Untagged: https://bsta.rs/fLWlVt',
      tags: ['rich amiri type beat'],
      categoryId: '10',
      publishAt: new Date('2026-10-29T17:00:00Z'),
    }
  })
  afterAll(() => rm(folder, { recursive: true, force: true }))

  it('sends the details, then the file to the address YouTube gives', async () => {
    const youTube = fakeYouTube([
      new Response(null, { status: 200, headers: { Location: UPLOAD_ADDRESS } }),
      Response.json({ id: 'made-up-video', status: { privacyStatus: 'private', publishAt: '2026-10-29T17:00:00Z' } }),
    ])
    expect(await uploadVideo(upload, undefined, youTube.send)).toEqual({ id: 'made-up-video', publishAt: '2026-10-29T17:00:00Z' })

    const [details, file] = youTube.sent
    expect(details.url).toBe('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status')
    expect(details.init.method).toBe('POST')
    expect(JSON.parse(details.init.body as string)).toEqual(JSON.parse(JSON.stringify(uploadDetails(upload))))
    expect(details.init.headers).toMatchObject({ 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String('made-up video bytes'.length) })
    expect(file.url).toBe(UPLOAD_ADDRESS)
    expect(file.init.method).toBe('PUT')
    expect(Buffer.from(file.init.body as Uint8Array).toString()).toBe('made-up video bytes')
  })

  it("passes on YouTube's reason when it says no", async () => {
    const quota = Response.json({ error: { code: 403, message: 'The request cannot be completed because you have exceeded your quota.' } }, { status: 403 })
    await expect(uploadVideo(upload, undefined, fakeYouTube([quota]).send)).rejects.toThrow('YouTube said no: The request cannot be completed because you have exceeded your quota.')
  })

  it("says so when YouTube doesn't give an address", async () => {
    await expect(uploadVideo(upload, undefined, fakeYouTube([new Response(null, { status: 200 })]).send)).rejects.toThrow("didn't say where to send")
  })
})

describe('addToPlaylist', () => {
  it('adds the video to the end of the playlist', async () => {
    const youTube = fakeYouTube([Response.json({ id: 'an-entry' })])
    await addToPlaylist('made-up-video', 'PL-type-beats', youTube.send)
    expect(youTube.sent[0].url).toBe('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet')
    expect(JSON.parse(youTube.sent[0].init.body as string)).toEqual({ snippet: { playlistId: 'PL-type-beats', resourceId: { kind: 'youtube#video', videoId: 'made-up-video' } } })
  })
})
