// Offline moving map: Protomaps world basemap (data to zoom 7) bundled in the app,
// the current position and the breadcrumb trail.
//
// The styles load tiles, glyphs and sprites through asset://map/... URLs (tiles as
// pmtiles://asset://map/world.pmtiles), the same on both platforms: MapLibre Native
// reads Android's APK assets and, on iOS, the app bundle's resource folder, where
// plugins/withMapAssets.js puts map-data/ as map/.
//
// - FlightMap: the small card on the main screen. No gestures; tap it to open
//   the full-screen map.
// - FullScreenMap: a regular map. Drag, pinch and rotate; zoom 0 (whole Earth) to
//   10 (a large city fills the screen). It follows the aircraft until the user moves
//   the map; "Center" resumes following. Beyond zoom 7 the bundled data is enlarged,
//   not more detailed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';

import darkStyle from './map/style-dark.json';
import lightStyle from './map/style-light.json';
import { trailSegments, type Trail } from './flight';
import { useStrings, useTheme, type Palette } from './settings';

const MAP_STYLES: Record<'light' | 'dark', StyleSpecification> = {
  dark: darkStyle as unknown as StyleSpecification,
  light: lightStyle as unknown as StyleSpecification,
};

export const MAP_MIN_ZOOM = 0;
export const MAP_MAX_ZOOM = 10;
const CARD_ZOOM = 5;
const FULL_START_ZOOM = 6;
/** Before the first fix, show the whole world rather than an arbitrary place. */
const NO_FIX_ZOOM = 0;
const NO_FIX_CENTER: LngLat = [0, 20];

type LngLat = [number, number];

interface Position {
  latitude: number;
  longitude: number;
}

interface Props {
  position: Position | null;
  trail: Trail;
  stale: boolean;
  /** Short readouts shown on top of the full-screen map, e.g. "828 km/h". */
  speedText: string;
  altitudeText: string;
}

const toLngLat = (p: Position): LngLat => [p.longitude, p.latitude];

/** Trail line and position dot, shared by both maps. */
function PositionLayers({ position, trail, stale }: Pick<Props, 'position' | 'trail' | 'stale'>) {
  const { colors } = useTheme();
  const here = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: position
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: toLngLat(position) } }]
        : [],
    }),
    [position],
  );
  // Segments split at the antimeridian, each with at least two points (an empty
  // collection until then), so a transpacific trail is not drawn round the world.
  const line = useMemo<GeoJSON.FeatureCollection>(() => {
    const segments = trailSegments(trail.points);
    return {
      type: 'FeatureCollection',
      features: segments.length
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: segments } }]
        : [],
    };
  }, [trail]);

  return (
    <>
      <GeoJSONSource id="trail" data={line}>
        <Layer id="trail-line" type="line" paint={{ 'line-color': colors.warn, 'line-width': 3, 'line-opacity': 0.9 }} />
      </GeoJSONSource>
      <GeoJSONSource id="here" data={here}>
        <Layer
          id="here-halo"
          type="circle"
          paint={{ 'circle-radius': 12, 'circle-color': colors.good, 'circle-opacity': stale ? 0.15 : 0.3 }}
        />
        <Layer
          id="here-dot"
          type="circle"
          paint={{
            'circle-radius': 6,
            'circle-color': stale ? colors.muted : colors.good,
            'circle-stroke-color': colors.bg,
            'circle-stroke-width': 2,
          }}
        />
      </GeoJSONSource>
    </>
  );
}

