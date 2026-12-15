/**
 * "Try a test wallet", from the welcome, the connect drawer or a guest's Home: one click opens it, and it
 * comes filled with test stocks, money and a first payment. Nothing here asks the person for anything.
 */
import { sayProblem, welcomeWallet } from '@kanjo/api-client'
import { TEST_WALLET_NAME, WalletProblem } from '@kanjo/domain'
import { useEffect, useRef, useState } from 'react'

import { api, queryClient } from '@/lib/api'

import { connectWallet } from './connect'
import { findWallet } from './standard'

/** Opens this browser's test wallet and signs in with the key it keeps. */
export function openTestWallet() {
  const wallet = findWallet(TEST_WALLET_NAME)
  if (!wallet) throw new WalletProblem('Reload the page to open the test wallet.')
  return connectWallet(wallet, 'devnet')
}

export function useTestWallet() {
  const [step, setStep] = useState<'opening' | 'filling' | null>(null)
  const [problem, setProblem] = useState('')
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  /** True once it is open and this page is still the one that asked. */
  const open = async () => {
    setProblem('')
    setStep('opening')
    try {
      const { address } = await openTestWallet()
      setStep('filling')
      // Home fills it again if this doesn't come through, so it never holds anyone up.
      await welcomeWallet(api, queryClient, address).catch(() => false)
      return here.current
    } catch (error) {
      setProblem(`The test wallet didn't open. ${sayProblem(error, 'Try again.')}`)
      return false
    } finally {
      setStep(null)
    }
  }
  return {
    open,
    problem,
    busy: step === 'opening' ? 'Opening your test wallet…' : step ? 'Adding test stocks and money…' : null,
  }
}
