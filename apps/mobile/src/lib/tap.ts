import { resolveScan } from '@kanjo/domain'
import { Platform } from 'react-native'
import { APP_ORIGIN } from './config'
import type { NdefRecord, TagEvent } from 'react-native-nfc-manager'

type Reader = typeof import('react-native-nfc-manager')
export class TapIssue extends Error {}
export type VerifiedSticker = { id: string; url: string; lockable: boolean }
let session: AbortSignal | undefined

/** One native technology session at a time. Cancellation also covers leaving the screen during discovery. */
async function withTag<T>(signal: AbortSignal, prompt: string, handle: (reader: Reader, tag: TagEvent) => Promise<T>) {
  if (session) throw new TapIssue('A tap is already open. Finish it first.')
  session = signal
  let reader: Reader | undefined
  let attempted = false
  let timeout = false
  let expired: ReturnType<typeof setTimeout> | undefined
  const cancel = () => {
    if (attempted) void reader?.default.cancelTechnologyRequest({ delayMsAndroid: 0 }).catch(() => undefined)
  }
  try {
    reader = await import('react-native-nfc-manager')
    const { default: manager, NfcTech, NfcAdapter } = reader
    if (!(await manager.isSupported())) throw new TapIssue('NFC isn’t available on this device. Use QR or a link instead.')
    await manager.start()
    if (!(await manager.isEnabled())) throw new TapIssue('NFC is off. Turn it on in Settings, or use QR instead.')
    if (signal.aborted) throw new TapIssue('Tap cancelled.')
    signal.addEventListener('abort', cancel)
    attempted = true
    expired = setTimeout(() => {
      timeout = true
      cancel()
    }, 45000)
    const found = await manager.requestTechnology(NfcTech.Ndef, {
      alertMessage: prompt,
      isReaderModeEnabled: Platform.OS === 'android',
      readerModeFlags:
        NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V,
    })
    const tag = found ? await manager.getTag() : null
    if (!tag || signal.aborted || timeout) throw new TapIssue('No NDEF tag found. Hold the phones closer or use QR.')
    clearTimeout(expired)
    return await handle(reader, tag)
  } catch (error) {
    if (timeout) throw new TapIssue('No tag found. Try again or use QR.')
    if (signal.aborted || (reader && error instanceof reader.NfcError.UserCancel)) throw new TapIssue('Tap cancelled.')
    if (error instanceof TapIssue) throw error
    throw new TapIssue('Couldn’t finish the tap. Hold the device still and try again, or use QR.')
  } finally {
    clearTimeout(expired)
    signal.removeEventListener('abort', cancel)
    if (attempted) await reader?.default.cancelTechnologyRequest({ delayMsAndroid: 0 }).catch(() => undefined)
    session = undefined
  }
}
function uri({ Ndef }: Reader, records?: NdefRecord[]) {
  const record = records?.length === 1 ? records[0] : null
  if (!record || record.tnf !== Ndef.TNF_WELL_KNOWN || !Ndef.isType(record, Ndef.TNF_WELL_KNOWN, Ndef.RTD_URI)) return null
  return Ndef.uri.decodePayload(Uint8Array.from(record.payload))
}
/** Never open a URL straight from the tag. The scanner still validates network, recipient and amount. */
export function readTap(signal: AbortSignal) {
  return withTag(signal, 'Hold near the counter sticker or the other phone.', async (reader, tag) => {
    const link = uri(reader, tag.ndefMessage)
    if (!link) throw new TapIssue('No single payment link on this tag. Check the QR with the seller.')
    if (Platform.OS === 'ios') await reader.default.setAlertMessageIOS('Link read. Review it in Kanjo.')
    return link
  })
}
export function writeCounter(signal: AbortSignal, url: string, lock?: VerifiedSticker) {
  const parsed = resolveScan(url, [APP_ORIGIN])
  if (Platform.OS !== 'android' || parsed.kind !== 'counter' || url !== APP_ORIGIN + '/c/' + parsed.id)
    throw new TapIssue('Only a published Kanjo counter link can be written to a sticker.')
  return withTag(signal, 'Hold the phone over a counter sticker.', async (reader, tag) => {
    const { default: manager, Ndef, NdefStatus } = reader
    const ndef = manager.ndefHandler
    const current = await ndef.getNdefMessage()
    const status = await ndef.getNdefStatus()
    const existing = uri(reader, current?.ndefMessage)
    if (!tag.id || !current?.ndefMessage) throw new TapIssue('Can’t verify this sticker. Use a readable NDEF sticker.')
    if (status.status !== NdefStatus.ReadWrite) throw new TapIssue('This sticker is locked or unavailable. Use a writable sticker.')
    if (signal.aborted) throw new TapIssue('Tap cancelled.')
    if (lock) {
      if (lock.id !== tag.id || !lock.lockable || lock.url !== url || existing !== url || tag.canMakeReadOnly === false)
        throw new TapIssue('Wrong sticker or link. Nothing was locked.')
      // The Android bridge returns the native boolean. Its type declaration omits that value.
      const ok: unknown = await ndef.makeReadOnly()
      if (ok !== true) throw new TapIssue('The sticker lock couldn’t be confirmed. Scan it again before using it.')
      return { id: tag.id, url, lockable: false }
    }
    if (current.ndefMessage.length && existing !== url)
      throw new TapIssue('This sticker already contains other data. Use a blank NDEF sticker.')
    const bytes = Ndef.encodeMessage([Ndef.uriRecord(url)])
    if (bytes.length > status.capacity) throw new TapIssue('This sticker is too small for the counter link.')
    if (existing !== url) await ndef.writeNdefMessage(bytes)
    const after = await ndef.getNdefMessage()
    if (uri(reader, after?.ndefMessage) !== url) throw new TapIssue('Couldn’t verify the written link. Scan the sticker before using it.')
    return { id: tag.id, url, lockable: tag.canMakeReadOnly !== false }
  })
}
