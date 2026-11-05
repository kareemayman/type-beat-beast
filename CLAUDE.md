# Type Beat Beast

Windows desktop app (Electron, TypeScript, React) that takes a finished FL Studio project and a cover image, renders the audio, uploads the beat to BeatStars and schedules a YouTube video. [README.md](README.md) has the overview; this file holds what's needed to work on the code. "Project" always means an `.flp` file.

## Rules

- The app never changes an original `.flp`, and neither do tests: renders work on temporary copies. Moving the `.flp` into the beat folder at the end of a run is the one exception.
- The app never stores or types passwords.
- Don't launch FL Studio, open a connected BeatStars or YouTube account, or upload or publish anything unless asked. Tests that launch FL are opt-in through environment variables.
- Never commit Google key files, login tokens or BeatStars recordings (`.gitignore` covers them).
- This file and the README are public, so keep personal details, account names and local paths out of them.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app with hot reload. Only the renderer reloads, so restart after changing `src/main` or `src/preload`. |
| `npm run build` / `npm start` | Builds into `out/` / runs the built app. |
| `npm run typecheck` | Checks types. |
| `npm test` | Runs the Vitest tests (`*.test.ts` next to the code). |
| `npm run dist` | Builds the Windows installer (see "Releases"). |
| `npm run icon` | Makes `resources\icon.ico` from `icon-small.svg` (up to 48 px, also the title bar's logo) and `icon.svg` (64 px and up). The installed Chrome draws each size through Playwright. |
| `npm run record:beatstars` | Opens Playwright's recorder on the app's Chrome profile at BeatStars' sign-in page and saves to `recordings\`, with password fields removed. It opens a real account, so only run it deliberately. |

## Development notes

- **Test copies of the app:** start with `env -u ELECTRON_RUN_AS_NODE npx electron-vite dev -- --user-data-dir=<scratch folder>`, with `TEMP` and `TMP` pointed at a scratch folder too. The data folder keeps it away from real settings, and start-up clears leftover run folders from the temp folder, so it needs its own.
- **`ELECTRON_RUN_AS_NODE`:** VS Code's shell sets it to 1, which makes Electron act like plain Node (`app` is undefined). Unset it as above. `ELECTRON_ENABLE_LOGGING=1` prints the page's console to the terminal.
- **Dependencies:** versions are pinned exactly and picked at least two weeks after release. electron-vite 5 supports Vite up to 7, so Vite stays on 7.x and `@vitejs/plugin-react` on 5.x. Vitest stays on 3.2.x, because adding 4.1 crashes npm 11.2 while it resolves Vitest's optional devtools peers.
- **Downloads:** `npm install` downloads Electron and FFmpeg from GitHub, and big downloads can get cut short. If Electron's fails, rerun `node node_modules/electron/install.js`. FFmpeg's can come out truncated with no error, so the app checks the exe starts (`-version`) before its first video.
- **Tests with a real FL:** `TBB_REAL_RENDER=1 TBB_REAL_FLP="<copy of a project>.flp" npx vitest run src/main/render.test.ts` launches FL Studio.
- **README screenshots (`docs/images/`):** take them from a test copy of the built app with made-up beats and accounts, never real data. Seed `settings.json` in the throwaway data folder, and replace every IPC route that reaches FL Studio, Chrome, BeatStars or Google (`ipcMain.handle`, through Playwright's `_electron`) before touching the page. Set the page's size with DevTools (`Emulation.setDeviceMetricsOverride`), so the screen can't clip the window. They're rendered at 1280×800 and 1.5× scale.

## Architecture

| Main process (`src/main/`) | Responsibility |
|---|---|
| `index.ts` | App start-up and IPC routes |
| `run.ts` | A beat's run: its steps, stopping it, its temporary folder |
| `project.ts` | Reads `.flp` files and their samples, writes tag-switched copies |
| `render.ts` | Renders with FL's command line |
| `flStudio.ts` | Finds FL Studio |
| `registry.ts` | Reads and writes the registry with `reg.exe` |
| `stems.ts` | Names the stems and packs them with WinRAR, or into a ZIP |
| `beatFolder.ts` | Works out a beat's folder and file names, moves the `.flp` and cover in at the end |
| `browser.ts` | The app's own Chrome profile and the BeatStars session |
| `beatstarsUpload.ts` | Fills in a new BeatStars track, one step function at a time, and publishes it |
| `youtubeAccount.ts` | The YouTube sign-in: the Google key file, the browser sign-in, the kept login |
| `youtubeChannel.ts` | Reads the latest video's details and the live and scheduled videos |
| `video.ts` | Makes the YouTube video with FFmpeg |
| `youtubeUpload.ts` | Uploads and schedules the video |
| `history.ts`, `settings.ts` | Keep `history.json` and `settings.json` |
| `windows.ts`, `notes.ts`, `processes.ts` | Create every window with the same lockdown and icon; the Notes window; whether a process is still running |

- **`src/shared/`:** code and types both sides use. `api.ts` is the contract for `window.api`; the others are `project`, `parseBeatName` (also reads a key on its own with `parseKey`), `beatstars` (title, Key-list value and collab rules), `schedule` (daily slots), `youtube` (title and description from the templates), `history` (a run's record, checked by `cleanRecords`) and `settings` (type, defaults and `cleanSettings`).
- **`src/renderer/`:** two pages, both listed in `electron.vite.config.ts`: `index.html` (main window, `src/main.tsx`) and `notes.html` (Notes window, `src/notes/`). In `src/`: `lib/` for state and logic (settings provider, toasts, beat model, pipeline, YouTube schedule, tip jar, small hooks), `components/` for shared UI, `screens/` for one folder or file per screen, and `styles/tokens.css` for the design tokens and every animation. Components use CSS Modules; animations whose speed depends on the BPM are inline styles.
- **IPC:** `src/shared/api.ts` is the contract, `src/preload/index.ts` the bridge, and `src/main/index.ts` holds the routes, which check everything a page sends. The preload's `listen` passes only the data, never the IPC event. Dropped and picked files get their full path through `webUtils.getPathForFile` in the preload.
- **Window lockdown:** `contextIsolation`, `sandbox`, no `nodeIntegration`, a Content-Security-Policy in `index.html`, and external links open in the browser only if they're https. The preload must stay CommonJS (no `"type": "module"` in `package.json`), because sandboxed preloads can't load ES modules.
- **TypeScript configs:** `tsconfig.node.json` (main, preload, shared) and `tsconfig.web.json` (renderer, shared).

App data lives in `%APPDATA%\Type Beat Beast`. The dev app and the installed app share it, so close one before using the other.

| File | Contents |
|---|---|
| `settings.json` | Settings and the Notes text, owned by the main process; every value goes through `cleanSettings`. Not localStorage, which belongs to the page's address, so the dev server and the built app would each have their own copy. |
| `history.json` | The newest 500 runs. Each save reads the file fresh and changes only its own run, since the dev app and the built one share it. |
| `youtube.bin` | The Google key's two values and the login, encrypted with Electron's `safeStorage` (Windows' DPAPI key for this Windows user). |
| `chrome-profile\` | The app's own Chrome profile, with the BeatStars login. |
| `fl-export-backup.json` | The user's FL export values while a render runs. |
| `beatstars-collabs.html` | The collaborators section after each try. Temporary (see "Roadmap"). |

## The flow for one beat

1. Pick the `.flp` and the cover image. The app reads the beat name, BPM, key and collaborators from the file name (see "Naming system") and picks the tag track (see "Tag detection"). The user can edit the details before continuing. The project can be saved with the tag on or off.
2. **Auto:** render a temporary copy with the tag track muted and "Split mixer tracks" on. The Master file is the untagged WAV; the rest are the stems. With stems off, a normal WAV render.
3. **Auto:** render a temporary copy with the tag track on, for the tagged MP3.
4. **Auto:** pack the stems into a RAR, leaving out Master and Current.
5. **Auto, then manual:** fill in the whole BeatStars upload in Chrome. The user reviews and confirms, then it publishes.
6. **Auto:** make the YouTube video (cover and tagged audio), upload it with its title, description and tags, and schedule it for the next free day at the daily publish time.
7. **Auto, only if everything published:** move the original `.flp` and the cover into the beat folder.

How a run behaves:

- **Steps:** the main process does every step (`run.ts`), and the page asks for one at a time (`lib/pipeline.ts`). Each step answers with lines for its log, or an error. Retry repeats just the failed step.
- **Checks before rendering:** what BeatStars needs (name, BPM, a key with major or minor, a title that fits, a JPG, PNG or WebP cover), and what YouTube needs (a title it takes, the upload details copied, a connected channel), since its upload comes after BeatStars has published.
- **BeatStars runs twice:** `bs` fills in the track and the step waits ("needs", the review card). The user's OK marks it `approved`, and `publish` publishes it. Retry carries on with the same draft.
- **Temporary folder:** `%TEMP%\tbb-run-*`, with an `owner.pid` naming the app's process. It goes when the run finishes or stops, when the app quits mid-run (quitting waits up to 10 s), and when the page that started it reloads, since a reloaded page has lost track of its runs. Start-up clears folders whose app is gone, and ones from before owner files once they're a day old.
- **History:** every run is saved when it starts and around every step: each step's status, time (every try counted), log lines or error, and where the beat ended up. A run ends as done (Tidy up finished) or stopped (Stop, Cook another, a reload, quitting). A record still "running" whose process is gone is marked stopped at the next start.

## Naming system

The `.flp` file name carries the beat info, in one of two patterns:

- `beat name - bpm key`, e.g. `late nights - 151 D#m`
- `main prod x collab prod - beat name - bpm key`, e.g. `prod a x prod b - late nights - 132 Fmin`

Rules:

- The first name is the main producer. Every name after it, separated by `x`, is a collaborator; there can be several.
- Minor keys use a lowercase `m` or `min` (`D#m`, `Fmin`, `Em`). Major keys use a capital `M` or `maj` (`CM`, `Cmaj`, `CMAJ`). Check the three-letter forms first, in any case, so `CMIN` isn't read as major.
- Read BPM and key from the end of the name. The dash before the BPM can be missing (`prod a x prod b - late nights 134 Gmin`), and the key can come first (`late nights - Fmin 137`). `src/shared/parseBeatName.ts` handles both.
- If a name doesn't fit, the app asks instead of guessing.
- On BeatStars, each collaborator is added in the collabs section: type the name and pick the first result. BeatStars splits the shares evenly and sets the role to Producer. The user checks the collabs before publishing.
- Spellings can vary between files, and searching with one can pick the wrong account, so Settings → Collabs remembers a BeatStars username for a spelling (`collabAccounts`; only needed where they differ).

The Notes window shows these rules, and the user can edit them.

## Options

Defaults live in Settings; each beat can override stems, the BeatStars file, the artist, the YouTube title and the publish time.

- **Upload stems:** yes or no.
- **BeatStars tagged file:** upload the tagged MP3, or reuse the WAV and let BeatStars add its default tag (the tagged slot stays empty).
- **Show Chrome:** watch the Chrome window fill in BeatStars, or keep it out of sight until the review's "Open in browser".
- **Render quality:** 24-bit WAV and 320 kbps MP3 by default.
- **Output location:** next to the `.flp` (default), or another folder (`outputFolder`).

## Tag detection

No tag name is hard-coded.

- First choice: a mixer track whose name the user has confirmed as a tag before (the app remembers confirmed names).
- Otherwise: the last mixer track in use (highest-numbered named track, 1–125), shown as a guess the user must confirm.
- The pick appears in the beat details before anything renders, and the user can choose another track or "No tag".
- "Last track" alone isn't enough: the tag isn't always the last track, and in a project with no tag track, muting the last track would remove a real sound.

## FL Studio command line

Developed and tested on FL Studio 21.0.3 only.

- **Finding FL:** its installer records the path at `HKLM\SOFTWARE\Image-Line\Shared\Paths` → `FL Studio`. `flStudio.ts` reads it with `reg.exe` and reads the version from the exe's VS_VERSION_INFO bytes. The path is saved in Settings once found.
- **Rendering:** `FL64.exe /R /Emp3,wav "<project>.flp"` renders without touching the FL window, then FL closes itself (about 35–50 s for a 2:17 beat, start-up included). Paths with spaces work when quoted. Output goes next to the `.flp`, named after it, and the `.flp` stays byte-for-byte unchanged.
- **Quality:** comes from the Export window's saved settings at `HKCU\SOFTWARE\Image-Line\FL Studio 21\General\WAVRenderForm` (string values): `WFBox` 0 = 16-bit, 1 = 24-bit, 2 = 32-bit float; `MP3BitrateSlider` 10 = 192 kbps, 12 = 256 kbps, 13 = 320 kbps; `BatchBox` 1 = "Split mixer tracks".
- **Sample rate:** the export settings have none. FL renders at the audio device's rate (`HKCU\SOFTWARE\Image-Line\FL Studio 21\Devices\Audio output` → `Sample rate`), so Settings has no sample-rate option.
- **The runner (`render.ts`):** refuses to start while FL is open, backs up the user's three values, sets the render's, runs `/R /Ewav` or `/Emp3` on a copy in its own work folder, waits for FL to close (10-minute limit), and always restores the values. App start-up restores them too if a render was cut short. Success means FL closed and the expected file exists; FL's exit code isn't used.
- **Split renders:** with `BatchBox` = 1, one render writes `<project>_Master.wav` (the full mix, same loudness as a normal render, so it works as the WAV), `<project>_Current.wav` (FL's special Current track, not a real stem) and `<project>_<mixer track name>.wav` for every mixer track that isn't muted, all full length. Track names can contain symbols and Unicode.
- **Samples:** projects render fine from a temp folder because channels save their samples as full paths, or into FL's own folders. FL looks for a missing sample in the project's folder, so the app checks for samples only found there before moving an `.flp` (`samplesNextTo` in `project.ts`).

## Project file (.flp) format, mixer tracks

- After the `FLhd` header comes the `FLdt` chunk: a list of events. Event id < 64: 1 data byte; < 128: 2; < 192: 4; ≥ 192: varint length, then data.
- Mixer tracks are stored in order (127 of them: 0 = Master, 126 = Current). Event 147 ends each track. Event 204 is the track name (UTF-16LE). Event 236 holds the flags: uint32 at data offset 4, bit 3 (`0x8`) set = track on, clear = muted. Event 235 has one byte per target track (routing; byte 0 = Master).
- Muting or unmuting a track changes exactly one byte.
- Event 196 is a channel's sample (sampler channels and audio clips): a UTF-16LE path, full, or into FL's own folders starting with a placeholder like `%FLStudioFactoryData%`. Plugins (Slicex, FPC…) keep their own paths in their data.

## BeatStars

BeatStars has no public upload API, so the app drives the Studio's web pages with `playwright-core`, using the installed Chrome. It follows the manual flow at a typing pace and leaves anything unexpected to the user.

- **Addresses:** uploads happen in the Studio, `https://studio.beatstars.com`. Logged out, it redirects to a sign-up page (`https://www.beatstars.com/studio/sell-beats`) within a few seconds. The login page is `https://oauth.beatstars.com/verify?app=WEB_STUDIO&origin=https://studio.beatstars.com&send_callback=true`.
- **Chrome profile:** the user logs in once in a normal Chrome window with no automation attached, because social logins often refuse windows a script controls. Playwright only does the hidden session check and the uploads. Chrome locks a profile while it's open, so `browser.ts` lets one thing use it at a time. Log out deletes the profile; the user's own Chrome is never touched.
- **Session check:** the sign-in site and the Studio each keep the login in their own local storage (`access_token`, `refresh_token`, `access_token_expiration`), and the Studio only gets its copy when the user reaches the Studio after signing in. So the check reads the Studio's storage, from a static file there (`robots.txt`, so no BeatStars code runs). Logged in means a refresh token, or an access token not yet expired (`isLoggedIn`). Opening the Studio or reading the sign-in site's storage gives wrong answers.
- **Leave the Studio's requests alone:** it loads its data and renews its login with POST requests. Blocking them blanks the page and makes it sign itself out.
- **Upload window (`openUploadBrowser`):** always a normal, headed window. With Show Chrome off it's placed left of every screen (x = -2000), where the page still counts as visible, so Chrome doesn't slow it down like a background tab. The CDP call behind "Open in browser" brings it up maximized. The window holds the profile until the run publishes or stops.
- **Upload flow:** `/dashboard` → "Create Track" → "browse files" → the untagged WAV, which creates the draft at `/content/tracks/new/<id>` as soon as the upload starts, so the rest is filled in while it uploads · title, BPM, key · artwork: "Edit" → "Upload file" → "browse files" → the image → "Save" → "Upload 1 file" · the "Enable free download" tick box and the "Allow commercial use" switch (on by default, turned off), found by their `.selectable-card` text because their ids are generated · the tagged MP3 and the stems: "Add" in the section → "browse files" · "Publish track" → a dialog with the track's link and a copy button. A first-time tips dialog (`track-form-first-time-use-dialog-seen`) may come back after Log out.
- **Form fields:** title is `input#title`, at most 60 characters. BPM is the only `input[type=number]` in `studio-track-form-metadata-wrapper`. Key is a `<select>` with values like `D_SHARP_MINOR`, plus `NONE`; C♭ minor, G♭ minor and anything with B♯, E♯ or F♭ are missing (`beatStarsKey` uses the key's other name). BeatStars pre-fills genre, moods, tags, description and licenses, and the app leaves those and Track Type, Visibility and Release Date as they are.
- **File slots:** `studio-track-form-untagged`, `-tagged` and `-stems` go "Uploading…" → "Attaching…" → the file's name (shortened) with a play button. The Trackout, Unlimited and Premium licenses stay greyed out until the WAV and stems are attached, then switch on by themselves. BeatStars saves the draft as it goes, so a draft survives its window closing.
- **BeatStars glitches:** the artwork upload sometimes fails, and an uploaded file sometimes doesn't attach. The manual fix is to reload the draft and pick the already-uploaded file from the list under the upload dialog. So the script checks that the artwork and each file attached.
- **Collaborator rows:** each is a `studio-track-form-collaborators-item-row` with an "Artist" search box (`aria-label="Artist"`, `data-cy="<n>guestdisplayname-input"`), a picture that's the placeholder `default-avatar.svg` until an account is picked, a Role `<select>`, share boxes and a trash button. Search results are buttons inside the row (`bs-user-search button.button-user-selection`), with the account's name (`.user-name`) and lines under it (`.sub-title`: a location, "@ username"). The `data-cy` attributes are BeatStars' own test ids, so they're likely to stay.

## YouTube

Uses the official YouTube Data API with plain `fetch`, with no Google library.

- **Sign-in (`youtubeAccount.ts`):** Settings → YouTube → Connect asks for a Desktop OAuth client's key file the first time, then opens Google's sign-in in the default browser (Google refuses sign-ins inside app windows) and waits up to 10 minutes for the browser to come back to `http://127.0.0.1:<a port Windows picks>`. It's loopback OAuth with PKCE and the scope `https://www.googleapis.com/auth/youtube`.
- **Login expiry:** while the Google app is in Testing, Google's answer carries `refresh_token_expires_in` (7 days), and Settings shows that end date. When Google turns the login down (`invalid_grant`), the app forgets it and asks to connect again; when it turns the key down (`invalid_client`…), the app forgets the key too. Disconnect revokes the login at Google and keeps the key.
- **Upload (`youtubeUpload.ts`, the `yts` step):** YouTube's resumable upload, where a POST with the details answers with an address and a PUT sends the file there. The video goes up private with `publishAt`, which is how YouTube schedules it, and `selfDeclaredMadeForKids: false`; `notifySubscribers` stays YouTube's default. A retry after the upload went through only adds what's left (playlists), so a video can't go up twice. The step's log ends with the video's YouTube Studio address.
- **Quota:** 100 `videos.insert` calls a day per Google project. Google's docs say uploads from unverified API projects aren't restricted to private.
- **Publish time:** worked out when the upload starts, so it's never stale: the one picked in the beat details, or the next free day on the channel at the daily time. One less than 15 minutes away (YouTube needs it ahead), or gone, moves to the next free day (`uploadSlot`).
- **Schedule screen:** `channelVideos` reads the latest 50 uploads (3 API units), and the screens share the answer for a minute (`lib/youtubeSchedule.ts`).
- **Video (`video.ts`):** always landscape 1920×1080, because YouTube posts a vertical or square video under 3 minutes as a Short. The cover sits in the middle at full height, over a blurred, zoomed copy of itself or on black, shown once a second, with the MP3 copied in (`-c:a copy`, `-shortest`). FFmpeg goes by a picture's extension, and pictures saved from the web often have the wrong one, so the app picks the decoder from the cover's first bytes (`-f image2 -c:v mjpeg|png|webp -pattern_type none`, which also keeps a "%" in the name from reading as a file pattern). It reads the cover once first, because FFmpeg keeps retrying a repeated picture it can't read until the time limit. A 2:17 beat takes 2–5 s.

## Beat folder

Each published beat gets a folder named after the beat, next to its `.flp`; Settings → Paths → Output folder can send beat folders somewhere else. With `<project>` the `.flp`'s name without `.flp`:

```
<folder of the .flp>\<beat name>\
  <project>.flp           moved in at the very end
  <project>.wav           untagged
  <project> TAGGED.mp3    tagged; the one MP3 for both BeatStars and the YouTube video
  <beat name>.rar         the stems: <project> - Track 1.wav, - Track 2.wav… in mixer order;
                          <beat name>.zip instead when WinRAR isn't installed
```

`src/main/beatFolder.ts` works out these paths and makes beat names safe for Windows. A folder by that name holding a different beat is left alone, and this one goes into `<name> (2)`.

Only when everything has published does the Tidy up step move the original `.flp` and the cover image into the folder (`moveInto`):

- It never replaces a file in the folder: one by the same name leaves the `.flp` or cover where it is.
- To another drive, it copies, then deletes the original.
- An `.flp` whose samples FL only finds next to it stays where it is.
- Each of these shows as a line in the step's log.
- The YouTube video goes with the run's temporary files.

## Decisions

- **Stack:** Electron and TypeScript, with React for the UI. HTML and CSS draw the window; everything else runs locally with full access to files, FL Studio, WinRAR and Chrome. FFmpeg comes in as an npm package, so nothing extra gets installed.
- **Rendering:** FL Studio's command line for every render, stems included. The app sets quality and "Split mixer tracks" in the registry right before each render and restores the user's values afterwards.
- **Tags:** handled automatically. The app picks the tag track and renders from temporary copies with it muted (WAV and stems, first) or on (MP3, second).
- **Video audio:** MP3, not AAC. If the source is already an MP3, its audio goes into the video unchanged; anything that needs encoding uses libmp3lame at 320 kbps.
- **Stems archive:** RAR with WinRAR's defaults (RAR5, normal compression). When WinRAR isn't installed, a ZIP made with PowerShell's built-in `Compress-Archive`, with file paths passed through environment variables, never in the command. Not Windows' `tar.exe`, which crashes (0xC0000005) on names like "café".
- **One tagged MP3:** the same `<project> TAGGED.mp3` goes to BeatStars and into the YouTube video.
- **BeatStars title:** `<Beat Name> [BUY 2, GET 1] - <Artist> Type Beat`, with every word of the beat name starting with a capital. Over BeatStars' 60 characters: `<Beat Name> [BUY 2 GET 1] <Artist's last name> Type Beat`. The app doesn't set genre, moods, tags, description or licenses.
- **Artist:** a default in Settings, changeable for one beat in the beat details. It goes into both titles.
- **YouTube API:** the official API, not browser automation.
- **YouTube title:** `[FREE] {artist} Type Beat - "{beatName}"`, with the beat name capitalized like BeatStars'. The template is changeable in Settings, and the title for one video in the beat details.
- **YouTube description:** a template in Settings (`DEFAULT_DESCRIPTION` in `src/shared/settings.ts`). `{beatStarsLink}` is the link from the BeatStars step; `{credits}` is `prod. <producer>`, or `prod. <producer> x <collab>` for a collab (` x ` between every name, as the file spells them). The producer name comes from Settings → YouTube (`producerName`, empty in a new install), and Run asks for it while the template uses `{credits}` (`creditsProblem`); `{key}` looks like the file names write it, `C#min` or `Cmaj`; `{bpm}` is the BPM.
- **YouTube tags, category and playlist:** YouTube Studio's upload defaults don't apply to API uploads. So the app copies these once from the channel's latest video into Settings (`videoDetails`) and sends them with every upload. It does this after the first Connect, and Settings' button copies them again. The latest video is the newest entry of the channel's uploads playlist (scheduled videos count). Its playlists are found by asking each of the channel's playlists whether it holds the video, since the API can't be asked the other way round.
- **YouTube publish time:** the daily time in Settings. The beat details show the date and time for one video, the next free day at the daily time, and both can be changed.
- **Logins:** BeatStars in the app's own Chrome profile, YouTube through Google's permission screen in the browser. No passwords stored or typed.
- **Tip jar:** a Ko-fi link (`lib/tipJar.ts`) that opens in the browser like every https link, so the app holds no payment code or keys, and nothing is locked behind a tip. Both places use `components/TipButton.tsx`, where a violet beast peeks up from the bottom and bobs to the beat, pops up with its mouth open on hover, and gulps when clicked. Settings → Tip jar (written up as a beat lease) always has it, in its compact size. Every run that ends with everything published shows it in Retry's place, until "Don't ask again" turns `askForTips` off.
- **License:** GPL-3.0-or-later (`LICENSE`), so shared and changed copies stay open source. The installer also carries FFmpeg's GPL build, and the README links its source.

## Design

- **Look:** "cartoon studio": sticker cards with thick ink outlines, hard offset shadows, uneven corners and slight tilts on an FL-style grid, with the 7 steps drawn as a game level. Four mascots (Keys, Subby, Tick, Spinz), one picked at random per run, hop at the beat's BPM. Dark (default) and light themes.
- **Title bar:** custom, with Windows keeping its own caption buttons (`titleBarOverlay`, 37 px tall over the 40 px bar, right 140 px reserved).
- **Tokens:** in `src/renderer/src/styles/tokens.css`. Brand colors are orange `#FF6500`, navy `#0B192C`, steel `#1E3E62` and black. Text on orange is navy, never white (white on orange is only 2.9:1).
- **Fonts and icons:** Fredoka (headings, numbers), Nunito (UI) and Caveat (handwritten notes), bundled from `@fontsource`. Icons are `lucide-react` 1.x, which has no brand logos.
- **Personality:** playful microcopy and easter eggs (logo ×5 bounces to the BPM, Konami code "producer mode", BPM 808 joke, after-3-AM moon once a beat is scheduled, publish celebration with confetti).
- **Performance:** animate only `transform` and `opacity`, pause everything while the window is hidden, honor reduced motion (OS setting or Settings → Motion), and keep errors and the BeatStars review calm and readable.
- **App icon:** Keys, the MIDI-controller mascot, for the window icon, the title bar's logo (26 px, 1 px below the middle), the `.exe` and the installer. Up to 48 px it's a bold drawing that fills the square, because the taskbar shows the 32 px picture shrunk to 24 px at 100% scaling. From 64 px up it's the detailed drawing.

## Releases

- `npm run dist` builds the app, then electron-builder (`electron-builder.yml`) packs it into `dist\type-beat-beast-<version>-setup.exe`: a one-click installer, no admin rights, into `%LOCALAPPDATA%\Programs\type-beat-beast`, with Start-menu and desktop shortcuts. It never uploads (`--publish never`). `dist\win-unpacked\` is the same app, runnable without installing. It reuses `node_modules\electron\dist` instead of downloading Electron again.
- Only `out\`, `resources\`, `package.json` and the production dependencies (`ffmpeg-static`, `playwright-core`) go in. The code sits in `resources\app.asar`, an archive Electron reads like a folder. Windows can't start an exe from inside it, so FFmpeg (and `resources\`) are unpacked to `app.asar.unpacked`, and `video.ts` points there.
- The installed app shares `%APPDATA%\Type Beat Beast` with the dev app. Uninstalling keeps that folder.
- It isn't code-signed, so a copy downloaded from GitHub gets Windows' SmartScreen warning (More info → Run anyway).
- To release: set the version (`npm version <x.y.z> --no-git-tag-version`), run `npm run dist`, commit and push, then GitHub → Releases → Draft a new release, with a new tag `v<x.y.z>` on main and the installer attached.

## Roadmap

Built, waiting to be confirmed on a real run:

- **Adding collaborators (`addCollaborators`):** clicks "Add collaborator", types the name at a typing pace, pauses, then clicks the first result. It never clicks a line about inviting by email or "no results", and it stops at the first surprise, leaving that collab and the rest to the user. A pick counts once the row shows the account's picture or name. The review shows "file name → the account picked" with Matched (`collabMatches`), Check or Add by hand. Each try saves the section's HTML to `beatstars-collabs.html`; remove that once this is confirmed.
- **Remembered collaborator usernames (Settings → Collabs, `collabAccountFor`):** for a remembered spelling, the app searches for the username and picks the result with exactly that @username. When none is listed, it leaves that collab to the user.
- **BeatStars without stems, and with "Reuse WAV".**
- **Tidy up:** moving the `.flp` and cover, and checking that the moved `.flp` still finds its samples.
- **History:** recording real runs.

To build:

- Queue several beats at once.
- Pick up a failed run after a restart. Retry only works while the app stays open.
- Move the Google app from "Testing" to "In production" so sign-ins stop expiring every 7 days. Publishing needs an app home page and a privacy-policy link on the Branding page, and uploading a logo would force Google's review.

## Code cleanup (deferred)

The code is in good shape, and these are tidy-ups for later. They aren't scheduled, so leave them until asked.

1. **Remove dead code:** `PLACEHOLDERS` (`src/shared/youtube.ts`) and the `tbcHop` animation (`styles/tokens.css`) are unused. `keyLabel` (`src/shared/parseBeatName.ts`) and `fromDayKey` (`src/shared/schedule.ts`) are only used by their own tests. Twelve exports in `src/main/beatstarsUpload.ts` aren't used outside that file.
2. **Rename `RealStep` to `RunStep`,** along with `REAL_STEPS`, `isRealStep` and `realStep`. The name dates from when some steps were demos.
3. **Merge repeated code:** error-message handling (9 places), `en-GB` date formatting (7), `(await loadSettings()) ?? DEFAULT_SETTINGS` (5, all in `run.ts`), the 18:00 publish-time fallback (3), and the identical button style in `Schedule.module.css` (`.button`) and `Settings.module.css` (`.browse`, `.action`).
4. **Split `Settings.tsx`:** one 528-line component holding 8 cards. Move it to `screens/settings/` with one file per card, like `screens/new-beat/`, and split `Settings.module.css` with it.
5. **Test the renderer's logic:** the renderer has no tests. Start with `guessTag` (`lib/beat.ts`) and the pipeline's reducer (`lib/pipeline.ts`).

Leave these as they are:

- **The flat `src/main`:** moving its modules would touch nearly every import for little gain.
- **No Prettier:** the style is already consistent, and reformatting would bury real changes in a huge diff.
- **`run.ts`:** it's long but cohesive, so split it only when queueing beats reshapes it. `cleanRunRequest` is the hardest part to read; rewrite it when its 125-track limit changes.
