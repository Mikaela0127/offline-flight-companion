// JS side of the local Android module in ./android. Null on iOS, or in a build made
// before the module existed; callers fall back to expo-sensors / expo-location.
import { requireOptionalNativeModule, type NativeModule } from 'expo';

export interface HeadingSensorEvent {
  /** The phone's right edge (device +X), east component in world coordinates. */
  rightEast: number;
  /** The phone's right edge (device +X), north component in world coordinates. */
  rightNorth: number;
  /** Android's own heading accuracy estimate in degrees, or -1 if not provided. */
  accuracyDeg: number;
  /** SensorManager status: 3 high, 2 medium, 1 low, 0 unreliable. */
  status: number;
}

type Events = { onHeading: (event: HeadingSensorEvent) => void };

declare class HeadingSensorModule extends NativeModule<Events> {
  isAvailable(): boolean;
  start(intervalMs: number): Promise<void>;
  stop(): Promise<void>;
}

export default requireOptionalNativeModule<HeadingSensorModule>('HeadingSensor');
