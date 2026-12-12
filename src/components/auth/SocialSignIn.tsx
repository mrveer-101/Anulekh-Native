/**
 * Social sign-in block for the login and register screens.
 *
 * Renders an "or" divider and full-width pill buttons:
 *   - "Sign in with Google": opens Google's account chooser (core/googleAuth: the phone's chooser
 *     on Android, Google's popup on web), sends the resulting token to the backend
 *     (supabase.auth.signInWithGoogle) and routes the user like an email
 *     sign-in (core/authRouting). A brand-new Google account is asked "Student or Scribe?" first,
 *     unless the screen already knows the role (register passes it in).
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
  Alert,
  Platform,
  StyleSheet,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { GoogleGLogo } from '@/components/auth/AuthDecorations';
import { GOOGLE_SIGN_IN_ENABLED, getGoogleCredential, preloadGoogleSignIn } from '@/core/googleAuth';
import { supabase } from '@/core/supabase';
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

/** "or" divider + Google / Apple pill buttons + the new-account role picker. */
export function SocialSignIn({ role, onError, disabled, beforeStart }: SocialSignInProps) {
  const [googleLoading, setGoogleLoading] = useState(false);
  // New Google account waiting for a role: the credential is reused for the second request.
  const [pendingToken, setPendingToken] = useState<GoogleCredential | null>(null);
  const [roleSaving, setRoleSaving] = useState<Role | null>(null);

  // Web: load Google's script now so the button can open the popup without being blocked.
  useEffect(() => {
    if (GOOGLE_SIGN_IN_ENABLED) preloadGoogleSignIn();
  }, []);

  const showGoogle = GOOGLE_SIGN_IN_ENABLED;
  const showApple = SHOW_APPLE_SIGN_IN && Platform.OS !== 'web';
  if (!showGoogle && !showApple) return null;

  /** Sends the credential (and role, once known) to the backend and routes on success. */
  const finishGoogle = async (credential: GoogleCredential, chosenRole?: Role) => {
    const res = await supabase.auth.signInWithGoogle({ ...credential, role: chosenRole });
    if (res.needsRole) {
      setPendingToken(credential);
      announceForAccessibility('New account. Choose whether you are a student or a scribe.');
      return;
    }
    if (res.error || !res.data.user) {
      onError(res.error || 'Google sign-in failed. Please try again.');
      return;
    }
    setPendingToken(null);
    announceForAccessibility('Signed in with Google');
    await routeAfterSignIn(res.data.user);
  };

  const handleGoogle = async () => {
    if (googleLoading || disabled) return;
    onError('');
    if (beforeStart && !beforeStart()) return;
    setGoogleLoading(true);
    try {
      const result = await getGoogleCredential();
      if ('cancelled' in result) return;
      await finishGoogle({ idToken: result.idToken, accessToken: result.accessToken }, role);
    } catch (err: any) {
      onError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleRoleChoice = async (chosen: Role) => {
    if (!pendingToken || roleSaving) return;
    setRoleSaving(chosen);
    try {
      await finishGoogle(pendingToken, chosen);
    } catch (err: any) {
      onError(err?.message || 'Could not create your account. Please try again.');
      setPendingToken(null);
    } finally {
      setRoleSaving(null);
    }
  };

  const handleApple = () => {
    Alert.alert('Sign in with Apple', 'Coming soon. Please use Google, email or phone for now.');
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

      {/* ── New Google account: Student or Scribe? ── */}
      <Modal
        visible={!!pendingToken}
        animationType="fade"
        transparent
        onRequestClose={() => !roleSaving && setPendingToken(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard} accessibilityViewIsModal>
            <Text style={styles.modalTitle} accessibilityRole="header">One last step</Text>
            <Text style={styles.modalSubtitle}>
              This Google account is new to Anulekh. How will you use the app?
            </Text>

            <RoleOption
              icon="book-open"
              title="I'm a Student"
              description="I need a scribe for my exams or assignments"
              color="#2563EB"
              tint="#EFF6FF"
              loading={roleSaving === 'student'}
              disabled={!!roleSaving}
              onPress={() => handleRoleChoice('student')}
            />
            <RoleOption
              icon="edit-3"
              title="I'm a Scribe"
              description="I want to volunteer to write exams for students"
              color="#16A34A"
              tint="#F0FDF4"
              loading={roleSaving === 'scribe'}
              disabled={!!roleSaving}
              onPress={() => handleRoleChoice('scribe')}
            />

            <Text style={styles.legalText}>
              By continuing, you agree to Anulekh&apos;s Terms &amp; Conditions and Privacy Policy.
            </Text>

            <TouchableOpacity
              onPress={() => setPendingToken(null)}
              disabled={!!roleSaving}
              style={styles.cancelButton}
              accessibilityRole="button"
              accessibilityLabel="Cancel Google sign-in"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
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
  loading,
  disabled,
  onPress,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  title: string;
  description: string;
  color: string;
  tint: string;
  loading: boolean;
  disabled: boolean;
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
