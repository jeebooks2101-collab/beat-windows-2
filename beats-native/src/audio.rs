use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink, Player, Source};
use std::fs::File;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Native offline audio playback engine backed by rodio 0.23 (Symphonia 0.6 + cpal 0.18).
/// Zero network code. Supported formats: mp3, flac, wav, ogg (vorbis), m4a (aac).
/// Opus is NOT supported yet without an external libopus decoder/adapter.
pub struct AudioEngine {
    /// Kept alive for the lifetime of the engine; dropping it closes the OS audio stream.
    _sink_handle: MixerDeviceSink,
    player: Player,
    current_path: Option<PathBuf>,
    duration: Duration,
    has_track: bool,
    was_playing: bool,
    volume: f32,
}

impl AudioEngine {
    /// Opens the default OS audio output device.
    pub fn new(initial_volume: f32) -> Result<Self, String> {
        let mut sink_handle = DeviceSinkBuilder::open_default_sink()
            .map_err(|e| format!("Could not open audio output device: {e}"))?;
        // Avoid noisy stderr logs on clean application exit.
        sink_handle.log_on_drop(false);

        let player = Player::connect_new(&sink_handle.mixer());
        let vol = initial_volume.clamp(0.0, 1.0);
        player.set_volume(vol);

        Ok(Self {
            _sink_handle: sink_handle,
            player,
            current_path: None,
            duration: Duration::ZERO,
            has_track: false,
            was_playing: false,
            volume: vol,
        })
    }

    /// Loads and starts playing a local audio file from disk.
    pub fn load_and_play(&mut self, path: &Path) -> Result<Duration, String> {
        let source = open_decoder(path)?;
        let total = source.total_duration().unwrap_or(Duration::ZERO);

        self.player.clear();
        self.player.set_volume(self.volume);
        self.player.append(source);
        self.player.play();

        self.current_path = Some(path.to_path_buf());
        self.duration = total;
        self.has_track = true;
        self.was_playing = true;

        Ok(total)
    }

    /// Toggles between playing and paused. Replays the loaded file from the start if it finished.
    /// Returns the new `is_playing` state.
    pub fn toggle_play(&mut self) -> Result<bool, String> {
        if !self.has_track {
            return Ok(false);
        }

        if self.player.empty() {
            if let Some(path) = self.current_path.clone() {
                self.load_and_play(&path)?;
                return Ok(true);
            }
            return Ok(false);
        }

        if self.player.is_paused() {
            self.player.play();
            self.was_playing = true;
            Ok(true)
        } else {
            self.player.pause();
            self.was_playing = false;
            Ok(false)
        }
    }

    /// Stops playback and resets elapsed position to 0.
    pub fn stop(&mut self) {
        self.player.clear();
        self.was_playing = false;
    }

    /// Seeks to `target_secs` in the active track.
    pub fn seek(&self, target_secs: f32) -> Result<(), String> {
        if !self.has_track || self.player.empty() {
            return Ok(());
        }
        let max_secs = self.duration.as_secs_f32();
        let clamped = if max_secs > 0.0 {
            target_secs.clamp(0.0, max_secs)
        } else {
            target_secs.max(0.0)
        };
        self.player
            .try_seek(Duration::from_secs_f32(clamped))
            .map_err(|e| format!("Seek not supported for this file: {e}"))
    }

    /// Sets playback volume in range `0.0..=1.0`.
    pub fn set_volume(&mut self, vol: f32) {
        let clamped = vol.clamp(0.0, 1.0);
        self.volume = clamped;
        self.player.set_volume(clamped);
    }

    pub fn position(&self) -> Duration {
        if self.player.empty() {
            Duration::ZERO
        } else {
            self.player.get_pos()
        }
    }

    pub fn duration(&self) -> Duration {
        self.duration
    }

    pub fn is_playing(&self) -> bool {
        self.has_track && !self.player.empty() && !self.player.is_paused()
    }

    /// Returns `true` once when the active track finishes naturally.
    pub fn take_track_ended(&mut self) -> bool {
        if self.was_playing && self.player.empty() {
            self.was_playing = false;
            true
        } else {
            false
        }
    }
}

/// Checks if a file extension is explicitly unsupported in Milestone 1.
pub fn is_opus_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("opus"))
        .unwrap_or(false)
}

/// Opens a seekable `rodio::Decoder` for a local file.
/// Explicitly rejects `.opus` because Symphonia 0.6.1 does not ship a built-in Opus decoder.
pub fn open_decoder(path: &Path) -> Result<Decoder<File>, String> {
    if is_opus_path(path) {
        return Err(
            "Opus playback is not supported yet (requires libopus or symphonia-adapter-libopus)."
                .to_string(),
        );
    }

    let file = File::open(path).map_err(|e| format!("Could not open file: {e}"))?;
    let byte_len = file
        .metadata()
        .map_err(|e| format!("Could not read file metadata: {e}"))?
        .len();

    Decoder::builder()
        .with_data(file)
        .with_byte_len(byte_len)
        .with_seekable(true)
        .build()
        .map_err(|e| format!("Unsupported or unreadable audio file: {e}"))
}

/// Formats seconds as `mm:ss`.
pub fn format_duration(seconds: f32) -> String {
    let total = seconds.max(0.0).floor() as u64;
    let mins = total / 60;
    let secs = total % 60;
    format!("{mins:02}:{secs:02}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn manifest_dir() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
    }

    fn assert_decodes_samples(path: &Path, label: &str) {
        let mut decoder =
            open_decoder(path).unwrap_or_else(|e| panic!("{label} failed to open: {e}"));
        let sample_count = (&mut decoder).take(256).count();
        assert!(
            sample_count > 0,
            "{label} opened but yielded zero decoded samples"
        );
    }

    #[test]
    fn decodes_mp3_fixture() {
        let p = manifest_dir().join("tests/fixtures/01 - Alpha Tone.mp3");
        assert_decodes_samples(&p, "mp3");
    }

    #[test]
    fn decodes_flac_fixture() {
        let p = manifest_dir().join("tests/fixtures/02 - Deep Nested.flac");
        assert_decodes_samples(&p, "flac");
    }

    #[test]
    fn decodes_wav_fixture() {
        let p = manifest_dir().join("tests/fixtures/05 - Tiny Wave.wav");
        assert_decodes_samples(&p, "wav");
    }

    #[test]
    fn decodes_ogg_vorbis_fixture() {
        let p = manifest_dir().join("tests/fixtures/04 - Sample Ogg.ogg");
        assert_decodes_samples(&p, "ogg");
    }

    #[test]
    fn decodes_m4a_aac_fixture() {
        let p = manifest_dir().join("tests/fixtures/06 - Sample AAC.m4a");
        assert_decodes_samples(&p, "m4a");
    }

    #[test]
    fn reports_opus_as_not_supported_yet() {
        let p = manifest_dir().join("tests/fixtures/07 - Sample Opus.opus");
        let err = open_decoder(&p)
            .err()
            .expect("opus should report not supported yet");
        assert!(
            err.to_lowercase().contains("not supported yet"),
            "unexpected opus error message: {err}"
        );
    }

    #[test]
    fn formats_durations_cleanly() {
        assert_eq!(format_duration(0.0), "00:00");
        assert_eq!(format_duration(65.9), "01:05");
        assert_eq!(format_duration(-3.0), "00:00");
    }
}
