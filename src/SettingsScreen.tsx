// Settings: theme and display units. Changes apply immediately and are saved.
import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSettings, useTheme, type Palette, type Settings } from './settings';

interface Option<T> {
  value: T;
  label: string;
}

const SECTIONS: {
  [K in keyof Settings]: { title: string; note?: string; options: Option<Settings[K]>[] };
} = {
  theme: {
    title: 'Appearance',
    note: 'System follows the phone’s light/dark setting. The map changes with it.',
    options: [
      { value: 'system', label: 'System' },
      { value: 'light', label: 'Light' },
      { value: 'dark', label: 'Dark' },
    ],
  },
  speedUnit: {
    title: 'Speed',
    options: [
      { value: 'kmh', label: 'km/h' },
      { value: 'kt', label: 'knots' },
      { value: 'mph', label: 'mph' },
    ],
  },
  altitudeUnit: {
    title: 'Altitude',
    note: 'Also used for the cabin altitude.',
    options: [
      { value: 'ft', label: 'feet' },
      { value: 'm', label: 'metres' },
    ],
  },
  coordFormat: {
    title: 'Coordinates',
    options: [
      { value: 'decimal', label: '25.0797°' },
      { value: 'dms', label: '25°04′47″' },
    ],
  },
};

const ORDER: (keyof Settings)[] = ['theme', 'speedUnit', 'altitudeUnit', 'coordFormat'];

export function SettingsScreen({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { settings, update } = useSettings();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
          <Pressable onPress={onClose} style={styles.done} accessibilityRole="button" testID="close-settings">
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {ORDER.map((key) => {
            const section = SECTIONS[key] as { title: string; note?: string; options: Option<string>[] };
            return (
              <View key={key} style={styles.section}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <View style={styles.segment}>
                  {section.options.map((o) => {
                    const selected = settings[key] === o.value;
                    return (
                      <Pressable
                        key={o.value}
                        style={[styles.option, selected && styles.optionSelected]}
                        onPress={() => update({ [key]: o.value } as Partial<Settings>)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        testID={`setting-${key}-${o.value}`}
                      >
                        <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{o.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {section.note && <Text style={styles.note}>{section.note}</Text>}
              </View>
            );
          })}
          <Text style={styles.footer}>
            Map data © OpenStreetMap contributors, available under the Open Database License
            (openstreetmap.org/copyright). Map tiles and styles: Protomaps (BSD-3-Clause; design
            CC0). Fonts: Noto Sans (SIL Open Font License 1.1).
          </Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 8,
    },
    title: { color: c.text, fontSize: 28, fontWeight: '700' },
    done: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
    doneText: { color: c.text, fontSize: 16, fontWeight: '600' },
    content: { padding: 16, gap: 22 },
    section: { gap: 8 },
    sectionTitle: { color: c.muted, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 },
    segment: {
      flexDirection: 'row',
      backgroundColor: c.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      padding: 4,
      gap: 4,
    },
    option: { flex: 1, paddingVertical: 12, borderRadius: 9, alignItems: 'center' },
    optionSelected: { backgroundColor: c.good },
    optionText: { color: c.text, fontSize: 15, fontWeight: '500' },
    optionTextSelected: { color: c.onAccent, fontWeight: '700' },
    note: { color: c.muted, fontSize: 12 },
    footer: { color: c.muted, fontSize: 11, marginTop: 8 },
  });
