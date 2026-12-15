import { router, useLocalSearchParams } from 'expo-router'

import { BillEntry } from '@/ui/bill'
import { Shop } from '@/ui/shop'

/** One page with two sides. `?side=shop` opens on the shop, so every link to either lands here. */
export default function GetPaid() {
  const { side } = useLocalSearchParams<{ side?: string }>()
  return side === 'shop' ? (
    <Shop onFriend={() => router.setParams({ side: 'friend' })} />
  ) : (
    <BillEntry kind="request" onShop={() => router.setParams({ side: 'shop' })} />
  )
}
