import { z } from 'zod'
import { billKey } from './bill'
import { AddressSchema, ClusterSchema, FiatCurrencySchema, PublicIdSchema } from './schemas'

/** The most people one bill is shared between, you included. */
export const SPLIT_MAX = 10

/**
 * One amount shared between you and your friends. Each friend gets an ordinary payment request; the
 * names and the group live on this device only.
 */
const SplitSchema = z.object({
  id: PublicIdSchema,
  cluster: ClusterSchema,
  address: AddressSchema,
  currency: FiatCurrencySchema,
  label: z.string().max(100),
  createdAt: z.number(),
  /** Your own share: part of the total, never billed. Splits saved before it existed had none. */
  mine: z
    .string()
    .regex(/^\d{1,14}$/)
    .default('0'),
  people: z
    .array(
      z.object({
        name: z.string().max(24),
        minor: z.string().regex(/^\d{1,14}$/),
        /** The idempotency key is saved before the bill is asked for, so a retry can’t create two. */
        key: PublicIdSchema,
        bill: PublicIdSchema.nullable(),
        /** Links that closed and were replaced. Their rows in Activity keep the person’s name. */
        past: z.array(PublicIdSchema).max(20).optional(),
      }),
    )
    .min(1)
    .max(SPLIT_MAX),
})
export type Split = z.infer<typeof SplitSchema>

/** Whose share a bill is, by the bill’s id, whether its link is the current one or an earlier one. */
export function splitOf(splits: readonly Split[], bill: string) {
  for (const split of splits) {
    const person = split.people.find((one) => one.bill === bill || one.past?.includes(bill))
    if (person) return { split, person }
  }
  return null
}

const KEPT = 20
export const parseSplits = (raw: unknown): Split[] | null =>
  Array.isArray(raw)
    ? raw
        .map((item) => SplitSchema.safeParse(item).data)
        .filter((item): item is Split => !!item)
        .slice(0, KEPT)
    : null

/** Equal shares in whole cents. The first people carry the cents that don’t divide. */
export function shares(total: bigint, people: number): bigint[] {
  const each = total / BigInt(people)
  const left = Number(total % BigInt(people))
  return Array.from({ length: people }, (_, i) => each + (i < left ? 1n : 0n))
}

/**
 * What each person pays when some amounts are typed: those stay as they are and everyone else shares
 * the rest equally. `left` is what nobody covers yet, below zero when the typed amounts pass the bill.
 */
export function splitShares(total: bigint, typed: readonly (bigint | null)[]) {
  const rest = total - typed.reduce<bigint>((sum, amount) => sum + (amount ?? 0n), 0n)
  const open = typed.filter((amount) => amount === null).length
  const equal = open && rest > 0n ? shares(rest, open) : []
  let next = 0
  return { minor: typed.map((amount) => amount ?? equal[next++] ?? 0n), left: open && rest >= 0n ? 0n : rest }
}

/** The whole bill in cents, your own share included. */
export const splitTotal = (split: Split) => split.people.reduce((sum, person) => sum + Number(person.minor), Number(split.mine))

export function newSplit(
  draft: Pick<Split, 'cluster' | 'address' | 'currency' | 'label'>,
  mine: bigint,
  friends: readonly { name: string; minor: bigint }[],
): Split {
  return {
    ...draft,
    id: billKey(),
    createdAt: Date.now(),
    mine: mine.toString(),
    people: friends.map((friend) => ({
      name: friend.name,
      minor: friend.minor.toString(),
      key: billKey(),
      bill: null,
    })),
  }
}
