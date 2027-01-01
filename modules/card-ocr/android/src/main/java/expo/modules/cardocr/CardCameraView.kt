package expo.modules.cardocr

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.View
import android.view.ViewGroup
import androidx.camera.core.AspectRatio
import androidx.camera.camera2.Camera2Config
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraXConfig
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.graphics.ColorUtils
import androidx.lifecycle.LifecycleOwner
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.hypot
import kotlin.math.max

/** Live camera that outlines the card it sees and reports the closest pictures, reading text only when the picture is not enough. */
class CardCameraView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onScan by EventDispatcher<Map<String, Any?>>()
  private val onText by EventDispatcher<Map<String, Any?>>()
  private val onReady by EventDispatcher<Map<String, Any?>>()
  private val onProblem by EventDispatcher<Map<String, Any?>>()

  private val preview = PreviewView(context).apply {
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FILL_CENTER
  }
  private val outline = Outline(context)
  private val worker = Executors.newSingleThreadExecutor()
  private var provider: ProcessCameraProvider? = null
  private var camera: Camera? = null
  private var recognizer: TextRecognizer? = null
  private val reading = AtomicBoolean(false)
  private var readAt = 0L
  private var bound = false
  @Volatile private var gone = false

  @Volatile var running = true
  @Volatile var japanese = false
    set(v) { if (field != v) { field = v; post { closeReader() } } }
  var torch = false
    set(v) { field = v; camera?.cameraControl?.enableTorch(v) }
  /** The card that was just scanned, as "count:id". The count makes a second copy of the same card count as new. */
  var found = ""
    set(v) { if (field != v) { field = v; if (v.isNotEmpty()) { scannedAt = SystemClock.elapsedRealtime(); missed = 0; scanned = v.substringAfter(':') } } }
  @Volatile private var scanned: String? = null
  @Volatile private var scannedAt = 0L
  @Volatile private var missed = 0

  init {
    // The video surface is added late, and React Native would never lay it out (expo-camera does the same)
    preview.setOnHierarchyChangeListener(object : ViewGroup.OnHierarchyChangeListener {
      override fun onChildViewRemoved(parent: View?, child: View?) = Unit
      override fun onChildViewAdded(parent: View?, child: View?) = fit()
    })
    addView(preview)
    addView(outline)
  }

  private fun fit() {
    if (width == 0 || height == 0) return
    for (child in listOf(preview, outline)) {
      child.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
      child.layout(0, 0, width, height)
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = fit()

  /** The fingerprint file is read once for the life of the app. */
  fun fingerprints(uri: String?) {
    if (uri == null) return
    worker.execute {
      if (loaded > 0) return@execute
      try {
        loaded = Vision.load(File(Uri.parse(uri).path!!).readBytes())
      } catch (e: Throwable) {
        Log.e(TAG, "fingerprints", e)
      }
      if (loaded <= 0) problem("The card pictures could not be loaded. Cards will be read by their text.")
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    start(0)
  }

  /** Cameras can be briefly unavailable, for instance just after another app used them, so this tries a few times. */
  private fun start(tries: Int) {
    if (gone) return
    fun failed(e: Exception) {
      Log.w(TAG, "camera start $tries", e)
      if (tries == 2) problem("The camera isn't starting yet. Close other camera apps if this stays.")
      if (tries < 12) postDelayed({ start(tries + 1) }, 1500)
    }
    try {
      backCameraOnly()
      val future = ProcessCameraProvider.getInstance(context)
      future.addListener({
        if (gone) return@addListener
        try {
          provider = future.get()
          bind()
        } catch (e: Exception) {
          failed(e)
        }
      }, ContextCompat.getMainExecutor(context))
    } catch (e: Exception) {
      failed(e)
    }
  }

  private fun bind() {
    val owner = appContext.throwingActivity as? LifecycleOwner ?: return
    val wide = AspectRatioStrategy(AspectRatio.RATIO_16_9, AspectRatioStrategy.FALLBACK_RULE_AUTO)
    val show = Preview.Builder().setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(wide).build()).build()
    show.surfaceProvider = preview.surfaceProvider
    val look = ImageAnalysis.Builder()
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(wide).setResolutionStrategy(ResolutionStrategy(Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)).build())
      .build()
    look.setAnalyzer(worker) { image ->
      try {
        if (running && !gone) examine(image)
      } catch (e: Throwable) {
        Log.e(TAG, "frame", e)
      } finally {
        image.close()
      }
    }
    provider?.unbindAll()
    camera = provider?.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, show, look)
    camera?.cameraControl?.enableTorch(torch)
    bound = true
    onReady(mapOf())
  }

  private var frames = 0
  private val quad = FloatArray(16) // the matched rectangle, then the edge of the card
  private val ids = arrayOfNulls<String>(12)
  private val far = FloatArray(12)

  private fun examine(image: ImageProxy) {
    val (y, u, v) = image.planes
    val rot = image.imageInfo.rotationDegrees
    val w = if (rot % 180 == 0) image.width else image.height
    val h = if (rot % 180 == 0) image.height else image.width
    val t0 = SystemClock.elapsedRealtime()
    val n = Vision.scan(y.buffer, u.buffer, v.buffer, y.rowStride, u.rowStride, u.pixelStride, image.width, image.height, rot, if (japanese) 1 else 0, quad, ids, far)
    val ms = SystemClock.elapsedRealtime() - t0
    val best = if (n > 0) far[0] else 1f
    if (frames++ % 20 == 0) Log.d(TAG, "frame ${w}x$h turned $rot: $n matches, best ${if (n > 0) far[0] else 1f} ${ids[0]}, $ms ms")
    val rival = if (n > 1) far[1] else 1f
    val card = n > 0 && best < SURE
    val scannedNow = isScanned(n, best)
    if (card) outline.scanned = scannedNow
    outline.show(if (card) quad else null, w, h, rival - best >= CLOSE)
    val hits = (0 until max(n, 0)).map { mapOf("id" to ids[it], "d" to far[it]) }
    post { if (!gone) onScan(mapOf("hits" to hits, "card" to (n >= 0), "ms" to ms.toInt())) }

    // Text settles look-alikes, and covers cards that have no stored picture
    // Two in five Japanese cards have no stored picture, and then the nearest one is a different card, so those are always read
    val unsure = best > SURE || rival - best < CLOSE || (japanese && !scannedNow)
    if (unsure && t0 - readAt > (if (n >= 0) 300 else 700) && reading.compareAndSet(false, true)) {
      readAt = t0
      try {
        read(image, y, u, v, rot, w, h, if (card) quad else null)
      } catch (e: Throwable) {
        reading.set(false)
        throw e
      }
    }
  }

  /** Whether the card in view is the one that was just scanned. Once it has been away for a moment it counts as a new card. */
  private fun isScanned(n: Int, best: Float): Boolean {
    val id = scanned ?: return false
    val t = SystemClock.elapsedRealtime()
    val here = best < SURE && (0 until n).any { ids[it] == id && far[it] <= best + CLOSE }
    if (!here) missed++
    if (missed > 0 && t - scannedAt > 1000) { scanned = null; return false }
    if (here) { scannedAt = t; missed = 0 }
    return here
  }

  private fun read(image: ImageProxy, y: ImageProxy.PlaneProxy, u: ImageProxy.PlaneProxy, v: ImageProxy.PlaneProxy, rot: Int, w: Int, h: Int, card: FloatArray?) {
    val q = card ?: floatArrayOf(0f, 0f, w.toFloat(), 0f, w.toFloat(), h.toFloat(), 0f, h.toFloat())
    val outW = if (card == null) w else (hypot(q[2] - q[0], q[3] - q[1]) * 1.6f).toInt().coerceIn(640, 1100)
    val outH = if (card == null) h else (outW * 88f / 63f).toInt()
    val px = IntArray(outW * outH)
    Vision.crop(y.buffer, u.buffer, v.buffer, y.rowStride, u.rowStride, u.pixelStride, image.width, image.height, rot, q, outW, outH, px)
    val jp = japanese
    val bmp = if (jp && card != null) {
      // The number is tiny, so both bottom corners are added below the card at twice the size
      val fh = (outH * FOOT * 2).toInt()
      val all = Bitmap.createBitmap(outW, outH + fh * 2, Bitmap.Config.ARGB_8888)
      all.setPixels(px, 0, outW, 0, 0, outW, outH)
      fun at(s: Float, t: Float, k: Int) = (q[k] * (1 - s) + q[2 + k] * s) * (1 - t) + (q[6 + k] * (1 - s) + q[4 + k] * s) * t
      val foot = IntArray(outW * fh)
      for (i in 0..1) {
        val a = i * .5f
        val part = floatArrayOf(at(a, 1 - FOOT, 0), at(a, 1 - FOOT, 1), at(a + .5f, 1 - FOOT, 0), at(a + .5f, 1 - FOOT, 1), at(a + .5f, 1f, 0), at(a + .5f, 1f, 1), at(a, 1f, 0), at(a, 1f, 1))
        Vision.crop(y.buffer, u.buffer, v.buffer, y.rowStride, u.rowStride, u.pixelStride, image.width, image.height, rot, part, outW, fh, foot)
        all.setPixels(foot, 0, outW, 0, outH + fh * i, outW, fh)
      }
      all
    } else Bitmap.createBitmap(px, outW, outH, Bitmap.Config.ARGB_8888)
    val reader = synchronized(this) {
      recognizer ?: (if (jp) TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build()) else TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)).also { recognizer = it }
    }
    reader.process(InputImage.fromBitmap(bmp, 0))
      .addOnSuccessListener { r ->
        val lines = r.textBlocks.flatMap { it.lines }.mapNotNull { l -> l.boundingBox?.let { b -> mapOf("text" to l.text, "x" to b.left, "y" to b.top, "w" to b.width(), "h" to b.height()) } }
        if (jp) Log.d(TAG, "read " + lines.joinToString(" / ") { it["text"].toString() }.take(300))
        if (!gone) onText(mapOf("lines" to lines, "card" to (card != null)))
      }
      .addOnFailureListener { Log.w(TAG, "text", it) }
      .addOnCompleteListener { reading.set(false) }
  }

  private fun closeReader() = synchronized(this) { recognizer?.close(); recognizer = null }
  private fun problem(message: String) { post { if (!gone) onProblem(mapOf("message" to message)) } }

  fun release() {
    gone = true
    if (bound) provider?.unbindAll()
    worker.shutdown()
    closeReader()
  }

  companion object {
    private const val TAG = "CardCamera"
    const val SURE = 0.25f // keep equal to src/core/decide.ts
    const val CLOSE = 0.05f
    private const val FOOT = .13f // the share of a card's height that holds its number
    @Volatile private var loaded = 0
    private var configured = false

    /** Skips checking the front camera, which starts faster and avoids failing over a camera the app never uses. */
    @androidx.annotation.OptIn(androidx.camera.lifecycle.ExperimentalCameraProviderConfiguration::class)
    private fun backCameraOnly() {
      if (configured) return
      configured = true
      try {
        ProcessCameraProvider.configureInstance(CameraXConfig.Builder.fromConfig(Camera2Config.defaultConfig()).setAvailableCamerasLimiter(CameraSelector.DEFAULT_BACK_CAMERA).build())
      } catch (e: IllegalStateException) {
        Log.w(TAG, "camera already configured", e)
      }
    }
  }
}

