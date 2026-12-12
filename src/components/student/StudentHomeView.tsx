/**
 * StudentHomeView — the "Home" tab of the student portal.
 *
 * Rendered inside a keep-alive <TabPane> by the student console (app/console/student/index.tsx).
 * Shows a greeting header, a verification status card (complete profile / pending / verified), a
 * request statistics strip, the "My Schedule" list of matched and SOS exams (expandable cards with
 * call, chat, declaration and SOS actions), a support link, and two modals: the scribe declaration
 * certificate and the "call your scribe" bottom sheet.
 *
 * Data: reads `profiles` (own row, plus matched scribes via core/profileLookup `getProfilesByIds`),
 * `exam_requests` and `assignment_requests`; writes `profiles.verification_status`, `exam_requests`
 * (SOS reopen) and `notifications` (SOS broadcast). All of it goes through the `api` object from
 * core/api.ts, a custom shim that sends `POST /api/query` to the Rust/Axum backend. The profile photo is read from AsyncStorage (`profile_photo_<userId>`).
 * Navigates to complete_profile, request_form, view_applications, common/chat and common/support.
 */
import React, { useState, useCallback, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';
import { alertBox } from '@/core/alertBox';
import { Feather, Ionicons, FontAwesome5 } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { api } from '@/core/api';
import { useLanguage } from '@/core/translation';
import { isWithin24HoursOfExam, isExamPast, parseExamDate } from '@/core/examDate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { gradient, STUDENT_THEME as THEME } from '@/core/portalTheme';
import { useInDesktopShell } from '@/desktop/layout';
import { useTabActive } from '@/components/ui/TabPane';
import { readScreenCache, writeScreenCache } from '@/core/screenCache';
import { getProfilesByIds } from '@/core/profileLookup';
import { fetchPendingApplications, acceptApplication } from '@/core/applications';
import { CallSheetModal } from '@/components/common/modals/CallSheetModal';
import { RatingModal } from '@/components/common/modals/RatingModal';
import { StudentRequestCard } from '@/components/student/StudentRequestCard';
import { openVoiceAssistant } from '@/components/common/UniversalVoiceAssistant';
import { showInAppAlert } from '@/core/inAppAlert';
import { CallRestrictionBanner } from '@/components/common/CallRestrictionBanner';

/**
 * Returns the capitalised first word of a full name, for the greeting.
 * @param fullName   The profile's full name (may be null or blank).
 * @param defaultVal Fallback returned when there is no usable name.
 */
const getFirstName = (fullName: string | null | undefined, defaultVal: string) => {
  if (!fullName) return defaultVal;
  const first = fullName.trim().split(/\s+/)[0];
  if (!first) return defaultVal;
  return first.charAt(0).toUpperCase() + first.slice(1);
};

/**
 * The exam to feature in "My Schedule": the nearest one not yet more than 4 hours past, otherwise the
 * most recent one. Returns null when there are none.
 */
function pickNextPlan(plans: any[]): any | null {
  if (plans.length === 0) return null;
  const cutoff = Date.now() - 4 * 60 * 60 * 1000;
  const when = (p: any) => parseExamDate(p.exam_date)?.getTime() || 0;
  const upcoming = plans.filter((p) => when(p) >= cutoff).sort((a, b) => when(a) - when(b));
  if (upcoming.length > 0) return upcoming[0];
  return [...plans].sort((a, b) => (when(b) - when(a)) || ((b.id || 0) - (a.id || 0)))[0];
}

/** Everything the student home shows, cached so the next visit paints instantly (see core/screenCache). */
interface StudentHomeSnapshot {
  /** Pending scribe applications on the student's open requests (each carries its `request`). */
  pendingApps?: any[];
  profile: any;
  confirmedPlans: any[];
  examRequestsCount: number;
  assignmentRequestsCount: number;
  confirmedAssignmentsCount: number;
}

/**
 * Student portal Home tab.
 *
 * Follows the stale-while-revalidate pattern of core/screenCache: the cached `StudentHomeSnapshot`
 * is painted first, then fresh data replaces it and is cached again. It refreshes only while its tab
 * is visible (`useTabActive` + `useFocusEffect`). Students who are neither approved nor have any ID
 * proof are redirected to the complete-profile screen.
 */
export default function StudentHomeView({ hideInlineHero = false }: { hideInlineHero?: boolean } = {}) {
  // Inside the desktop console: no own page background, wider layout (see desktop/layout).
  const inShell = useInDesktopShell();
  const { t } = useLanguage();
  // True while this tab is visible (TabPane keep-alive) — data refreshes only then.
  const isActive = useTabActive();
  // Sections and cards rise in one after another (off with Reduce Motion).
  const reduceMotion = useReducedMotion();
  const rise = (index: number) => (reduceMotion ? undefined : FadeInDown.delay(Math.min(index, 8) * 70).duration(420));
  const pop = reduceMotion ? undefined : FadeIn.delay(350).duration(300);
  // Session user, loaded profile, schedule and the counts shown in the stats strip.
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [confirmedPlans, setConfirmedPlans] = useState<any[]>([]);
  const [pendingApps, setPendingApps] = useState<any[]>([]);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [examRequestsCount, setExamRequestsCount] = useState(0);
  const [assignmentRequestsCount, setAssignmentRequestsCount] = useState(0);
  const [confirmedAssignmentsCount, setConfirmedAssignmentsCount] = useState(0);

  // Declaration Modal State
  const [selectedExam, setSelectedExam] = useState<any>(null);
  const [isDeclarationOpen, setIsDeclarationOpen] = useState(false);

  // Call Modal State
  const [callExam, setCallExam] = useState<any>(null);
  const [isCallOpen, setIsCallOpen] = useState(false);
  const [callBannerVisible, setCallBannerVisible] = useState(false);
  // Profile photo from AsyncStorage; loaded but not currently rendered (the avatar shows an icon).
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Pull-to-refresh handler
  const onRefresh = () => {
    setRefreshing(true);
    fetchSession();
  };

  // Preload home data immediately on initial mount
  useEffect(() => {
    fetchSession();
  }, []);

  // Refresh whenever the console is focused and this tab is visible
  useFocusEffect(
    useCallback(() => {
      if (!isActive) return;
      fetchSession();
    }, [isActive])
  );

  /** Puts a snapshot (cached or freshly fetched) on screen. */
  const applySnapshot = (snap: StudentHomeSnapshot) => {
    setProfile(snap.profile);
    setConfirmedPlans(snap.confirmedPlans);
    setPendingApps(snap.pendingApps || []);
    setExamRequestsCount(snap.examRequestsCount);
    setAssignmentRequestsCount(snap.assignmentRequestsCount);
    setConfirmedAssignmentsCount(snap.confirmedAssignmentsCount);
  };

  /**
   * Loads the student home.
   * 1. Shows the last cached snapshot instantly.
   * 2. Fetches the profile — it decides whether the student may see the dashboard yet.
   * 3. Fetches exam + assignment requests in parallel (one exam query now serves both the schedule and
   *    the "Exams" count — it used to be fetched twice), then the matched scribes' profiles in one batch.
   */
  const fetchSession = async () => {
    try {
      // Nothing to load without a signed-in session.
      const { data: { session } } = await api.auth.getSession();
      if (!session) return;
      const userId = session.user.id;
      setUser(session.user);

      // Stale-while-revalidate: paint the last cached snapshot straight away (no spinner) while fresh
      // data loads below.
      const cached = await readScreenCache<StudentHomeSnapshot>('student_home', userId);
      if (cached) {
        applySnapshot(cached);
        setLoading(false);
      }

      // 1. Profile (+ locally stored photo) — gates access to the dashboard
      const [localPhoto, { data: profileData }, skippedFlag] = await Promise.all([
        AsyncStorage.getItem(`profile_photo_${userId}`),
        api.from('profiles').select('*').eq('id', userId).single(),
        AsyncStorage.getItem(`onboarding_skipped_${userId}`).catch(() => null),
      ]);
      if (localPhoto) {
        setProfilePhoto(localPhoto);
      }

      // A student counts as approved if an admin approved them, they skipped onboarding,
      // or they have uploaded any ID proof (Aadhaar number/image, disability certificate or location).
      const hasIdProof = !!(profileData?.aadhar_number || profileData?.aadhar_image_proof || profileData?.disability_certificate || profileData?.location);
      const isApproved = profileData?.verification_status === 'approved' || hasIdProof || skippedFlag === 'true';

      if (profileData && !isApproved) {
        router.replace('/console/student/complete_profile' as any);
        return;
      }

      // Students with ID proof are promoted to 'approved'. The local copy is updated for the UI, but note
      // the update query is not awaited, and the shim only sends a request when a query is awaited
      // (`then`), so this write does not actually reach the backend.
      if (profileData && hasIdProof && profileData.verification_status !== 'approved') {
        api.from('profiles').update({ verification_status: 'approved' }).eq('id', userId);
        profileData.verification_status = 'approved';
      }

      // 2. All of the student's exam requests and assignment requests, in parallel
      const [{ data: committed }, { data: assignments }] = await Promise.all([
        api.from('exam_requests').select('*').eq('student_id', userId).order('created_at', { ascending: false }),
        api.from('assignment_requests').select('id, status').eq('student_id', userId),
      ]);

      // Schedule = matched exams + pending SOS requests, with the matched scribe's profile attached
      const activePlans = (committed || []).filter((exam: any) => {
        return exam.status === 'matched' || (exam.status === 'pending' && exam.is_emergency === 'yes');
      });
      // Pending applications on the open requests (shown as cards above the schedule)
      const apps = await fetchPendingApplications((committed || []).filter((exam: any) => exam.status === 'pending'));
      const scribes = await getProfilesByIds([
        ...activePlans.map((exam: any) => exam.scribe_id),
        ...apps.map((app: any) => app.scribe_id),
      ]);
      const enrichedPlans = activePlans.map((exam: any) => ({
        ...exam,
        scribeProfile: (exam.scribe_id && scribes.get(exam.scribe_id)) || undefined,
      }));

      // Build the fresh snapshot, put it on screen and cache it for the next visit.
      const snapshot: StudentHomeSnapshot = {
        profile: profileData,
        confirmedPlans: enrichedPlans,
        pendingApps: apps.map((app: any) => ({ ...app, scribeProfile: scribes.get(app.scribe_id) || undefined })),
        examRequestsCount: (committed || []).length,
        assignmentRequestsCount: assignments ? assignments.length : 0,
        confirmedAssignmentsCount: (assignments || []).filter((a: any) => a.status === 'matched').length,
      };
      applySnapshot(snapshot);
      writeScreenCache('student_home', userId, snapshot);
    // Errors are only logged; whatever is on screen (e.g. the cached snapshot) stays.
    } catch (err: any) {
      console.warn('Error fetching student session:', err.message);
    // Always clear the spinner, whether or not there was a cache or the fetch succeeded.
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };
  /**
   * Opens the call bottom sheet for an exam's scribe.
   * Opens the call bottom sheet for an exam's scribe. Scribe contact details unlock within 24 hours of the exam.
   * If the exam is more than 24 hours away, displays the floating notification banner.
   */
  const openCallSheet = (exam: any) => {
    if (!exam || !exam.exam_date) {
      showInAppAlert({
        title: 'Calling Restricted',
        message: 'Call allowed 24hr before exam date. Direct phone calls unlock 24 hours prior to exam time.',
        icon: 'phone-off',
        variant: 'lock',
        accentColor: '#1676D2',
      });
      setCallBannerVisible(true);
      return;
    }
    
    // Check if exam is past
    if (isExamPast(exam.exam_date)) {
      showInAppAlert({
        title: 'Calling Locked',
        message: 'Calling is disabled now that the exam has ended.',
        icon: 'phone-off',
        variant: 'lock',
        accentColor: '#1676D2',
      });
      return;
    }

    // Check if within 24 hours of the scheduled exam
    if (!isWithin24HoursOfExam(exam.exam_date)) {
      showInAppAlert({
        title: 'Calling Restricted',
        message: 'Call allowed 24hr before exam date. Direct phone calls unlock 24 hours prior to exam time. Please use Chat to coordinate.',
        icon: 'phone-off',
        variant: 'lock',
        accentColor: '#1676D2',
      });
      setCallBannerVisible(true);
      return;
    }

    setCallExam(exam);
    setIsCallOpen(true);
  };

  /** Asks for confirmation, then accepts the scribe's application and reloads the home. */
  const confirmAccept = (app: any) => {
    const name = app.scribe_name || app.scribeProfile?.full_name || 'Scribe';
    alertBox(t('confirm_match'), t('accept_scribe_msg', { name, subject: app.request?.subject || '' }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('accept'),
        onPress: async () => {
          setAcceptingId(app.id);
          try {
            await acceptApplication(app, app.request);
            await fetchSession();
          } catch (err: any) {
            alertBox('Could not accept', err?.message || 'Please try again.');
          } finally {
            setAcceptingId(null);
          }
        },
      },
    ]);
  };

  // Rating Modal State
  const [ratingExam, setRatingExam] = useState<any>(null);
  const [isRatingOpen, setIsRatingOpen] = useState(false);

  const openRatingModal = (exam: any) => {
    setRatingExam(exam);
    setIsRatingOpen(true);
  };

  const handleUnmatchScribe = (item: any) => {
    const isAssignment = item.requestType === 'assignment';
    alertBox(
      'Change Scribe',
      `Are you sure you want to change ${item.scribeProfile?.full_name || 'this helper'}? The request will return to pending status so other helpers can apply.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Change Scribe',
          style: 'destructive',
          onPress: async () => {
            const oldScribeId = item.scribe_id;
            const table = isAssignment ? 'assignment_requests' : 'exam_requests';
            await api
              .from(table)
              .update({ status: 'pending', scribe_id: null })
              .eq('id', item.id);

            if (oldScribeId) {
              if (!isAssignment) {
                await api
                  .from('scribe_applications')
                  .update({ status: 'rejected' })
                  .eq('request_id', item.id)
                  .eq('scribe_id', oldScribeId);
              }

              await api.from('notifications').insert({
                user_id: oldScribeId,
                title: 'Match Cancelled',
                message: `The student has changed the scribe for "${item.subject || item.exam_type}". The request is now open for new applications.`,
                is_read: 0,
                created_at: new Date().toISOString()
              });
            }
            alertBox('Scribe Changed', 'The request has been reset to pending.');
            fetchSession();
          }
        }
      ]
    );
  };

  const handleDelete = (item: any) => {
    const isAssignment = item.requestType === 'assignment';
    alertBox(
      'Cancel & Delete Request',
      'Are you sure you want to cancel and delete this request? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Request', style: 'destructive',
          onPress: async () => {
            if (item.scribe_id) {
              await api.from('notifications').insert({
                user_id: item.scribe_id,
                title: 'Request Cancelled',
                message: `The student has cancelled their request for "${item.subject || item.exam_type}".`,
                is_read: 0,
                created_at: new Date().toISOString()
              });
            }
            const table = isAssignment ? 'assignment_requests' : 'exam_requests';
            await api.from(table).delete().eq('id', item.id);
            if (!isAssignment) {
              await api.from('scribe_applications').delete().eq('request_id', item.id);
            }
            fetchSession();
          }
        }
      ]
    );
  };

  // SOS Emergency Scribe Broadcast
  const [sosSendingId, setSosSendingId] = useState<number | null>(null);
  // Which schedule cards are expanded (the featured "next exam" card starts collapsed)
  const [expandedExamIds, setExpandedExamIds] = useState<Set<string>>(new Set());

  /** Expands or collapses one exam card in the schedule. */
  const toggleExamCard = (idOrKey: string | number) => {
    const key = String(idOrKey);
    setExpandedExamIds(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  /**
   * Emergency SOS for a confirmed exam whose scribe dropped out.
   * After the student confirms, it reopens the exam request (status 'pending', scribe cleared,
   * is_emergency 'yes'), inserts a high-priority `notifications` row for every approved scribe,
   * then reloads the home so the card shows as SOS. `sosSendingId` drives the button spinner.
   */
  const handleSosBroadcast = (exam: any) => {
    alertBox(
      '🚨 Emergency SOS Broadcast',
      `Your scribe for "${exam.subject || 'your exam'}" cancelled? This sends a high-priority alert to all nearby volunteer scribes and reopens your request so someone can step in. Continue?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send SOS',
          style: 'destructive',
          onPress: async () => {
            setSosSendingId(exam.id);
            try {
              // 1. Reopen the request so a new scribe can apply, and flag it as emergency SOS.
              const { error: reqErr } = await api
                .from('exam_requests')
                .update({ status: 'pending', scribe_id: null, is_emergency: 'yes' })
                .eq('id', exam.id);
              if (reqErr) throw reqErr;

              // 2. Alert all approved scribes with a high-priority notification.
              const { data: scribes } = await api
                .from('profiles')
                .select('*')
                .eq('role', 'scribe')
                .eq('verification_status', 'approved');

              const title = '🚨 URGENT: Scribe Needed';
              const message = `A candidate urgently needs a scribe for "${exam.subject || 'an exam'}" on ${exam.exam_date || 'the exam day'} at ${exam.exam_venue || 'the venue'}. Open now to help.`;

              // One notification per scribe, inserted one after another.
              for (const scribe of scribes || []) {
                await api.from('notifications').insert({
                  user_id: scribe.id,
                  title,
                  message,
                  is_read: 0,
                  created_at: new Date().toISOString(),
                });
              }

              alertBox(
                'SOS Sent',
                `Your emergency request was broadcast to ${(scribes || []).length} available scribe(s). You'll be notified as soon as someone applies.`
              );
              await fetchSession();
            } catch (err: any) {
              alertBox(t('error'), err.message || 'Failed to send SOS broadcast.');
            } finally {
              setSosSendingId(null);
            }
          },
        },
      ]
    );
  };

  // First load with no cached snapshot yet: full-screen spinner.
  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, backgroundColor: '#f8fafc' }}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  // Verification state: shown as the pill on the hero card (and the onboarding cards below it).
  const isVerified = profile?.verification_status === 'approved';
  const isPending = profile?.verification_status === 'pending';
  const isUnverified = !profile?.verification_status || profile.verification_status === 'unverified';
  const firstName = getFirstName(profile?.full_name, 'Student');
  const matchedCount = confirmedPlans.length + confirmedAssignmentsCount;

  const statusPill = isVerified
    ? { label: t('status_verified'), icon: 'checkmark-circle' as const, color: '#15803D', bg: '#DCFCE7', border: '#BBF7D0' }
    : isPending
      ? { label: t('status_under_review'), icon: 'time' as const, color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' }
      : { label: t('status_not_verified'), icon: 'alert-circle' as const, color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA' };

  /** Create Request / Ask AI need a verified profile; otherwise explain why. */
  const requireVerified = (action: () => void) => {
    if (isVerified) { action(); return; }
    showInAppAlert({
      title: t('error') || 'Verification Required',
      message: t('verify_first_error') || 'Please complete and verify your profile first.',
      icon: 'alert-circle',
      variant: 'warning',
    });
  };

  const GREEN = '#059669';

  // Next upcoming exam (or the most recent one when none are upcoming) for "My Schedule".
  const nextPlan = pickNextPlan(confirmedPlans);

  const stats = [
    { key: 'exams', value: examRequestsCount, label: t('exams'), icon: 'document-text' as const, color: '#2563EB', tint: '#E3ECFF' },
    { key: 'assignments', value: assignmentRequestsCount, label: t('assignments'), icon: 'calendar' as const, color: '#EA580C', tint: '#FFEDDF' },
    { key: 'matched', value: matchedCount, label: t('matched'), icon: 'people' as const, color: '#16A34A', tint: '#DCF7E5' },
  ];

  // Page: themed background, then hero → onboarding card (if needed) → stats → actions → schedule → help.
  return (
    <View style={inShell ? { flex: 1 } : [{ flex: 1, backgroundColor: THEME.page }, gradient(THEME.pageGradient)]}>
      {!inShell && <View style={[S.orb, { backgroundColor: THEME.orb, pointerEvents: 'none' }]} />}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[S.content, inShell && { paddingHorizontal: 0 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[THEME.primary]} tintColor={THEME.primary} />}
      >
        {/* ── Hero: verification pill, greeting, cap illustration ── */}
        {!hideInlineHero && (
          <Animated.View entering={rise(0)}>
            <View
              style={[S.hero, gradient('linear-gradient(135deg, #E6EEFF 0%, #ECE8FF 100%)')]}
              accessible
              accessibilityRole="header"
              accessibilityLabel={`${t('hello_user', { name: firstName })}! ${t('home_subtitle')}. ${statusPill.label}`}
            >
              <View style={[S.heroRing, { width: 210, height: 210, borderRadius: 105, right: -60, top: -40 }]} />
              <View style={[S.heroRing, { width: 150, height: 150, borderRadius: 75, right: -30, top: -10 }]} />

              <View style={S.heroRow}>
                <View style={{ flex: 1 }}>
                  <View style={[S.statusPill, { backgroundColor: statusPill.bg, borderColor: statusPill.border }]}>
                    <Ionicons name={statusPill.icon} size={14} color={statusPill.color} />
                    <Text style={[S.statusPillText, { color: statusPill.color }]}>{statusPill.label}</Text>
                  </View>
                  <Text style={S.heroTitle} numberOfLines={1}>{t('hello_user', { name: firstName })}!</Text>
                  <Text style={S.heroSubtitle} numberOfLines={1}>{t('home_subtitle')}</Text>
                </View>
                <View style={S.capGlow}>
                  <FontAwesome5 name="graduation-cap" size={38} color="#1E40AF" />
                  <View style={S.tassel} />
                </View>
              </View>
            </View>
          </Animated.View>
        )}

        {/* ── Onboarding: verify now / under review ── */}
        {isUnverified && (
          <Animated.View entering={rise(1)} style={[S.noticeCard, { borderColor: '#FDE68A' }]}>
            <View style={{ flex: 1 }}>
              <Text style={[S.noticeTitle, { color: '#92400E' }]}>{t('complete_profile')}</Text>
              <Text style={S.noticeText}>{t('profile_onboarding_desc')}</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.replace('/console/student/complete_profile' as any)}
              style={S.noticeButton}
              accessibilityRole="button"
              accessibilityLabel={t('verify_now')}
              accessibilityHint="Opens identity and disability verification form"
            >
              <Text style={S.noticeButtonText}>{t('verify_now')}</Text>
            </TouchableOpacity>
          </Animated.View>
        )}
        {isPending && (
          <Animated.View entering={rise(1)} style={[S.noticeCard, { borderColor: '#BFDBFE' }]}>
            <Feather name="clock" size={20} color={THEME.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[S.noticeTitle, { color: '#1E40AF' }]}>{t('verification_pending')}</Text>
              <Text style={S.noticeText}>{t('verification_pending_desc')}</Text>
            </View>
          </Animated.View>
        )}

        {/* ── Stats: exams · assignments · matched ── */}
        <Animated.View entering={rise(2)}>
          <View
            style={S.statsCard}
            accessible
            accessibilityLabel={stats.map((s) => `${s.value} ${s.label}`).join(', ')}
          >
            {stats.map((s, i) => (
              <React.Fragment key={s.key}>
                {i > 0 && <View style={S.statDivider} />}
                <View style={S.stat}>
                  <View style={S.statTop}>
                    <View style={[S.statIcon, { backgroundColor: s.tint }]}>
                      <Ionicons name={s.icon} size={17} color={s.color} />
                    </View>
                    <Animated.View key={`stat-${s.key}-${s.value}`} entering={pop}>
                      <Text style={[S.statValue, { color: s.color }]}>{s.value}</Text>
                    </Animated.View>
                  </View>
                  <Text style={S.statLabel} numberOfLines={1}>{s.label}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>
        </Animated.View>

        {/* ── Actions: Create Request · Ask AI ── */}
        <Animated.View entering={rise(3)} style={S.actionsRow}>
          <TouchableOpacity
            onPress={() => requireVerified(() => router.push('/console/student/request_form' as any))}
            activeOpacity={0.85}
            style={[S.createButton, gradient(THEME.buttonGradient)]}
            accessibilityRole="button"
            accessibilityLabel={t('create_request')}
            accessibilityHint="Opens the form to request an exam scribe"
          >
            <View style={S.createIcon}>
              <Feather name="plus" size={18} color="#FFFFFF" />
            </View>
            <Text style={S.createText} numberOfLines={1}>{t('new_request')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => requireVerified(openVoiceAssistant)}
            activeOpacity={0.85}
            style={S.aiButton}
            accessibilityRole="button"
            accessibilityLabel={t('ask_ai')}
            accessibilityHint="Opens the AI assistant to create an exam request by voice"
          >
            <Ionicons name="sparkles" size={20} color="#6D28D9" />
            <Text style={S.aiText} numberOfLines={1}>{t('ask_ai')}</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* ── Scribe applications: accept from Home, or open the full list ── */}
        <Animated.View entering={rise(4)} style={S.scheduleCard}>
          <View style={S.scheduleHeader}>
            <View style={S.scheduleTitleRow}>
              <Feather name="users" size={18} color={THEME.primary} />
              <Text style={S.scheduleTitle} accessibilityRole="header">{t('scribe_applications_title')}</Text>
              {pendingApps.length > 0 && (
                <View style={S.countBadge}>
                  <Text style={S.countBadgeText}>{pendingApps.length}</Text>
                </View>
              )}
            </View>
          </View>

          {examRequestsCount === 0 || pendingApps.length === 0 ? (
            <View style={S.emptyRow} accessible>
              <View style={S.emptyRowIcon}>
                <Feather name={examRequestsCount === 0 ? 'file-plus' : 'inbox'} size={18} color={THEME.accentText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={S.emptyRowTitle}>{examRequestsCount === 0 ? t('no_requests_found') : t('no_applications_title')}</Text>
                <Text style={S.emptyRowText}>{examRequestsCount === 0 ? t('no_requests_desc') : t('no_applications_desc')}</Text>
              </View>
            </View>
          ) : (
            pendingApps.slice(0, 3).map((app) => {
              const name = app.scribe_name || app.scribeProfile?.full_name || 'Scribe';
              return (
                <View key={app.id} style={S.appRow}>
                  <View style={S.appAvatar}>
                    <Text style={S.appAvatarText}>{name.trim().charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={S.appName} numberOfLines={1}>{name}</Text>
                    <Text style={S.appFor} numberOfLines={1}>{t('applied_for', { subject: app.request?.subject || '' })}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => router.push(`/console/student/view_applications?id=${app.request_id}&examId=${app.request_id}` as any)}
                    style={S.appView}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('view')} ${name}`}
                  >
                    <Text style={S.appViewText}>{t('view')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => confirmAccept(app)}
                    disabled={acceptingId === app.id}
                    style={S.appAccept}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('accept')} ${name}`}
                  >
                    {acceptingId === app.id
                      ? <ActivityIndicator size="small" color="#FFFFFF" />
                      : <Text style={S.appAcceptText}>{t('accept')}</Text>}
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </Animated.View>

        {/* ── My Schedule: next exam (featured card) ── */}
        <Animated.View entering={rise(5)} style={S.scheduleCard}>
          <View style={S.scheduleHeader}>
            <View style={S.scheduleTitleRow}>
              <Feather name="calendar" size={18} color={THEME.primary} />
              <Text style={S.scheduleTitle} accessibilityRole="header">{t('my_schedule')}</Text>
            </View>
            {confirmedPlans.length > 0 && (
              <TouchableOpacity
                onPress={() => router.push('/console/student?tab=plan' as any)}
                style={S.viewAll}
                accessibilityRole="link"
                accessibilityLabel={t('view_all_count', { count: confirmedPlans.length })}
              >
                <Text style={S.viewAllText}>{t('view_all_count', { count: confirmedPlans.length })}</Text>
                <Feather name="arrow-right" size={14} color={THEME.primary} />
              </TouchableOpacity>
            )}
          </View>

          {nextPlan ? (
            <StudentRequestCard
              key={`${nextPlan.requestType || 'exam'}-${nextPlan.id}`}
              variant="featured"
              item={nextPlan}
              index={0}
              isExpanded={expandedExamIds.has(`${nextPlan.requestType || 'exam'}-${nextPlan.id}`)}
              onToggleExpand={() => toggleExamCard(`${nextPlan.requestType || 'exam'}-${nextPlan.id}`)}
              onCall={openCallSheet}
              onChat={(target) => router.push(`/console/common/chat?requestId=${target.id}&type=${target.requestType || 'exam'}` as any)}
              onMarkCompleted={openRatingModal}
              onChangeScribe={handleUnmatchScribe}
              onCancelRequest={handleDelete}
              onEditRequest={(target) => router.push(((target.requestType === 'assignment' || target.is_assignment) ? `/console/student/assignment_form?id=${target.id}` : `/console/student/request_form?id=${target.id}`) as any)}
              onViewApplications={(target) => router.push(`/console/student/view_applications?id=${target.id}&examId=${target.id}` as any)}
            />
          ) : (
            <View style={S.emptySchedule}>
              <View style={S.emptyIcon}>
                <Feather name="calendar" size={24} color={THEME.accentText} />
              </View>
              <Text style={S.emptyTitle}>{t('no_upcoming_exams')}</Text>
              <Text style={S.emptyText}>{t('need_scribe_desc')}</Text>
            </View>
          )}
        </Animated.View>

        {/* ── Need help? ── */}
        <Animated.View entering={rise(6)}>
          <TouchableOpacity
            onPress={() => router.push('/console/common/support' as any)}
            activeOpacity={0.85}
            style={S.helpCard}
            accessibilityRole="button"
            accessibilityLabel={`${t('need_help_title')} ${t('need_help_desc')}`}
            accessibilityHint="Opens the support centre"
          >
            <View style={S.helpIcon}>
              <Feather name="life-buoy" size={20} color={THEME.accentText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={S.helpTitle}>{t('need_help_title')}</Text>
              <Text style={S.helpText}>{t('need_help_desc')}</Text>
            </View>
            <Feather name="chevron-right" size={20} color="#64748B" />
          </TouchableOpacity>
        </Animated.View>

        {/* Modals (call sheet, rating, call restriction banner) */}
      {/* RATING & COMPLETION MODAL */}
      <RatingModal
        visible={isRatingOpen}
        onClose={() => setIsRatingOpen(false)}
        exam={ratingExam}
        onSuccess={fetchSession}
      />

      {/* CALL RESTRICTION BANNER (Auto-dismisses with spring animation) */}
      <CallRestrictionBanner
        visible={callBannerVisible}
        onDismiss={() => setCallBannerVisible(false)}
      />

      {/* CALL BOTTOM SHEET MODAL */}
      <CallSheetModal
        visible={isCallOpen}
        onClose={() => setIsCallOpen(false)}
        exam={callExam}
        accentColor={GREEN}
      />

    </ScrollView>
    </View>
  );
}

/** Home tab styles (student). Colours follow the student theme; shadows use boxShadow. */
const S = StyleSheet.create({
  orb: { position: 'absolute', top: -70, right: -80, width: 240, height: 240, borderRadius: 120 },
  content: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 110, gap: 16 },

  hero: {
    backgroundColor: '#E8EEFF',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(37,99,235,0.14)',
    paddingVertical: 14,
    paddingHorizontal: 16,
    overflow: 'hidden',
  },
  heroRing: { position: 'absolute', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusPill: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1,
  },
  statusPillText: { fontFamily: 'Roboto', fontSize: 12, fontWeight: '800' },
  heroTitle: { fontFamily: 'Roboto', fontSize: 26, fontWeight: '900', color: '#0F172A', letterSpacing: -0.6 },
  heroSubtitle: { fontFamily: 'Roboto', fontSize: 14, color: '#334155', marginTop: 4, lineHeight: 19 },
  capGlow: {
    width: 76, height: 76, borderRadius: 38,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center', justifyContent: 'center',
  },
  tassel: { position: 'absolute', right: 15, top: 38, width: 3.5, height: 17, borderRadius: 2, backgroundColor: '#F59E0B' },

  noticeCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1.5, padding: 16,
    boxShadow: '0px 4px 12px rgba(15,23,42,0.05)',
  },
  noticeTitle: { fontFamily: 'Roboto', fontSize: 15, fontWeight: '800' },
  noticeText: { fontFamily: 'Roboto', fontSize: 12.5, color: '#475569', marginTop: 3, lineHeight: 18 },
  noticeButton: { backgroundColor: '#D97706', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12 },
  noticeButtonText: { fontFamily: 'Roboto', color: '#FFFFFF', fontWeight: '800', fontSize: 13 },

  statsCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#FFFFFF', borderRadius: 24, borderWidth: 1, borderColor: '#E4EBFA',
    paddingVertical: 12, paddingHorizontal: 6,
    boxShadow: '0px 6px 16px rgba(37,99,235,0.07)',
  },
  stat: { flex: 1, alignItems: 'center', gap: 4 },
  statTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statDivider: { width: 1, alignSelf: 'stretch', marginVertical: 6, backgroundColor: '#E2E8F0' },
  statIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontFamily: 'Roboto', fontSize: 26, fontWeight: '900', lineHeight: 30 },
  statLabel: { fontFamily: 'Roboto', fontSize: 13, fontWeight: '600', color: '#475569' },

  actionsRow: { flexDirection: 'row', gap: 12 },
  createButton: {
    flex: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: '#2563EB', borderRadius: 20, height: 58, paddingHorizontal: 14,
    boxShadow: '0px 6px 14px rgba(37,99,235,0.28)',
  },
  createIcon: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center',
  },
  createText: { fontFamily: 'Roboto', fontSize: 16, fontWeight: '800', color: '#FFFFFF' },
  aiButton: {
    flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#DDD6FE', borderRadius: 20, height: 58, paddingHorizontal: 8,
    borderWidth: 1.5, borderColor: '#A78BFA',
    boxShadow: '0px 6px 14px rgba(109,40,217,0.16)',
  },
  aiText: { fontFamily: 'Roboto', fontSize: 16, fontWeight: '800', color: '#2E1065' },

  scheduleCard: {
    backgroundColor: '#FFFFFF', borderRadius: 24, borderWidth: 1, borderColor: '#E4EBFA',
    padding: 12, gap: 10,
    boxShadow: '0px 6px 16px rgba(37,99,235,0.07)',
  },
  scheduleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingTop: 2 },
  scheduleTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scheduleTitle: { fontFamily: 'Roboto', fontSize: 16, fontWeight: '800', color: '#0F172A' },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingLeft: 8 },
  viewAllText: { fontFamily: 'Roboto', fontSize: 13, fontWeight: '700', color: '#2563EB' },
  countBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: '#2563EB', alignItems: 'center', justifyContent: 'center' },
  countBadgeText: { fontFamily: 'Roboto', fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#F5F9FF', borderRadius: 16, padding: 12 },
  emptyRowIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EAF1FF', alignItems: 'center', justifyContent: 'center' },
  emptyRowTitle: { fontFamily: 'Roboto', fontSize: 14, fontWeight: '800', color: '#0F172A' },
  emptyRowText: { fontFamily: 'Roboto', fontSize: 12.5, color: '#64748B', marginTop: 2, lineHeight: 17 },
  appRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#F5F9FF', borderRadius: 16, borderWidth: 1, borderColor: '#DCE7F9', padding: 10,
  },
  appAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#DBEAFE', alignItems: 'center', justifyContent: 'center' },
  appAvatarText: { fontFamily: 'Roboto', fontSize: 16, fontWeight: '900', color: '#1D4ED8' },
  appName: { fontFamily: 'Roboto', fontSize: 14, fontWeight: '800', color: '#0F172A' },
  appFor: { fontFamily: 'Roboto', fontSize: 12, color: '#64748B', marginTop: 1 },
  appView: { height: 32, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: '#BFD3F6', alignItems: 'center', justifyContent: 'center' },
  appViewText: { fontFamily: 'Roboto', fontSize: 12.5, fontWeight: '800', color: '#1D4ED8' },
  appAccept: { height: 32, minWidth: 68, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#16A34A', alignItems: 'center', justifyContent: 'center' },
  appAcceptText: { fontFamily: 'Roboto', fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
  emptySchedule: { alignItems: 'center', paddingVertical: 20, paddingHorizontal: 12 },
  emptyIcon: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: '#EAF1FF',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyTitle: { fontFamily: 'Roboto', color: '#0F172A', fontSize: 15, fontWeight: '800', marginTop: 12, textAlign: 'center' },
  emptyText: { fontFamily: 'Roboto', color: '#64748B', fontSize: 13, marginTop: 5, textAlign: 'center', lineHeight: 18 },

  helpCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: '#E4EBFA', padding: 16,
    boxShadow: '0px 4px 12px rgba(37,99,235,0.06)',
  },
  helpIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#EAF1FF', alignItems: 'center', justifyContent: 'center' },
  helpTitle: { fontFamily: 'Roboto', fontSize: 15, fontWeight: '800', color: '#0F172A' },
  helpText: { fontFamily: 'Roboto', fontSize: 12.5, color: '#64748B', marginTop: 2 },
});
