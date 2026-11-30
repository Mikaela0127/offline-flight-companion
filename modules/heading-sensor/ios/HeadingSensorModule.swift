import CoreLocation
import CoreMotion
import ExpoModulesCore

/**
 * iOS side of the heading sensor: CoreMotion device motion (gyroscope + accelerometer +
 * magnetometer, fused by iOS) in the xMagneticNorthZVertical reference frame, which like
 * Android's rotation vector is referenced to magnetic north. The JS side adds the
 * declination for true north, as it does on Android.
 *
 * Emits the phone's right edge (device +X) in east/north world coordinates, iOS's heading
 * accuracy estimate (CLHeading.headingAccuracy, degrees; -1 until one arrives) and the
 * magnetometer calibration mapped onto Android's 0-3 sensor status.
 *
 * Threading: start/stop run on the main queue, like the app lifecycle notifications, the
 * motion handler (delivered to OperationQueue.main) and the CLLocationManager delegate
 * (created on the main thread). All state is main-thread only, except `destroyed`, which
 * OnDestroy may set from any thread. isAvailable (JS thread) reads none of it.
 */
public final class HeadingSensorModule: Module {
  private let motionManager = CMMotionManager()
  private var locationManager: CLLocationManager?
  private var locationDelegate: HeadingAccuracyDelegate?

  private let destroyedLock = NSLock()
  private var destroyedFlag = false
  private var running = false
  private var inBackground = false
  private var registered = false
  private var intervalMs: Double = 50
  /// Bumped on every registration, so a callback queued before a stop is dropped.
  private var generation = 0
  private var accuracyDeg: Double = -1

  public func definition() -> ModuleDefinition {
    Name("HeadingSensor")
    Events("onHeading")

    // Runs on the JS thread, so it must not touch the cached state. A magnetic-north frame
    // needs device motion and a magnetometer; the simulator has neither.
    Function("isAvailable") { () -> Bool in
      CMMotionManager.availableAttitudeReferenceFrames().contains(.xMagneticNorthZVertical)
    }

    // Rejects without a magnetic-north frame, so the JS side can fall back to the compass.
    AsyncFunction("start") { (interval: Double) in
      guard self.motionAvailable else {
        throw Exception(name: "HeadingUnavailable", description: "Device motion in a magnetic-north frame is unavailable")
      }
      self.intervalMs = interval.isFinite ? max(interval, 10) : 50
      self.running = true
      if self.registered {
        // Change the rate in place rather than restart the fusion.
        self.motionManager.deviceMotionUpdateInterval = self.intervalMs / 1000
      }
      self.update()
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      self.running = false
      self.update()
    }.runOnQueue(.main)

    // UIApplication notifications, posted on the main thread.
    OnAppEntersBackground {
      self.inBackground = true
      self.update()
    }

    OnAppEntersForeground {
      self.inBackground = false
      self.update()
    }

    // Teardown may run off the main thread; hop over so state stays main-thread only.
    // Setting `destroyed` first stops queued motion callbacks at once.
    OnDestroy {
      self.setDestroyed()
      let stopNow = {
        self.running = false
        self.update()
        self.locationManager?.delegate = nil
      }
      if Thread.isMainThread { stopNow() } else { DispatchQueue.main.async(execute: stopNow) }
    }
  }

  private var motionAvailable: Bool {
    motionManager.isDeviceMotionAvailable
      && CMMotionManager.availableAttitudeReferenceFrames().contains(.xMagneticNorthZVertical)
  }

  private var destroyed: Bool {
    destroyedLock.lock()
    defer { destroyedLock.unlock() }
    return destroyedFlag
  }

  private func setDestroyed() {
    destroyedLock.lock()
    destroyedFlag = true
    destroyedLock.unlock()
  }

  /// Runs the sensors exactly when running in the foreground.
  private func update() {
    let want = running && !inBackground && !destroyed
    if want == registered { return }
    if want {
      register()
    } else {
      unregister()
    }
  }

  private func register() {
    guard motionAvailable else { return }
    generation += 1
    let current = generation
    accuracyDeg = -1
    // Set before starting either source, so no callback can see a half-registered state.
    registered = true
    startHeadingAccuracy()

    // The app shows its own calibration hint (CompassCard), as on Android.
    motionManager.showsDeviceMovementDisplay = false
    motionManager.deviceMotionUpdateInterval = intervalMs / 1000
    motionManager.startDeviceMotionUpdates(using: .xMagneticNorthZVertical, to: OperationQueue.main) {
      [weak self] motion, error in
      guard let self, error == nil, let motion else { return }
      self.onMotion(motion, generation: current)
    }
  }

  private func unregister() {
    motionManager.stopDeviceMotionUpdates()
    locationManager?.stopUpdatingHeading()
    registered = false
    accuracyDeg = -1
  }

  /// CLLocationManager's heading accuracy; needs no location authorization and asks for none.
  private func startHeadingAccuracy() {
    guard CLLocationManager.headingAvailable() else { return }
    if locationManager == nil {
      let delegate = HeadingAccuracyDelegate { [weak self] deg in
        guard let self, self.registered else { return }
        self.accuracyDeg = deg
      }
      let manager = CLLocationManager()
      manager.headingFilter = kCLHeadingFilterNone // keep accuracy fresh while the phone is still
      manager.delegate = delegate
      locationDelegate = delegate
      locationManager = manager
    }
    locationManager?.startUpdatingHeading()
  }

  private func onMotion(_ motion: CMDeviceMotion, generation current: Int) {
    if destroyed || !registered || current != generation { return }

    // CMRotationMatrix maps reference-frame vectors to device ones (v_dev = R * v_ref), so
    // its first row is device +X in the reference frame. xMagneticNorthZVertical is
    // x = magnetic north, y = west, z = up: east is -y.
    let r = motion.attitude.rotationMatrix
    let rightEast = -r.m12
    let rightNorth = r.m11
    guard rightEast.isFinite, rightNorth.isFinite else { return }

    sendEvent("onHeading", [
      "rightEast": rightEast,
      "rightNorth": rightNorth,
      "accuracyDeg": accuracyDeg,
      "status": Self.status(motion.magneticField.accuracy),
    ])
  }

  /// CMMagneticFieldCalibrationAccuracy (-1 uncalibrated .. 2 high) as Android's
  /// SensorManager status (0 unreliable .. 3 high).
  private static func status(_ accuracy: CMMagneticFieldCalibrationAccuracy) -> Int {
    switch accuracy {
    case .high: return 3
    case .medium: return 2
    case .low: return 1
    case .uncalibrated: return 0
    @unknown default: return 0
    }
  }
}

/// CLLocationManagerDelegate needs an NSObject, which an Expo module is not.
private final class HeadingAccuracyDelegate: NSObject, CLLocationManagerDelegate {
  private let onAccuracy: (Double) -> Void

  init(onAccuracy: @escaping (Double) -> Void) {
    self.onAccuracy = onAccuracy
  }

  func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
    let deg = newHeading.headingAccuracy
    // Negative means the heading is invalid (for example, interference or no calibration).
    onAccuracy(deg.isFinite && deg >= 0 ? deg : -1)
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    if (error as? CLError)?.code == .headingFailure { onAccuracy(-1) }
  }

  // No system calibration sheet: the app shows its own hint, as on Android.
  func locationManagerShouldDisplayHeadingCalibration(_ manager: CLLocationManager) -> Bool {
    false
  }
}
