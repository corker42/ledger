package expo.modules.ledgerspeech

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.*
import java.util.concurrent.atomic.AtomicInteger

/**
 * The ticket is reserved synchronously by JS. A stop invalidates queued calls, including
 * one still crossing the Expo bridge. All AudioTrack lifecycle operations run on main.
 */
class LedgerSpeechModule : Module() {
  private val epoch = AtomicInteger()
  private val main = Handler(Looper.getMainLooper())
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private val worker = Dispatchers.IO.limitedParallelism(1)
  private var playing: SpeechPlayback? = null
  @Volatile private var foreground = true
  @Volatile private var closed = false

  private var receiverContext: Context? = null
  private val interruptions = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) { stopAll() }
  }

  // Install once, on first tap, before JS can suspend to read the preferred voice.
  @Synchronized private fun reserve(): Int {
    check(!closed)
    val ticket = epoch.incrementAndGet()
    if (receiverContext == null) {
      val ctx = checkNotNull(appContext.reactContext?.applicationContext)
      val filter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
      filter.addAction(Intent.ACTION_SCREEN_OFF)
      if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(interruptions, filter, Context.RECEIVER_NOT_EXPORTED)
      else ctx.registerReceiver(interruptions, filter)
      receiverContext = ctx
    }
    return ticket
  }

  @Synchronized private fun closeGuard() {
    closed = true
    receiverContext?.unregisterReceiver(interruptions)
    receiverContext = null
  }

  private fun stopAll() {
    epoch.incrementAndGet()
    val stop = Runnable { playing?.takeIf { it.ticket != epoch.get() }?.stop() }
    if (Looper.myLooper() == Looper.getMainLooper()) stop.run() else main.post(stop)
  }

  override fun definition() = ModuleDefinition {
    Name("LedgerSpeech")
    Function("reserve") { reserve() }
    Function("stop") { stopAll() }
    AsyncFunction("play") { ticket: Int, voice: String, english: Boolean, payload: String, promise: Promise ->
      main.post {
        if (closed || !foreground || ticket != epoch.get()) {
          promise.resolve(false)
          return@post
        }
        val ctx = appContext.reactContext?.applicationContext
        if (ctx == null ||
            appContext.currentActivity == null || ctx.getSystemService(KeyguardManager::class.java).isKeyguardLocked) {
          promise.resolve(false)
          return@post
        }
        playing?.stop()
        val session = SpeechPlayback(ctx, ticket)
        playing = session
        session.job = scope.launch {
          try {
            session.play(worker, voice, english, payload) { foreground && ticket == epoch.get() }
            promise.resolve(true)
          } catch (_: CancellationException) {
            promise.resolve(false)
          } catch (_: NoAudioFocus) {
            promise.reject("AUDIO_FOCUS", "Audio unavailable", null)
          } catch (_: MutedAudio) {
            promise.reject("MUTED", "Media volume is zero", null)
          } catch (_: LinkageError) {
            promise.reject("MILI_LIBRARY", "Speech engine unavailable", null)
          } catch (_: Exception) {
            promise.reject("MILI_PLAY", "Offline playback failed", null)
          } finally {
            session.release()
            if (playing === session) playing = null
          }
        }
      }
      Unit
    }
    OnActivityEntersForeground { foreground = true }
    OnUserLeavesActivity { stopAll() }
    OnActivityEntersBackground { foreground = false; stopAll() }
    OnActivityDestroys { stopAll() }
    OnDestroy {
      closeGuard()
      stopAll()
      main.post { scope.cancel() }
    }
  }
}
