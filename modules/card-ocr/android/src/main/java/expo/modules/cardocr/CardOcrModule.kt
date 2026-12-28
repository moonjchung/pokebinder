package expo.modules.cardocr

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Reads the text on a card photo, on the phone. Returns each line with its position. */
class CardOcrModule : Module() {
  private var latin: TextRecognizer? = null
  private var japanese: TextRecognizer? = null

  override fun definition() = ModuleDefinition {
    Name("CardOcr")

    AsyncFunction("recognize") { uri: String, script: String, promise: Promise ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val image = InputImage.fromFilePath(context, Uri.parse(uri))
      recognizer(script).process(image)
        .addOnSuccessListener { result ->
          promise.resolve(result.textBlocks.flatMap { it.lines }.mapNotNull { line ->
            val box = line.boundingBox ?: return@mapNotNull null
            mapOf("text" to line.text, "x" to box.left, "y" to box.top, "w" to box.width(), "h" to box.height())
          })
        }
        .addOnFailureListener { e -> promise.reject("ERR_CARD_OCR", e.message ?: "Text recognition failed", e) }
    }

    View(CardCameraView::class) {
      Events("onScan", "onText", "onReady", "onProblem")
      Prop("running") { view: CardCameraView, on: Boolean -> view.running = on }
      Prop("japanese") { view: CardCameraView, on: Boolean -> view.japanese = on }
      Prop("torch") { view: CardCameraView, on: Boolean -> view.torch = on }
      Prop("found") { view: CardCameraView, on: Boolean -> view.found = on }
      Prop("fingerprints") { view: CardCameraView, uri: String? -> view.fingerprints(uri) }
      OnViewDestroys { view: CardCameraView -> view.release() }
    }

    OnDestroy {
      latin?.close()
      japanese?.close()
      latin = null
      japanese = null
    }
  }

  @Synchronized
  private fun recognizer(script: String): TextRecognizer =
    if (script == "japanese") {
      japanese ?: TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build()).also { japanese = it }
    } else {
      latin ?: TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS).also { latin = it }
    }
}
