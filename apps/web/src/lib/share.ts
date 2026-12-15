import { useEffect, useState } from 'react'

export const billUrl = (id: string) => location.origin + '/r/' + id

/** Phones get the system share sheet. A computer copies, which is what people do there. */
const native = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches

/** One share button: its label, what it does, and the text itself when the browser refuses to copy. */
export function useShare(shareLabel: string, copyLabel: string) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState('')
  useEffect(() => {
    if (!copied) return
    const back = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(back)
  }, [copied])
  async function share(text: string) {
    try {
      if (native()) return await navigator.share(text.startsWith('http') ? { url: text } : { text })
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setManual(text)
    }
  }
  return {
    share: (text: string) => void share(text),
    label: copied ? 'Copied' : native() ? shareLabel : copyLabel,
    manual,
  }
}
