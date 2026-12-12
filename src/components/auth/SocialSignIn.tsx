/**
 * Social sign-in block for the login and register screens.
 *
 * Renders an "or" divider and full-width pill buttons:
 *   - "Sign in with Google": opens Google's account chooser (core/googleAuth: the phone's chooser
 *     on Android, Google's popup on web), sends the resulting token to the backend
 *     (api.auth.signInWithGoogle) and routes the user like an email
 *     sign-in (core/authRouting). A brand-new Google account gets a "One last step" card:
 *     "Student or Scribe?" (skipped when the screen already knows the role — register passes it in),
 *     then a mobile number (+91, 10 digits), before the account is created and the normal
 *     verification form follows.
 *   - "Sign in with Apple": built but hidden (SHOW_APPLE_SIGN_IN) until Sign in with Apple ships.
 *
 * Hidden on iOS for now: App Store guideline 4.8 requires Sign in with Apple next to Google.
 * Errors are reported through `onError` so each screen shows them in its own error banner.
 */
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Platform,
  StyleSheet,
  TextInput,
  KeyboardAvoidingView,
} from 'react-native';
import { alertBox } from '@/core/alertBox';
import { Feather, Ionicons } from '@expo/vector-icons';
import { GoogleGLogo } from '@/components/auth/AuthDecorations';
import { GOOGLE_SIGN_IN_ENABLED, getGoogleCredential, preloadGoogleSignIn } from '@/core/googleAuth';
import { api } from '@/core/api';
import { routeAfterSignIn } from '@/core/authRouting';
import { announceForAccessibility } from '@/core/a11y';

/** Flip to true when Sign in with Apple is implemented; the button then shows "coming soon" until wired. */
const SHOW_APPLE_SIGN_IN = false;

type Role = 'student' | 'scribe';

/** Token kept between the first request and the role choice for a new account. */
type GoogleCredential = { idToken?: string; accessToken?: string };

export interface SocialSignInProps {
  /** Role chosen on the screen (register). When set, new Google accounts are created with it directly. */
  role?: Role;
  /** Receives a user-facing error message, or '' to clear the screen's error banner. */
  onError: (message: string) => void;
  /** Disables the buttons while the screen is busy with another action. */
  disabled?: boolean;
  /** Optional check before Google opens (e.g. register's Terms checkbox); return false to stop. */
  beforeStart?: () => boolean;
}

/** Steps of the new-account card: choose Student/Scribe, then add a mobile number. */
type DetailsStep = 'role' | 'phone';

/**
 * Accepts a 10-digit Indian mobile number, optionally written with a leading 0, 91 or +91 and
 * spaces/dashes. Returns the 10 digits, or null when it is not a valid mobile number.
 */
