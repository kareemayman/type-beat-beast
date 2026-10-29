// The YouTube video: the cover as a still picture over the tagged MP3, made with FFmpeg (the npm package
// ffmpeg-static, which downloads FFmpeg's exe on npm install). Always landscape 1920×1080: YouTube posts a vertical or
// square video under 3 minutes as a Short, and the user's covers are mostly portrait. The MP3 goes in as it is.
import { execFile, spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import type { VideoLook } from '../shared/settings'

const TIME_LIMIT = 10 * 60_000 // a 3-minute beat takes about 5 seconds
const BROKEN =
  "FFmpeg doesn't start, so its download was probably cut short. In the app's folder, delete node_modules\\ffmpeg-static\\ffmpeg.exe, run node node_modules/ffmpeg-static/install.js, then retry."

// The frame around the cover, as FFmpeg filters: [0:v] is the cover, [v] the finished picture.
const FRAMES: Record<VideoLook, string> = {
  // A copy of the cover zoomed to fill the frame and blurred (shrunk, blurred, stretched back: quick, and smooth), with
  // the cover on top in the middle, as big as it fits.
  blur: [
    '[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,scale=192:108,boxblur=6,scale=1920:1080,setsar=1[bg]',
    '[0:v]scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1[cover]',
    '[bg][cover]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]',
  ].join(';'),
  // The cover in the middle, as big as it fits, on black.
  bars: '[0:v]scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p[v]',
}

export interface VideoJob {
  cover: string
  audio: string // the tagged MP3
  out: string // the .mp4 to make
  look: VideoLook
}

type Decoder = 'mjpeg' | 'png' | 'webp'

// The decoder a picture needs, from its first bytes. Not from its name: pictures saved from the web often have the
// wrong one (a JPEG named .png, a WebP named .jpg), and FFmpeg would go by the name and fail.
export function pictureDecoder(head: Uint8Array): Decoder | null {
  const text = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to))
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'mjpeg'
  if (head[0] === 0x89 && text(1, 4) === 'PNG') return 'png'
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp'
  return null
}

// The cover as FFmpeg's input: one picture (so a "%" in its name isn't taken for a pattern of numbered files), read
// with the decoder its first bytes call for. `options` go before the file, like -loop.
const coverInput = (cover: string, decoder: Decoder, options: string[] = []) => ['-f', 'image2', '-c:v', decoder, '-pattern_type', 'none', ...options, '-i', cover]

// FFmpeg's arguments for the video: the cover, shown once a second, over the MP3 until the MP3 ends.
export function videoArgs({ cover, audio, out, look }: VideoJob, decoder: Decoder): string[] {
  return [
    ...['-hide_banner', '-loglevel', 'error', '-y'],
    ...coverInput(cover, decoder, ['-loop', '1', '-framerate', '1']),
    ...['-i', audio],
    ...['-filter_complex', FRAMES[look], '-map', '[v]', '-map', '1:a'],
    ...['-c:v', 'libx264', '-tune', 'stillimage', '-crf', '18'],
    ...['-c:a', 'copy'], // the MP3 as it is, without re-encoding
    ...['-shortest', '-movflags', '+faststart', out],
  ]
}

export interface VideoInfo {
  seconds: number
  width: number
  height: number
  video: string // the picture's codec, h264
  audio: string // the sound's, mp3
}

// Makes the video, then has FFmpeg read it back, to check it has the picture and the sound. Stopping the run (the
// signal) stops FFmpeg.
export async function makeVideo(job: VideoJob, signal?: AbortSignal): Promise<VideoInfo> {
  const ffmpeg = await workingFfmpeg()
  const decoder = await coverDecoder(ffmpeg, job.cover)
  await runFfmpeg(ffmpeg, videoArgs(job, decoder), signal)
  const info = readInfo(await describe(ffmpeg, job.out))
  if (!info) throw new Error('The video came out without its picture or sound. Retry; if it happens again, try another cover.')
  return info
}

// Reads the length, picture size and codecs from FFmpeg's description of a file. Null without a picture and sound.
export function readInfo(description: string): VideoInfo | null {
  const length = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(description)
  const video = /Stream #.*?: Video: (\w+).*?, (\d+)x(\d+)/.exec(description)
  const audio = /Stream #.*?: Audio: (\w+)/.exec(description)
  if (!length || !video || !audio) return null
  return {
    seconds: Number(length[1]) * 3600 + Number(length[2]) * 60 + Number(length[3]),
    width: Number(video[2]),
    height: Number(video[3]),
    video: video[1],
    audio: audio[1],
  }
}

// The cover's decoder, once FFmpeg has shown it can read the cover with it. Checked before the video: FFmpeg, told
// to repeat a picture it can't read, keeps trying until the time limit.
async function coverDecoder(ffmpeg: string, cover: string): Promise<Decoder> {
  const unreadable = new Error(`Couldn't read the cover, ${basename(cover)}. Use a JPG, PNG or WebP picture, then retry.`)
  const head = await readFile(cover).catch((error: NodeJS.ErrnoException) => {
    throw error.code === 'ENOENT' ? new Error(`The cover isn't at ${cover} any more. Put it back, then retry.`) : unreadable
  })
  const decoder = pictureDecoder(head.subarray(0, 12))
  if (!decoder) throw unreadable
  const args = ['-hide_banner', '-loglevel', 'error', ...coverInput(cover, decoder), '-frames:v', '1', '-f', 'null', '-']
  const read = await new Promise<boolean>((resolve) => execFile(ffmpeg, args, { windowsHide: true, timeout: 30_000 }, (error) => resolve(!error)))
  if (!read) throw unreadable
  return decoder
}

function runFfmpeg(ffmpeg: string, args: string[], signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, signal })
    let errors = '' // the end of what FFmpeg printed: only errors, with -loglevel error
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (text: string) => (errors = (errors + text).slice(-4000)))
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, TIME_LIMIT)
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else if (timedOut) reject(new Error('FFmpeg took over 10 minutes on the video, so it was stopped. Retry.'))
      else reject(new Error(`FFmpeg couldn't make the video: ${errors.trim().split(/\r?\n/).at(-1) || `exit code ${code}`}`))
    })
  })
}

// FFmpeg's description of a file (its length and streams), which it prints when it has no output to make (and then
// exits with an error, which is expected here).
function describe(ffmpeg: string, file: string): Promise<string> {
  return new Promise((resolve) => execFile(ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true }, (_error, _stdout, stderr) => resolve(stderr)))
}

// FFmpeg's exe, once it has shown it starts: its download on npm install can come out cut short without an error.
let ready: Promise<string> | null = null
function workingFfmpeg(): Promise<string> {
  ready ??= new Promise<string>((resolve, reject) => {
    // In the installed app the path points into app.asar, where Windows can't start an exe; the installer keeps FFmpeg
    // unpacked next to it (see electron-builder.yml).
    const exe = ffmpegPath?.replace('app.asar', 'app.asar.unpacked')
    if (!exe) return reject(new Error("FFmpeg isn't available for this PC's system."))
    execFile(exe, ['-version'], { windowsHide: true }, (error, stdout) => {
      if (!error && stdout.startsWith('ffmpeg version')) resolve(exe)
      else reject(new Error(BROKEN))
    })
  })
  ready.catch(() => (ready = null)) // checked again next time
  return ready
}
