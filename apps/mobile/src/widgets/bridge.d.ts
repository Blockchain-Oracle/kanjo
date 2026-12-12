// Type declarations only. Metro resolves bridge.android.tsx or bridge.ios.ts on native.
import type { Snapshot } from './snapshot'
export declare function installed(): Promise<boolean>
export declare function publish(data: Snapshot): Promise<void>
export declare function pinWidget(wide: boolean, market: boolean): Promise<boolean>
