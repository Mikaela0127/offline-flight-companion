// Compass card: where the top of the phone points, from the magnetometer.
// The dial turns so its N always points to north; the fixed marker at the top is the
// phone's direction. The GPS track (direction of travel) is drawn on the dial too,
// because inside an aircraft the magnetic reading can be deflected while GPS cannot.
import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { cardinal } from './flight';
import { EARTH_FIELD_UT, headingQuality } from './heading';
import { useHeading } from './sensors';
import { useTheme, type Palette } from './settings';

const DIAL = 220;
const R = DIAL / 2;
const CARDINALS: { label: string; deg: number }[] = [
  { label: 'N', deg: 0 },
  { label: 'E', deg: 90 },
  { label: 'S', deg: 180 },
  { label: 'W', deg: 270 },
];
const TICKS = Array.from({ length: 36 }, (_, i) => i * 10);
const ACCURACY_TEXT = ['none', 'low', 'medium', 'high'];

/** Position of a point at `deg` (clockwise from up) on a circle of `radius`. */
const onCircle = (deg: number, radius: number) => {
  const a = (deg * Math.PI) / 180;
  return { left: R + radius * Math.sin(a), top: R - radius * Math.cos(a) };
};

export function CompassCard({ enabled, trackDeg }: { enabled: boolean; trackDeg: number | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const h = useHeading(enabled);
  // The ±° estimate is the better signal; without one, fall back to the 0-3 status.
  const lowAccuracy = h.errorDeg === null && h.accuracy !== null && h.accuracy <= 1;
  // Before the declination is known the dial is magnetic, so a true-north track would sit off.
  const showTrack = trackDeg !== null && (h.deg === null || h.isTrue);
  const disturbed = h.fieldUT !== null && (h.fieldUT < EARTH_FIELD_UT[0] || h.fieldUT > EARTH_FIELD_UT[1]);
  const quality = h.errorDeg === null ? null : headingQuality(h.errorDeg);
  const qualityColor = quality === 'good' ? colors.good : quality === 'fair' ? colors.warn : colors.bad;
  // The accuracy marks either side of the top marker, capped so they stay on the upper half.
  const spread = h.errorDeg === null ? null : Math.min(h.errorDeg, 90);
  const detail =
    h.source === 'compass'
      ? `calibration ${ACCURACY_TEXT[h.accuracy ?? 0] ?? '—'}`
      : h.fieldUT !== null
        ? `field ${Math.round(h.fieldUT)} µT`
        : 'gyro-stabilised';

  return (
    <View style={styles.card}>
      <Text style={styles.label}>Phone heading (compass)</Text>
      <View style={styles.center}>
        <View style={styles.dial}>
          {/* Everything bearing-based turns together, opposite to the phone. */}
          <View
            style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${-(h.rotation ?? 0)}deg` }] }]}
            testID="compass-dial"
          >
            {TICKS.map((d) => {
              const major = d % 90 === 0;
              const p = onCircle(d, R - (major ? 9 : 6));
              return (
                <View
                  key={d}
                  style={[
                    styles.tick,
                    major && styles.tickMajor,
                    { left: p.left - 1, top: p.top - (major ? 7 : 4), transform: [{ rotate: `${d}deg` }] },
                  ]}
                />
              );
            })}
            {CARDINALS.map((c) => {
              const p = onCircle(c.deg, R - 32);
              return (
                <Text
                  key={c.label}
                  style={[
                    styles.cardinal,
                    c.label === 'N' && styles.north,
                    { left: p.left - 12, top: p.top - 12, transform: [{ rotate: `${c.deg}deg` }] },
                  ]}
                >
                  {c.label}
                </Text>
              );
            })}
            {showTrack && trackDeg !== null && (
              <View
                style={[styles.trackMarker, { left: onCircle(trackDeg, R - 18).left - 7, top: onCircle(trackDeg, R - 18).top - 7 }]}
              />
            )}
            {/* Needle: red half points north, grey half south. */}
            <View style={[styles.needle, styles.needleNorth]} />
            <View style={[styles.needle, styles.needleSouth]} />
          </View>
          <View style={styles.hub} />
          {/* Fixed accuracy marks: the real heading is probably between them. */}
          {spread !== null &&
            [-spread, spread].map((d, i) => {
              const p = onCircle(d, R - 4);
              return (
                <View
                  key={i}
                  style={[
                    styles.errorMark,
                    { backgroundColor: qualityColor, left: p.left - 2, top: p.top - 9, transform: [{ rotate: `${d}deg` }] },
                  ]}
                />
              );
            })}
          {/* Fixed marker: the direction the top of the phone points. */}
          {h.deg !== null && <View style={styles.lubber} />}
        </View>
      </View>
      <Text style={styles.heading} testID="phone-heading">
        {h.deg === null ? '—' : `${Math.round(h.deg) % 360}° ${cardinal(h.deg)}`}
      </Text>
      <Text style={styles.small}>
        {h.deg === null
          ? 'Waiting for the compass…'
          : `${h.isTrue ? 'True' : 'Magnetic'} north · ${detail}`}
      </Text>
      {h.deg !== null && h.errorDeg !== null && (
        <Text style={[styles.accuracy, { color: qualityColor }]} testID="compass-accuracy">
          ±{Math.round(h.errorDeg)}° · {quality} accuracy
        </Text>
      )}
      {(lowAccuracy || disturbed || quality === 'poor') && (
        <Text style={[styles.small, { color: colors.warn }]} testID="compass-warning">
          {disturbed
            ? 'Magnetic interference nearby: the heading may be off. Move away from metal and speakers.'
            : 'Move the phone in a figure 8, away from metal and electronics, to calibrate.'}
        </Text>
      )}
      <View style={styles.legend}>
        <View style={[styles.legendDot, { backgroundColor: colors.bad }]} />
        <Text style={styles.small}>North</Text>
        <View style={[styles.legendDot, { backgroundColor: colors.warn }]} />
        <Text style={styles.small}>GPS track{trackDeg === null ? ' (when moving)' : ''}</Text>
        {spread !== null && (
          <>
            <View style={[styles.legendBar, { backgroundColor: qualityColor }]} />
            <Text style={styles.small}>Error range</Text>
          </>
        )}
      </View>
      <Text style={styles.note}>
        {Platform.OS === 'android'
          ? 'Points where the top of a flat phone, or the back of an upright one, faces.'
          : 'Points where the top of the phone faces.'}{' '}
        In an aircraft, metal and electronics can deflect the compass; the GPS track is the
        reliable direction of travel.
      </Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: c.card, borderRadius: 12, padding: 14, gap: 6, borderWidth: 1, borderColor: c.border },
    label: { color: c.muted, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 },
    center: { alignItems: 'center', paddingVertical: 8 },
    dial: { width: DIAL, height: DIAL, borderRadius: R, borderWidth: 2, borderColor: c.border, backgroundColor: c.bg },
    tick: { position: 'absolute', width: 2, height: 8, backgroundColor: c.muted, borderRadius: 1 },
    tickMajor: { height: 14, backgroundColor: c.text },
    cardinal: { position: 'absolute', width: 24, height: 24, textAlign: 'center', fontSize: 18, fontWeight: '700', color: c.text },
    north: { color: c.bad },
    trackMarker: {
      position: 'absolute',
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: c.warn,
      borderWidth: 2,
      borderColor: c.bg,
    },
    needle: {
      position: 'absolute',
      left: R - 10,
      width: 0,
      height: 0,
      borderLeftWidth: 10,
      borderRightWidth: 10,
      borderLeftColor: 'transparent',
      borderRightColor: 'transparent',
    },
    needleNorth: { top: R - 62, borderBottomWidth: 62, borderBottomColor: c.bad },
    needleSouth: { top: R, borderTopWidth: 62, borderTopColor: c.muted },
    hub: {
      position: 'absolute',
      left: R - 7,
      top: R - 7,
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: c.text,
      borderWidth: 3,
      borderColor: c.bg,
    },
    lubber: {
      position: 'absolute',
      left: R - 8,
      top: -10,
      width: 0,
      height: 0,
      borderLeftWidth: 8,
      borderRightWidth: 8,
      borderTopWidth: 14,
      borderLeftColor: 'transparent',
      borderRightColor: 'transparent',
      borderTopColor: c.good,
    },
    errorMark: { position: 'absolute', width: 4, height: 18, borderRadius: 2 },
    accuracy: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
    heading: { color: c.text, fontSize: 40, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
    small: { color: c.muted, fontSize: 14, textAlign: 'center' },
    legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 2 },
    legendBar: { width: 4, height: 12, borderRadius: 2, marginLeft: 8 },
    legendDot: { width: 10, height: 10, borderRadius: 5, marginLeft: 8 },
    note: { color: c.muted, fontSize: 12, marginTop: 4 },
  });