/** Draws the outline around the card. Where it goes is worked out in steady.h, for every frame the screen shows. */
private class Outline(context: Context) : View(context) {
  private val density = resources.displayMetrics.density
  private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 4 * density; strokeJoin = Paint.Join.ROUND }
  private val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 11 * density; strokeJoin = Paint.Join.ROUND }
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val path = Path()
  private val from = SystemClock.elapsedRealtime()
  private val edge = FloatArray(8)
  private val q = FloatArray(8)
  private var mint = 0f
  private var drawn = 0L
  @Volatile var scanned = false

  init {
    synchronized(LOCK) { Vision.steadyReset() }
  }

  private fun now() = (SystemClock.elapsedRealtime() - from) / 1000f

  /** Corners arrive in camera pixels, the card's edge in the second half. The preview fills the view, so it is scaled up and centred. */
  fun show(corners: FloatArray?, w: Int, h: Int, sure: Boolean) {
    if (corners != null && width > 0) {
      val s = max(width / w.toFloat(), height / h.toFloat())
      val dx = (width - w * s) / 2
      val dy = (height - h * s) / 2
      for (i in 0 until 8) edge[i] = (corners[8 + i] * s + if (i % 2 == 0) dx else dy) / density
      synchronized(LOCK) { Vision.steadyFeed(edge, now(), sure) }
    } else if (corners == null) synchronized(LOCK) { Vision.steadyMiss() }
    postInvalidateOnAnimation()
  }

  override fun onDraw(canvas: Canvas) {
    val t = SystemClock.elapsedRealtime()
    val visible: Float
    val busy: Boolean
    synchronized(LOCK) {
      visible = Vision.steadyFrame(now(), q)
      busy = Vision.steadyBusy()
    }
    val to = if (scanned) 1f else 0f
    val step = (t - drawn).coerceIn(0, 50) / 180f
    drawn = t
    // A new outline starts in the right colour, one that is already there changes softly
    mint = if (visible < 0.1f) to else if (mint < to) minOf(to, mint + step) else maxOf(to, mint - step)
    if (busy || mint != to) postInvalidateOnAnimation() else if (visible > 0f) postInvalidateDelayed(100)
    if (visible <= 0f) return
    round()
    val c = ColorUtils.blendARGB(VIOLET, MINT, mint)
    fun shade(a: Float) = ColorUtils.setAlphaComponent(c, (255 * a * visible).toInt())
    fill.color = shade(0.12f)
    glow.color = shade(0.22f)
    line.color = shade(1f)
    canvas.drawPath(path, fill)
    canvas.drawPath(path, glow)
    canvas.drawPath(path, line)
  }

  /** Corners as round as a real card's. */
  private fun round() {
    path.rewind()
    for (i in 0 until 4) {
      val x = q[2 * i] * density
      val y = q[2 * i + 1] * density
      fun toward(j: Int, move: Boolean) {
        val ex = q[2 * j] * density - x
        val ey = q[2 * j + 1] * density - y
        val f = 0.055f * if (i % 2 == (if (move) 1 else 0)) 1f else 63f / 88f
        if (!move) path.quadTo(x, y, x + ex * f, y + ey * f) else if (i == 0) path.moveTo(x + ex * f, y + ey * f) else path.lineTo(x + ex * f, y + ey * f)
      }
      toward((i + 3) % 4, true)
      toward((i + 1) % 4, false)
    }
    path.close()
  }

  companion object {
    private val LOCK = Any()
    private val VIOLET = Color.rgb(185, 164, 255)
    private val MINT = Color.rgb(125, 230, 184)
  }
}
