package expo.modules.headingsensor

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android's fused rotation-vector sensor (gyroscope + accelerometer + magnetometer),
 * which expo-sensors does not expose at a useful rate or with its accuracy estimate.
 *
 * Emits the phone's right edge (device +X) in east/north world coordinates; the JS side
 * turns that into a heading. Also emits the sensor's own heading accuracy estimate
 * (values[4], radians -> degrees; -1 when the device does not provide one).
 *
 * Threading: start/stop run on the main queue, like the lifecycle callbacks and the
 * sensor callbacks (registered without a Handler); OnDestroy posts to it. All state is
 * main-thread only; isAvailable (JS thread) reads none of it.
 */
class HeadingSensorModule : Module(), SensorEventListener {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var sensorManager: SensorManager? = null

  // Set synchronously in OnDestroy (any thread), so queued sensor events stop at once.
  @Volatile private var destroyed = false
  private var running = false
  private var inBackground = false
  private var registered = false
  private var intervalMs = 50L
  private var lastSentAt = 0L
  private val quaternion = FloatArray(4)
  private val rotation = FloatArray(9)

  override fun definition() = ModuleDefinition {
    Name("HeadingSensor")
    Events("onHeading")

    // Runs on the JS thread, so it must not touch the cached state.
    Function("isAvailable") {
      val context = appContext.reactContext?.applicationContext
      val manager = context?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
      manager?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) != null
    }

    AsyncFunction("start") { interval: Int ->
      intervalMs = interval.toLong().coerceAtLeast(10L)
      running = true
      update()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") {
      running = false
      update()
    }.runOnQueue(Queues.MAIN)

    OnActivityEntersBackground {
      inBackground = true
      update()
    }

    OnActivityEntersForeground {
      inBackground = false
      update()
    }

    // Teardown may run off the main thread; hop over so state stays main-thread only.
    OnDestroy {
      destroyed = true
      val stopNow = {
        running = false
        update()
      }
      if (Looper.myLooper() == Looper.getMainLooper()) stopNow() else mainHandler.post(stopNow)
    }
  }

  /** Cached, so unregistering still works while the React context is torn down. */
  private fun manager(): SensorManager? {
    if (sensorManager == null) {
      val context = appContext.reactContext?.applicationContext ?: return null
      sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    }
    return sensorManager
  }

  /** Registers the listener exactly when running in the foreground. */
  private fun update() {
    val want = running && !inBackground
    if (want == registered) return
    val manager = manager() ?: return
    if (want) {
      val sensor = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: return
      lastSentAt = 0L
      registered = manager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)
    } else {
      manager.unregisterListener(this)
      registered = false
    }
  }

  override fun onSensorChanged(event: SensorEvent?) {
    if (destroyed || !registered || event == null || event.sensor.type != Sensor.TYPE_ROTATION_VECTOR) return
    val now = SystemClock.elapsedRealtime()
    if (now - lastSentAt < intervalMs) return
    lastSentAt = now

    val values = event.values
    // Some OEM builds reject vectors longer than 4; pass x, y, z, w only.
    if (values.size >= 4) {
      System.arraycopy(values, 0, quaternion, 0, 4)
      SensorManager.getRotationMatrixFromVector(rotation, quaternion)
    } else {
      SensorManager.getRotationMatrixFromVector(rotation, values)
    }
    val accuracyRad = if (values.size > 4) values[4] else -1f
    val accuracyDeg = if (accuracyRad.isFinite() && accuracyRad >= 0f) Math.toDegrees(accuracyRad.toDouble()) else -1.0

    // Row-major world-from-device matrix: column 0 is device +X in (east, north, up).
    sendEvent(
      "onHeading",
      Bundle().apply {
        putDouble("rightEast", rotation[0].toDouble())
        putDouble("rightNorth", rotation[3].toDouble())
        putDouble("accuracyDeg", accuracyDeg)
        putInt("status", event.accuracy)
      }
    )
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
