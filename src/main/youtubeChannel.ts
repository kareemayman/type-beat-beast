// What the app reads from the user's YouTube channel: the latest video's tags, category and playlists, which every
// upload from the app sends (YouTube Studio's upload defaults only apply to uploads made in Studio), and the videos
// that are live or scheduled, for the Schedule screen and the next free day.
import type { ScheduleResult, VideoDetailsResult } from '../shared/api'
import type { ChannelVideo } from '../shared/schedule'
import type { Named, VideoDetails } from '../shared/settings'
import { youTubeAccount, youTubeGet } from './youtubeAccount'

// A GET from the YouTube API (youTubeGet; a stand-in in the tests) that throws with a message for the user.
export type Get = (path: string) => Promise<unknown>

// The API's lists, with only the fields the app reads.
interface List<T> {
  items?: T[]
  nextPageToken?: string
}

const ask = (resource: string, params: Record<string, string>) => `${resource}?${new URLSearchParams(params)}`

// Every channel has an "uploads" playlist with all its videos, scheduled ones too.
async function uploadsPlaylist(get: Get): Promise<string> {
  const channels = (await get(ask('channels', { part: 'contentDetails', mine: 'true' }))) as List<{ contentDetails: { relatedPlaylists: { uploads: string } } }>
  const uploads = channels.items?.[0]?.contentDetails.relatedPlaylists.uploads
  if (!uploads) throw new Error("Couldn't find the channel's videos.")
  return uploads
}

// The newest entry of the uploads is the latest upload, whose details the app copies: tags, category (with its English
// name) and the playlists it's in.
export async function latestVideoDetails(get: Get): Promise<VideoDetails> {
  const uploads = await uploadsPlaylist(get)
  const recent = (await get(ask('playlistItems', { part: 'snippet', playlistId: uploads, maxResults: '5' }))) as List<{
    snippet: { publishedAt: string; resourceId: { videoId: string } }
  }>
  // When each video joined the uploads, newest first.
  const latest = recent.items?.toSorted((a, b) => b.snippet.publishedAt.localeCompare(a.snippet.publishedAt))[0]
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

// The channel's latest 50 uploads that are live or scheduled, with when each went or goes live: plenty for the
// Schedule screen's two weeks and the next free day. Private videos without a date and unlisted ones aren't part of the
// schedule. (Two API units, plus one for the uploads playlist.)
export async function channelVideos(get: Get): Promise<ChannelVideo[]> {
  const uploads = await uploadsPlaylist(get)
  const recent = (await get(ask('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '50' }))) as List<{ contentDetails: { videoId: string } }>
  const ids = (recent.items ?? []).map((item) => item.contentDetails.videoId)
  if (!ids.length) return []
  const videos = (await get(ask('videos', { part: 'snippet,status', id: ids.join(',') }))) as List<{
    id: string
    snippet: { title: string; publishedAt: string } // published: when it went public, for a video that was scheduled
    status: { privacyStatus: string; publishAt?: string } // publishAt: when a scheduled video goes public
  }>
  return (videos.items ?? []).flatMap((video): ChannelVideo[] => {
    const { id, snippet, status } = video
    if (status.privacyStatus === 'public') return [{ id, title: snippet.title, at: snippet.publishedAt, status: 'live' }]
    if (status.privacyStatus === 'private' && status.publishAt) return [{ id, title: snippet.title, at: status.publishAt, status: 'scheduled' }]
    return []
  })
}

// The Schedule screen and the beat details: the channel's videos, or why there are none (not connected, or YouTube
// couldn't be asked).
export async function readChannelSchedule(): Promise<ScheduleResult> {
  const account = await youTubeAccount()
  if (account.ok && !account.connected) return { ok: false, signedOut: true, error: account.note ?? 'Connect it in Settings, and your scheduled videos show up here.' }
  try {
    return { ok: true, videos: await channelVideos(youTubeGet) }
  } catch (error) {
    return { ok: false, signedOut: false, error: error instanceof Error ? error.message : String(error) }
  }
}

// Settings → YouTube → Copy: the latest video's details, or why they couldn't be read.
export async function readLatestVideoDetails(): Promise<VideoDetailsResult> {
  try {
    return { ok: true, details: await latestVideoDetails(youTubeGet) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
