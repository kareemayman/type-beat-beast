<p align="center">
  <img src="resources/icon.svg" width="112" alt="Type Beat Beast's mascot, a smiling MIDI keyboard">
</p>

<h1 align="center">Type Beat Beast</h1>

<p align="center">
  A Windows desktop app that takes a finished FL Studio project from render to release:<br>
  audio files, a BeatStars listing and a scheduled YouTube video, from one Run button.
</p>

<p align="center">
  <img src="docs/images/new-beat.png" alt="The New beat screen: a project and cover loaded, the beat's name, BPM and key filled in, seven pipeline steps waiting, and a Run button">
  <br>
  <sub>All screenshots use made-up beats and accounts.</sub>
</p>

## Overview

Releasing a type beat means repeating the same work for every track: exporting an untagged WAV, stems and a tagged MP3, packing the stems, filling in the store listing, making a video, uploading and scheduling it, then filing everything away.

Type Beat Beast runs that whole chain. Drop in an `.flp` and a cover image, check the details it read from the file name, and press **Run**. It stops once, so you can review the BeatStars draft before anything goes live.

## Features

### Project setup

- Reads the beat name, BPM, key and collaborators from the `.flp` file name, all editable before a run.
- Reads the mixer tracks from the project file and picks the voice tag track: a track name you've confirmed before, or otherwise the last named track as a guess for you to confirm. You can also pick another track or "No tag".
- Checks what BeatStars and YouTube will need before anything renders, so a missing detail can't stop a run halfway.

<p align="center">
  <img src="docs/images/beat-details.png" width="340" alt="The beat's extra details: collaborators, artist, YouTube title, publish time, and the remembered tag track">
</p>

### Rendering

- Renders through FL Studio's command line, without touching the FL window.
- Makes the untagged WAV and stems from a copy of the project with the tag muted, and the tagged MP3 from a copy with the tag on. Your original `.flp` is never modified.
- WAV at 16-bit, 24-bit or 32-bit float, and MP3 at 192, 256 or 320 kbps (24-bit and 320 kbps by default).
- Sets FL's export options only for the render and restores yours afterwards, even after a crash.
- Packs the stems in mixer order into a RAR, or a ZIP when WinRAR isn't installed.

### BeatStars

- Fills in a new track in a Chrome window: title, BPM, key, artwork, free-download options, files and collaborators.
- Reads the title, BPM and key back from the form, and waits until the artwork and every file have attached.
- Shows a review card with everything it filled in. Nothing goes public until you press **Publish on BeatStars**, and you can open the draft to change anything by hand first.
- Searches for each collaborator, flags any picked account that doesn't match the file name, and remembers the right username for spellings that differ.
- Keeps the published link for the YouTube description.
- The Chrome window can stay visible or work out of sight.

> [!NOTE]
> **BeatStars and bots:** BeatStars' [terms of service](https://www.beatstars.com/terms-of-service) say no bots, and it isn't clear whether a tool like this counts as one. Type Beat Beast is only meant to take the repetitive work out of uploading: it fills in the same form you would, at a typing pace, in your own logged-in account, and nothing goes live until you review the draft and press **Publish on BeatStars** yourself. Still, use it at your own risk.

<p align="center">
  <img src="docs/images/review.png" alt="The BeatStars review card: title, BPM, key and collaborator each marked as matched, the attached files, and a Publish on BeatStars button">
</p>

### YouTube

- Makes a 1920×1080 video from the cover and the tagged MP3, with a blurred background or black bars, without re-encoding the audio.
- Uploads through the official YouTube Data API and schedules the video for the next free day at your daily publish time, or for a date and time you pick.
- Builds the title and description from templates in Settings, filled in with the beat's name, BPM, key, credits and BeatStars link.
- Copies the tags, category and playlists from your channel's latest video, so every upload matches.
- Shows your channel's live and scheduled videos on a Schedule screen.

<p align="center">
  <img src="docs/images/schedule.png" alt="The Schedule screen: two weeks of daily slots with live and scheduled videos, and the next free slot highlighted">
</p>

### Run control and history

- Shows the run as seven steps, each with its own log.
- **Retry** repeats only the failed step, and a BeatStars retry carries on with the same draft.
- **Stop** closes FL Studio and the BeatStars window, and clears the run's temporary files. A BeatStars draft stays unpublished.
- Records every run in **History**: its result, the time and log of each step, and links to the beat folder, the BeatStars page and the video in YouTube Studio.
- Moves the `.flp` and cover into the beat folder once everything has published. It never overwrites a file, and it leaves an `.flp` in place if FL only finds some of its samples next to it.

<p align="center">
  <img src="docs/images/history.png" alt="The History screen: past runs with their results, and one failed run opened to show each step's log and error">
</p>

### The app

- Dark, light and system themes, with a reduced-motion setting.
- A small Notes window for naming rules or anything else, kept next to FL while you name a project.
- Four mascots that hop at the beat's BPM, plus a few easter eggs.
- A tip jar under **Settings → Tip jar**. After each run, a hungry beast asks too, until you press **Don't ask again**.
- A one-click Windows installer that needs no admin rights.

