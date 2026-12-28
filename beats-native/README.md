# Beats Native (Rust + Slint) — Milestone 1

Playback prototype for Beats ported off WebView2/React onto native Rust + Slint. Zero network code, no .NET, no WebView2, no browser engine.

## Requirements
- Rust stable **>= 1.95** (required by `slint =1.19.1`)
- Windows 11 (or Linux with `libasound2-dev`, `libfontconfig1-dev`, `libxkbcommon-dev`)

## Build & Test Commands
```bash
cd beats-native
cargo test
cargo build --release
```
Release binary (Windows): `beats-native/target/release/beats-native.exe`

## Formats (Milestone 1)
- **Supported via `rodio 0.23.0` + `symphonia 0.6.1`**: `mp3`, `flac`, `wav`, `ogg` (Vorbis), `m4a` (AAC).
- **Opus (`.opus`)**: **Not supported yet.** Symphonia 0.6.1 has no built-in Opus decoder. Options for a later milestone:
  1. `symphonia-adapter-libopus 0.3.0` (`MIT OR Apache-2.0`) — plugs into Symphonia, links C `libopus` (needs CMake/MSVC build step on Windows).
  2. `opus 0.4.0` (`MIT/Apache-2.0`) or `audiopus 0.2.0` (`ISC`) + `ogg 0.9.2` (`BSD-3-Clause`) — manual Ogg demux + C `libopus`.

## Direct Dependency Licenses
- `slint =1.19.1` / `slint-build =1.19.1`: `GPL-3.0-only OR LicenseRef-Slint-Royalty-free-2.0 OR LicenseRef-Slint-Software-3.0`
  - Using **Royalty-free Desktop License 2.0** (free for personal/proprietary desktop apps) requires showing the `AboutSlint` widget in an easily reachable **About** screen/dialog (included in `ui/main.slint`) OR placing the Slint badge on a public download webpage.
- `rodio =0.23.0`: `MIT OR Apache-2.0`
- `symphonia =0.6.1` (via `rodio`): `MPL-2.0`
- `cpal =0.18.2` (via `rodio`): `Apache-2.0`
- `rfd =0.18.0`: `MIT`

## Windows 11 Task Manager Measurement Steps
1. Build `target\release\beats-native.exe` and close any dev terminals/debuggers.
2. Launch `beats-native.exe`.
3. Open **Task Manager** (`Ctrl+Shift+Esc`) → **Details** tab → right-click column headers → **Select columns** → check **Memory (active private working set)** and **Working set (memory)**.
4. Record **Idle** RAM (no file loaded, wait 10 seconds).
5. Click **Open Audio File**, pick an `.mp3` / `.flac` / `.m4a` / `.ogg` / `.wav`, and wait 10 seconds while playing. Record **Playing** RAM.
6. Pause and record **Paused** RAM. Minimize and wait 10 seconds; record **Minimised** RAM.
7. Check `.exe` size in PowerShell: `(Get-Item target\release\beats-native.exe).Length / 1MB`.
