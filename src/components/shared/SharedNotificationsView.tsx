/**
 * SharedNotificationsView - the "Notifications" tab shared by both consoles.
 *
 * Mounted inside a TabPane by app/console/student/index.tsx and app/console/scribe/index.tsx
 * (opened from the header bell). Information-first design:
 *   - header: title, role-based subtitle, unread count pill, "Mark all as read" (outlined);
 *   - filters: All · Unread · Applications · Updates;
 *   - list grouped by day (Today / Yesterday / Earlier) with compact cards;
 *   - each card gets a contextual icon + colour from its title (application, confirmed, pending,
 *     cancelled, emergency, message, badge, general) — see `classifyNotification`;
 *   - unread cards are tinted with a "New" pill, read cards are plain white;
 *   - the whole card is the action: tapping marks it read and opens the related tab/page.
 *
 * Data (via the `api` client → Rust/Axum backend): `profiles.role` (theme + tap targets) and
 * the user's `notifications` rows (`is_read` 0/1). Notifications have no link to a specific
 * request, so taps open the relevant tab (e.g. Requests / Schedule) rather than one request.
 * Reloads every time the tab becomes visible, and on pull-to-refresh.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';
import { alertBox } from '@/core/alertBox';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { api } from '@/core/api';
import { useLanguage } from '@/core/translation';
import { useTabActive } from '@/components/ui/TabPane';
import { setNotificationsScreenOpen } from '@/core/notificationWatcher';
import { haptic } from '@/core/haptics';
import { announceForAccessibility } from '@/core/a11y';

/** One `notifications` row. `is_read` is stored as an integer flag: 0 = unread, 1 = read. */
interface Notification {
  id: number;
  user_id: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

type Role = 'student' | 'scribe';
type Filter = 'all' | 'unread' | 'applications' | 'updates';
type Group = 'today' | 'yesterday' | 'earlier';

/** What a notification is about — decides its icon, colour, filter and tap target. */
type Kind = 'application' | 'success' | 'pending' | 'alert' | 'urgent' | 'message' | 'achievement' | 'general';

const KIND_STYLE: Record<Kind, { icon: React.ComponentProps<typeof Feather>['name']; color: string; tint: string }> = {
  application: { icon: 'user-plus', color: '#2563EB', tint: '#EFF6FF' },      // blue: application received
  success: { icon: 'user-check', color: '#16A34A', tint: '#F0FDF4' },         // green: confirmed / accepted / filled
  pending: { icon: 'clock', color: '#EA580C', tint: '#FFF7ED' },              // orange: awaiting / status update
  alert: { icon: 'x-circle', color: '#DC2626', tint: '#FEF2F2' },             // red: cancelled / withdrawn / rejected
  urgent: { icon: 'alert-triangle', color: '#DC2626', tint: '#FEF2F2' },      // red: emergency / SOS
  message: { icon: 'message-circle', color: '#7C3AED', tint: '#F5F3FF' },     // purple: chat message
  achievement: { icon: 'award', color: '#D97706', tint: '#FFFBEB' },          // amber: badge earned
  general: { icon: 'bell', color: '#475569', tint: '#F1F5F9' },               // slate: anything else
};

/** Kinds shown under the "Applications" filter; everything else is an "Update". */
const APPLICATION_KINDS: Kind[] = ['application', 'success', 'pending', 'alert'];

/**
 * Picks a kind from the notification title (titles the app sends: "New Scribe Application",
 * "Scribe Confirmed", "Application Update", "✅ SOS Request Filled", "🚨 Emergency Scribe Needed!",
 * "Request Cancelled", "💬 Name (Student)", "Gold Scribe", ...). Order matters.
 */
function classifyNotification(n: Notification): Kind {
  const title = (n.title || '').trim();
  const t = title.toLowerCase();
  if (title.startsWith('💬') || /\bmessage\b/.test(t)) return 'message';
  if (/filled|accepted|confirmed|approved|verified/.test(t)) return 'success';
  if (/emergency|\bsos\b|urgent/.test(t)) return 'urgent';
  if (/cancel|withdrawn|rejected|declined|removed/.test(t)) return 'alert';
  if (/new scribe application|new application|applied|invit/.test(t)) return 'application';
  if (/pending|awaiting|update|reminder|restricted|locked/.test(t)) return 'pending';
  if (/hero|volunteer|ally|gold|silver|bronze|elite|badge|achievement/.test(t)) return 'achievement';
  return 'general';
}

/** Where tapping a notification should take the user (a console tab or a page), if anywhere. */
function tapTarget(kind: Kind, role: Role): { tab?: string; route?: string } | null {
  if (kind === 'urgent') return { tab: 'home' };
  if (kind === 'achievement') return role === 'scribe' ? { route: '/console/scribe/achievements' } : null;
  if (kind === 'general') return null;
  // applications, confirmations, updates, cancellations and messages live with the requests.
  return { tab: role === 'scribe' ? 'commitments' : 'requests' };
}

/** "11 Dec · 12:23 AM" ('' when the timestamp cannot be read). */
function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  return `${day} · ${time}`;
}

