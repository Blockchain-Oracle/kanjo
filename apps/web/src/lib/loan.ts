import { newLoanDraft, parseLoanDraft, useLoanTicket, type LoanProps } from '@kanjo/api-client'
import { useMemo } from 'react'
import { api } from './api'
import { stored } from './stored'
import { useTransferWallet } from './transfer-wallet'
import { useNow, useView } from './view'
export function useLoan(props: LoanProps) {
  const { wallet, vaultId, positionId } = props
  const w = useTransferWallet('mainnet', wallet)
  const draft = useMemo(
    () => stored('kanjo.loan.mainnet.' + wallet + '.' + vaultId + '.' + positionId, () => newLoanDraft(positionId), parseLoanDraft),
    [wallet, vaultId, positionId],
  )
  return {
    ...useLoanTicket(api, props, useView(), w.checkWallet, draft, useNow(1000)),
    sign: w.signTransfer,
    privy: w.device?.via === 'privy',
  }
}
