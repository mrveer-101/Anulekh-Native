/**
 * PolicyModal: full-screen, slide-up modal that displays one of Anulekh's policy documents
 * (student terms, scribe terms, or the practical dictation guidelines).
 *
 * Used by the registration screen (app/auth/register.tsx), the scribe application form
 * (app/console/scribe/apply.tsx) and the scribe home tab (components/scribe/ScribeHomeView.tsx).
 * The policy text is hard-coded here; nothing is loaded from the backend and agreeing is not
 * persisted by this component (the parent's `onAgree` decides what to do).
 *
 * Every variant shows the same six core rules, then a role-specific section, each rule as an icon +
 * short title + one line, sized to fit one phone screen. The agree button is pinned to the bottom.
 * Accent colour: blue for students, green for scribes, purple for guidelines.
 */
import React, { useState } from 'react';
import { View, Text, Modal, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { shadowCss } from '@/core/shadow';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

/** Which policy document to show. */
export type PolicyType = 'student_terms' | 'scribe_terms' | 'guidelines';

/**
 * Props for {@link PolicyModal}.
 * - `visible` / `onClose`: controlled visibility; `onClose` also fires after "I Understand & Agree".
 * - `type`: which document to render.
 * - `onAgree`: optional callback run when the agree button is pressed (before `onClose`).
 * - `showAgreeButton`: hide the agree button for read-only viewing (defaults to `true`).
 */
interface PolicyModalProps {
  visible: boolean;
  onClose: () => void;
  type: PolicyType;
  onAgree?: () => void;
  showAgreeButton?: boolean;
}

/** One rule: icon, short bold title and a one-line explanation. */
type Rule = { icon: React.ComponentProps<typeof Feather>['name']; title: string; text: string };

/** Shown in every variant. */
const CORE_RULES: Rule[] = [
  { icon: 'edit-3', title: 'Write only what is dictated', text: 'No prompting, hints, explaining or correcting.' },
  { icon: 'dollar-sign', title: 'No money or gifts', text: 'Scribes are unpaid volunteers.' },
  { icon: 'user-check', title: 'Everyone is ID-verified', text: 'Verification is required before any match.' },
  { icon: 'shield', title: 'Child safety first', text: 'Guardian consent; minors chat only in the app.' },
  { icon: 'lock', title: 'Your data stays private', text: "Protected under India's DPDP Act 2023." },
  { icon: 'book', title: 'Exam rules come first', text: "The board or university's rules always apply." },
];

/** Role-specific section per document. */
const ROLE_SECTION: Record<PolicyType, { title: string; icon: Rule['icon']; rules: Rule[] }> = {
  student_terms: {
    title: 'Your rights', icon: 'award', rules: [
      { icon: 'mic', title: 'Your hand, not your mind', text: 'The scribe reads questions and writes your words exactly.' },
      { icon: 'x-octagon', title: 'Refuse any hints', text: 'Report hints or corrections at once to stay safe.' },
      { icon: 'clock', title: 'Extra time', text: 'Usually 20 min per hour under the RPwD Act.' },
    ],
  },
  scribe_terms: {
    title: 'Your duties', icon: 'briefcase', rules: [
      { icon: 'star', title: 'Golden rule: do less', text: 'Read as written, write as spoken, never explain.' },
      { icon: 'award', title: 'Check eligibility', text: "Lower grade than the candidate; not a subject teacher." },
      { icon: 'message-circle', title: 'Stay on the platform', text: 'Never contact minors privately.' },
    ],
  },
  guidelines: {
    title: 'During the exam', icon: 'book-open', rules: [
      { icon: 'pause-circle', title: 'Student pauses', text: "Wait quietly. Don't prompt or suggest." },
      { icon: 'type', title: 'Spelling mistake', text: 'Write as dictated; fix only if the student dictates it.' },
      { icon: 'help-circle', title: '"Is this answer right?"', text: 'Say kindly that you can only write and read back.' },
    ],
  },
};

type Variant = { title: string; subtitle: string; icon: Rule['icon']; accent: string; tint: string; page: string; border: string; intro: string };
const VARIANT: Record<PolicyType, Variant> = {
  student_terms: { title: 'Student Terms & Conditions', subtitle: 'Official terms for students', icon: 'book-open', accent: '#2563eb', tint: '#eff6ff', page: '#f8fafc', border: '#e2e8f0', intro: 'Fair exams, a verified scribe and a 100% free service.' },
  scribe_terms: { title: 'Scribe Terms & Conditions', subtitle: 'Volunteer code & scribe terms', icon: 'shield', accent: '#16a34a', tint: '#ecfdf5', page: '#f8fafc', border: '#e2e8f0', intro: 'Write only what is dictated and follow the safety rules.' },
  // Warm terracotta theme: cream page, soft warm borders
  guidelines: { title: 'Scribe Guidelines', subtitle: 'Dictation code for scribes & students', icon: 'file-text', accent: '#C96442', tint: '#FBEDE6', page: '#FAF9F5', border: '#EAE4D9', intro: 'Golden rules, exam-day conduct and safety standards.' },
};

/** "Read more": the full original wording of every rule, plus the laws it follows. */
const FULL_INTRO: Record<PolicyType, string> = {
  student_terms: 'These Terms govern your use of Anulekh as a Student. They protect your exam fairness, guarantee a verified scribe, and ensure 100% free service.',
  scribe_terms: 'These Terms govern your participation as a Volunteer Scribe. Scribes write only what is dictated and strictly adhere to safeguarding rules.',
  guidelines: 'These practical guidelines outline the dictation golden rules, exam day protocols, and mandatory safeguarding standards.',
};
const FULL_CORE: [string, string][] = [
  ['Strict Dictation Only', 'A scribe writes ONLY what is dictated. No prompting, hinting, explaining, or correcting.'],
  ['Zero Financial Exchange', 'No money, tips, gifts, or favours ever change hands. Scribes are volunteers.'],
  ['Identity Verification', 'Mandatory ID verification for all users before any match is made.'],
  ['Child Protection First', 'Guardian consent and strictly on-platform communication for minor students.'],
  ['Data Confidentiality', "Personal and disability data is protected under India's DPDP Act 2023."],
  ['Exam Authority Rule Precedence', 'The rules of the board or university conducting the exam always govern.'],
];
const FULL_ROLE: Record<PolicyType, { title: string; items: [string, string][] }> = {
  student_terms: { title: 'Student Protections & Rights', items: [
    ['Your Hand, Not Your Mind', 'Your scribe reads questions as written and writes your answers exactly as dictated.'],
    ['Refuse Unsolicited Assistance', 'If a scribe offers hints or corrections, say no and report it immediately to prevent your disqualification.'],
    ['Compensatory Time', 'Entitled students receive compensatory extra time (commonly 20 minutes per hour) as per RPwD Act guidelines.'],
  ] },
  scribe_terms: { title: 'Scribe Duties & Code of Conduct', items: [
    ['The Golden Rule (Do Less)', 'Read questions aloud as written. Write answers as spoken. Read back on request. Never explain, prompt, or judge.'],
    ['Academic Eligibility', "Ensure you meet the authority's criteria (e.g. lower educational level/grade than the candidate, not a subject teacher)."],
    ['Zero Off-Platform Contact', 'Keep all chats on the platform. Never contact minors privately or ask for secrets.'],
  ] },
  guidelines: { title: 'Dictation Protocols & Scenarios', items: [
    ['Student Pauses', 'Wait quietly. Scribes must not prompt or suggest.'],
    ['Obvious Spelling Error', 'Write exactly as dictated. Correct only when the student explicitly dictates a correction.'],
    ['"Is this answer right?"', 'Gently remind the student you can only write and read back.'],
  ] },
};
const LAWS: [string, string][] = [
  ['RPwD Act 2016', 'Rights of Persons with Disabilities Act, 2016 — the basis for scribe support and compensatory exam time.'],
  ['DPDP Act 2023', 'Digital Personal Data Protection Act, 2023 — governs how personal and disability data is collected and protected.'],
];

/** A titled card of rules. */
function RuleCard({ title, icon, rules, accent, tint, border }: { title: string; icon: Rule['icon']; rules: Rule[]; accent: string; tint: string; border: string }) {
  return (
    <View style={[S.card, { borderColor: border }]}>
      <View style={S.cardHead}>
        <Feather name={icon} size={14} color={accent} />
        <Text style={S.cardTitle} accessibilityRole="header">{title}</Text>
      </View>
      {rules.map((r) => (
        <View key={r.title} style={S.rule} accessible accessibilityLabel={`${r.title}. ${r.text}`}>
          <View style={[S.ruleIcon, { backgroundColor: tint }]}>
            <Feather name={r.icon} size={15} color={accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.ruleTitle}>{r.title}</Text>
            <Text style={S.ruleText}>{r.text}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Renders the selected policy document in a full-screen modal; returns `null` while hidden. */
export default function PolicyModal({ visible, onClose, type, onAgree, showAgreeButton = true }: PolicyModalProps) {
  const [showFull, setShowFull] = useState(false);
  // Render nothing while hidden (the Modal is unmounted, so there is no slide-out animation on close).
  if (!visible) return null;
  const v = VARIANT[type];
  const role = ROLE_SECTION[type];

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: v.page }}>
        {/* Header: icon, title, subtitle, close */}
        <View style={[S.header, { borderBottomColor: v.border }]}>
          <View style={[S.headIcon, { backgroundColor: v.tint }]}>
            <Feather name={v.icon} size={18} color={v.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.headTitle} numberOfLines={1} accessibilityRole="header">{v.title}</Text>
            <Text style={S.headSub} numberOfLines={1}>{v.subtitle}</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={S.close} accessibilityRole="button" accessibilityLabel="Close">
            <Feather name="x" size={20} color="#475569" />
          </TouchableOpacity>
        </View>

        {/* Body: short intro, core rules, role section (fits one phone screen; scrolls on very small ones) */}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10 }}>
          <View style={S.intro}>
            <Text style={S.introText}>{v.intro}</Text>
            <View style={S.lawChip}>
              <Feather name="check-circle" size={11} color="#475569" />
              <Text style={S.lawText}>RPwD Act 2016 · DPDP Act 2023</Text>
            </View>
          </View>
          <RuleCard title="Core rules" icon="zap" rules={CORE_RULES} accent={v.accent} tint={v.tint} border={v.border} />
          <RuleCard title={role.title} icon={role.icon} rules={role.rules} accent={v.accent} tint={v.tint} border={v.border} />

          {/* Read more: full wording + laws, collapsed by default */}
          <View style={[S.card, { borderColor: v.border, gap: 0, paddingVertical: 0 }]}>
            <TouchableOpacity
              onPress={() => setShowFull((x) => !x)}
              style={S.moreRow}
              accessibilityRole="button"
              accessibilityState={{ expanded: showFull }}
            >
              <Feather name="info" size={15} color={v.accent} />
              <Text style={[S.moreText, { color: v.accent }]}>{showFull ? 'Hide full text' : 'Read the full text & laws'}</Text>
              <Feather name={showFull ? 'chevron-up' : 'chevron-down'} size={16} color={v.accent} />
            </TouchableOpacity>
            {showFull && (
              <View style={{ paddingBottom: 14, gap: 10 }}>
                <Text style={S.fullPara}>{FULL_INTRO[type]}</Text>
                <Text style={S.fullHead}>Core non-negotiables</Text>
                {FULL_CORE.map(([t, d], i) => (
                  <Text key={t} style={S.fullPara}><Text style={S.fullBold}>{i + 1}. {t}: </Text>{d}</Text>
                ))}
                <Text style={S.fullHead}>{FULL_ROLE[type].title}</Text>
                {FULL_ROLE[type].items.map(([t, d]) => (
                  <Text key={t} style={S.fullPara}><Text style={S.fullBold}>• {t}: </Text>{d}</Text>
                ))}
                <Text style={S.fullHead}>Laws this follows</Text>
                {LAWS.map(([t, d]) => (
                  <Text key={t} style={S.fullPara}><Text style={S.fullBold}>{t}: </Text>{d}</Text>
                ))}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Agree button pinned to the bottom, always visible */}
        {showAgreeButton && (
          <View style={[S.footer, { borderTopColor: v.border }]}>
            <TouchableOpacity
              onPress={() => {
                if (onAgree) onAgree();
                onClose();
              }}
              style={[S.agree, { backgroundColor: v.accent, boxShadow: shadowCss(v.accent, 0.25, 0, 4, 10) }]}
              accessibilityRole="button"
            >
              <Feather name="check" size={18} color="#ffffff" />
              <Text style={S.agreeText}>I Understand & Agree</Text>
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const S = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#ffffff', paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0',
  },
  headIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  headTitle: { fontFamily: 'Roboto', fontSize: 16, fontWeight: '800', color: '#0f172a' },
  headSub: { fontFamily: 'Roboto', fontSize: 11.5, color: '#64748b', marginTop: 1 },
  close: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  intro: { gap: 6, paddingHorizontal: 2 },
  introText: { fontFamily: 'Roboto', fontSize: 13, color: '#334155', lineHeight: 18 },
  lawChip: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: '#f1f5f9', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  lawText: { fontFamily: 'Roboto', fontSize: 10.5, fontWeight: '700', color: '#475569' },
  card: { backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: '#e2e8f0', paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontFamily: 'Roboto', fontSize: 12, fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: 0.6 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ruleIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  ruleTitle: { fontFamily: 'Roboto', fontSize: 13, fontWeight: '800', color: '#0f172a' },
  ruleText: { fontFamily: 'Roboto', fontSize: 12, color: '#475569', marginTop: 1, lineHeight: 16 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  moreText: { flex: 1, fontFamily: 'Roboto', fontSize: 13, fontWeight: '800' },
  fullHead: { fontFamily: 'Roboto', fontSize: 12, fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 },
  fullPara: { fontFamily: 'Roboto', fontSize: 12.5, color: '#334155', lineHeight: 18 },
  fullBold: { fontWeight: '800', color: '#0f172a' },
  footer: { backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  agree: { flexDirection: 'row', gap: 8, paddingVertical: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  agreeText: { fontFamily: 'Roboto', color: '#ffffff', fontSize: 15, fontWeight: '800' },
});
