/**
 * Student dashboard — route `/console/student` (optionally `?tab=<Tab>`).
 *
 * Reached from app/console/index.tsx (role router) and from login once a
 * student's profile is complete. It is the shell for every student screen:
 *  - Mobile / narrow (< 768px): a header (logo, notifications bell, avatar),
 *    a tab body, and a bottom tab bar (Home, Requests, Plan, Account). The
 *    Notifications tab has no bottom-bar button and is opened from the header
 *    bell; the header avatar opens Account ('settings'). The 'profile' tab is
 *    only reachable through the `tab` URL param.
 *  - Desktop browser (web window >= 768px): renders ConsoleStudentPC instead, passing the profile.
 *
 * Each tab body is wrapped in a TabPane, so a tab mounts on first visit and is
 * then kept alive (hidden) when the user switches away.
 *
 * Data loaded (through the `api` client, which calls the Rust/Axum backend):
 *  - the stored session (AsyncStorage) — no session → `/landing`;
 *  - `profiles` row for the user — role 'scribe' → redirected to `/console/scribe`;
 *  - unread `notifications` count (rows with is_read = 0) for the bell dot.
 * The avatar photo comes from AsyncStorage key `profile_photo_<userId>`, and a
 * one-time welcome toast is gated by AsyncStorage key `welcome_toast_shown`.
 *
 * Accessibility: tabs announce the selection to screen readers and expose
 * role="tab" + selected state; decorative icons/labels inside are hidden from
 * the accessibility tree so each tab is read once.
 */
import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { api } from '@/core/api';
import AsyncStorage from '@react-native-async-storage/async-storage';

import StudentHomeView from '@/components/student/StudentHomeView';
import StudentRequestsView from '@/components/student/StudentRequestsView';
import StudentProfileView from '@/components/student/StudentProfileView';
import SharedSettingsView from '@/components/shared/SharedSettingsView';
import SharedNotificationsView from '@/components/shared/SharedNotificationsView';
import StudentPlanView from '@/components/student/StudentPlanView';
import { ConsoleStudentPC } from '@/desktop';
import { DESKTOP_MIN_WIDTH } from '@/desktop/layout';
import { TabPane } from '@/components/ui/TabPane';
import { ClassicHeader } from '@/components/navigation/ClassicHeader';
import { PortalTabBar } from '@/components/navigation/PortalTabBar';


/** Every screen the dashboard can show; also the accepted values of the `?tab=` route param. */
type Tab = 'home' | 'requests' | 'plan' | 'profile' | 'settings' | 'notifications';

/** Strict whitelist and aliases to prevent invalid tab params from causing blank screens. */
const VALID_TABS: Record<string, Tab> = {
  home: 'home',
  requests: 'requests',
  plan: 'plan',
  schedule: 'plan', // Map 'schedule' alias to 'plan'
  settings: 'settings',
  account: 'settings', // Map 'account' alias to 'settings'
  profile: 'profile',
  notifications: 'notifications',
};

/** Normalizes and validates any tab param, strictly defaulting to 'home' on empty or invalid values. */
function resolveTab(rawTab?: string | string[]): Tab {
  if (typeof rawTab === 'string') {
    const key = rawTab.trim().toLowerCase();
    if (key && VALID_TABS[key]) {
      return VALID_TABS[key];
    }
  }
  return 'home';
}


// ── Design tokens (light theme) ────────────────────────────────
const BG         = '#f9fafb';   // clean off-white background
const ACCENT     = '#2563eb';   // blue primary
const MUTED      = '#64748b';

/**
 * Student dashboard screen (default export for the `/console/student` route).
 *
 * Side effects: reads the session and `profiles` row, counts unread
 * `notifications`, reads/writes AsyncStorage (avatar photo, welcome-toast flag)
 * and may redirect to `/landing` or `/console/scribe`.
 *
 * @returns The desktop console, a loading spinner, or the mobile tabbed layout.
 */