export function FlightMap(props: Props) {
  const { position } = props;
  const [open, setOpen] = useState(false);
  // One array per position, not per render, so the card camera only moves with the fix.
  const center = useMemo(() => (position ? toLngLat(position) : NO_FIX_CENTER), [position]);
  const { scheme, colors } = useTheme();
  const { t } = useStrings();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.card}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={MAP_STYLES[scheme]}
        dragPan={false}
        touchZoom={false}
        doubleTapZoom={false}
        touchRotate={false}
        touchPitch={false}
        compass={false}
        logo={false}
        attribution={false}
      >
        <Camera
          initialViewState={{ zoom: position ? CARD_ZOOM : NO_FIX_ZOOM, center: position ? toLngLat(position) : NO_FIX_CENTER }}
          center={center}
          zoom={position ? CARD_ZOOM : NO_FIX_ZOOM}
          duration={800}
        />
        <PositionLayers {...props} />
      </Map>
      {!position && (
        <View style={styles.overlay} pointerEvents="none">
          <Text style={styles.overlayText}>{t.waitingGps}</Text>
        </View>
      )}
      {/* Transparent layer on top of the map so a tap anywhere opens the full map. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t.openMap}
        testID="open-map"
      />
      <Text style={styles.expandHint} pointerEvents="none">
        {t.tapToExpand}
      </Text>
      <Text style={styles.attribution} pointerEvents="none">
        Protomaps © OpenStreetMap contributors
      </Text>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <FullScreenMap {...props} onClose={() => setOpen(false)} />
      </Modal>
    </View>
  );
}

function FullScreenMap(props: Props & { onClose: () => void }) {
  const { position, onClose, speedText, altitudeText } = props;
  const insets = useSafeAreaInsets();
  const { scheme, colors } = useTheme();
  const { t } = useStrings();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const camera = useRef<CameraRef>(null);
  const [follow, setFollow] = useState(true);
  const [zoom, setZoom] = useState(position ? FULL_START_ZOOM : NO_FIX_ZOOM);
  // The camera's starting view, fixed when the map opens.
  const [initialView] = useState(() => ({
    zoom: position ? FULL_START_ZOOM : NO_FIX_ZOOM,
    center: position ? toLngLat(position) : NO_FIX_CENTER,
  }));

  // Opened before the first fix: zoom in from the world view once a fix arrives.
  const hadFix = useRef(position !== null);
  useEffect(() => {
    if (!follow || !position) return;
    const zoomIn = !hadFix.current;
    hadFix.current = true;
    camera.current?.easeTo({ center: toLngLat(position), ...(zoomIn ? { zoom: FULL_START_ZOOM } : {}), duration: 800 });
  }, [follow, position]);

  const zoomBy = (d: number) => {
    const z = Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, Math.round(zoom) + d));
    camera.current?.zoomTo(z, { duration: 300 });
  };

  return (
    <View style={styles.fullRoot}>
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={MAP_STYLES[scheme]}
          touchPitch={false}
          logo={false}
          attribution={false}
          compass
          compassPosition={{ top: insets.top + 72, right: 16 }}
          scaleBar
          scaleBarPosition={{ top: insets.top + 72, left: 16 }}
          onRegionWillChange={(e) => {
            if (e.nativeEvent.userInteraction) setFollow(false);
          }}
          onRegionDidChange={(e) => setZoom(e.nativeEvent.zoom)}
        >
          <Camera
            ref={camera}
            initialViewState={initialView}
            minZoom={MAP_MIN_ZOOM}
            maxZoom={MAP_MAX_ZOOM}
          />
          <PositionLayers {...props} />
        </Map>

        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <Pressable style={styles.button} onPress={onClose} accessibilityLabel={t.closeMap} testID="close-map">
            <Text style={styles.buttonText}>✕</Text>
          </Pressable>
          <View style={styles.hud} pointerEvents="none">
            <Text style={styles.hudText}>{speedText}</Text>
            <Text style={styles.hudText}>{altitudeText}</Text>
          </View>
        </View>

        <View style={[styles.sideBar, { bottom: insets.bottom + 48 }]} pointerEvents="box-none">
          <Pressable style={styles.button} onPress={() => zoomBy(1)} accessibilityLabel={t.zoomIn}>
            <Text style={styles.buttonText}>+</Text>
          </Pressable>
          <Pressable style={styles.button} onPress={() => zoomBy(-1)} accessibilityLabel={t.zoomOut}>
            <Text style={styles.buttonText}>−</Text>
          </Pressable>
          <Pressable
            style={styles.button}
            onPress={() => {
              setFollow(false);
              camera.current?.zoomTo(MAP_MIN_ZOOM, { duration: 600 });
            }}
            accessibilityLabel={t.wholeWorld}
          >
            <Text style={styles.buttonText}>🌐</Text>
          </Pressable>
          <Pressable
            style={[styles.button, follow && styles.buttonActive]}
            onPress={() => {
              setFollow(true);
              // Re-centre now, even when already following (the effect only runs on change).
              if (position) camera.current?.easeTo({ center: toLngLat(position), duration: 600 });
            }}
            disabled={!position}
            accessibilityLabel={t.centerOnMe}
            testID="center-map"
          >
            <Text style={styles.buttonText}>◎</Text>
          </Pressable>
        </View>

        <Text style={[styles.attribution, { bottom: insets.bottom + 8, right: 8 }]} pointerEvents="none">
          Protomaps © OpenStreetMap contributors · {t.zoom} {zoom.toFixed(1)}
        </Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  card: { height: 300, borderRadius: 12, overflow: 'hidden', backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  overlayText: { color: c.muted, fontSize: 15 },
  expandHint: {
    position: 'absolute',
    top: 8,
    right: 8,
    color: c.text,
    fontSize: 12,
    backgroundColor: c.overlay,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  attribution: {
    position: 'absolute',
    right: 6,
    bottom: 4,
    color: c.muted,
    fontSize: 10,
    backgroundColor: c.overlay,
    paddingHorizontal: 4,
  },
  fullRoot: { flex: 1, backgroundColor: c.bg },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hud: {
    flexDirection: 'row',
    gap: 14,
    backgroundColor: c.overlay,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  hudText: { color: c.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sideBar: { position: 'absolute', right: 12, gap: 10 },
  button: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.border,
  },
  buttonActive: { borderColor: c.good, borderWidth: 2 },
  buttonText: { color: c.text, fontSize: 22 },
});
