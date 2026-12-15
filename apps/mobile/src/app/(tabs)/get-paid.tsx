import { useState } from 'react'
import { BillEntry } from '@/ui/bill'
import { Shop } from '@/ui/shop'

export default function GetPaid() {
  const [shop, setShop] = useState(false)
  return shop ? <Shop onFriend={() => setShop(false)} /> : <BillEntry kind="request" onShop={() => setShop(true)} />
}
