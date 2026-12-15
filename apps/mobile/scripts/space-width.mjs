/**
 * Widens the space in Kanjo's Google Sans Flex files so words sit as far apart as in the design.
 * Browsers shape text word by word and skip kerning across a space; iOS and Android apply it, which
 * drew every gap 0.095 em too narrow (measured on the same words at 15 and 31 pt, 15 Dec 2026).
 * Run once on fonts fresh from Google: node scripts/space-width.mjs assets/fonts/GoogleSansFlex-*.ttf
 */
import { readFileSync, writeFileSync } from 'node:fs'

const EXTRA_EM = 0.095
const MARK = 0x4b4a // 'KJ' in head.fontRevision's low half: this file is already widened

const sum = (b, at, length) => {
  let total = 0
  for (let i = at; i < at + ((length + 3) & ~3); i += 4) total = (total + (i + 4 <= b.length ? b.readUInt32BE(i) : 0)) >>> 0
  return total
}

function glyphOf(b, cmap, code) {
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const t = cmap + b.readUInt32BE(cmap + 4 + i * 8 + 4)
    if (b.readUInt16BE(t) !== 4) continue
    const segs = b.readUInt16BE(t + 6) / 2
    for (let s = 0; s < segs; s++) {
      const end = b.readUInt16BE(t + 14 + s * 2)
      if (code > end) continue
      const start = b.readUInt16BE(t + 16 + segs * 2 + s * 2)
      if (code < start) break
      const delta = b.readUInt16BE(t + 16 + segs * 4 + s * 2)
      const at = t + 16 + segs * 6 + s * 2
      const range = b.readUInt16BE(at)
      return range ? (b.readUInt16BE(at + range + (code - start) * 2) + delta) & 0xffff : (code + delta) & 0xffff
    }
  }
  return 0
}

/** Update a freshly read font buffer in place. Returns false if it is already widened. */
export function widenSpaces(b, file) {
  const tables = {}
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const at = 12 + i * 16
    tables[b.toString('latin1', at, at + 4)] = { record: at, offset: b.readUInt32BE(at + 8), length: b.readUInt32BE(at + 12) }
  }
  const { head, hmtx, hhea, cmap } = tables
  if (b.readUInt16BE(head.offset + 6) === MARK) return false
  const extra = Math.round(b.readUInt16BE(head.offset + 18) * EXTRA_EM)
  const metrics = b.readUInt16BE(hhea.offset + 34)
  for (const glyph of new Set([0x20, 0xa0].map((code) => glyphOf(b, cmap.offset, code)))) {
    if (!glyph || glyph >= metrics) throw new Error(`${file}: no width for glyph ${glyph}`)
    const at = hmtx.offset + glyph * 4
    if (import.meta.main) console.log(file, `glyph ${glyph}`, b.readUInt16BE(at), '→', b.readUInt16BE(at) + extra)
    b.writeUInt16BE(b.readUInt16BE(at) + extra, at)
  }
  b.writeUInt16BE(MARK, head.offset + 6)
  b.writeUInt32BE(0, head.offset + 8)
  for (const t of [hmtx, head]) b.writeUInt32BE(sum(b, t.offset, t.length), t.record + 4)
  b.writeUInt32BE((0xb1b0afba - sum(b, 0, b.length)) >>> 0, head.offset + 8)
  return true
}

if (import.meta.main) {
  for (const file of process.argv.slice(2)) {
    const b = readFileSync(file)
    if (widenSpaces(b, file)) writeFileSync(file, b)
    else console.log(file, 'already widened')
  }
}
