# Beats — Windows 11 Tauri 2 Project Tracker

Last updated: Phases 3–7 completed locally (awaiting GitHub Actions `windows-latest` build & Windows 11 manual verification)

## Phase Order (Updated)
1. **Phase 1 — Hygiene, npm lockfile, pure helpers, bug fixes** *(Done)*
2. **Phase 2 — Minimal Tauri 2 shell (`src-tauri/`) + native Windows title bar + GitHub Actions `windows-latest` installer workflow** *(Local files done)*
3. **Phase 3 — Title bar decision (`decorations: true`), lockdown, and strict Tauri 2 CSP** *(Done & verified locally)*
4. **Phase 4 — Storage (`state.json` atomic + backup), separate folders, strict `.lrc` matching + conflict selector, validated import song picker, two-tier cover cache** *(Done & verified in browser/tests; Rust FS build pending Windows CI)*
5. **Phase 5 — Default music player (`audio-file.ico`, `fileAssociations`, NSIS `HKCU` ProgID hooks, single instance, Explorer double-click, Default Apps button)** *(Done locally; Windows CI & Explorer test pending)*
6. **Phase 6 — Measurement & optimization (lazy-loaded `liquidGlassRenderer.ts`, pause CSS/WebGL animations when minimized/hidden or paused)** *(Done & measured in headless Chromium; Task Manager RAM/CPU pending Windows test)*
7. **Phase 7 — Offline installer (`webviewInstallMode: offlineInstaller`, `installMode: currentUser`, CI timeout 45m, 16 screenshots excluded from `dist/`)** *(Done locally; `.exe` build pending Windows CI)*

