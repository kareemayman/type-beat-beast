import { execFile } from 'node:child_process'
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeVideo, pictureDecoder, readInfo, videoArgs, type VideoJob } from './video'

// What FFmpeg says about a finished video (some lines cut).
const DESCRIPTION = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'late nights.mp4':
  Duration: 00:02:17.35, start: 0.000000, bitrate: 372 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt470bg/unknown/unknown, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 50 kb/s, 1 fps, 1 tbr, 16384 tbn (default)
  Stream #0:1[0x2](und): Audio: mp3 (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 319 kb/s (default)
At least one output file must be specified`

const bytes = (...parts: (number[] | string)[]) => new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part)))

describe('pictureDecoder', () => {
  it("goes by a picture's first bytes, whatever its name says", () => {
    expect(pictureDecoder(bytes([0xff, 0xd8, 0xff, 0xe0], 'JFIF'))).toBe('mjpeg')
    expect(pictureDecoder(bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png')
    expect(pictureDecoder(bytes('RIFF', [0x24, 0x10, 0, 0], 'WEBPVP8 '))).toBe('webp')
  })

  it("knows nothing else, so the run can say the cover won't do", () => {
    expect(pictureDecoder(bytes('GIF89a'))).toBeNull()
    expect(pictureDecoder(bytes('not a picture'))).toBeNull()
    expect(pictureDecoder(new Uint8Array())).toBeNull()
  })
})

describe('videoArgs', () => {
  const job: VideoJob = { cover: 'C:\\covers\\100% amiri.png', audio: 'C:\\beats\\x TAGGED.mp3', out: 'C:\\work\\x.mp4', look: 'blur' }
  const args = videoArgs(job, 'mjpeg')
  const after = (flag: string, list = args) => list[list.indexOf(flag) + 1]

  it('reads the cover with the decoder its bytes call for, as one picture, repeated until the MP3 ends', () => {
    expect(args.slice(args.indexOf('-f'), args.indexOf(job.cover) + 1)).toEqual([
      ...['-f', 'image2', '-c:v', 'mjpeg', '-pattern_type', 'none'], // "100%" is a name, not a pattern
      ...['-loop', '1', '-framerate', '1', '-i', job.cover],
    ])
    expect(args).toContain('-shortest')
  })

  it('copies the MP3 in as it is', () => {
    expect(after('-c:a')).toBe('copy')
    expect(args.at(-1)).toBe(job.out)
  })

  it('fills the frame around the cover as Settings says', () => {
    expect(after('-filter_complex')).toContain('boxblur')
    const bars = videoArgs({ ...job, look: 'bars' }, 'mjpeg')
    expect(after('-filter_complex', bars)).toContain('pad=1920:1080')
    expect(after('-filter_complex', bars)).not.toContain('boxblur')
  })
})

describe('readInfo', () => {
  it("reads the length, picture size and codecs from FFmpeg's description", () => {
    expect(readInfo(DESCRIPTION)).toEqual({ seconds: 137.35, width: 1920, height: 1080, video: 'h264', audio: 'mp3' })
  })

  it('is null for a file without a picture and sound', () => {
    expect(readInfo('C:\\work\\x.mp4: Invalid data found when processing input')).toBeNull()
    expect(readInfo(DESCRIPTION.replace(/.*Audio:.*\n/, ''))).toBeNull()
  })
})

// The real thing, with FFmpeg's exe from npm: a red portrait JPEG of an odd size, named .png, with "•" and "%" in its
// name, over a 3-second MP3.
describe('makeVideo', () => {
  let folder = ''
  let cover = ''
  let audio = ''

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'tbb-video-test-'))
    const jpeg = join(folder, 'red.jpg')
    cover = join(folder, 'rich amiri • 100% red.png')
    audio = join(folder, 'beat TAGGED.mp3')
    await ffmpeg(['-f', 'lavfi', '-i', 'color=c=red:s=737x901', '-frames:v', '1', jpeg])
    await copyFile(jpeg, cover)
    await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '320k', audio])
  }, 30_000)
  afterAll(() => rm(folder, { recursive: true, force: true }))

  const job = (look: VideoJob['look'], name: string, from = cover): VideoJob => ({ cover: from, audio, out: join(folder, `${name}.mp4`), look })

  it.each(['blur', 'bars'] as const)('makes a 1920×1080 video with the MP3 in it (%s)', async (look) => {
    const info = await makeVideo(job(look, look))
    expect(info).toMatchObject({ width: 1920, height: 1080, video: 'h264', audio: 'mp3' })
    expect(info.seconds).toBeGreaterThan(2.5)
    expect(info.seconds).toBeLessThan(4.5)
    // The top-left corner: the blurred copy of the red cover, or black.
    const [red, green, blue] = await corner(join(folder, `${look}.mp4`))
    if (look === 'blur') expect([red > 150, green < 80, blue < 80]).toEqual([true, true, true])
    else expect(red + green + blue).toBeLessThan(30)
  }, 30_000)

  it('stops when the run stops', async () => {
    const stop = new AbortController()
    stop.abort()
    await expect(makeVideo(job('blur', 'stopped'), stop.signal)).rejects.toThrow()
  })

  it("says so, straight away, when the cover can't be read", async () => {
    const broken = join(folder, 'broken.jpg')
    await writeFile(broken, 'not a picture')
    await expect(makeVideo(job('blur', 'broken', broken))).rejects.toThrow("Couldn't read the cover, broken.jpg.")
    const truncated = join(folder, 'truncated.jpg')
    await writeFile(truncated, bytes([0xff, 0xd8, 0xff, 0xe0], 'only the start of a JPEG'))
    await expect(makeVideo(job('blur', 'truncated', truncated))).rejects.toThrow("Couldn't read the cover, truncated.jpg.")
    await expect(makeVideo(job('blur', 'missing', join(folder, 'moved.jpg')))).rejects.toThrow("The cover isn't at")
  }, 30_000)
})

function ffmpeg(args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    execFile(ffmpegPath ?? 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'buffer' }, (error, stdout) => (error ? reject(error) : resolve(stdout))),
  )
}

// The colour of a video's top-left pixel, as [red, green, blue].
async function corner(video: string): Promise<number[]> {
  return [...(await ffmpeg(['-i', video, '-frames:v', '1', '-vf', 'crop=2:2:0:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']))].slice(0, 3)
}
