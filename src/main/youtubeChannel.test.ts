import { describe, expect, it } from 'vitest'
import { channelVideos, latestVideoDetails, type Get } from './youtubeChannel'

// Entries of the channel's uploads playlist, out of order: YouTube's order isn't relied on.
const UPLOADS = [
  { snippet: { publishedAt: '2026-10-24T17:02:11Z', resourceId: { videoId: 'older' } }, contentDetails: { videoId: 'older' } },
  { snippet: { publishedAt: '2026-10-26T18:40:05Z', resourceId: { videoId: 'latest' } }, contentDetails: { videoId: 'latest' } },
  { snippet: { publishedAt: '2026-10-20T09:15:00Z', resourceId: { videoId: 'draft' } }, contentDetails: { videoId: 'draft' } },
]

// The videos behind them: one live, the latest scheduled, and a private draft with no date.
const VIDEOS: Record<string, { snippet: { title: string; publishedAt: string; categoryId: string }; status: { privacyStatus: string; publishAt?: string } }> = {
  older: { snippet: { title: '[FREE] Rich Amiri Type Beat - "Roadster"', publishedAt: '2026-10-27T17:00:00Z', categoryId: '10' }, status: { privacyStatus: 'public' } },
  latest: {
    snippet: { title: '[FREE] Rich Amiri Type Beat - "Late Nights"', publishedAt: '2026-10-26T18:40:05Z', categoryId: '10' },
    status: { privacyStatus: 'private', publishAt: '2026-10-30T17:00:00Z' },
  },
  draft: { snippet: { title: 'draft', publishedAt: '2026-10-20T09:15:00Z', categoryId: '10' }, status: { privacyStatus: 'private' } },
}

// A stand-in for the YouTube API: that channel, with three playlists over two pages, the latest video in one of them.
// `tags: null` is a video without tags, which YouTube sends without a tags field.
function fakeChannel({ uploads = UPLOADS, tags = ['rich amiri type beat', 'type beat'] as string[] | null } = {}): Get {
  return async (path) => {
    const url = new URL(path, 'https://youtube.test/')
    const p = Object.fromEntries(url.searchParams)
    switch (url.pathname) {
      case '/channels':
        return p.mine === 'true' ? { items: [{ contentDetails: { relatedPlaylists: { uploads: 'UU-uploads' } } }] } : {}
      case '/playlistItems':
        if (p.playlistId === 'UU-uploads') return { items: uploads }
        return { items: p.playlistId === 'PL-type-beats' && p.videoId === 'latest' ? [{ id: 'an-entry' }] : [] }
      case '/videos':
        return {
          items: p.id
            .split(',')
            .filter((id) => VIDEOS[id])
            .map((id) => ({ id, ...VIDEOS[id], snippet: { ...VIDEOS[id].snippet, ...(id === 'latest' && tags && { tags }) } })),
        }
      case '/videoCategories':
        return { items: p.id === '10' && p.hl === 'en' ? [{ snippet: { title: 'Music' } }] : [] }
      case '/playlists':
        if (p.pageToken === 'page-2') return { items: [{ id: 'PL-type-beats', snippet: { title: 'Rich Amiri Type Beats' } }] }
        return { items: [{ id: 'PL-loops', snippet: { title: 'Loops' } }, { id: 'PL-old', snippet: { title: 'Old beats' } }], nextPageToken: 'page-2' }
    }
    throw new Error(`Unexpected request: ${path}`)
  }
}

describe('latestVideoDetails', () => {
  it("copies the latest upload's tags, category and playlists", async () => {
    expect(await latestVideoDetails(fakeChannel())).toEqual({
      from: { id: 'latest', title: '[FREE] Rich Amiri Type Beat - "Late Nights"' },
      tags: ['rich amiri type beat', 'type beat'],
      category: { id: '10', title: 'Music' },
      playlists: [{ id: 'PL-type-beats', title: 'Rich Amiri Type Beats' }],
    })
  })

  it('copies a video without tags as no tags', async () => {
    expect((await latestVideoDetails(fakeChannel({ tags: null }))).tags).toEqual([])
  })

  it('says so when the channel has no videos yet', async () => {
    await expect(latestVideoDetails(fakeChannel({ uploads: [] }))).rejects.toThrow('The channel has no videos to copy from yet.')
  })

  it("passes on why the API couldn't answer", async () => {
    const offline: Get = async () => {
      throw new Error("Couldn't reach Google. Check the internet connection, then try again.")
    }
    await expect(latestVideoDetails(offline)).rejects.toThrow("Couldn't reach Google")
  })
})

describe('channelVideos', () => {
  it('lists the live and scheduled videos, with when each went or goes live', async () => {
    expect(await channelVideos(fakeChannel())).toEqual([
      { id: 'older', title: '[FREE] Rich Amiri Type Beat - "Roadster"', at: '2026-10-27T17:00:00Z', status: 'live' },
      { id: 'latest', title: '[FREE] Rich Amiri Type Beat - "Late Nights"', at: '2026-10-30T17:00:00Z', status: 'scheduled' },
    ])
  })

  it('is empty for a channel without videos', async () => {
    expect(await channelVideos(fakeChannel({ uploads: [] }))).toEqual([])
  })
})