<table>
  <tr>
    <td width="50%"><img src="docs/images/light.png" alt="The app in its light theme, showing a finished run"></td>
    <td width="50%"><img src="docs/images/published.png" alt="A mascot and confetti celebrating right after a beat publishes on BeatStars"></td>
  </tr>
  <tr>
    <td align="center"><sub>The light theme</sub></td>
    <td align="center"><sub>The publish celebration</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/notes.png" width="300" alt="The Notes window, a sticky note listing the file naming rules">
  <br>
  <sub>The Notes window</sub>
</p>

## How a run works

| Step | What happens | Mode |
|---|---|---|
| 1. WAV + stems | Renders a temporary copy with the tag muted and "Split mixer tracks" on. The Master output becomes the WAV, and the other tracks become the stems. | Automatic |
| 2. Tagged MP3 | Renders a temporary copy with the tag on. | Automatic |
| 3. Pack stems | Packs the stems into an archive, leaving out FL's Master and Current tracks. | Automatic |
| 4. BeatStars | Fills in the track, then waits for your review. Publishes once you confirm. | **Your review** |
| 5. YouTube video | Makes the video from the cover and tagged MP3. | Automatic |
| 6. Schedule | Uploads the video and schedules it. | Automatic |
| 7. Tidy up | Moves the `.flp` and cover into the beat folder, and deletes the temporary files. | Automatic |

<table>
  <tr>
    <td width="50%"><img src="docs/images/running.png" alt="A run in progress: the WAV step done with its log showing, and the tagged MP3 step rendering"></td>
    <td width="50%"><img src="docs/images/done.png" alt="A finished run: all seven steps done, with the date the video goes live on YouTube"></td>
  </tr>
  <tr>
    <td align="center"><sub>During a run</sub></td>
    <td align="center"><sub>A finished run</sub></td>
  </tr>
</table>

## Requirements

- **Windows.** Developed on Windows 11.
- **A licensed copy of FL Studio.** The trial can't reopen saved projects, which rendering relies on. Only FL Studio 21.0.3 has been tested (see [Status and limitations](#status-and-limitations)).
- **Google Chrome**, for the BeatStars step.
- **A BeatStars account.** Uploading stems needs a plan that includes them.
- **A YouTube channel with at least one video, and your own Google Cloud OAuth client**, for YouTube (steps below). The YouTube upload comes after BeatStars publishes, so it can't run on its own.
- **WinRAR** is optional. Without it, stems are packed into a ZIP.

FFmpeg comes with the app, so there's nothing extra to install.

## Getting started

### Install

Download `type-beat-beast-<version>-setup.exe` from [Releases](../../releases), if a build is available there, and run it. The installer isn't code-signed, so Windows SmartScreen shows a warning first (**More info → Run anyway**).

### Run from source

You need Node.js 22.

```
git clone https://github.com/kareemayman/type-beat-beast.git
cd type-beat-beast
npm install
npm run dev
```

`npm install` downloads Electron and FFmpeg from GitHub. If Electron's download fails, run `node node_modules/electron/install.js`.

### Set up the app

Everything is under **Settings**.

1. **FL Studio:** found automatically from the entry its installer records. If it isn't, use **Browse** to point to `FL64.exe`.
2. **BeatStars:** press **Log in**, sign in within the Chrome window that opens, wait for your dashboard, then close the window. The app keeps its own Chrome profile, so your everyday Chrome isn't touched.
3. **YouTube:** your channel needs at least one video first, because the app copies the tags, category and playlists from your latest upload. Then make your own Google app, once:
   1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project, then enable **YouTube Data API v3** for it (**APIs & Services → Library**).
   2. Open **Google Auth Platform** and press **Get started**. Enter an app name, pick your email as the support email, choose **External** as the audience, add a contact email, and accept Google's policy.
   3. Under **Audience → Test users**, add the Google account that owns or manages your channel.
   4. Under **Data Access → Add or remove scopes**, add `https://www.googleapis.com/auth/youtube`.
   5. Under **Clients → Create client**, choose **Desktop app**, then press **Download JSON** in the dialog that follows. Google shows the client secret only at this point, so if you close the dialog without downloading, create another client.
   6. In the app, press **Connect**, pick the JSON file, and sign in with your test-user account in the browser. Google may warn that it hasn't verified the app; it's your own app, so continue. If the account has several channels, pick the one your beats go to. The app then copies the upload details from your latest video.

   While your Google app is in Testing, each sign-in lasts 7 days. Settings shows the end date, and you press **Connect** again once it passes. Google deletes OAuth clients that go unused for six months, so if Connect says the key file was turned down after a long break, create a new client.
