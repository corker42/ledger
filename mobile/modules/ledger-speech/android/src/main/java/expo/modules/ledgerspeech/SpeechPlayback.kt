package expo.modules.ledgerspeech

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.SystemClock
import kotlinx.coroutines.*

internal class NoAudioFocus : Exception()
internal class MutedAudio : Exception()

/** One foreground utterance, one audio focus request. Interruptions never auto-resume. */
internal class SpeechPlayback(private val context: Context, val ticket: Int) {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .apply { if (Build.VERSION.SDK_INT >= 29) setAllowedCapturePolicy(AudioAttributes.ALLOW_CAPTURE_BY_NONE) }
    .build()
  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    if (change < 0) stop()
  }
  private var hasFocus = false
  private var request: AudioFocusRequest? = null
  private var track: AudioTrack? = null
  var job: Job? = null

  @Suppress("DEPRECATION")
  private fun prepare() {
    if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) throw MutedAudio()
    val gain = AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
    val result = if (Build.VERSION.SDK_INT >= 26) {
      val req = AudioFocusRequest.Builder(gain).setAudioAttributes(attributes)
        .setWillPauseWhenDucked(true).setOnAudioFocusChangeListener(focusListener).build()
      request = req
      audio.requestAudioFocus(req)
    } else audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, gain)
    hasFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    if (!hasFocus) throw NoAudioFocus()
  }

  private fun openTrack(): AudioTrack {
    val rate = MiliEngine.RATE
    val mono = AudioFormat.CHANNEL_OUT_MONO
    val pcm = AudioFormat.ENCODING_PCM_16BIT
    val min = AudioTrack.getMinBufferSize(rate, mono, pcm)
    check(min > 0)
    return AudioTrack.Builder().setAudioAttributes(attributes)
      .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setChannelMask(mono).setEncoding(pcm).build())
      .setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(maxOf(min * 2, rate / 2)).build()
      .also { track = it; check(it.state == AudioTrack.STATE_INITIALIZED) }
  }

  suspend fun play(worker: CoroutineDispatcher, voice: String, english: Boolean, payload: String, valid: () -> Boolean) {
    prepare()
    val (lines, engine) = withContext(worker) {
      MiliEngine.decode(payload) to MiliEngine(context.assets, voice, english)
    }
    val player = openTrack()
    var total = 0
    coroutineScope {
      // Keep at most one sentence ahead. A blocking audio write never holds the synthesis worker.
      fun generate(index: Int) = async(worker) {
        if (!valid()) throw CancellationException()
        engine.samples(lines[index])
      }
      var next = generate(0)
      for (index in lines.indices) {
        val samples = next.await()
        if (!valid()) throw CancellationException()
        if (index == 0) player.play()
        if (index != lines.lastIndex) next = generate(index + 1)
        val gap = if (index == lines.lastIndex) 0 else MiliEngine.RATE / 6
        withContext(Dispatchers.IO) {
          val buffer = if (gap == 0) samples else samples.copyOf(samples.size + gap)
          var at = 0
          while (at < buffer.size) {
            ensureActive()
            if (!valid()) throw CancellationException()
            val wrote = player.write(buffer, at, minOf(2048, buffer.size - at), AudioTrack.WRITE_BLOCKING)
            ensureActive()
            check(wrote > 0)
            at += wrote
          }
        }
        total += samples.size + gap
      }
    }
    val deadline = SystemClock.elapsedRealtime() + 2500
    while (player.playbackHeadPosition < total) {
      if (!valid()) throw CancellationException()
      check(SystemClock.elapsedRealtime() < deadline)
      delay(20)
    }
    delay(65)
  }

  fun stop() {
    job?.cancel()
    // Pause unblocks a concurrent blocking write. Only release after it has returned.
    track?.let { player ->
      if (player.state == AudioTrack.STATE_INITIALIZED) { player.pause(); player.flush() }
    }
    relinquish()
  }

  @Suppress("DEPRECATION")
  private fun relinquish() {
    if (!hasFocus) return
    hasFocus = false
    if (Build.VERSION.SDK_INT >= 26) request?.let { audio.abandonAudioFocusRequest(it) }
    else audio.abandonAudioFocus(focusListener)
  }

  fun release() {
    track?.release()
    track = null
    job = null
    relinquish()
  }
}
