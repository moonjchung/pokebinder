package expo.modules.cardocr

import java.nio.ByteBuffer

/** The C++ card finder and picture matcher in src/main/cpp. Call scan and crop from one thread only. */
object Vision {
  init {
    System.loadLibrary("cardvision")
  }

  external fun load(data: ByteArray): Int
  external fun scan(y: ByteBuffer, u: ByteBuffer, v: ByteBuffer, yStride: Int, uvStride: Int, uvPixel: Int, w: Int, h: Int, rotation: Int, lang: Int, quad: FloatArray, ids: Array<String?>, distances: FloatArray): Int
  external fun crop(y: ByteBuffer, u: ByteBuffer, v: ByteBuffer, yStride: Int, uvStride: Int, uvPixel: Int, w: Int, h: Int, rotation: Int, quad: FloatArray, outW: Int, outH: Int, out: IntArray)

  // The drawn outline, in dp and seconds. Not safe to call from two threads at once.
  external fun steadyReset()
  external fun steadyFeed(quad: FloatArray, t: Float, sure: Boolean)
  external fun steadyMiss()
  external fun steadyFrame(t: Float, quad: FloatArray): Float
  external fun steadyBusy(): Boolean
}
