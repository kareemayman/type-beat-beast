// What the app reads from the user's YouTube channel: the latest video's tags, category and playlists, which every
// upload from the app sends (YouTube Studio's upload defaults only apply to uploads made in Studio).
import type { VideoDetailsResult } from '../shared/api'
import type { Named, VideoDetails } from '../shared/settings'
import { youTubeGet } from './youtubeAccount'

// A GET from the YouTube API (youTubeGet; a stand-in in the tests) that throws with a message for the user.
export type Get = (path: string) => Promise<unknown>

// The API's lists, with only the fields the app reads.
interface List<T> {
  items?: T[]
  nextPageToken?: string
}

const ask = (resource: string, params: Record<string, string>) => `${resource}?${new URLSearchParams(params)}`

// Every channel has an "uploads" playlist with all its videos, scheduled ones too. Its newest entry is the latest
// upload, whose details the app copies: tags, category (with its English name) and the playlists it's in.
export async function latestVideoDetails(get: Get): Promise<VideoDetails> {
  const channels = (await get(ask('channels', { part: 'contentDetails', mine: 'true' }))) as List<{ contentDetails: { relatedPlaylists: { uploads: string } } }>
  const uploads = channels.items?.[0]?.contentDetails.relatedPlaylists.uploads
  if (!uploads) throw new Error("Couldn't find the channel's videos.")
  const recent = (await get(ask('playlistItems', { part: 'snippet', playlistId: uploads, maxResults: '5' }))) as List<{
    snippet: { publishedAt: string; resourceId: { videoId: string } }
  }>
  // When each video joined the uploads, newest first.
  const latest = recent.items?.sort((a, b) => b.snippet.publishedAt.localeCompare(a.snippet.publishedAt))[0]
  if (!latest) throw new Error('The channel has no videos to copy from yet.')
  const id = latest.snippet.resourceId.videoId
  const videos = (await get(ask('videos', { part: 'snippet', id }))) as List<{ snippet: { title: string; tags?: string[]; categoryId: string } }>
  const video = videos.items?.[0]?.snippet
  if (!video) throw new Error("Couldn't read the latest video.")
  const categories = (await get(ask('videoCategories', { part: 'snippet', id: video.categoryId, hl: 'en' }))) as List<{ snippet: { title: string } }>
  return {
    from: { id, title: video.title },
    tags: video.tags ?? [],
    category: { id: video.categoryId, title: categories.items?.[0]?.snippet.title ?? `Category ${video.categoryId}` },
    playlists: await playlistsHolding(get, id),
  }
}

// The channel's playlists that hold the video. YouTube can't be asked that directly, so each playlist is asked whether
// the video is in it, one after another (a unit each of the API's 10,000 a day).
async function playlistsHolding(get: Get, videoId: string): Promise<Named[]> {
  const playlists: Named[] = []
  let pageToken = ''
  do {
    const params: Record<string, string> = { part: 'snippet', mine: 'true', maxResults: '50' }
    if (pageToken) params.pageToken = pageToken
    const page = (await get(ask('playlists', params))) as List<{ id: string; snippet: { title: string } }>
    playlists.push(...(page.items ?? []).map((playlist) => ({ id: playlist.id, title: playlist.snippet.title })))
    pageToken = page.nextPageToken ?? ''
  } while (pageToken && playlists.length < 1000)
  const holding: Named[] = []
  for (const playlist of playlists) {
    const found = (await get(ask('playlistItems', { part: 'id', playlistId: playlist.id, videoId }))) as List<unknown>
    if (found.items?.length) holding.push(playlist)
  }
  return holding
}

// Settings → YouTube → Copy: the latest video's details, or why they couldn't be read.
export async function readLatestVideoDetails(): Promise<VideoDetailsResult> {
  try {
    return { ok: true, details: await latestVideoDetails(youTubeGet) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
