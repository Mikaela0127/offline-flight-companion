import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import {
  appendTrail,
  cardinal,
  emptyTrail,
  formatDuration,
  freshRatio,
  FRESH_FIX_MAX_AGE_MS,
  pressureAltitudeM,
  type Trail,
} from './src/flight';
import { CompassCard } from './src/CompassCard';
import { FlightMap } from './src/FlightMap';
import { GpsState, useBarometer, useGps } from './src/sensors';
import { SettingsProvider, useSettings, useTheme, type Palette } from './src/settings';
import { SettingsScreen } from './src/SettingsScreen';
import {
  ALTITUDE_LABEL,
  convertAltitude,
  convertSpeed,
  formatCoords,
  otherAltitudeUnit,
  otherSpeedUnits,
  SPEED_LABEL,
} from './src/units';

const STALE_RED_MS = 120_000;
const DASH = '—';

const fmt = (v: number | null, digits = 0) => {
  if (v === null || !Number.isFinite(v)) return DASH;
  const rounded = Number(v.toFixed(digits)) || 0; // `|| 0` turns -0 into 0, so no "-0"
  return rounded.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
};

function statusLine(g: GpsState, c: Palette): { text: string; color: string } {
  const age = g.fixAt === null ? null : g.now - g.fixAt;
  switch (g.status) {
    case 'requesting':
      return { text: 'Requesting location permission…', color: c.muted };
    case 'denied':
      return { text: 'Location permission denied. Enable it in Settings.', color: c.bad };
    case 'services-off':
      return { text: 'Location services are off. Turn them on (airplane mode is fine).', color: c.bad };
    case 'error':
      return { text: `GPS error: ${g.error ?? 'unknown'}`, color: c.bad };
    case 'waiting':
      return {
        text: `${g.cached ? 'Only a cached fix so far. ' : ''}Searching for GPS… ${formatDuration(g.now - g.session.watchStartedAt)}`,
        color: c.warn,
      };
    case 'tracking':
      if (age !== null && age >= STALE_RED_MS) return { text: 'GPS lost', color: c.bad };
      if (age !== null && age >= FRESH_FIX_MAX_AGE_MS) return { text: 'GPS stale', color: c.warn };
      return { text: 'GPS tracking', color: c.good };
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <FlightScreen />
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

function useStyles() {
  const { colors } = useTheme();
  return useMemo(() => makeStyles(colors), [colors]);
}

function FlightScreen() {
  useKeepAwake(); // watchPositionAsync stops when the screen locks
  const { settings } = useSettings();
  const { scheme, colors } = useTheme();
  const styles = useStyles();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const gps = useGps();
  const baro = useBarometer();
  const r = gps.readout;
  const s = gps.session;
  const status = statusLine(gps, colors);
  const age = gps.fixAt === null ? null : gps.now - gps.fixAt;
  const ratio = freshRatio(s);
  const cabinM = baro.pressureHPa === null ? null : pressureAltitudeM(baro.pressureHPa);
  // Old readings and cached replays stay visible but dimmed, so they are not mistaken for live ones.
  const stale = gps.cached || (age !== null && age >= FRESH_FIX_MAX_AGE_MS);

  const su = settings.speedUnit;
  const au = settings.altitudeUnit;
  const speed = (ms: number | null, u = su) => `${fmt(convertSpeed(ms, u))} ${SPEED_LABEL[u]}`;
  const alt = (m: number | null, u = au) => `${fmt(convertAltitude(m, u))} ${ALTITUDE_LABEL[u]}`;
  const speedMs = r?.speedMs ?? null;
  const altM = r?.altitudeM ?? null;

  // Breadcrumb trail from live fixes only (session.lastFixAt ignores cached replays).
  const [trail, setTrail] = useState<Trail>(emptyTrail);
  useEffect(() => {
    if (s.lastFixAt !== null && r) setTrail((t) => appendTrail(t, r.longitude, r.latitude, s.lastFixAt as number));
  }, [s.lastFixAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new object only when the fix moves, so the map does not re-center every tick.
  const hasFix = r !== null && s.firstFixAt !== null;
  const mapPosition = useMemo(
    () => (hasFix ? { latitude: r.latitude, longitude: r.longitude } : null),
    [hasFix, r?.latitude, r?.longitude], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <View style={styles.statusRow}>
            <View style={[styles.dot, { backgroundColor: status.color }]} />
            <Text style={[styles.statusText, { color: status.color }]} testID="gps-status">
              {status.text}
            </Text>
          </View>
          <Pressable
            style={styles.gear}
            onPress={() => setSettingsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            testID="open-settings"
            hitSlop={8}
          >
            <Text style={styles.gearText}>⚙︎</Text>
          </Pressable>
        </View>
        <Text style={styles.small}>
          Last fix {age === null ? DASH : `${formatDuration(age)} ago`}
          {'   '}±{fmt(r?.accuracyM ?? null)} m
        </Text>

        <FlightMap
          position={mapPosition}
          trail={trail}
          stale={stale}
          speedText={speed(speedMs)}
          altitudeText={alt(altM)}
        />

        <Big
          label="Ground speed"
          value={fmt(convertSpeed(speedMs, su))}
          unit={SPEED_LABEL[su]}
          sub={otherSpeedUnits(su).map((u) => speed(speedMs, u)).join('   ')}
          testID="speed"
          stale={stale}
        />

        <Big
          label="GPS altitude"
          value={fmt(convertAltitude(altM, au))}
          unit={ALTITUDE_LABEL[au]}
          sub={`${alt(altM, otherAltitudeUnit(au))}   ±${alt(r?.altitudeAccuracyM ?? null)}`}
          testID="altitude"
          stale={stale}
        />

        <Big
          label="Track (GPS course, true)"
          value={r?.trackDeg == null ? DASH : `${Math.round(r.trackDeg) % 360}°`}
          unit={r?.trackDeg == null ? '' : cardinal(r.trackDeg)}
          sub="Direction of travel over the ground"
          testID="track"
          stale={stale}
        />

        <CompassCard
          enabled={gps.status === 'waiting' || gps.status === 'tracking'}
          trackDeg={stale ? null : (r?.trackDeg ?? null)}
        />

        <Card label="Position">
          <Text style={[styles.mono, stale && styles.stale]}>
            {r ? formatCoords(r.latitude, r.longitude, settings.coordFormat) : DASH}
          </Text>
        </Card>

        <Card label="This session">
          <Row k="Time to first fix" v={s.firstFixAt === null ? DASH : formatDuration(s.firstFixAt - s.watchStartedAt)} />
          <Row k="Fresh fix (< 30 s)" v={ratio === null ? DASH : `${fmt(ratio * 100)} %`} />
          <Row k="Fixes received" v={String(s.fixCount)} />
          <Row k="Max ground speed" v={speed(s.maxSpeedMs)} />
          <Row k="Max GPS altitude" v={alt(s.maxAltitudeM)} />
        </Card>

        <Card label="Cabin altitude (barometer)">
          {baro.available === false ? (
            <Text style={styles.small}>No barometer on this device.</Text>
          ) : (
            <>
              <Row k="Cabin pressure" v={`${fmt(baro.pressureHPa, 1)} hPa`} />
              <Row k="Cabin altitude (ISA)" v={alt(cabinM)} />
            </>
          )}
          <Text style={styles.note}>
            The cabin is pressurised, so this is the cabin&apos;s pressure altitude, not the aircraft&apos;s.
          </Text>
        </Card>

        <Text style={styles.note}>
          Works offline from the phone&apos;s GPS. Sit by a window, keep the app open; the screen stays on.
        </Text>
      </ScrollView>
      <SettingsScreen visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </SafeAreaView>
  );
}

function Big(p: { label: string; value: string; unit: string; sub: string; testID: string; stale: boolean }) {
  const styles = useStyles();
  return (
    <Card label={p.label}>
      <View style={styles.bigRow}>
        <Text style={[styles.bigValue, p.stale && styles.stale]} testID={p.testID}>
          {p.value}
        </Text>
        <Text style={styles.bigUnit}>{p.unit}</Text>
      </View>
      <Text style={styles.small}>{p.sub}</Text>
    </Card>
  );
}

function Card(p: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{p.label}</Text>
      {p.children}
    </View>
  );
}

function Row(p: { k: string; v: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.small}>{p.k}</Text>
      <Text style={styles.rowValue}>{p.v}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    content: { padding: 16, gap: 12 },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
    dot: { width: 10, height: 10, borderRadius: 5 },
    statusText: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
    gear: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
    },
    gearText: { color: c.text, fontSize: 20 },
    card: { backgroundColor: c.card, borderRadius: 12, padding: 14, gap: 4, borderWidth: 1, borderColor: c.border },
    label: { color: c.muted, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 },
    bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    bigValue: { color: c.text, fontSize: 48, fontWeight: '700', fontVariant: ['tabular-nums'] },
    bigUnit: { color: c.muted, fontSize: 20 },
    small: { color: c.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
    mono: { color: c.text, fontSize: 18, fontVariant: ['tabular-nums'] },
    row: { flexDirection: 'row', justifyContent: 'space-between' },
    rowValue: { color: c.text, fontSize: 15, fontVariant: ['tabular-nums'] },
    note: { color: c.muted, fontSize: 12, marginTop: 4 },
    stale: { opacity: 0.35 },
  });
