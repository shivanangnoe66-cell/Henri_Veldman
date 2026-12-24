package nl.veldman.kassa

import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.speech.tts.TextToSpeech
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.util.Locale

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Android tekent apps standaard onder de statusbalk en de gebaren-balk. Geef de kassa
    // daarom ruimte (en laat hem krimpen als het toetsenbord opent), zodat niets wordt afgedekt.
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { v, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
      WindowInsetsCompat.CONSUMED
    }
  }

  // window.print() doet niets in een Android-WebView. Deze brug (window.AndroidPrint.print()) opent
  // het printvenster van Android (printer, "Opslaan als PDF", delen) met de bon-opmaak (@media print).
  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(PrintBridge(webView), "AndroidPrint")
    webView.addJavascriptInterface(SpeechBridge(), "AndroidSpeech")
  }

  override fun onDestroy() {
    tts?.shutdown(); tts = null
    super.onDestroy()
  }

  // De WebView heeft geen werkende Web Speech API. Daarom spreekt de app via de spraakengine van Android
  // (window.AndroidSpeech.speak(tekst)). Nederlands als dat op de telefoon staat, anders de standaardtaal.
  private var tts: TextToSpeech? = null
  private var ttsReady = false

  private inner class SpeechBridge {
    init {
      runOnUiThread {
        tts = TextToSpeech(applicationContext) { status ->
          if (status == TextToSpeech.SUCCESS) {
            val r = tts?.setLanguage(Locale("nl", "NL"))
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts?.setLanguage(Locale.getDefault())
            tts?.setSpeechRate(0.92f)
            ttsReady = true
          }
        }
      }
    }

    @JavascriptInterface
    fun available(): Boolean = ttsReady

    @JavascriptInterface
    fun speak(text: String) {
      runOnUiThread { if (ttsReady) tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "oproep") }
    }

    @JavascriptInterface
    fun isSpeaking(): Boolean = tts?.isSpeaking ?: false
  }

  private inner class PrintBridge(private val webView: WebView) {
    @JavascriptInterface
    fun print(name: String) {
      runOnUiThread {
        // De naam van de printopdracht is ook de standaard bestandsnaam bij "Opslaan als PDF" (bedrijfsnaam + datum + bonnummer).
        val job = name.ifBlank { "Bon Poeliersbedrijf Veldman" }
        val pm = getSystemService(PRINT_SERVICE) as PrintManager
        val adapter = webView.createPrintDocumentAdapter(job)
        pm.print(job, adapter, PrintAttributes.Builder().build())
      }
    }
  }
}