function normalizeIndianMobile(input: string): string | null {
  let digits = input.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** "or" divider + Google / Apple pill buttons + the new-account card (role, then mobile number). */
export function SocialSignIn({ role, onError, disabled, beforeStart }: SocialSignInProps) {
  const [googleLoading, setGoogleLoading] = useState(false);
  // New Google account: the credential is reused for the request that creates the account.
  const [pendingToken, setPendingToken] = useState<GoogleCredential | null>(null);
  const [step, setStep] = useState<DetailsStep>('role');
  const [chosenRole, setChosenRole] = useState<Role | null>(null);
  const [phone, setPhone] = useState('');
  const [detailsError, setDetailsError] = useState('');
  const [saving, setSaving] = useState(false);

  // Web: load Google's script now so the button can open the popup without being blocked.
  useEffect(() => {
    if (GOOGLE_SIGN_IN_ENABLED) preloadGoogleSignIn();
  }, []);

  const showGoogle = GOOGLE_SIGN_IN_ENABLED;
  const showApple = SHOW_APPLE_SIGN_IN && Platform.OS !== 'web';
  if (!showGoogle && !showApple) return null;

  /** Closes the new-account card and forgets its state. */
  const closeDetails = () => {
    setPendingToken(null);
    setStep('role');
    setChosenRole(null);
    setPhone('');
    setDetailsError('');
  };

  /** Signed in: close the card and go to the right screen. */
  const completeSignIn = async (user: any) => {
    closeDetails();
    announceForAccessibility('Signed in with Google');
    await routeAfterSignIn(user);
  };

  const handleGoogle = async () => {
    if (googleLoading || disabled) return;
    onError('');
    if (beforeStart && !beforeStart()) return;
    setGoogleLoading(true);
    try {
      const result = await getGoogleCredential();
      if ('cancelled' in result) return;
      const credential = { idToken: result.idToken, accessToken: result.accessToken };
      const res = await api.auth.signInWithGoogle({ ...credential, role });
      if (res.needsRole) {
        // New account: ask for the role (unless the screen already chose it), then the mobile number.
        setPendingToken(credential);
        setChosenRole(role ?? null);
        setStep(role ? 'phone' : 'role');
        setDetailsError('');
        announceForAccessibility(
          role ? 'New account. Add your mobile number.' : 'New account. Choose whether you are a student or a scribe.'
        );
        return;
      }
      if (res.error || !res.data.user) {
        onError(res.error || 'Google sign-in failed. Please try again.');
        return;
      }
      await completeSignIn(res.data.user);
    } catch (err: any) {
      onError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleRoleChoice = (chosen: Role) => {
    setChosenRole(chosen);
    setStep('phone');
    setDetailsError('');
    announceForAccessibility('Add your mobile number.');
  };

  /** Creates the account with the chosen role and mobile number. Errors stay inside the card. */
  const handleSubmitDetails = async () => {
    if (!pendingToken || !chosenRole || saving) return;
    const mobile = normalizeIndianMobile(phone);
    if (!mobile) {
      setDetailsError('Please enter a valid 10-digit mobile number.');
      announceForAccessibility('Please enter a valid 10-digit mobile number.');
      return;
    }
    setSaving(true);
    setDetailsError('');
    try {
      const res = await api.auth.signInWithGoogle({ ...pendingToken, role: chosenRole, phone: `+91${mobile}` });
      if (res.needsRole) {
        setDetailsError('Please choose an account type and add your mobile number.');
        return;
      }
      if (res.error || !res.data.user) {
        const msg = res.error || 'Could not create your account. Please try again.';
        setDetailsError(msg);
        announceForAccessibility(msg);
        return;
      }
      await completeSignIn(res.data.user);
    } catch (err: any) {
      setDetailsError(err?.message || 'Could not create your account. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Accent follows the chosen role: blue for students, green for scribes.
  const accent = chosenRole === 'scribe' ? '#16A34A' : '#2563EB';

  const handleApple = () => {
    alertBox('Sign in with Apple', 'Coming soon. Please use Google, email or phone for now.');
  };

  return (
    <View style={styles.container}>
      {/* ── or ── */}
      <View style={styles.dividerRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or</Text>
        <View style={styles.dividerLine} />
      </View>

      {showGoogle && (
        <TouchableOpacity
          onPress={handleGoogle}
          disabled={googleLoading || disabled}
          activeOpacity={0.8}
          style={[styles.pill, styles.googlePill, (googleLoading || disabled) && styles.pillDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Sign in with Google"
          accessibilityHint="Opens your Google accounts so you can choose one"
          accessibilityState={{ busy: googleLoading, disabled: googleLoading || !!disabled }}
        >
          {googleLoading ? (
            <ActivityIndicator color="#2563EB" size="small" />
          ) : (
            <>
              <GoogleGLogo size={20} />
              <Text style={styles.googleText}>Sign in with Google</Text>
            </>
          )}
        </TouchableOpacity>
      )}

      {showApple && (
        <TouchableOpacity
          onPress={handleApple}
          disabled={disabled}
          activeOpacity={0.8}
          style={[styles.pill, styles.applePill, disabled && styles.pillDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Sign in with Apple"
        >
          <Ionicons name="logo-apple" size={20} color="#FFFFFF" />
          <Text style={styles.appleText}>Sign in with Apple</Text>
        </TouchableOpacity>
      )}

      {/* ── New Google account: Student or Scribe? → mobile number ── */}
      <Modal
        visible={!!pendingToken}
        animationType="fade"
        transparent
        onRequestClose={() => !saving && closeDetails()}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard} accessibilityViewIsModal>
            <Text style={styles.stepText}>{role ? 'New account' : `Step ${step === 'role' ? 1 : 2} of 2`}</Text>
            <Text style={styles.modalTitle} accessibilityRole="header">One last step</Text>

            {step === 'role' ? (
              <>
                <Text style={styles.modalSubtitle}>
                  This Google account is new to Anulekh. How will you use the app?
                </Text>
                <RoleOption
                  icon="book-open"
                  title="I'm a Student"
                  description="I need a scribe for my exams or assignments"
                  color="#2563EB"
                  tint="#EFF6FF"
                  onPress={() => handleRoleChoice('student')}
                />
                <RoleOption
                  icon="edit-3"
                  title="I'm a Scribe"
                  description="I want to volunteer to write exams for students"
                  color="#16A34A"
                  tint="#F0FDF4"
                  onPress={() => handleRoleChoice('scribe')}
                />
              </>
            ) : (
              <>
                <Text style={styles.modalSubtitle}>
                  Add your mobile number. {chosenRole === 'scribe' ? 'Students' : 'Your scribe'} can reach you
                  on it, and you can also sign in with it.
                </Text>

                <Text style={styles.fieldLabel}>MOBILE NUMBER</Text>
                <View style={[styles.phoneBox, detailsError ? styles.phoneBoxError : { borderColor: accent }]}>
                  <Text style={styles.phonePrefix}>+91</Text>
                  <View style={styles.phoneDivider} />
                  <TextInput
                    value={phone}
                    onChangeText={(v) => {
                      setPhone(v);
                      if (detailsError) setDetailsError('');
                    }}
                    placeholder="10-digit mobile number"
                    placeholderTextColor="#64748B"
                    keyboardType="phone-pad"
                    textContentType="telephoneNumber"
                    autoComplete="tel"
                    maxLength={14}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={handleSubmitDetails}
                    editable={!saving}
                    style={[styles.phoneInput, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
                    accessibilityLabel="Mobile number, 10 digits"
                  />
                </View>
                {detailsError ? (
                  <Text style={styles.detailsError} accessibilityLiveRegion="polite">{detailsError}</Text>
                ) : null}

                <TouchableOpacity
                  onPress={handleSubmitDetails}
                  disabled={saving}
                  activeOpacity={0.85}
                  style={[styles.pill, { backgroundColor: accent }, saving && styles.pillDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel="Continue and create my account"
                  accessibilityState={{ busy: saving, disabled: saving }}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Text style={styles.continueText}>Continue</Text>
                      <Feather name="arrow-right" size={18} color="#FFFFFF" />
                    </>
                  )}
                </TouchableOpacity>

                {!role && (
                  <TouchableOpacity
                    onPress={() => {
                      setStep('role');
                      setDetailsError('');
                    }}
                    disabled={saving}
                    style={styles.backLink}
                    accessibilityRole="button"
                    accessibilityLabel="Change account type"
                  >
                    <Feather name="arrow-left" size={14} color="#475569" />
                    <Text style={styles.backLinkText}>Change account type</Text>
                  </TouchableOpacity>
                )}

                <Text style={styles.legalText}>
                  By continuing, you agree to Anulekh&apos;s Terms &amp; Conditions and Privacy Policy.
                </Text>
              </>
            )}

            <TouchableOpacity
              onPress={closeDetails}
              disabled={saving}
              style={styles.cancelButton}
              accessibilityRole="button"
              accessibilityLabel="Cancel Google sign-in"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

/** One selectable card in the role picker. */
function RoleOption({
  icon,
  title,
  description,
  color,
  tint,
  loading = false,
  disabled = false,
  onPress,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  title: string;
  description: string;
  color: string;
  tint: string;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      style={[styles.roleOption, { borderColor: color + '33' }, disabled && !loading && styles.pillDisabled]}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
      accessibilityState={{ busy: loading, disabled }}
    >
      <View style={[styles.roleIcon, { backgroundColor: tint }]}>
        <Feather name={icon} size={20} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.roleTitle}>{title}</Text>
        <Text style={styles.roleDescription}>{description}</Text>
      </View>
      {loading ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <Feather name="chevron-right" size={20} color="#94A3B8" />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // No top margin: the login/register cards already space their children (gap: 18).
  container: {
    gap: 12,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 2,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    fontFamily: 'Roboto',
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
  },
  // Same height and radius as the screens' primary "Sign In" pill.
  pill: {
    height: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  pillDisabled: {
    opacity: 0.6,
  },
  googlePill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  googleText: {
    fontFamily: 'Roboto',
    fontSize: 15.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  applePill: {
    backgroundColor: '#000000',
  },
  appleText: {
    fontFamily: 'Roboto',
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    boxShadow: '0px 12px 24px rgba(15,23,42,0.12)',
  },
  modalTitle: {
    fontFamily: 'Roboto',
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontFamily: 'Roboto',
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
    marginBottom: 4,
  },
  roleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    backgroundColor: '#FFFFFF',
  },
  roleIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleTitle: {
    fontFamily: 'Roboto',
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  roleDescription: {
    fontFamily: 'Roboto',
    fontSize: 12.5,
    lineHeight: 17,
    color: '#64748B',
    marginTop: 2,
  },
  stepText: {
    fontFamily: 'Roboto',
    fontSize: 11.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: -6,
  },
  fieldLabel: {
    fontFamily: 'Roboto',
    fontSize: 11.5,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.6,
    marginBottom: -6,
  },
  phoneBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
  },
  phoneBoxError: {
    borderColor: '#DC2626',
  },
  phonePrefix: {
    fontFamily: 'Roboto',
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  phoneDivider: {
    width: 1,
    height: 22,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 12,
  },
  phoneInput: {
    flex: 1,
    height: '100%',
    fontFamily: 'Roboto',
    fontSize: 15,
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  detailsError: {
    fontFamily: 'Roboto',
    fontSize: 12.5,
    fontWeight: '600',
    color: '#DC2626',
    marginTop: -4,
  },
  continueText: {
    fontFamily: 'Roboto',
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  backLinkText: {
    fontFamily: 'Roboto',
    fontSize: 13.5,
    fontWeight: '700',
    color: '#475569',
  },
  legalText: {
    fontFamily: 'Roboto',
    fontSize: 12,
    lineHeight: 17,
    color: '#94A3B8',
    textAlign: 'center',
  },
  cancelButton: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  cancelText: {
    fontFamily: 'Roboto',
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
});

export default SocialSignIn;
