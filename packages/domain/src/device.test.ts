import { describe, expect, it } from 'vitest'
import { chooseWallet, leaveWallet, settleWallet, type Shown } from './device'

const test = { address: 'T', via: 'test', cluster: 'devnet' } as const
const own = { address: 'O', via: 'privy', cluster: 'mainnet' } as const
const now = (active: string | null, cluster: Shown['cluster'], wallets: Shown['wallets'] = [test, own]): Shown => ({
  active,
  cluster,
  wallets,
})

describe('which wallet a device shows', () => {
  it('never shows a test wallet on Mainnet', () => {
    expect(settleWallet(now('T', 'mainnet'))).toMatchObject({ active: 'O', cluster: 'mainnet' })
    expect(settleWallet(now('T', 'mainnet', [test]))).toMatchObject({ active: null, cluster: 'mainnet' })
    expect(settleWallet(now('T', 'devnet'))).toMatchObject({ active: 'T', cluster: 'devnet' })
  })
  it('moves network only when a test wallet is involved', () => {
    expect(chooseWallet(now('O', 'mainnet'), 'T')).toEqual({ active: 'T', cluster: 'devnet' })
    expect(chooseWallet(now('T', 'devnet'), 'O')).toEqual({ active: 'O', cluster: 'mainnet' })
    const second = { ...own, address: 'P' }
    expect(chooseWallet(now('O', 'devnet', [own, second]), 'P')).toEqual({ active: 'P', cluster: 'devnet' })
  })
  it('leaves to the last wallet added, or to Mainnet as a guest', () => {
    expect(leaveWallet(now('T', 'devnet'), 'T')).toEqual({ active: 'O', cluster: 'mainnet' })
    expect(leaveWallet(now('T', 'devnet', [test]), 'T')).toEqual({ active: null, cluster: 'mainnet' })
    expect(leaveWallet(now('O', 'mainnet'), 'O')).toEqual({ active: 'T', cluster: 'devnet' })
    expect(leaveWallet(now('O', 'mainnet'), 'T')).toEqual({ active: 'O', cluster: 'mainnet' })
  })
})
