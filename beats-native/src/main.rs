#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audio;

use audio::{format_duration, AudioEngine};
use rfd::FileDialog;
use slint::{ComponentHandle, Timer, TimerMode};
use std::cell::RefCell;
use std::rc::Rc;
use std::time::Duration;

slint::include_modules!();

fn main() -> Result<(), slint::PlatformError> {
    let ui = MainWindow::new()?;
    let initial_volume = 0.72_f32;

    ui.set_volume(initial_volume);
    ui.set_volume_label(format!("{}%", (initial_volume * 100.0).round() as u32).into());

    let engine: Rc<RefCell<Option<AudioEngine>>> = match AudioEngine::new(initial_volume) {
        Ok(eng) => Rc::new(RefCell::new(Some(eng))),
        Err(err) => {
            ui.set_error_text(err.into());
            Rc::new(RefCell::new(None))
        }
    };

    // Lightweight 200ms timer polling elapsed time and end-of-track while playing.
    // Stopped immediately when idle or paused to keep idle CPU near 0%.
    let timer = Rc::new(Timer::default());

    let start_poll = {
        let timer = Rc::clone(&timer);
        let engine = Rc::clone(&engine);
        let ui_weak = ui.as_weak();
        move || {
            let engine = Rc::clone(&engine);
            let ui_weak = ui_weak.clone();
            let timer_ref = Rc::clone(&timer);
            timer.start(TimerMode::Repeated, Duration::from_millis(200), move || {
                let Some(ui) = ui_weak.upgrade() else {
                    timer_ref.stop();
                    return;
                };
                let mut eng_borrow = engine.borrow_mut();
                let Some(eng) = eng_borrow.as_mut() else {
                    timer_ref.stop();
                    return;
                };

                if eng.take_track_ended() {
                    ui.set_is_playing(false);
                    ui.set_elapsed_secs(0.0);
                    ui.set_elapsed_label("00:00".into());
                    ui.set_status_text("Finished — press Play to replay".into());
                    timer_ref.stop();
                    return;
                }

                if eng.is_playing() {
                    let pos = eng.position().as_secs_f32();
                    ui.set_elapsed_secs(pos);
                    ui.set_elapsed_label(format_duration(pos).into());
                } else {
                    timer_ref.stop();
                }
            });
        }
    };

    // Open native audio file dialog
    {
        let engine = Rc::clone(&engine);
        let ui_weak = ui.as_weak();
        let start_poll = start_poll.clone();
        ui.on_open_file(move || {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let picked = FileDialog::new()
                .set_title("Open Audio File")
                .add_filter(
                    "Audio Files",
                    &["mp3", "flac", "wav", "ogg", "m4a", "opus"],
                )
                .pick_file();

            let Some(path) = picked else {
                return;
            };

            let display_name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| path.to_string_lossy().to_string());
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("unknown")
                .to_ascii_uppercase();

            let mut eng_borrow = engine.borrow_mut();
            let Some(eng) = eng_borrow.as_mut() else {
                ui.set_error_text("Audio output device is not available.".into());
                return;
            };

            match eng.load_and_play(&path) {
                Ok(total) => {
                    let secs = total.as_secs_f32();
                    ui.set_file_name(display_name.into());
                    ui.set_status_text(format!("Playing · {ext}").into());
                    ui.set_error_text("".into());
                    ui.set_has_track(true);
                    ui.set_is_playing(true);
                    ui.set_elapsed_secs(0.0);
                    ui.set_elapsed_label("00:00".into());
                    ui.set_duration_secs(secs);
                    ui.set_duration_label(format_duration(secs).into());
                    drop(eng_borrow);
                    start_poll();
                }
                Err(err) => {
                    ui.set_file_name(display_name.into());
                    ui.set_status_text(format!("Could not play · {ext}").into());
                    ui.set_error_text(err.into());
                    ui.set_has_track(false);
                    ui.set_is_playing(false);
                }
            }
        });
    }

    // Play / Pause
    {
        let engine = Rc::clone(&engine);
        let ui_weak = ui.as_weak();
        let timer = Rc::clone(&timer);
        let start_poll = start_poll.clone();
        ui.on_toggle_play(move || {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let mut eng_borrow = engine.borrow_mut();
            let Some(eng) = eng_borrow.as_mut() else {
                return;
            };
            match eng.toggle_play() {
                Ok(playing) => {
                    ui.set_is_playing(playing);
                    ui.set_error_text("".into());
                    ui.set_status_text(if playing { "Playing" } else { "Paused" }.into());
                    drop(eng_borrow);
                    if playing {
                        start_poll();
                    } else {
                        timer.stop();
                    }
                }
                Err(err) => {
                    ui.set_error_text(err.into());
                }
            }
        });
    }

    // Stop
    {
        let engine = Rc::clone(&engine);
        let ui_weak = ui.as_weak();
        let timer = Rc::clone(&timer);
        ui.on_stop_playback(move || {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            if let Some(eng) = engine.borrow_mut().as_mut() {
                eng.stop();
            }
            timer.stop();
            ui.set_is_playing(false);
            ui.set_elapsed_secs(0.0);
            ui.set_elapsed_label("00:00".into());
            ui.set_status_text("Stopped — press Play to restart".into());
        });
    }

    // Seek
    {
        let engine = Rc::clone(&engine);
        let ui_weak = ui.as_weak();
        ui.on_seek_to(move |target_secs| {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let eng_borrow = engine.borrow();
            let Some(eng) = eng_borrow.as_ref() else {
                return;
            };
            if let Err(err) = eng.seek(target_secs) {
                ui.set_error_text(err.into());
            } else {
                ui.set_elapsed_secs(target_secs);
                ui.set_elapsed_label(format_duration(target_secs).into());
                ui.set_error_text("".into());
            }
        });
    }

    // Volume
    {
        let engine = Rc::clone(&engine);
        let ui_weak = ui.as_weak();
        ui.on_set_volume(move |val| {
            let clamped = val.clamp(0.0, 1.0);
            if let Some(eng) = engine.borrow_mut().as_mut() {
                eng.set_volume(clamped);
            }
            if let Some(ui) = ui_weak.upgrade() {
                ui.set_volume(clamped);
                ui.set_volume_label(format!("{}%", (clamped * 100.0).round() as u32).into());
            }
        });
    }

    ui.run()
}
