import { check, count, id, numberIn, object } from './check'

export interface Transaction {
  id: string
  kind: 'buy' | 'repair' | 'case' | 'match' | 'replace'
  delta: number
  item?: string
}
interface Wallet {
  demo: boolean
  credits: number
  transactions: Transaction[]
}

/** The journal and inventory are persisted in the same store record.
 * Dedupe BEFORE preconditions so retries, even after balance changes,
 * reproduce the original receipt. */
export function book<T extends Wallet>(
  profile: T,
  key: string,
  apply: (draft: T) => Omit<Transaction, 'id'>,
) {
  id(key)
  const receipt = profile.transactions.find((t) => t.id === key)
  if (receipt) return receipt
  check(!profile.demo, 'demo')
  const draft = structuredClone(profile)
  const change = apply(draft)
  check(profile.credits + change.delta >= 0, 'credits')
  draft.credits = count(profile.credits + change.delta)
  const transaction = { id: key, ...change }
  draft.transactions.push(transaction)
  Object.assign(profile, draft)
  return transaction
}

export function readTransaction(x: unknown): Transaction {
  object(x)
  const { kind } = x
  check(kind === 'buy' || kind === 'repair' || kind === 'case' || kind === 'match' || kind === 'replace')
  return {
    id: id(x.id),
    kind,
    delta: numberIn(x.delta, -1e9, 1e9, true),
    ...(x.item === undefined ? {} : { item: id(x.item) }),
  }
}

/** Uniform integer in [0,n), without modulo bias. */
export function roll(n: number) {
  check(Number.isSafeInteger(n) && n > 0 && n < 2 ** 32)
  const buffer = new Uint32Array(1)
  do {
    crypto.getRandomValues(buffer)
  } while (buffer[0] >= Math.floor(2 ** 32 / n) * n)
  return buffer[0] % n
}

// getRandomValues also works on HTTP development LANs.
export function uid() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join(
    '',
  )
}