export default function StudentDashboard() {
  const { width: windowWidth } = useWindowDimensions();

  // ── ALL STATE (must come before any useEffect) ──────────────────────────
  const [mounted, setMounted]       = useState(false);
  const [screenWidth, setScreenWidth] = useState(windowWidth);
  const params = useLocalSearchParams<{ tab?: string }>();
  const [loading, setLoading]       = useState(true);
  const [profile, setProfile]       = useState<any>(null);
  const [activeTab, setActiveTab]   = useState<Tab>(() => resolveTab(params.tab));
  const [unreadNotifs, setUnread]   = useState(0);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);

  // ── ALL EFFECTS (after all state) ───────────────────────────────────────
  // Mount guard: sync real window width after hydration to avoid SSR mismatch
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      setScreenWidth(window.innerWidth);
    }
    setMounted(true);
  }, []);

  // Web only: track browser resizes so the layout can switch between mobile and desktop live.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const handleResize = () => setScreenWidth(window.innerWidth);
      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }
  }, []);

  // Only evaluate responsive layout AFTER client has mounted (avoids SSR mismatch)
  const currentWidth = mounted ? screenWidth : windowWidth;
  // Desktop console on wide web windows only; phones and tablets always get the phone tabs.
  const isDesktop = Platform.OS === 'web' && currentWidth >= DESKTOP_MIN_WIDTH;

  // ── HELPER FUNCTIONS ───────────────────────────────────────────────────
  /**
   * Counts the user's unread notifications (`notifications` rows with
   * is_read = 0) and stores the number for the header bell's red dot.
   * @param uid The signed-in user's id.
   */
  const fetchUnread = async (uid: string) => {
    const { data } = await api
      .from('notifications').select('id').eq('user_id', uid).eq('is_read', 0);
    setUnread(data?.length ?? 0);
  };

  /**
   * Loads everything the dashboard shell needs and guards the route.
   * Also passed to ConsoleStudentPC as `onRefresh` so the desktop view can reload it.
   *
   * Side effects: may redirect to `/landing` (no session or any error) or to
   * `/console/scribe` (user is a scribe); sets profile, unread count, avatar
   * photo and the welcome-toast flag; always clears `loading` at the end.
   */
  const fetchSession = async () => {
    try {
      // 1. Session check — the shim keeps the signed-in user in AsyncStorage.
      const { data: { session } } = await api.auth.getSession();
      if (!session) { router.replace('/landing'); return; }

      // 2. Load the full profile row and bounce scribes to their own dashboard.
      const { data: profileData } = await api
        .from('profiles').select('*').eq('id', session.user.id).single();

      if (profileData?.role === 'scribe') { router.replace('/console/scribe' as any); return; }

      // 3. Store the profile and fetch the unread count in the background (not awaited).
      setProfile(profileData);
      fetchUnread(session.user.id);

      // Avatar: the uploaded photo (profiles.avatar_url) wins; otherwise the copy cached on this device.
      const localPhoto = profileData?.avatar_url || await AsyncStorage.getItem(`profile_photo_${session.user.id}`);
      if (localPhoto) {
        setProfilePhoto(localPhoto);
      }
    } catch {
      router.replace('/landing');
    } finally {
      setLoading(false);
    }
  };

  // Load session/profile once on mount.
  useEffect(() => { fetchSession(); }, []);

  useEffect(() => {
    setActiveTab(resolveTab(params.tab));
  }, [params.tab]);

  // Re-read the cached avatar whenever the screen regains focus or the tab changes,
  // so a photo changed in Profile/Settings shows up in the header immediately.
  useFocusEffect(
    useCallback(() => {
      if (profile?.id) {
        AsyncStorage.getItem(`profile_photo_${profile.id}`).then((photo) => {
          if (photo) setProfilePhoto(photo);
        });
      }
    }, [profile?.id, activeTab])
  );

  // ── RENDER ──────────────────────────────────────────────────────────────
  // Full-screen spinner until fetchSession() finishes (or redirects).
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' }}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={ACCENT} />
        <Text style={{ color: MUTED, marginTop: 12, fontSize: 14 }}>Loading your dashboard…</Text>
      </View>
    );
  }

  // Wide screens get the separate desktop console (its own sidebar and tabs).
  if (isDesktop) {
    return (
      <ConsoleStudentPC
        userProfile={profile}
        onRefresh={fetchSession}
        unreadCount={unreadNotifs}
        onNotificationsOpened={() => setUnread(0)}
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(resolveTab(tab))}
      />
    );
  }

  // Mobile layout. On web the root is locked to the viewport height so only the
  // tab body scrolls and the header / bottom bar stay fixed.
  return (
    <View style={{ flex: 1, backgroundColor: BG, height: Platform.OS === 'web' ? '100vh' as any : '100%', maxHeight: Platform.OS === 'web' ? '100vh' as any : undefined, overflow: 'hidden' }}>
      <StatusBar style="dark" />

      {/* ── HEADER (Classic Header active) ── */}
      <ClassicHeader
        role="student"
        unreadCount={unreadNotifs}
        isNotificationActive={activeTab === 'notifications'}
        profilePhoto={profilePhoto}
        fullName={profile?.full_name}
        onNotificationPress={() => { setActiveTab('notifications'); setUnread(0); }}
        onProfilePress={() => setActiveTab('settings')}
      />

      {/* ── CONTENT ── */}
      <View style={{ flex: 1, overflow: 'hidden', minHeight: 0 }}>
        <TabPane active={activeTab === 'home'} preload={true}>
          <StudentHomeView />
        </TabPane>
        <TabPane active={activeTab === 'requests'}><StudentRequestsView /></TabPane>
        <TabPane active={activeTab === 'plan'}><StudentPlanView /></TabPane>
        <TabPane active={activeTab === 'profile'}><StudentProfileView /></TabPane>
        <TabPane active={activeTab === 'settings'}><SharedSettingsView /></TabPane>
        <TabPane active={activeTab === 'notifications'}>
          <SharedNotificationsView onOpenTab={(tab) => setActiveTab(resolveTab(tab))} onUnreadChange={setUnread} />
        </TabPane>
      </View>

      {/* ── Bottom tab bar (one shared component for both portals) ── */}
      <PortalTabBar role="student" activeTab={activeTab} onSelect={(id) => setActiveTab(resolveTab(id))} />

    </View>
  );
}