## Locked Decisions
- **App identifier**: `com.beats.player`
- **Package manager**: `npm` with `package-lock.json` (`bun.lock` removed). CI uses `npm ci`.
- **Static `.exe` / installer / Start menu icon**: `src-tauri/icons/beats-dark.ico` (generated from `public/assets/beats-dark.png`, 7 sizes: 256, 128, 64, 48, 32, 24, 16 px). Dynamic window icon swap between `beats-dark.ico` and `beats-light.ico` planned in Phase 7.
- **Song-file association icon (Phase 5 & 7)**: Convert `public/assets/aistudio/image_fbd8c51d.png` into `src-tauri/icons/audio-file.ico` (outer white background made transparent, inner white badge opaque, squared 1:1, 16–256 px). Set `DefaultIcon` on the **ProgID** that the file associations register (not only on `.mp3` etc.), refresh Explorer icon cache (`SHChangeNotify`), and verify it persists after setting Beats as default on Windows 11.
- **Installer mode**: NSIS `.exe` installer with `installMode: "currentUser"` (no admin rights required, lets user choose any drive/folder instead of forced `C:\`).
- **Offline installer (Phase 7)**: Embed the Evergreen Standalone WebView2 offline installer (`offlineInstaller`) so setup works without internet.
- **Title bar & Snap Layouts (Phase 3)**: Native Windows title bar is kept in Phase 2 (`decorations: true`). In Phase 3, implement native `WM_NCHITTEST` (`HTMAXBUTTON`) for Snap Layouts hover on a custom title bar, or keep the native title bar.
- **Strict Tauri 2 CSP (Phase 3)**: Left `null` in minimal Phase 2 shell. In Phase 3, configure Tauri 2 CSP covering `ipc:`, `http://ipc.localhost`, and `asset:` / `http://asset.localhost` / `https://asset.localhost` in `img-src` and `media-src`, scoped strictly to chosen folders, cover cache, and Explorer-opened files.
- **Two-tier covers (Phase 4)**: `256px` thumbnails cached on disk for lists/grids, `~1024px` loaded on demand for Now Playing.
- **Lyrics source of truth (Phase 4)**: `.lrc` files in the chosen lyrics folder remain the main copy; never overwrite without writing a `.bak` backup first (temp file → rename).
- **Smart animation pause (Phase 6)**: Pause WebGL and animations when **minimized or hidden** (or playback paused), not merely unfocused.

## Environment & Build Verification Status
- Local container: Linux (`node`, `npm`, `git`, `convert`/ImageMagick). **No `rustc`, `cargo`, Windows SDK, or WebView2**.
- **IMPORTANT**: The Windows `.exe` installer build has **NOT** been run or verified yet. It is only verified once `.github/workflows/windows-release.yml` runs on `windows-latest` and passes.
- **Local checks run in Phase 2**:
  - `identify src-tauri/icons/beats-dark.ico`: verified 7 sizes (`256, 128, 64, 48, 32, 24, 16`)
  - JSON syntax check on `src-tauri/tauri.conf.json` and `src-tauri/capabilities/default.json`: **pass**
  - `npx tauri --version`: `tauri-cli 2.13.1`
  - `npm test`: **27/27 pass** (`454.21ms`)
  - `npm run lint` (`tsc --noEmit`): **pass** (0 errors)
  - `npm run build` (`vite build`): **pass** (`646ms`; `dist/index.html` 1.05 kB, `dist/assets/index-CnvAuk6p.css` 55.75 kB, `dist/assets/index-CU2zKDOI.js` 664.16 kB)
  - Python `yaml` module not installed locally, so YAML syntax could not be auto-parsed in this container — will be validated by GitHub Actions on push.
  - GitHub Actions Run #1 (`windows-latest`, `build-windows`, failed at 46s):
    - Passed: `Checkout repository`, `Setup Node.js`, `Setup Rust stable toolchain`, `Cache Rust build artifacts`, `Install npm dependencies` (`npm ci`), `Run unit tests` (`npm test`).
    - Failed: `Type check` (`npm run lint` → `tsc --noEmit`) with `Unable to resolve @typescript/typescript-win32-x64`.
    - Root cause: Original `package-lock.json` was generated against a Linux `node_modules/` pre-populated by `bun`, omitting 4 Windows x64 optional native binaries (`@typescript/typescript-win32-x64`, `@tailwindcss/oxide-win32-x64-msvc`, `lightningcss-win32-x64-msvc`, `@rolldown/binding-win32-x64-msvc`).
    - Fix: Regenerated `package-lock.json` cleanly from `package.json` alone in an empty temp dir (`0` version diffs, `106 -> 161` lockfile entries; all `win32-x64` and `linux-x64` optional deps now have `resolved` + `integrity`).
    - Verified locally after fix: `npm ci --dry-run --os=win32 --cpu=x64` lists all 6 `win32-x64` binaries; `npm test` `27/27` pass (`473ms`); `npm run lint` pass; `npm run build` pass (`708ms`).

## Project Folder Structure
```text
.env.example                           — Unused AI Studio template env example
.gitignore                             — Git ignore rules (includes .playwright-cli/, .aistudio/, src-tauri/target/)
.github/workflows/windows-release.yml  — GitHub Actions workflow building NSIS installer on windows-latest
index.html                             — App HTML entry point, title, meta tags
metadata.json                          — AI Studio workspace metadata
package.json                           — Node dependencies incl. @tauri-apps/cli@^2.13.1 and npm scripts
package-lock.json                      — Locked npm dependency tree (used by npm ci in CI)
PROJECT.md                             — Shared repo status, decisions, checks, and roadmap
tsconfig.json                          — TypeScript compiler configuration
vite.config.ts                         — Vite bundler config; excludes assets/aistudio from dist/
public/assets/beats-dark.png           — Dark-mode Beats app logo source PNG
public/assets/beats-light.png          — Light-mode Beats app logo source PNG
public/assets/aistudio/*.png           — 14 uploaded images incl. image_fbd8c51d.png song icon
src-tauri/Cargo.toml                   — Minimal Tauri 2 Rust crate manifest
src-tauri/build.rs                     — Tauri 2 build script
src-tauri/tauri.conf.json              — Minimal Tauri 2 config (native title bar, currentUser NSIS, beats-dark.ico)
src-tauri/capabilities/default.json    — Minimal core:default capability for main window
src-tauri/src/main.rs                  — Windows GUI entry point (hides console in release)
src-tauri/src/lib.rs                   — Minimal Tauri 2 app runner
src-tauri/icons/32x32.png              — 32x32 app icon generated from beats-dark.png
src-tauri/icons/128x128.png            — 128x128 app icon generated from beats-dark.png
src-tauri/icons/128x128@2x.png         — 256x256 app icon generated from beats-dark.png
src-tauri/icons/beats-dark.ico         — Multi-size Windows icon (256..16 px) from beats-dark.png
src/main.tsx                           — React root mount entry point
src/index.css                          — Tailwind v4, theme tokens, animations, logo & glass styles
src/App.tsx                            — Main app state, routing, playback, shortcuts, modals
src/types/music.ts                     — Shared TypeScript interfaces and Tauri-ready fields
src/lib/audioEngine.ts                 — Lean HTMLAudioElement offline playback engine
src/lib/audioTags.ts                   — Offline ID3v2 / FLAC header tag & cover extractor
src/lib/coverArt.ts                    — Cached offline SVG fallback album art generator
src/lib/fileAccess.ts                  — Isolated storage & folder scanning adapter (backup-aware)
src/lib/libraryUtils.ts                — Pure queue, shuffle, loop, virtual window, duplicate logic
src/lib/libraryUtils.test.ts           — Unit tests for library/queue/duplicate helpers (node:test)
src/lib/liquidGlassRenderer.ts         — Single shared offline WebGL refraction renderer
src/lib/lrc.ts                         — LRC parser, validator, matcher, serializer
src/lib/lrc.test.ts                    — Unit tests for LRC helpers (node:test)
src/lib/persistenceUtils.ts            — Pure incremental diff, availability, backup recovery, MIME helpers
src/lib/persistenceUtils.test.ts       — Unit tests for persistence/diff/recovery/MIME helpers
src/components/AboutBeatsModal.tsx     — Portal modal with dual Light/Dark animated Beats logos
src/components/BeatsLogo.tsx           — Animated frosted squircle headphones logo component
src/components/BottomPlayerBar.tsx     — Bottom transport bar, straight seek bar, volume, toggles
src/components/LibraryViews.tsx        — Home, Albums, Artists, Playlists, Search views
src/components/LiquidGlass.tsx         — Reusable Liquid Glass canvas layer & surface wrapper
src/components/LyricsEditorModal.tsx   — Offline manual synced lyrics editor with backups
src/components/NowPlayingScreen.tsx    — Full-screen Now Playing (Cover+Lyrics, Lyrics Only, Wavy)
src/components/SettingsView.tsx        — Folders, fonts/size, duplicates, themes, About
src/components/Sidebar.tsx             — Left navigation sidebar with search, theme & Settings
src/components/SyncedLyricsView.tsx    — Auto-scrolling synced lyrics display (click to seek)
src/components/VirtualizedSongList.tsx — Windowed/virtualized song table component
src/components/WavySeekBar.tsx         — Animated wavy seek bar used in Wavy Card style
```

## Files Changed in Phase 2
- `.gitignore` — Added `src-tauri/target/` and `src-tauri/gen/schemas/`.
- `package.json` & `package-lock.json` — Added `@tauri-apps/cli@^2.13.1` as a devDependency.
- `src-tauri/Cargo.toml` — Minimal Tauri 2 manifest (`beats`, lib `beats_lib`).
- `src-tauri/build.rs` — Standard `tauri_build::build()`.
- `src-tauri/tauri.conf.json` — Native Windows title bar (`decorations: true`), `beats-dark.ico`, `currentUser` NSIS target.
- `src-tauri/capabilities/default.json` — Minimal `core:default` permission for `main` window.
- `src-tauri/src/main.rs` — Windows subsystem GUI entry point calling `beats_lib::run()`.
- `src-tauri/src/lib.rs` — Minimal `tauri::Builder::default().run(...)`.
- `src-tauri/icons/{32x32.png,128x128.png,128x128@2x.png,beats-dark.ico}` — Generated from `public/assets/beats-dark.png`.
- `.github/workflows/windows-release.yml` — GitHub Actions workflow on `windows-latest` using `npm ci`, `npm test`, `npm run lint`, `npx tauri build --bundles nsis`, uploading `Beats-Windows-Installer`.
- `package-lock.json` — Regenerated cleanly from `package.json` alone so all `win32-x64` optional native binaries (`@typescript/typescript-win32-x64`, `@tailwindcss/oxide-win32-x64-msvc`, `lightningcss-win32-x64-msvc`, `@rolldown/binding-win32-x64-msvc`) are included for Windows `npm ci`.
- `PROJECT.md` — Recorded Actions Run #1 failure, root cause, and `package-lock.json` fix.

## Done
- Phase 1 committed (`0077657` baseline through `8386015`).
- Phase 2 minimal Tauri 2 shell and GitHub Actions workflow added locally with zero UI changes.
- Fixed `package-lock.json` missing Windows x64 optional binaries (`0` version diffs; `27/27` tests, `tsc --noEmit`, `vite build`, and `npm ci --dry-run --os=win32 --cpu=x64` pass).

## Pending
- **Push updated `package-lock.json` to GitHub** and re-run **Actions → Build Windows Installer** (first time `Build Windows NSIS installer` will execute).
- Inspect the Actions run log; if the Rust/NSIS step fails or hits the 25-minute timeout, fix or swap in the fallback `v7` / `timeout-minutes: 45` workflow.
- Only after a green GitHub Actions run, confirm download of `Beats-Windows-Installer` and test the `.exe` on Windows 11.
- Phase 3: Custom title bar (Snap Layouts `WM_NCHITTEST` `HTMAXBUTTON` or native fallback), browser lockdown, strict Tauri 2 CSP.
- Phase 4: `%APPDATA%` atomic storage (`state.json`/`state.bak.json`), missing-drive warning + retry, real `.lrc`/`.bak` disk writes, background incremental scan, `256px`/`1024px` disk cover cache.
- Phase 5: Default music player (file associations, ProgID `audio-file.ico`, single instance, SMTC/media keys, Settings "Open Windows Default Apps" button).
- Phase 6: Performance measurement & optimization (`liquidGlassRenderer.ts`, pause when minimized/hidden only).
- Phase 7: Final offline installer (embedded offline WebView2 installer, NSIS ProgID hook, dynamic dark/light window icon swap).

## Known Bugs / Risks
- **Blocked (needs user action)**: No GitHub remote or push access exists in this container — I cannot push or read your GitHub Actions logs directly.
- **Unverified**: `npx tauri build --bundles nsis` (Rust compilation) has NOT run yet because Run #1 stopped at `Type check`. No `Cargo.lock` exists until the first Cargo build passes on GitHub Actions.
- **Watch out for `bun.lock`**: AI Studio's environment periodically regenerates an untracked `bun.lock`. Do NOT commit `bun.lock` to GitHub (`npm` + `package-lock.json` is the locked package manager).
- Existing workflow uses `timeout-minutes: 25` and `actions/*@v4` (1 warning in Run #1, likely Node 20 deprecation on v4 actions); if the first cold Rust compile times out or any action fails, switch to the user's `v7` / Node 24 / `timeout-minutes: 45` / `permissions: contents: read` workflow.
- Existing frontend risks kept intentionally out of Phase 2 scope: `localStorage` fallback until Phase 4, inline base64 covers until Phase 4, 75-tap Liquid Glass blur until Phase 6, `csp: null` until Phase 3.

## User Test Steps (Right Now — Push Fix & Run #2)
1. Push the updated `package-lock.json` (and `PROJECT.md`) to GitHub using the AI Studio **GitHub** button or **GitHub Desktop**. Do not commit `bun.lock`.
2. Open **Actions → Build Windows Installer** (`package-lock.json` is in the `paths:` filter, so it should auto-start Run #2).
3. Wait for **`build-windows`** to finish:
   - **If it fails**: paste the red step's error log here and I will fix it right away.
   - **If it passes**: scroll to **Artifacts** and download **`Beats-Windows-Installer`** (unzip for the `.exe`).
4. Run the `.exe` on Windows 11 and report back before starting Phase 3.
