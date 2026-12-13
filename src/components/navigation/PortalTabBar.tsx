/**
 * PortalTabBar — the docked bottom tab bar shared by the student and scribe consoles.
 *
 * One component for both portals: only the tab list, labels and accent colour differ, and those
 * live in PORTAL_TABS / PORTAL_TAB_COLORS below. The consoles just render
 * `<PortalTabBar role="student" activeTab={tab} onSelect={setTab} />`.
 *
 * The active tab gets a rounded tinted highlight that is always mounted (only its opacity changes) —
 * toggling a background colour from 'transparent' let Android's new architecture flatten the view and
 * redraw the highlight with square corners.
 */
import React from 'react';
import { View, Text, TouchableOpacity, LayoutAnimation, UIManager, Platform, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '@/core/translation';
import { announceForAccessibility } from '@/core/a11y';

// Smooth tab switches on Android (LayoutAnimation is opt-in there).
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export type PortalRole = 'student' | 'scribe';

type IconName = keyof typeof Ionicons.glyphMap;
interface PortalTab {
  id: string;
  /** Translation key of the visible (and spoken) label. */
  labelKey: 'nav_home' | 'nav_requests' | 'nav_plan' | 'nav_explore' | 'nav_applied' | 'nav_account';
  iconActive: IconName;
  iconInactive: IconName;
}

/** Bottom-bar tabs per portal, in display order. Tab ids match each console's tab names. */
export const PORTAL_TABS: Record<PortalRole, PortalTab[]> = {
  student: [
    { id: 'home', labelKey: 'nav_home', iconActive: 'home', iconInactive: 'home-outline' },
    { id: 'requests', labelKey: 'nav_requests', iconActive: 'document-text', iconInactive: 'document-text-outline' },
    { id: 'plan', labelKey: 'nav_plan', iconActive: 'calendar', iconInactive: 'calendar-outline' },
    { id: 'settings', labelKey: 'nav_account', iconActive: 'person', iconInactive: 'person-outline' },
  ],
  scribe: [
    { id: 'home', labelKey: 'nav_home', iconActive: 'home', iconInactive: 'home-outline' },
    { id: 'explore', labelKey: 'nav_explore', iconActive: 'search', iconInactive: 'search-outline' },
    { id: 'commitments', labelKey: 'nav_applied', iconActive: 'calendar', iconInactive: 'calendar-outline' },
    { id: 'settings', labelKey: 'nav_account', iconActive: 'person', iconInactive: 'person-outline' },
  ],
};

/** Accent (icon, label, indicator) and highlight tint per portal. */
const PORTAL_TAB_COLORS: Record<PortalRole, { accent: string; tint: string }> = {
  student: { accent: '#2563EB', tint: '#EFF6FF' },
  scribe: { accent: '#16A34A', tint: '#F0FDF4' },
};

const IDLE = '#64748B';

export interface PortalTabBarProps {
  role: PortalRole;
  /** Id of the selected tab (other ids, e.g. 'notifications', simply highlight nothing). */
  activeTab: string;
  /** Called with the tapped tab's id. */
  onSelect: (tabId: string) => void;
}

export function PortalTabBar({ role, activeTab, onSelect }: PortalTabBarProps) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { accent, tint } = PORTAL_TAB_COLORS[role];

  return (
    <SafeAreaView edges={['bottom']} style={styles.bar}>
      <View style={[styles.row, { paddingBottom: insets.bottom > 0 ? 6 : 10 }]}>
        {PORTAL_TABS[role].map((tab) => {
          const active = activeTab === tab.id;
          const label = t(tab.labelKey);
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                onSelect(tab.id);
                announceForAccessibility(`${label} tab selected`);
              }}
              activeOpacity={0.7}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${label} tab`}
              accessibilityHint={`Switches to ${label} screen`}
            >
              <View collapsable={false} style={styles.pill}>
                <View collapsable={false} style={[styles.highlight, { backgroundColor: tint, opacity: active ? 1 : 0 }]} />
                <Ionicons
                  name={active ? tab.iconActive : tab.iconInactive}
                  size={24}
                  color={active ? accent : IDLE}
                  importantForAccessibility="no"
                  accessibilityElementsHidden
                />
                <Text
                  style={[styles.label, { color: active ? accent : IDLE, fontWeight: active ? '800' : '500' }]}
                  importantForAccessibility="no"
                  accessibilityElementsHidden
                >
                  {label}
                </Text>
                <View style={[styles.indicator, { backgroundColor: active ? accent : 'transparent' }]} />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    boxShadow: '0px -3px 14px rgba(15,23,42,0.05)',
    zIndex: 100,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 8, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 22, paddingVertical: 7, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minWidth: 76 },
  highlight: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 22, pointerEvents: 'none' },
  label: { fontFamily: 'Roboto', fontSize: 11.5, letterSpacing: -0.1, marginTop: 3 },
  indicator: { width: 18, height: 3, borderRadius: 1.5, marginTop: 4 },
});

export default PortalTabBar;
