package xyz.kanjo.presenter

import android.app.Activity
import android.content.ComponentName
import android.content.pm.PackageManager
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import android.os.SystemClock
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class KanjoPresenterModule : Module() {
  private var activity: WeakReference<Activity>? = null
  private var manager: CardEmulation? = null
  private val link = Regex("https://app[.]kanjo[.]84[.]46[.]247[.]92[.]sslip[.]io/r/[A-Za-z0-9_-]{8,64}")

  private fun stop(key: String? = null) {
    if (key != null && RequestTagService.current?.key != key) return
    RequestTagService.current = null
    activity?.get()?.let { runCatching { manager?.unsetPreferredService(it) } }
    manager = null
    activity = null
  }

  private fun present(key: String, url: String, lifetimeMs: Double): String {
    stop()
    if (!link.matches(url) || !lifetimeMs.isFinite() || lifetimeMs <= 0) return "invalid"
    val foreground = appContext.currentActivity ?: return "unavailable"
    if (!foreground.packageManager.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)) return "unsupported"
    val adapter = NfcAdapter.getDefaultAdapter(foreground) ?: return "unsupported"
    if (!adapter.isEnabled) return "off"
    val hce = CardEmulation.getInstance(adapter)
    val target = ComponentName(foreground, RequestTagService::class.java)
    val file = RequestFile(NdefMessage(NdefRecord.createUri(url)).toByteArray())
    if (!hce.setPreferredService(foreground, target)) return "unavailable"
    manager = hce
    activity = WeakReference(foreground)
    RequestTagService.current = RequestTagService.Presentation(
      key, file, SystemClock.elapsedRealtime() + lifetimeMs.toLong().coerceAtMost(900000)
    )
    return "ready"
  }

  override fun definition() = ModuleDefinition {
    Name("KanjoPresenter")
    AsyncFunction("present") { key: String, url: String, lifetimeMs: Double ->
      runCatching { present(key, url, lifetimeMs) }.getOrElse { stop(); "unavailable" }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("stop") { key: String -> stop(key) }.runOnQueue(Queues.MAIN)
    OnActivityEntersBackground { stop() }
    OnActivityDestroys { stop() }
    OnDestroy { stop() }
  }
}
