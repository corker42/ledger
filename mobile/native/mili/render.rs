//! Stateless, bounded phrase synthesis over packaged mili-tts bilingual weights.
use chibi_core::gguf;
use chibi_tts::film::FilmAdapter;
use chibi_tts::model::{Model, Options};
use std::{ffi::c_void, ptr, slice};

unsafe extern "C" {
    fn ledger_pcm(env: *mut c_void, input: *const i16, len: usize) -> *mut c_void;
}

fn synthesize(trunk: &[u8], voice: &[u8], codes: &[u16], english: bool) -> Result<Vec<i16>, String> {
    let model = Model::new(&gguf::read(trunk)?)?;
    let film = FilmAdapter::new(&gguf::read(voice)?, &model.config)?;
    if model.config.sample_rate != 24_000.0 || model.config.symbols.len() != 111
        || codes.first() != Some(&16) || codes.last() != Some(&32) {
        return Err("Incompatible voice data".into());
    }
    // Lookup table packs the symbol id and the four-bit tone or stress in one short.
    let (ids, marks): (Vec<_>, Vec<_>) = codes.iter()
        .map(|&code| (usize::from(code >> 4), usize::from(code & 15))).unzip();
    let options = Options {
        voice: 0, speed: if english { 0.92 } else { 0.98 },
        pitch_shift: 0.0, pitch_range: 1.0, seed: 0,
    };
    let out = model.synthesize_with_film::<String>(
        &ids, &marks, &options, Some(&film), None, None, |timing| {
            let frames = timing.iter().try_fold(0_usize, |total, &n| total.checked_add(n));
            match frames {
                Some(1..=2800) => Ok(timing),
                _ => Err("Invalid duration".into()),
            }
        })?;
    if !out.audio.iter().all(|x| x.is_finite()) {
        return Err("Non-finite audio".into());
    }
    let peak = out.audio.iter().fold(0.99_f32, |p, v| p.max(v.abs()));
    let scale = 0.99 * i16::MAX as f32 / peak;
    Ok(out.audio.iter().map(|&v| (v * scale).round() as i16).collect())
}

/// # Safety
/// The JNI shim supplies non-null buffers, checked lengths and a live JNIEnv for
/// this thread. The model files are immutable APK assets. No pinned Java arrays.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ledger_render(
    env: *mut c_void, trunk: *const u8, size: usize, voice: *const u8, voice_size: usize,
    codes: *const u16, count: usize, english: u8,
) -> *mut c_void {
    if trunk.align_offset(4) != 0 || voice.align_offset(4) != 0 {
        return ptr::null_mut();
    }
    // SAFETY: the JNI call retains both direct buffers and its local token array.
    let result = unsafe {
        synthesize(slice::from_raw_parts(trunk, size), slice::from_raw_parts(voice, voice_size),
                   slice::from_raw_parts(codes, count), english != 0)
    };
    match result {
        // SAFETY: ledger_pcm copies the slice into a new Java short array synchronously.
        Ok(samples) => unsafe { ledger_pcm(env, samples.as_ptr(), samples.len()) },
        Err(_) => ptr::null_mut(),
    }
}