/** Today / Yesterday / Earlier, by the device's local date. */
function groupOf(iso: string): Group {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'earlier';
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const diffDays = Math.floor((startOfToday.getTime() - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  return 'earlier';
}

export interface SharedNotificationsViewProps {
  /** Opens a console tab (e.g. 'requests', 'commitments', 'home') when a notification is tapped. */
  onOpenTab?: (tab: string) => void;
  /** Reports the current unread count so the header bell badge stays in sync. */
  onUnreadChange?: (count: number) => void;
}

/**
 * Notification inbox for the current user (reads the session itself).
 * Side effects: updates `notifications.is_read` when the user taps a card or "Mark all as read".
 */
export default function SharedNotificationsView({ onOpenTab, onUnreadChange }: SharedNotificationsViewProps = {}) {
  const { t } = useLanguage();
  const isActive = useTabActive();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [role, setRole] = useState<Role>('student');
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [filter, setFilter] = useState<Filter>('all');

  /** Loads the role and the notification list (newest first). Errors are only logged. */
  const fetchNotifications = useCallback(async () => {
    try {
      const { data: { session } } = await api.auth.getSession();
      if (!session) return;

      const { data: profile } = await api.from('profiles').select('role').eq('id', session.user.id).single();
      if (profile?.role) setRole(profile.role === 'scribe' ? 'scribe' : 'student');

      const { data: notifs, error } = await api
        .from('notifications')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setNotifications(notifs || []);
    } catch (err) {
      console.warn('Error loading notifications:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Reload whenever the tab is opened (the tab stays mounted, so a one-time load would go stale).
  useEffect(() => {
    if (isActive) fetchNotifications();
  }, [isActive, fetchNotifications]);

  // While this tab is visible the notification watcher checks every 3 s instead of 10 s.
  useEffect(() => {
    setNotificationsScreenOpen(isActive);
    return () => setNotificationsScreenOpen(false);
  }, [isActive]);

  const unreadCount = useMemo(() => notifications.filter((n) => n.is_read === 0).length, [notifications]);

  // Keep the header bell badge in sync.
  useEffect(() => {
    if (!loading) onUnreadChange?.(unreadCount);
  }, [unreadCount, loading, onUnreadChange]);

  /** Sets `is_read = 1` on all of the user's notifications. */
  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0) return;
    const previous = notifications;
    setNotifications(notifications.map((n) => ({ ...n, is_read: 1 })));
    haptic('success');
    announceForAccessibility('All notifications marked as read');
    try {
      const { data: { session } } = await api.auth.getSession();
      if (!session) return;
      const { error } = await api.from('notifications').update({ is_read: 1 }).eq('user_id', session.user.id);
      if (error) throw error;
    } catch (err: any) {
      setNotifications(previous);
      alertBox(t('error'), err?.message || 'Failed to update notifications.');
    }
  };

  /** Marks one notification read (optimistic) and opens its related tab/page. */
  const handleOpen = async (item: Notification, kind: Kind) => {
    haptic('tap');
    if (item.is_read === 0) {
      setNotifications((list) => list.map((n) => (n.id === item.id ? { ...n, is_read: 1 } : n)));
      api
        .from('notifications')
        .update({ is_read: 1 })
        .eq('id', item.id)
        .then(({ error }: any) => {
          if (error) console.error('Error marking notification as read:', error);
        });
    }
    const target = tapTarget(kind, role);
    if (target?.route) router.push(target.route as any);
    else if (target?.tab && onOpenTab) onOpenTab(target.tab);
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchNotifications();
  };

  // Role theme: blue for students, green for scribes.
  const isStudent = role === 'student';
  const theme = isStudent
    ? { color: '#2563EB', tint: '#EFF6FF', unreadBg: '#F5F9FF', unreadBorder: '#BFDBFE' }
    : { color: '#16A34A', tint: '#F0FDF4', unreadBg: '#F5FCF8', unreadBorder: '#BBF7D0' };

  // Apply the filter, then split into day groups (list is already newest first).
  const visible = useMemo(() => {
    return notifications
      .map((n) => ({ n, kind: classifyNotification(n) }))
      .filter(({ n, kind }) => {
        if (filter === 'unread') return n.is_read === 0;
        if (filter === 'applications') return APPLICATION_KINDS.includes(kind);
        if (filter === 'updates') return !APPLICATION_KINDS.includes(kind);
        return true;
      });
  }, [notifications, filter]);

  const groups = useMemo(() => {
    const out: { key: Group; items: typeof visible }[] = [];
    for (const entry of visible) {
      const key = groupOf(entry.n.created_at);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(entry);
      else out.push({ key, items: [entry] });
    }
    return out;
  }, [visible]);

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={theme.color} />
      </View>
    );
  }

  const groupLabel: Record<Group, string> = { today: t('notif_today'), yesterday: t('notif_yesterday'), earlier: t('notif_earlier') };
  const filters: { id: Filter; label: string; count?: number }[] = [
    { id: 'all', label: t('notif_filter_all'), count: notifications.length },
    { id: 'unread', label: t('notif_filter_unread'), count: unreadCount },
    { id: 'applications', label: t('notif_filter_applications') },
    { id: 'updates', label: t('notif_filter_updates') },
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[theme.color]} tintColor={theme.color} />}
    >
      {/* ── Header ── */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header">{t('notif_title')}</Text>
          <Text style={styles.subtitle}>{isStudent ? t('notif_sub_student') : t('notif_sub_scribe')}</Text>
        </View>
        {unreadCount > 0 && (
          <View style={[styles.unreadPill, { backgroundColor: theme.tint }]}>
            <Text style={[styles.unreadPillText, { color: theme.color }]}>{t('notif_unread_count', { count: unreadCount })}</Text>
          </View>
        )}
      </View>

      {unreadCount > 0 && (
        <TouchableOpacity
          onPress={handleMarkAllAsRead}
          activeOpacity={0.75}
          style={[styles.markAllButton, { borderColor: theme.color }]}
          accessibilityRole="button"
          accessibilityLabel={`${t('notif_mark_all')}, ${unreadCount}`}
        >
          <Feather name="check-circle" size={15} color={theme.color} />
          <Text style={[styles.markAllText, { color: theme.color }]}>{t('notif_mark_all')}</Text>
        </TouchableOpacity>
      )}

      {/* ── Filters ── */}
      {notifications.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filters.map((f) => {
            const selected = filter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setFilter(f.id)}
                activeOpacity={0.8}
                style={[styles.chip, selected && { backgroundColor: theme.color, borderColor: theme.color }]}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={f.count !== undefined ? `${f.label}, ${f.count}` : f.label}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {f.label}
                  {f.count !== undefined && f.count > 0 ? ` ${f.count}` : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* ── List / empty states ── */}
      {notifications.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.tint }]}>
            <Feather name="bell" size={26} color={theme.color} />
          </View>
          <Text style={styles.emptyTitle}>{t('all_caught_up')}</Text>
          <Text style={styles.emptyText}>{t('no_notifications_desc')}</Text>
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: '#F1F5F9' }]}>
            <Feather name={filter === 'unread' ? 'check-circle' : 'inbox'} size={26} color="#64748B" />
          </View>
          <Text style={styles.emptyTitle}>{filter === 'unread' ? t('all_caught_up') : t('notif_empty_filter_title')}</Text>
          <Text style={styles.emptyText}>{filter === 'unread' ? t('no_notifications_desc') : t('notif_empty_filter_desc')}</Text>
        </View>
      ) : (
        groups.map((group) => (
          <View key={group.key} style={styles.group}>
            <Text style={styles.groupLabel} accessibilityRole="header">{groupLabel[group.key]}</Text>
            {group.items.map(({ n, kind }) => {
              const isUnread = n.is_read === 0;
              const ks = KIND_STYLE[kind];
              const stamp = formatStamp(n.created_at);
              return (
                <TouchableOpacity
                  key={n.id}
                  onPress={() => handleOpen(n, kind)}
                  activeOpacity={0.85}
                  style={[
                    styles.card,
                    isUnread
                      ? { backgroundColor: theme.unreadBg, borderColor: theme.unreadBorder }
                      : { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${isUnread ? `${t('notif_new')}. ` : ''}${n.title}. ${n.message}. ${stamp}`}
                >
                  <View style={[styles.cardIcon, { backgroundColor: ks.tint }]}>
                    <Feather name={ks.icon} size={18} color={ks.color} />
                  </View>
                  <View style={styles.cardBody}>
                    <View style={styles.cardTitleRow}>
                      <Text style={[styles.cardTitle, !isUnread && styles.cardTitleRead]} numberOfLines={2}>{n.title}</Text>
                      {isUnread && (
                        <View style={[styles.newPill, { backgroundColor: theme.color }]}>
                          <Text style={styles.newPillText}>{t('notif_new')}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.cardMessage} numberOfLines={3}>{n.message}</Text>
                    {stamp ? <Text style={styles.cardStamp}>{stamp}</Text> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' },
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 110 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontFamily: 'Roboto', fontSize: 26, fontWeight: '900', color: '#0F172A', letterSpacing: -0.5 },
  subtitle: { fontFamily: 'Roboto', fontSize: 13.5, color: '#475569', marginTop: 3, lineHeight: 19 },
  unreadPill: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, marginTop: 4 },
  unreadPillText: { fontFamily: 'Roboto', fontSize: 12.5, fontWeight: '800' },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1.5,
    backgroundColor: '#FFFFFF',
    marginTop: 10,
  },
  markAllText: { fontFamily: 'Roboto', fontSize: 13, fontWeight: '800' },
  filterRow: { gap: 8, paddingTop: 14, paddingBottom: 4 },
  chip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontFamily: 'Roboto', fontSize: 13, fontWeight: '700', color: '#334155' },
  chipTextSelected: { color: '#FFFFFF' },
  group: { marginTop: 18 },
  groupLabel: {
    fontFamily: 'Roboto',
    fontSize: 11.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1.5,
    marginBottom: 10,
    boxShadow: '0px 2px 8px rgba(15,23,42,0.04)',
  },
  cardIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardTitle: { flex: 1, fontFamily: 'Roboto', fontSize: 14.5, fontWeight: '800', color: '#0F172A', lineHeight: 19 },
  cardTitleRead: { fontWeight: '700', color: '#334155' },
  newPill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999, marginTop: 1 },
  newPillText: { fontFamily: 'Roboto', fontSize: 10.5, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.3 },
  cardMessage: { fontFamily: 'Roboto', fontSize: 13, color: '#475569', lineHeight: 18, marginTop: 4 },
  cardStamp: { fontFamily: 'Roboto', fontSize: 11.5, color: '#64748B', marginTop: 6 },
  empty: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
    marginTop: 20,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { fontFamily: 'Roboto', fontSize: 16.5, fontWeight: '900', color: '#0F172A' },
  emptyText: { fontFamily: 'Roboto', fontSize: 13, color: '#64748B', marginTop: 5, textAlign: 'center', lineHeight: 18 },
});
