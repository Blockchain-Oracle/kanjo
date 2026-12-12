/**
 * What TypeScript sees. Metro loads `platform.android.ts` or `platform.ios.ts` instead: Mobile
 * Wallet Adapter and Seeker Connect exist only on Android and crash iOS at load, so wallet imports
 * live only in those files (AGENTS.md).
 */
import type { PlatformWallets } from './types'

export declare const platformWallets: PlatformWallets