4. **Text:** fill in your **Producer name**. The description's `{credits}` turns it into `prod. <your name>`, plus any collaborators from the file name, and Run asks for it while the description uses `{credits}`. Then review the artist and the video title and description templates. The artist and description start as the author's own, so replace them before you publish (see [Status and limitations](#status-and-limitations)).

<p align="center">
  <img src="docs/images/settings.png" width="720" alt="The Settings screen: paths, quality, defaults, tags, appearance, YouTube, BeatStars and collaborators">
</p>

## File naming

The app reads the beat details from the `.flp` file name, in one of two patterns:

```
beat name - bpm key                             late nights - 140 Em
main prod x collab prod - beat name - bpm key   prod a x prod b - late nights - 132 Fmin
```

- The first producer is you. Every other name, separated by `x`, is a collaborator, and there can be several.
- Minor keys use a lowercase `m` or `min` (`D#m`, `Fmin`). Major keys use a capital `M` or `maj` (`CM`, `Cmaj`).
- The dash before the BPM is optional, and the key can come before the BPM (`late nights - Fmin 137`).
- If a name doesn't fit, the file name becomes the beat name, and you fill in the BPM and key.

## Output

Each published beat gets its own folder, next to the `.flp` by default. **Settings → Paths** can send them somewhere else.

```
<beat name>\
  <project>.flp          moved in once everything has published
  <cover image>          moved in once everything has published
  <project>.wav          untagged
  <project> TAGGED.mp3   tagged, used for BeatStars and the YouTube video
  <beat name>.rar        stems (.zip without WinRAR)
```

The YouTube video is temporary and is deleted with the run's other temporary files.

## Privacy and security

- Everything runs on your PC, and there's no server behind the app. It only talks to BeatStars (through Chrome) and Google.
- The app never stores or types your passwords. You sign in to BeatStars in a normal Chrome window and to Google in your browser.
- Your YouTube login is encrypted with Windows' per-user key through Electron's `safeStorage`.
- App data lives in `%APPDATA%\Type Beat Beast`. Uninstalling keeps it, and **Log out** in Settings deletes the BeatStars profile.
- App windows run with `contextIsolation` and `sandbox` on, `nodeIntegration` off, and a Content-Security-Policy.

## Tech stack

| Area | Tools |
|---|---|
| App | Electron, TypeScript |
| Interface | React, CSS Modules |
| Build | electron-vite, electron-builder |
| Tests | Vitest |
| Rendering | FL Studio's command line |
| Stems | WinRAR, or PowerShell's `Compress-Archive` |
| BeatStars | Playwright, driving the installed Chrome |
| YouTube | YouTube Data API v3, FFmpeg (`ffmpeg-static`) |

## Project structure

```
src/
  main/       Main process: files, FL Studio, WinRAR, Chrome, YouTube, windows
  preload/    The bridge that exposes window.api to the pages
  shared/     Types and logic both sides use, including the API contract
  renderer/   The React app: the main window and the Notes window
resources/    App icon
scripts/      Icon generator and the BeatStars recorder
docs/images/  Screenshots for this README
```

Tests sit next to the code as `*.test.ts`. [CLAUDE.md](CLAUDE.md) has the technical notes: FL Studio's command line and project format, the BeatStars and YouTube integrations, and the design decisions.

## Development

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app with hot reload (restart it after changing `src/main` or `src/preload`) |
| `npm run build` | Builds into `out/` |
| `npm start` | Runs the built app |
| `npm run typecheck` | Checks types |
| `npm test` | Runs the tests |
| `npm run dist` | Builds the Windows installer into `dist/` |

## Status and limitations

This is a personal project, built around one producer's workflow and shared as-is.

- **Windows only.** Rendering relies on the Windows registry and FL Studio's Windows command line.
- **FL Studio versions:** only 21.0.3 has been tested. FL Studio 2025 and later changed the project file format and the export options, so they need code changes. Other versions are untested.
- **Built-in defaults:** the artist and YouTube description start with the author's values, which Settings can change. The BeatStars title format is fixed in `src/shared/beatstars.ts`.
- **BeatStars pages:** BeatStars has no public upload API, so this step works through its web pages, and a change to those pages can break it.
- **Less tested:** picking collaborators automatically, uploading without stems, and letting BeatStars tag the preview haven't all been through a real run yet.
- **Retry** only works while the app stays open. A failed run can't be picked up after a restart.

## Support

Type Beat Beast is free, with every feature included. If it saves you time, you can [buy the author a coffee on Ko-fi](https://ko-fi.com/kareemayman).

## Disclaimer

Type Beat Beast is an independent project, not affiliated with or endorsed by Image-Line, BeatStars, Google or YouTube. Their names and products are trademarks of their respective owners.

## License

Type Beat Beast is free software, released under the [GNU General Public License v3.0](LICENSE) or any later version. You can use, change and share it, and even sell copies, as long as what you share stays under the same license, with its source code.

Third-party components keep their own licenses. That includes FFmpeg (GPL-3.0-or-later), which the installer ships through `ffmpeg-static`: a 6.1.1 build from gyan.dev, made from [this FFmpeg source](https://github.com/FFmpeg/FFmpeg/commit/e38092ef93).
