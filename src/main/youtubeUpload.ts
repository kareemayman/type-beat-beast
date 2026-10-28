// The YouTube upload: the run's video with its title, description, tags and category, private until the time it's
// scheduled for (YouTube then makes it public by itself), then added to the playlists the latest video was in. It's
// YouTube's resumable upload: a first request with the details gets an address, a second one sends the file there.
import { readFile } from 'node:fs/promises'
import { answerOf, withLogin, type Init } from './youtubeAccount'

const API = 'https://www.googleapis.com/youtube/v3'
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'

export interface VideoUpload {
  file: string // the .mp4
  title: string
  description: string
  tags: string[]
  categoryId: string
  publishAt: Date
}

// Sends a request with the saved login (withLogin; a stand-in in the tests).
export type Send = (url: string, init: Init) => Promise<Response>

// What YouTube gets besides the file. Private with a publish time is how YouTube schedules a video. Not made for kids;
// subscribers get YouTube's usual notification.
export function uploadDetails(upload: VideoUpload) {
  return {
    snippet: { title: upload.title, description: upload.description, tags: upload.tags, categoryId: upload.categoryId },
    status: { privacyStatus: 'private', publishAt: upload.publishAt.toISOString(), selfDeclaredMadeForKids: false },
  }
}

// Uploads the video, and answers with its id and when YouTube has it going live. Stopping the run (the signal) stops it.
export async function uploadVideo(upload: VideoUpload, signal?: AbortSignal, send: Send = withLogin): Promise<{ id: string; publishAt: string }> {
  const file = await readFile(upload.file)
  const start = await send(UPLOAD, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(file.length) },
    body: JSON.stringify(uploadDetails(upload)),
    signal: limit(signal, 60_000),
  })
  await answerOf(start)
  const address = start.headers.get('location')
  if (!address) throw new Error("YouTube didn't say where to send the video. Retry.")
  const sent = await send(address, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: file, signal: limit(signal, 10 * 60_000) })
  const video = (await answerOf(sent)) as { id?: string; status?: { publishAt?: string } }
  if (!video.id) throw new Error("YouTube took the video but didn't say its id. Look in YouTube Studio before retrying, so it doesn't go up twice.")
  return { id: video.id, publishAt: video.status?.publishAt ?? upload.publishAt.toISOString() }
}

// Adds the video to the end of a playlist.
export async function addToPlaylist(videoId: string, playlistId: string, send: Send = withLogin): Promise<void> {
  const added = await send(`${API}/playlistItems?part=snippet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }),
    signal: AbortSignal.timeout(30_000),
  })
  await answerOf(added)
}

// The run's signal, with a time limit on top: a stuck connection can't hold the run forever.
const limit = (signal: AbortSignal | undefined, ms: number) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms))
