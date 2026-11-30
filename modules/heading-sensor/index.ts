// JS side of the local native module in ./android (rotation vector) and ./ios (CoreMotion
// device motion). Null in a build made before the module existed, or on web; callers fall
// back to expo-sensors (Android) or expo-location (both).
import { requireOptionalNativeModule, type NativeModule } from 'expo';

export interface HeadingSensorEvent {
  /** The phone's right edge (device +X), east component in world coordinates (magnetic north). */
  rightEast: number;
  /** The phone's right edge (device +X), north component in world coordinates (magnetic north). */
  rightNorth: number;
  /**
   * The platform's heading accuracy estimate in degrees, or -1 if not provided: the rotation
   * vector's own estimate on Android, CLHeading.headingAccuracy on iOS.
   */
  accuracyDeg: number;
  /**
   * 3 high, 2 medium, 1 low, 0 unreliable: SensorManager status on Android, the
   * magnetometer calibration (CMMagneticFieldCalibrationAccuracy) on iOS.
   */
  status: number;
}

type Events = { onHeading: (event: HeadingSensorEvent) => void };

declare class HeadingSensorModule extends NativeModule<Events> {
  /** Android: a rotation-vector sensor. iOS: device motion in a magnetic-north frame. */
  isAvailable(): boolean;
  start(intervalMs: number): Promise<void>;
  stop(): Promise<void>;
}

export default requireOptionalNativeModule<HeadingSensorModule>('HeadingSensor');
