package expo.modules.ledgerspeech

import android.content.res.AssetManager
import org.json.JSONArray
import java.nio.ByteBuffer
import java.nio.channels.Channels

/** Only instantiated by the synthesis worker after a tap. No voice file is copied to storage. */
internal class MiliEngine(assets: AssetManager, voice: String, private val english: Boolean) {
  companion object {
    const val RATE = 24000
    init { System.loadLibrary("ledger_mili") }

    private fun read(assets: AssetManager, name: String, size: Int): ByteBuffer {
      val out = ByteBuffer.allocateDirect(size)
      assets.open("mili/$name.gguf", AssetManager.ACCESS_STREAMING).use { stream ->
        val channel = Channels.newChannel(stream)
        while (out.hasRemaining()) check(channel.read(out) > 0)
        check(stream.read() == -1)
      }
      out.flip()
      return out
    }

    // No free text crosses this boundary. Each short is a symbol and a pitch mark.
    fun decode(payload: String): List<ShortArray> {
      require(payload.length in 1..10000)
      val lines = JSONArray(payload)
      require(lines.length() in 1..6)
      return List(lines.length()) { i ->
        val line = lines.getJSONArray(i)
        require(line.length() in 3..256)
        ShortArray(line.length()) { j ->
          val code = line.getInt(j)
          require((code shr 4) in 1..110 && (code and 15) <= 8)
          code.toShort()
        }.also { require(it.first().toInt() == 16 && it.last().toInt() == 32) }
      }
    }
  }

  private val weights = read(assets, "trunk", 5067648)
  private val adapter = read(assets, when (voice) {
    "suqing", "linxi", "luchuan" -> voice
    else -> error("Unknown voice")
  }, 128992)

  private external fun render(model: ByteBuffer, voice: ByteBuffer, codes: ShortArray, en: Boolean): ShortArray?
  fun samples(codes: ShortArray): ShortArray = checkNotNull(render(weights, adapter, codes, english))
}
