import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { alertBox } from '@/core/alertBox';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { subjectIcon } from '@/core/subjectIcon';
import { router } from 'expo-router';
import { openGoogleMaps } from '@/core/maps';
import { useLanguage } from '@/core/translation';
import { isExamPast, isExamToday } from '@/core/examDate';

export interface StudentRequestCardProps {
  item: any;
  index?: number;
  isExpanded: boolean;
  onToggleExpand: () => void;
  singleRowCollapsed?: boolean;
  onCall?: (item: any) => void;
  onChat?: (item: any) => void;
  onMarkCompleted?: (item: any) => void;
  onChangeScribe?: (item: any) => void;
  onCancelRequest?: (item: any) => void;
  onEditRequest?: (item: any) => void;
  onViewApplications?: (item: any) => void;
  onInviteScribes?: (item: any) => void;
  onSOS?: (item: any) => void;
  /**
   * 'featured' = the Home tab's "next exam" design: tinted card, title-case status pill, date with an
   * Upcoming / Today / Past pill, exam centre + Google Maps up front, chevron for scribe and actions.
   * Other screens use the default look.
   */
  variant?: 'default' | 'featured';
}

export function StudentRequestCard({
  item,
  index = 0,
  isExpanded,
  onToggleExpand,
  singleRowCollapsed = false,
  onCall,
  onChat,
  onMarkCompleted,
  onChangeScribe,
  onCancelRequest,
  onEditRequest,
  onViewApplications,
  onInviteScribes,
  onSOS,
  variant = 'default',
}: StudentRequestCardProps) {
  const { t } = useLanguage();
  const featured = variant === 'featured';
  const subj = subjectIcon(item.subject || item.assignment_title, item.exam_type || item.academic_level);
  const isEmergency = item.is_emergency === 'yes';
  const isMatched = item.status === 'matched' || (!item.status && !!item.scribe_id) || (!!item.scribeProfile && item.status !== 'pending');
  const isCompleted = item.status === 'completed';

  const statusLabel = (() => {
    if (isEmergency) return 'EMERGENCY SOS';
    const st = (item.status || (isMatched ? 'matched' : 'pending')).toLowerCase();
    switch (st) {
      case 'pending': return 'NOT ASSIGNED';
      case 'matched': return 'ASSIGNED';
      case 'completed': return 'COMPLETED';
      case 'cancelled': return 'CANCELLED';
      default: return (item.status || 'ASSIGNED').toUpperCase();
    }
  })();

  const statusColor = (() => {
    if (isEmergency) {
      return { text: '#dc2626', border: '#fca5a5', bg: '#fef2f2' };
    }
    const st = (item.status || (isMatched ? 'matched' : 'pending')).toLowerCase();
    switch (st) {
      case 'pending': return { text: '#2563eb', border: '#bfdbfe', bg: '#eff6ff' };
      case 'matched': return { text: '#059669', border: '#a7f3d0', bg: '#f0fdf4' };
      case 'completed': return { text: '#10b981', border: '#a7f3d0', bg: '#ecfdf5' };
      case 'cancelled': return { text: '#ef4444', border: '#fca5a5', bg: '#fff7f7' };
      default: return { text: '#059669', border: '#a7f3d0', bg: '#f0fdf4' };
    }
  })();

  // Featured look: title-case status with an icon, and when the exam is relative to today.
  const featuredStatus = (() => {
    if (isEmergency) return { label: 'Emergency SOS', icon: 'alert-circle' as const };
    const st = (item.status || (isMatched ? 'matched' : 'pending')).toLowerCase();
    if (st === 'pending') return { label: 'Not assigned', icon: 'time' as const };
    if (st === 'completed') return { label: 'Completed', icon: 'checkmark-circle' as const };
    if (st === 'cancelled') return { label: 'Cancelled', icon: 'close-circle' as const };
    return { label: 'Assigned', icon: 'checkmark-circle' as const };
  })();
  const whenRaw = item.exam_date || item.deadline;
  const timing = isExamToday(whenRaw)
    ? { label: t('timing_today'), icon: 'sun' as const, color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' }
    : isExamPast(whenRaw)
      ? { label: t('timing_past'), icon: 'check' as const, color: '#475569', bg: '#F1F5F9', border: '#E2E8F0' }
      : { label: t('timing_upcoming'), icon: 'clock' as const, color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' };
  const shortDate = item.exam_date ? item.exam_date.split(' ')[0] : (item.deadline ? item.deadline.split(' ')[0] : 'Scheduled');

  const cardBorderColor = isEmergency ? '#fca5a5' : (isMatched || isCompleted) ? '#a7f3d0' : '#e2e8f0';

  const handleDefaultChat = () => {
    if (onChat) {
      onChat(item);
    } else {
      const type = item.requestType || (item.is_assignment ? 'assignment' : 'exam');
      router.push(`/console/common/chat?requestId=${item.id}&type=${type}` as any);
    }
  };

  const handleDefaultCall = () => {
    if (onCall) {
      onCall(item);
    } else {
      alertBox("Call Scribe", "Calling is available on the day of the exam.");
    }
  };

  const handleDefaultEdit = () => {
    if (onEditRequest) {
      onEditRequest(item);
    } else {
      const isAssignment = item.requestType === 'assignment' || !!item.is_assignment;
      if (isAssignment) {
        router.push(`/console/student/assignment_form?id=${item.id}` as any);
      } else {
        router.push(`/console/student/request_form?id=${item.id}` as any);
      }
    }
  };

  const formatDisplayDate = (raw?: string) => {
    if (!raw) return 'Scheduled';
    const parts = raw.split('|');
    const datePart = parts[0].trim();
    const timePart = parts[1] ? parts[1].trim() : '';
    const d = new Date(datePart);
    if (!isNaN(d.getTime())) {
      const formatted = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return timePart ? `${formatted}, ${timePart}` : formatted;
    }
    return datePart || raw;
  };

  const rise = FadeInDown.delay(Math.min(index, 6) * 70).duration(420);

  return (
    <Animated.View entering={rise} style={{
      backgroundColor: isEmergency ? '#fffdfd' : featured ? '#F5F9FF' : '#ffffff',
      borderRadius: 20,
      borderWidth: 1.5,
      borderColor: featured && !isEmergency ? '#CFE0FB' : cardBorderColor,
      boxShadow: '0px 4px 12px rgba(15,23,42,0.05)',
      marginBottom: 12,
      overflow: 'hidden',
    }}>
      {singleRowCollapsed ? (
        /* ── Compact One-Row Header (Home Tab) ── */
        <TouchableOpacity
          onPress={onToggleExpand}
          activeOpacity={0.85}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 14,
            backgroundColor: isEmergency ? '#fffdfd' : '#ffffff',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            {/* Left: Exam Name */}
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 12 }}>
              {isEmergency ? (
                <Feather name="alert-triangle" size={15} color="#dc2626" style={{ marginRight: 6 }} />
              ) : (
                <MaterialCommunityIcons name={subj.icon} size={17} color={subj.color} style={{ marginRight: 6 }} />
              )}
              <Text
                style={{
                  fontFamily: 'Roboto',
                  fontSize: 15,
                  fontWeight: '800',
                  color: '#0f172a',
                  letterSpacing: -0.2,
                }}
                numberOfLines={1}
              >
                {item.subject || item.assignment_title || 'Exam'}
              </Text>
            </View>

            {/* Right: When it is (Date/Time) + Expand Chevron */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                backgroundColor: '#f8fafc',
                paddingHorizontal: 9,
                paddingVertical: 4.5,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: '#e2e8f0',
              }}>
                <Feather name="calendar" size={12} color="#f97316" />
                <Text style={{ fontFamily: 'Roboto', fontSize: 12, fontWeight: '700', color: '#334155' }}>
                  {formatDisplayDate(item.exam_date || item.deadline)}
                </Text>
              </View>

              <View style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: isExpanded ? 'rgba(37,99,235,0.1)' : '#f1f5f9',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <Feather
                  name={isExpanded ? "chevron-up" : "chevron-down"}
                  size={15}
                  color={isExpanded ? "#2563eb" : "#64748b"}
                />
              </View>
            </View>
          </View>

          {/* When expanded in singleRow mode, show meta row with Level & Status pill */}
          {isExpanded && (
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 10,
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: '#f1f5f9',
            }}>
              <Text style={{ fontFamily: 'Roboto', fontSize: 11, color: '#64748b' }}>
                Level: {item.exam_type || item.academic_level || 'General'}
              </Text>

              <View style={{
                paddingVertical: 2.5,
                paddingHorizontal: 8,
                borderRadius: 999,
                backgroundColor: statusColor.bg,
                borderWidth: 1,
                borderColor: statusColor.border,
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  {isEmergency && <Feather name="alert-triangle" size={9} color={statusColor.text} />}
                  {!isEmergency && (isMatched || isCompleted) && <Feather name="check-circle" size={9} color={statusColor.text} />}
                  <Text style={{ fontFamily: 'Roboto', color: statusColor.text, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 }}>
                    {statusLabel}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </TouchableOpacity>
      ) : featured ? (
        /* ── Featured (Home): title + status, date + timing, venue + Maps + chevron ── */
        <View style={F.body}>
          <View style={F.row}>
            <View style={[F.iconTile, { backgroundColor: subj.bg }]}>
              <MaterialCommunityIcons name={subj.icon} size={22} color={subj.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={F.title} numberOfLines={2}>{item.subject || item.assignment_title || 'Exam'}</Text>
              <Text style={F.level} numberOfLines={1}>{item.exam_type || item.academic_level || 'General'}</Text>
            </View>
            <View style={[F.pill, { backgroundColor: statusColor.bg, borderColor: statusColor.border }]}>
              <Ionicons name={featuredStatus.icon} size={13} color={statusColor.text} />
              <Text style={[F.pillText, { color: statusColor.text }]}>{featuredStatus.label}</Text>
            </View>
          </View>

          <View style={F.divider} />

          <View style={[F.row, { alignItems: 'center' }]}>
            <Feather name="calendar" size={16} color="#F97316" />
            <Text style={[F.date, { flex: 1 }]}>{shortDate}</Text>
            <View style={[F.pill, { backgroundColor: timing.bg, borderColor: timing.border }]}>
              <Feather name={timing.icon} size={12} color={timing.color} />
              <Text style={[F.pillText, { color: timing.color }]}>{timing.label}</Text>
            </View>
          </View>

          <View style={[F.row, { alignItems: 'center', marginTop: 10 }]}>
            <Ionicons name="location" size={17} color="#EF4444" />
            <Text style={F.venue} numberOfLines={2} accessibilityLabel={`${t('exam_center')}: ${item.exam_venue || 'Venue not specified'}`}>
              {item.exam_venue || 'Venue not specified'}
            </Text>
            {item.exam_venue ? (
              <TouchableOpacity
                onPress={() => openGoogleMaps(item.google_maps_url || item.exam_venue)}
                activeOpacity={0.8}
                style={F.mapsButton}
                accessibilityRole="link"
                accessibilityLabel={`${t('open_in_maps')}: ${item.exam_venue}`}
              >
                <Feather name="navigation" size={13} color="#1D4ED8" />
                <Text style={F.mapsText}>{t('maps_short')}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={onToggleExpand}
              activeOpacity={0.7}
              style={F.chevron}
              accessibilityRole="button"
              accessibilityLabel={isExpanded ? 'Hide scribe and actions' : 'Show scribe and actions'}
              accessibilityState={{ expanded: isExpanded }}
            >
              <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={20} color="#2563EB" />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        /* ── Top section: Title & Subtitle on Left, Status Badge on Right ── */
        <TouchableOpacity onPress={onToggleExpand} activeOpacity={0.85} style={{ padding: 16, paddingBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <View style={[F.iconTile, { backgroundColor: subj.bg }]}>
              <MaterialCommunityIcons name={subj.icon} size={22} color={subj.color} />
            </View>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={{ fontFamily: 'Roboto', fontSize: 16, fontWeight: '800', color: '#0f172a', letterSpacing: -0.2 }}>
                {item.subject || item.assignment_title || 'Exam'}
              </Text>
              <Text style={{ fontFamily: 'Roboto', fontSize: 11, color: '#64748b', marginTop: 3 }}>
                Level: {item.exam_type || item.academic_level || 'General'} {item.created_at ? `| Confirmed ${new Date(item.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
              </Text>
            </View>

            {/* Status Badge */}
            <View style={{
              paddingVertical: 3.5, paddingHorizontal: 9, borderRadius: 999,
              backgroundColor: statusColor.bg,
              borderWidth: 1, borderColor: statusColor.border
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {isEmergency && <Feather name="alert-triangle" size={9} color={statusColor.text} />}
                {!isEmergency && (isMatched || isCompleted) && <Feather name="check-circle" size={9} color={statusColor.text} />}
                <Text style={{ fontFamily: 'Roboto', color: statusColor.text, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 }}>
                  {statusLabel}
                </Text>
              </View>
            </View>
          </View>

          {/* ── Summary Row: Divider + Date on Left + "Details v" Pill Button on Right ── */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Feather name="calendar" size={13} color="#f97316" style={{ marginRight: 6 }} />
                <Text style={{ fontFamily: 'Roboto', fontSize: 12, fontWeight: '700', color: '#334155' }}>
                  {item.exam_date ? item.exam_date.split(' ')[0] : (item.deadline ? item.deadline.split(' ')[0] : 'Scheduled')}
                </Text>
              </View>

              {/* Applications Badge (if present) */}
              {item.applicationCount !== undefined && item.applicationCount > 0 && !isMatched && (
                <TouchableOpacity
                  onPress={() => onViewApplications ? onViewApplications(item) : router.push(`/console/student/view_applications?id=${item.id}` as any)}
                  style={{ backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}
                >
                  <Text style={{ fontFamily: 'Roboto', fontSize: 10, fontWeight: '800', color: '#2563eb' }}>
                    {item.applicationCount} {item.applicationCount === 1 ? 'Applicant' : 'Applicants'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* "Details v" / "Collapse ^" Pill Button */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: isExpanded ? 'rgba(37,99,235,0.14)' : 'rgba(37,99,235,0.08)',
              borderWidth: 1,
              borderColor: isExpanded ? 'rgba(37,99,235,0.3)' : 'rgba(37,99,235,0.2)',
              paddingHorizontal: 11,
              paddingVertical: 5,
              borderRadius: 12,
              gap: 5
            }}>
              <Text style={{ fontFamily: 'Roboto', fontSize: 11.5, fontWeight: '800', color: '#2563eb' }}>
                {isExpanded ? 'Collapse' : 'Details'}
              </Text>
              <Feather name={isExpanded ? "chevron-up" : "chevron-down"} size={14} color="#2563eb" />
            </View>
          </View>
        </TouchableOpacity>
      )}

      {/* ── Expanded Content ── */}
      {isExpanded && (
        <View>
          {/* Divider */}
          <View style={{ height: 1, backgroundColor: '#f1f5f9', marginHorizontal: 18 }} />

          {/* Exam Center block (the featured header already shows it) */}
          <View style={{ paddingHorizontal: 18, paddingVertical: featured ? 4 : 14 }}>
            {!featured && (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <Feather name="map-pin" size={18} color="#ef4444" style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Roboto', fontSize: 14, fontWeight: '900', color: '#0f172a' }}>
                  Exam Center
                </Text>
                <Text style={{ fontFamily: 'Roboto', fontSize: 12, color: '#64748b', marginTop: 2 }} numberOfLines={2}>
                  {item.exam_venue || 'Exam Center / Venue not specified'}
                </Text>
                {item.exam_venue ? (
                  <TouchableOpacity
                    onPress={() => openGoogleMaps(item.google_maps_url || item.exam_venue)}
                    style={{
                      marginTop: 6,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      backgroundColor: '#eff6ff',
                      borderWidth: 1,
                      borderColor: '#bfdbfe',
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 8,
                      alignSelf: 'flex-start',
                    }}
                  >
                    <Feather name="navigation" size={11} color="#2563eb" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 11, fontWeight: '700', color: '#1d4ed8' }}>
                      Open in Google Maps ↗
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
            )}

            {/* Matched Scribe block */}
            {(isMatched || isCompleted) && item.scribeProfile && (
              <View style={{
                marginTop: 10, backgroundColor: 'rgba(5,150,105,0.07)',
                borderRadius: 14, padding: 12,
                borderWidth: 1, borderColor: 'rgba(5,150,105,0.2)',
                flexDirection: 'row', alignItems: 'center', gap: 10,
              }}>
                <View style={{
                  width: 36, height: 36, borderRadius: 10,
                  backgroundColor: 'rgba(5,150,105,0.12)',
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <Text style={{ fontFamily: 'Roboto', fontSize: 16, fontWeight: '900', color: '#059669' }}>
                    {item.scribeProfile.full_name?.charAt(0)?.toUpperCase() ?? 'S'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'Roboto', fontSize: 13, fontWeight: '900', color: '#047857' }}>
                    {item.scribeProfile.full_name}
                  </Text>
                  <Text style={{ fontFamily: 'Roboto', fontSize: 11, color: '#064e3b' }}>
                    {item.scribeProfile.role === 'scribe' ? 'Volunteer Scribe · Assigned' : 'Volunteer · Assigned'}
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Action Buttons */}
          <View style={{ paddingHorizontal: 18, paddingBottom: 18, gap: 10 }}>
            {/* If pending with no scribe */}
            {!isMatched && !isCompleted ? (
              <View style={{ gap: 10 }}>
                {onSOS && (
                  <TouchableOpacity
                    onPress={() => onSOS(item)}
                    style={{
                      backgroundColor: item.is_emergency === 'yes' ? '#fca5a5' : '#ef4444',
                      borderRadius: 14, paddingVertical: 14,
                      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
                      boxShadow: '0px 6px 12px rgba(239,68,68,0.25)',
                    }}
                    activeOpacity={0.85}
                  >
                    <Feather name="alert-triangle" size={18} color="#fff" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 15, fontWeight: '900', color: '#fff', letterSpacing: 0.2 }}>
                      {item.is_emergency === 'yes' ? 'SOS Triggered' : '🚨 Call SOS Emergency Scribe'}
                    </Text>
                  </TouchableOpacity>
                )}

                {onInviteScribes && (
                  <TouchableOpacity
                    onPress={() => onInviteScribes(item)}
                    style={{
                      backgroundColor: '#2563eb',
                      borderRadius: 14, paddingVertical: 12,
                      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                      boxShadow: '0px 4px 10px rgba(37,99,235,0.18)',
                    }}
                    activeOpacity={0.85}
                  >
                    <Feather name="search" size={16} color="#fff" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 14, fontWeight: '900', color: '#fff' }}>
                      Find & Invite Scribes
                    </Text>
                  </TouchableOpacity>
                )}

                {onViewApplications && (
                  <TouchableOpacity
                    onPress={() => onViewApplications(item)}
                    style={{
                      backgroundColor: '#eff6ff',
                      borderRadius: 14, paddingVertical: 12,
                      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                      borderWidth: 1.5, borderColor: '#bfdbfe',
                    }}
                    activeOpacity={0.85}
                  >
                    <Feather name="users" size={16} color="#2563eb" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 14, fontWeight: '900', color: '#2563eb', letterSpacing: 0.2 }}>
                      View Applications ({item.applicationCount ?? 0})
                    </Text>
                  </TouchableOpacity>
                )}

                {/* 50-50 Delete Request + Edit Request */}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {onCancelRequest && (
                    <TouchableOpacity
                      testID={`btn-delete-${item.id}`}
                      onPress={() => onCancelRequest(item)}
                      style={{
                        flex: 1,
                        paddingVertical: 12,
                        borderRadius: 14,
                        borderWidth: 1.5,
                        borderColor: '#fca5a5',
                        backgroundColor: '#fff7f7',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                      activeOpacity={0.7}
                    >
                      <Feather name="trash-2" size={14} color="#ef4444" />
                      <Text style={{ fontFamily: 'Roboto', fontSize: 13, fontWeight: '800', color: '#ef4444' }}>
                        Delete Request
                      </Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    testID={`btn-edit-${item.id}`}
                    onPress={handleDefaultEdit}
                    style={{
                      flex: 1,
                      paddingVertical: 12,
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: '#bfdbfe',
                      backgroundColor: '#eff6ff',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                    activeOpacity={0.7}
                  >
                    <Feather name="edit-2" size={14} color="#2563eb" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 13, fontWeight: '800', color: '#2563eb' }}>
                      Edit Request
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : isMatched ? (
              /* Matched actions (Uniform Grid) */
              <View style={{ gap: 10, marginTop: 4 }}>
                {/* Row 1: Chat (67% Blue, White icon/text) + Call (33% end of the row) */}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {/* Chat Button: One row button as Chat, blue background, white icon and text */}
                  <TouchableOpacity
                    testID={`btn-chat-${item.id}`}
                    onPress={handleDefaultChat}
                    style={{
                      flex: 2,
                      backgroundColor: '#2563eb',
                      borderRadius: 14,
                      paddingVertical: 12,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      boxShadow: '0px 4px 8px rgba(37,99,235,0.18)',
                    }}
                    activeOpacity={0.85}
                  >
                    <Feather name="message-square" size={15} color="#ffffff" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 13.5, fontWeight: '800', color: '#ffffff' }}>
                      Chat
                    </Text>
                  </TouchableOpacity>

                  {/* Call Button: 33% end of the row in the same row of chat and call */}
                  <TouchableOpacity
                    testID={`btn-call-${item.id}`}
                    onPress={handleDefaultCall}
                    style={{
                      flex: 1,
                      backgroundColor: '#eff6ff',
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: '#bfdbfe',
                      paddingVertical: 12,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                    activeOpacity={0.8}
                  >
                    <Feather name="phone-call" size={14} color="#2563eb" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 13, fontWeight: '800', color: '#2563eb' }}>
                      Call
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Row 2: Mark Completed */}
                {onMarkCompleted && (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity
                      onPress={() => onMarkCompleted(item)}
                      style={{
                        flex: 1, backgroundColor: '#10b981',
                        borderRadius: 12, paddingVertical: 11,
                        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                        boxShadow: '0px 4px 8px rgba(16,185,129,0.15)',
                      }}
                      activeOpacity={0.85}
                    >
                      <Feather name="check-circle" size={15} color="#fff" />
                      <Text style={{ fontFamily: 'Roboto', fontSize: 13, fontWeight: '800', color: '#fff' }}>
                        Mark Completed
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Row 3: Change Scribe */}
                {onChangeScribe && (
                  <TouchableOpacity
                    onPress={() => onChangeScribe(item)}
                    style={{
                      paddingVertical: 11,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderColor: '#fed7aa',
                      backgroundColor: '#fff7ed',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                    activeOpacity={0.7}
                  >
                    <Feather name="user-x" size={14} color="#ea580c" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 12.5, fontWeight: '800', color: '#ea580c' }}>
                      Change Scribe
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Row 4: 50-50 Delete Request + Edit Request */}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
                  {onCancelRequest && (
                    <TouchableOpacity
                      testID={`btn-delete-matched-${item.id}`}
                      onPress={() => onCancelRequest(item)}
                      style={{
                        flex: 1,
                        paddingVertical: 11,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderColor: '#fca5a5',
                        backgroundColor: '#fff7f7',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                      activeOpacity={0.7}
                    >
                      <Feather name="trash-2" size={14} color="#ef4444" />
                      <Text style={{ fontFamily: 'Roboto', fontSize: 12.5, fontWeight: '800', color: '#ef4444' }}>
                        Delete Request
                      </Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    testID={`btn-edit-matched-${item.id}`}
                    onPress={handleDefaultEdit}
                    style={{
                      flex: 1,
                      paddingVertical: 11,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderColor: '#bfdbfe',
                      backgroundColor: '#eff6ff',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                    activeOpacity={0.7}
                  >
                    <Feather name="edit-2" size={14} color="#2563eb" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 12.5, fontWeight: '800', color: '#2563eb' }}>
                      Edit Request
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              /* Completed actions */
              <View style={{ gap: 10, marginTop: 4 }}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    onPress={handleDefaultChat}
                    style={{
                      flex: 1, paddingVertical: 11,
                      borderRadius: 12, borderWidth: 1.5,
                      borderColor: '#bfdbfe',
                      backgroundColor: '#eff6ff',
                      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                    }}
                    activeOpacity={0.7}
                  >
                    <Feather name="message-square" size={15} color="#2563eb" />
                    <Text style={{ fontFamily: 'Roboto', fontSize: 13, fontWeight: '800', color: '#2563eb' }}>
                      View Chat History
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      )}
    </Animated.View>
  );
}

/** Styles for the featured (Home tab) card. */
const F = StyleSheet.create({
  body: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10 },
  iconTile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { fontFamily: 'Roboto', fontSize: 16, fontWeight: '800', color: '#0F172A', letterSpacing: -0.2 },
  level: { fontFamily: 'Roboto', fontSize: 12, color: '#64748B', marginTop: 2 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1,
  },
  pillText: { fontFamily: 'Roboto', fontSize: 11.5, fontWeight: '800' },
  divider: { height: 1, backgroundColor: '#DCE7F9', marginVertical: 10 },
  date: { fontFamily: 'Roboto', fontSize: 14.5, fontWeight: '800', color: '#0F172A' },
  venue: { flex: 1, fontFamily: 'Roboto', fontSize: 13, color: '#334155', lineHeight: 17 },
  mapsButton: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#E0EBFF', borderRadius: 999, paddingHorizontal: 10, height: 30,
  },
  mapsText: { fontFamily: 'Roboto', fontSize: 12.5, fontWeight: '800', color: '#1D4ED8' },
  chevron: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
