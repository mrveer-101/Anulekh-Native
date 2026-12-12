/**
 * Where to send a user right after they sign in (email/phone/password or Google).
 *
 * Users whose profile is not yet approved and who have not submitted any ID proof go to their
 * role's verification form (`complete_profile`); everyone else goes to their console. A user who
 * chose "skip for now" during onboarding (AsyncStorage `onboarding_skipped_<id>`) is treated as done.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { supabase } from '@/core/supabase';

/**
 * Re-reads the user's profile and replaces the current route with the right screen.
 * @param user The signed-in user returned by the backend (`id`, `role`, `verification_status`, ...).
 */
export async function routeAfterSignIn(user: any): Promise<void> {
  let userRole = user?.role;
  let verificationStatus = user?.verification_status;
  let hasIdProof = !!user?.aadhar_number;
  let skippedFlag = false;
  try {
    const s = await AsyncStorage.getItem(`onboarding_skipped_${user.id}`);
    if (s === 'true') skippedFlag = true;
  } catch {}

  try {
    const { data: profileData } = await supabase
      .from('profiles')
      .select('role, verification_status, aadhar_number, aadhar_image_proof, disability_certificate, location')
      .eq('id', user.id)
      .single();
    if (profileData) {
      userRole = profileData.role || userRole;
      verificationStatus = profileData.verification_status || verificationStatus;
      if (
        profileData.aadhar_number ||
        profileData.aadhar_image_proof ||
        profileData.disability_certificate ||
        profileData.location
      ) {
        hasIdProof = true;
      }
    }
  } catch (e) {
    console.log('Non-critical profile lookup catch:', e);
  }

  const isScribe = userRole === 'scribe';
  const isApproved = verificationStatus === 'approved' || hasIdProof || skippedFlag;

  if (!isApproved) {
    router.replace(
      isScribe
        ? ('/console/scribe/complete_profile' as any)
        : ('/console/student/complete_profile' as any)
    );
  } else {
    router.replace(isScribe ? '/console/scribe' : '/console/student');
  }
}
