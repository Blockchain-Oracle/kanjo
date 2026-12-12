package xyz.kanjo.presenter

import android.nfc.cardemulation.HostApduService
import android.os.Bundle
import android.os.SystemClock

class RequestTagService : HostApduService() {
  override fun processCommandApdu(command: ByteArray?, extras: Bundle?): ByteArray {
    val live = current ?: return RequestFile.status(0x6a82)
    if (SystemClock.elapsedRealtime() >= live.until) {
      current = null
      return RequestFile.status(0x6a82)
    }
    return live.file.answer(command)
  }

  override fun onDeactivated(reason: Int) {
    current?.file?.reset()
  }

  internal class Presentation(val key: String, val file: RequestFile, val until: Long)

  companion object {
    @Volatile internal var current: Presentation? = null
  }
}
