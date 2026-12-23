package nl.veldman.kassa

import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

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
  }

  private inner class PrintBridge(private val webView: WebView) {
    @JavascriptInterface
    fun print() {
      runOnUiThread {
        val pm = getSystemService(PRINT_SERVICE) as PrintManager
        val adapter = webView.createPrintDocumentAdapter("Bon Poeliersbedrijf Veldman")
        pm.print("Bon Poeliersbedrijf Veldman", adapter, PrintAttributes.Builder().build())
      }
    }
  }
}
