import { qrPath } from '@kanjo/domain'
import { useMemo } from 'react'
export function QR({ url, label }: { url: string; label: string }) {
  const { path, size } = useMemo(() => qrPath(url), [url])
  return (
    <svg className="bill-qr" viewBox={'0 0 ' + size + ' ' + size} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="white" />
      <path d={path} fill="black" />
    </svg>
  )
}
