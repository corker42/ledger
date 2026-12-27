package expo.modules.ledgerplace

import android.speech.RecognizerIntent
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.content.Context
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Address
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

class LedgerPlaceModule : Module() {
  private val quick = java.util.concurrent.atomic.AtomicBoolean()
  @Volatile private var voice: Promise? = null
  private val main = Handler(Looper.getMainLooper())
  private val generation = AtomicLong()
  private val resolver = Executors.newSingleThreadExecutor()
  @Volatile private var background = false
  private var stop: (() -> Unit)? = null

  override fun definition() = ModuleDefinition {
    Name("LedgerPlace")
    OnNewIntent { intent ->
      if (intent.getBooleanExtra(LedgerQuickWidget.QUICK, false)) {
        quick.set(true)
        intent.removeExtra(LedgerQuickWidget.QUICK)
      }
    }
    Function("consumeQuick") {
      val intent = appContext.currentActivity?.intent
      val fromWidget = intent?.getBooleanExtra(LedgerQuickWidget.QUICK, false) == true
      if (fromWidget) intent?.removeExtra(LedgerQuickWidget.QUICK)
      quick.getAndSet(false) || fromWidget
    }
    AsyncFunction("pinWidget") {
      val ctx = appContext.currentActivity ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT < 26) return@AsyncFunction false
      val mgr = android.appwidget.AppWidgetManager.getInstance(ctx)
      mgr.isRequestPinAppWidgetSupported && mgr.requestPinAppWidget(
        android.content.ComponentName(ctx, LedgerQuickWidget::class.java), null, null)
    }
    AsyncFunction("scanReceipt") { uri: String, result: Promise ->
      val ctx = appContext.reactContext
      try {
        requireNotNull(ctx)
        val file = java.io.File(requireNotNull(android.net.Uri.parse(uri).path)).canonicalFile
        require(file.path.startsWith(ctx.cacheDir.canonicalPath + java.io.File.separator) ||
          file.path.startsWith(ctx.filesDir.canonicalPath + java.io.File.separator))
        require(file.length() in 1..25165824)
        val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        android.graphics.BitmapFactory.decodeFile(file.path, bounds)
        require(bounds.outWidth > 0 && bounds.outHeight > 0)
        val options = android.graphics.BitmapFactory.Options().apply { inSampleSize = 1 }
        val pixels = bounds.outWidth.toLong() * bounds.outHeight.toLong()
        while (pixels / options.inSampleSize / options.inSampleSize > 5_000_000L ||
          maxOf(bounds.outWidth, bounds.outHeight) / options.inSampleSize > 6144) {
          options.inSampleSize *= 2
        }
        val bitmap = requireNotNull(android.graphics.BitmapFactory.decodeFile(file.path, options))
        val degrees = android.media.ExifInterface(file.path).let {
          when (it.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1)) {
            6 -> 90
            3 -> 180
            8 -> 270
            else -> 0
          }
        }
        val input = InputImage.fromBitmap(bitmap, degrees)
        val recognizer = TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build())
        try {
          recognizer.process(input).addOnCompleteListener { task ->
            recognizer.close()
            if (task.isSuccessful) result.resolve(task.result.text.take(4096))
            else result.reject("OCR", "未能识别图片，请手动填写", task.exception)
          }
        } catch (e: Exception) {
          recognizer.close()
          throw e
        }
      } catch (e: Exception) {
        result.reject("IMAGE", "请选择清晰的账单照片或截图", e)
      }
    }
    AsyncFunction("dictate") { result: Promise ->
      main.post {
        val activity = appContext.currentActivity
        if (voice != null || activity == null) {
          result.reject("BUSY", "请先结束上一次语音输入", null)
          return@post
        }
        try {
          val intent = android.content.Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
          intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
          intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
          intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "例如，昨天午餐花了 32 元")
          voice = result
          activity.startActivityForResult(intent, 44382)
        } catch (e: Exception) {
          voice = null
          result.reject("VOICE", "此设备没有可用的系统语音服务，可直接输入一句话", e)
        }
      }
    }
    OnActivityResult { _, payload ->
      if (payload.requestCode == 44382) {
        val pending = voice
        voice = null
        val data = if (payload.resultCode == android.app.Activity.RESULT_OK) payload.data else null
        pending?.resolve(data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull())
      }
    }
    AsyncFunction("current") { promise: Promise ->
      val ticket = generation.incrementAndGet()
      main.post {
        if (ticket != generation.get()) {
          promise.reject("CANCELLED", "定位已取消", null)
          return@post
        }
        stop?.invoke()
        val ctx = appContext.reactContext
        val activity = appContext.currentActivity
        if (ctx == null || activity == null || activity.isFinishing || activity.isDestroyed || background) {
          promise.reject("INACTIVE", "请回到记账界面后重试", null)
        } else {
          locate(ctx, promise)
        }
      }
      Unit
    }
    Function("cancel") { cancel() }
    OnActivityEntersForeground { background = false }
    OnActivityEntersBackground { background = true; cancel() }
    OnDestroy {
      background = true
      cancel()
      voice?.resolve(null)
      voice = null
      resolver.shutdownNow()
    }
    AsyncFunction("label") { lat: Double, lon: Double, promise: Promise ->
      val ctx = appContext.reactContext
      val ticket = generation.get()
      if (background || ctx == null || !Geocoder.isPresent()) {
        promise.resolve(null)
      } else {
        val geocoder = Geocoder(ctx, Locale.SIMPLIFIED_CHINESE)
        if (Build.VERSION.SDK_INT >= 33) {
          geocoder.getFromLocation(lat, lon, 1, object : Geocoder.GeocodeListener {
            override fun onGeocode(addresses: MutableList<Address>) {
              promise.resolve(addresses.firstOrNull()?.let(::placeName))
            }
            override fun onError(errorMessage: String?) { promise.resolve(null) }
          })
        } else {
          resolver.execute {
            if (background || ticket != generation.get()) {
              promise.resolve(null)
              return@execute
            }
            try {
              @Suppress("DEPRECATION")
              val address = geocoder.getFromLocation(lat, lon, 1)?.firstOrNull()
              promise.resolve(address?.let(::placeName))
            } catch (_: IOException) {
              promise.resolve(null)
            } catch (_: RuntimeException) {
              promise.resolve(null)
            }
          }
        }
      }
      Unit
    }
  }

  private fun cancel() {
    generation.incrementAndGet()
    main.post { stop?.invoke() }
  }

  private fun placeName(a: Address): String? {
    val name = listOfNotNull(a.locality, a.subLocality, a.thoroughfare, a.featureName)
      .map { it.trim() }.filter { it.isNotEmpty() }.distinct().joinToString(" · ")
    return name.ifBlank { a.getAddressLine(0).orEmpty() }.take(160).takeIf { it.isNotBlank() }
  }

  private fun locate(ctx: Context, promise: Promise) {
    val precise = ctx.checkSelfPermission(ACCESS_FINE_LOCATION) == PERMISSION_GRANTED
    if (!precise && ctx.checkSelfPermission(ACCESS_COARSE_LOCATION) != PERMISSION_GRANTED) {
      promise.reject("DENIED", "未授权定位，可手动填写", null)
      return
    }
    val manager = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    val candidates = if (precise) listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
      else listOf(LocationManager.NETWORK_PROVIDER)
    val providers = candidates.filter { manager.isProviderEnabled(it) }
    if (providers.isEmpty()) {
      promise.reject("DISABLED", if (precise) "系统定位已关闭，可手动填写或开启后重试" else "大致定位暂不可用，可以手动填写", null)
      return
    }
    var finished = false
    lateinit var listener: LocationListener
    lateinit var timeout: Runnable
    fun finish(fix: Location?, reason: String) {
      if (finished) return
      finished = true
      stop = null
      main.removeCallbacks(timeout)
      try { manager.removeUpdates(listener) } catch (_: SecurityException) { /* permission revoked */ }
      if (fix == null) {
        promise.reject("NO_FIX", reason, null)
      } else {
        promise.resolve(mapOf("latitude" to fix.latitude, "longitude" to fix.longitude,
          "accuracy" to fix.accuracy.toDouble(), "precise" to precise))
      }
    }
    listener = object : LocationListener {
      override fun onLocationChanged(location: Location) {
        if (SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos <= 30_000_000_000L)
          finish(location, "")
      }
      override fun onProviderEnabled(provider: String) = Unit
      override fun onProviderDisabled(provider: String) = Unit
      @Deprecated("Legacy provider notification")
      override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
    }
    timeout = Runnable { finish(null, "未收到定位信号，可重试或手动填写") }
    stop = { finish(null, "定位已取消") }
    main.postDelayed(timeout, 10000)
    val recent = providers.mapNotNull {
      try { manager.getLastKnownLocation(it) }
      catch (_: SecurityException) { null }
      catch (_: IllegalArgumentException) { null }
    }.filter { SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos <= 15_000_000_000L }
      .minByOrNull { it.accuracy }
    if (recent != null && (!precise || recent.accuracy <= 100)) {
      finish(recent, "")
      return
    }
    val requested = providers.count { provider ->
      try {
        manager.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper())
        true
      } catch (_: SecurityException) { false }
      catch (_: IllegalArgumentException) { false }
    }
    if (requested == 0) finish(null, "本机定位暂不可用，请检查权限或手动填写")
  }
}
