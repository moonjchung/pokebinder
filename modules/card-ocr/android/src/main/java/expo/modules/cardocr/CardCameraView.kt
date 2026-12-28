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
  var found = false
    set(v) { field = v; outline.found = v; outline.postInvalidate() }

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
  private val quad = FloatArray(8)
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
    outline.show(if (n > 0 && best < SURE) quad else null, w, h)
    val hits = (0 until max(n, 0)).map { mapOf("id" to ids[it], "d" to far[it]) }
    val rival = if (n > 1) far[1] else 1f
    post { if (!gone) onScan(mapOf("hits" to hits, "card" to (n >= 0), "ms" to ms.toInt())) }

    // Text settles look-alikes, and covers cards that have no stored picture
    val unsure = best > SURE || rival - best < CLOSE
    if (unsure && t0 - readAt > (if (n >= 0) 300 else 700) && reading.compareAndSet(false, true)) {
      readAt = t0
      try {
        read(image, y, u, v, rot, w, h, if (n > 0 && best < SURE) quad else null)
      } catch (e: Throwable) {
        reading.set(false)
        throw e
      }
    }
  }

  private fun read(image: ImageProxy, y: ImageProxy.PlaneProxy, u: ImageProxy.PlaneProxy, v: ImageProxy.PlaneProxy, rot: Int, w: Int, h: Int, card: FloatArray?) {
    val q = card ?: floatArrayOf(0f, 0f, w.toFloat(), 0f, w.toFloat(), h.toFloat(), 0f, h.toFloat())
    val outW = if (card == null) w else (hypot(q[2] - q[0], q[3] - q[1]) * 1.6f).toInt().coerceIn(640, 1100)
    val outH = if (card == null) h else (outW * 88f / 63f).toInt()
    val px = IntArray(outW * outH)
    Vision.crop(y.buffer, u.buffer, v.buffer, y.rowStride, u.rowStride, u.pixelStride, image.width, image.height, rot, q, outW, outH, px)
    val bmp = Bitmap.createBitmap(px, outW, outH, Bitmap.Config.ARGB_8888)
    val jp = japanese
    val reader = synchronized(this) {
      recognizer ?: (if (jp) TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build()) else TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)).also { recognizer = it }
    }
    reader.process(InputImage.fromBitmap(bmp, 0))
      .addOnSuccessListener { r ->
        val lines = r.textBlocks.flatMap { it.lines }.mapNotNull { l -> l.boundingBox?.let { b -> mapOf("text" to l.text, "x" to b.left, "y" to b.top, "w" to b.width(), "h" to b.height()) } }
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

/** Draws the outline that snaps to the card. */
private class Outline(context: Context) : View(context) {
  private val density = resources.displayMetrics.density
  private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 4 * density; strokeJoin = Paint.Join.ROUND }
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val path = Path()
  private var now: FloatArray? = null
  private var seen = 0L
  var found = false

  /** Corners arrive in camera pixels. The preview fills the view, so it is scaled up and centred. */
  fun show(q: FloatArray?, w: Int, h: Int) {
    val t = SystemClock.elapsedRealtime()
    synchronized(this) {
      if (q == null) {
        if (t - seen > 350) now = null
      } else {
        val s = max(width / w.toFloat(), height / h.toFloat())
        val dx = (width - w * s) / 2
        val dy = (height - h * s) / 2
        val next = FloatArray(8) { q[it] * s + if (it % 2 == 0) dx else dy }
        val old = now
        // Glide while tracking, jump when it is a different place
        now = if (old != null && t - seen < 400 && (0 until 8).all { kotlin.math.abs(old[it] - next[it]) < 70 * density }) FloatArray(8) { old[it] * .35f + next[it] * .65f } else next
        seen = t
      }
    }
    postInvalidate()
  }

  override fun onDraw(canvas: Canvas) {
    val q = synchronized(this) { now } ?: return
    path.rewind()
    path.moveTo(q[0], q[1])
    for (i in 1..3) path.lineTo(q[2 * i], q[2 * i + 1])
    path.close()
    val c = if (found) Color.rgb(143, 208, 175) else Color.rgb(233, 185, 73)
    fill.color = Color.argb(40, Color.red(c), Color.green(c), Color.blue(c))
    line.color = c
    canvas.drawPath(path, fill)
    canvas.drawPath(path, line)
  }
}
