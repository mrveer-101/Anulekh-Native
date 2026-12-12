/**
 * voiceAssistant.ts — Anulekh Voice AI Engine (KISS architecture)
 *
 * Provides central voice actions for iOS Siri & In-App Voice Assistant:
 * 1. Speaks aloud using native iOS TTS (expo-speech).
 * 2. Inquiries: queries pending applications and speaks them aloud.
 * 3. Voice Acceptance: matches and accepts a scribe by spoken name.
 * 4. Voice Chat: sends a message to the matched scribe and notifies their device.
 * 5. Emergency SOS: triggers voice emergency broadcast.
 * 6. Intent parser: interprets spoken sentences into concrete actions.
 */

import { speak, stopVoice, phrase, currentLocale } from '@/core/voice';
import { api } from '@/core/api';
import { sendActionNotification } from '@/core/notificationWatcher';
import { router } from 'expo-router';

export type VoiceActionResult = {
  success: boolean;
  message: string;
  spokenResponse: string;
  actionType: 'check_scribes' | 'accept_scribe' | 'send_message' | 'create_request' | 'edit_request' | 'delete_request' | 'sos' | 'unknown';
  data?: any;
};

/** Speak text aloud in the app language (recorded clip or the device's female voice; see core/voice). */
export async function speakAloud(text: string, language: string = currentLocale()): Promise<void> {
  await speak(text, language);
}

/** Stop any ongoing speech playback. */
export function stopSpeech(): void {
  stopVoice();
}

/**
 * 1. Check pending scribe applications for the logged-in student's active exam.
 */
export async function voiceCheckScribeApplications(): Promise<VoiceActionResult> {
  try {
    const { data: { session } } = await api.auth.getSession();
    if (!session?.user?.id) {
      const msg = phrase('ai_login');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'check_scribes' };
    }

    // 1. Get student's most recent active or pending exam request
    const { data: exams, error: examErr } = await api
      .from('exam_requests')
      .select('*')
      .eq('student_id', session.user.id)
      .order('id', { ascending: false })
      .limit(1);

    if (examErr || !exams || exams.length === 0) {
      const msg = phrase('ai_no_requests');
      speakAloud(msg);
      return { success: true, message: msg, spokenResponse: msg, actionType: 'check_scribes' };
    }

    const currentExam = exams[0];

    // If already matched
    if (currentExam.status === 'matched' && currentExam.scribe_id) {
      const { data: scribeProfile } = await api
        .from('profiles')
        .select('full_name, official_name, phone')
        .eq('id', currentExam.scribe_id)
        .single();

      const scribeName = scribeProfile?.official_name || scribeProfile?.full_name || 'Your confirmed scribe';
      const msg = phrase('ai_already_matched', { scribe: scribeName, subject: currentExam.subject || '' });
      speakAloud(msg);
      return { success: true, message: msg, spokenResponse: msg, actionType: 'check_scribes', data: currentExam };
    }

    // 2. Fetch applications for this request
    const { data: apps, error: appErr } = await api
      .from('scribe_applications')
      .select('*')
      .eq('request_id', currentExam.id)
      .eq('status', 'pending');

    if (appErr || !apps || apps.length === 0) {
      const msg = phrase('ai_no_applicants', { subject: currentExam.subject || '' });
      speakAloud(msg);
      return { success: true, message: msg, spokenResponse: msg, actionType: 'check_scribes', data: [] };
    }

    // 3. Format spoken summary
    const count = apps.length;
    const names = apps.map((a: any) => a.scribe_name || 'Volunteer').join(' and ');
    const subject = currentExam.subject || '';
    const spoken = count === 1
      ? phrase('ai_apps_one', { subject, names })
      : phrase('ai_apps_many', { count, subject, names });

    speakAloud(spoken);
    return {
      success: true,
      message: `Found ${count} applications: ${names}`,
      spokenResponse: spoken,
      actionType: 'check_scribes',
      data: apps,
    };
  } catch (err: any) {
    const errorMsg = phrase('ai_network_error');
    speakAloud(errorMsg);
    return { success: false, message: err?.message || errorMsg, spokenResponse: errorMsg, actionType: 'check_scribes' };
  }
}

/**
 * 2. Accept a scribe by spoken name
 */
export async function voiceAcceptScribe(scribeNameQuery: string): Promise<VoiceActionResult> {
  try {
    const { data: { session } } = await api.auth.getSession();
    if (!session?.user?.id) {
      const msg = phrase('ai_login');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'accept_scribe' };
    }

    // Get active exam
    const { data: exams } = await api
      .from('exam_requests')
      .select('*')
      .eq('student_id', session.user.id)
      .eq('status', 'pending')
      .order('id', { ascending: false })
      .limit(1);

    if (!exams || exams.length === 0) {
      const msg = phrase('ai_no_request');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'accept_scribe' };
    }

    const exam = exams[0];

    // Find pending applications for this exam
    const { data: apps } = await api
      .from('scribe_applications')
      .select('*')
      .eq('request_id', exam.id)
      .eq('status', 'pending');

    if (!apps || apps.length === 0) {
      const msg = phrase('ai_no_pending_apps', { subject: exam.subject || '' });
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'accept_scribe' };
    }

    // Fuzzy match by name
    const queryClean = scribeNameQuery.toLowerCase().trim();
    let targetApp = apps.find((a: any) =>
      (a.scribe_name || '').toLowerCase().includes(queryClean) ||
      queryClean.includes((a.scribe_name || '').toLowerCase())
    );

    // If user said "accept scribe" and there is only 1 application, pick that one
    if (!targetApp && apps.length === 1 && (queryClean.includes('scribe') || queryClean.includes('first') || queryClean === '')) {
      targetApp = apps[0];
    }

    if (!targetApp) {
      const available = apps.map((a: any) => a.scribe_name).join(', ');
      const msg = phrase('ai_scribe_not_found', { query: scribeNameQuery, available });
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'accept_scribe' };
    }

    // 1. Mark application as accepted
    await api
      .from('scribe_applications')
      .update({ status: 'accepted' })
      .eq('id', targetApp.id);

    // 2. Lock exam_request to this scribe
    await api
      .from('exam_requests')
      .update({ status: 'matched', scribe_id: targetApp.scribe_id })
      .eq('id', exam.id);

    // 3. Notify the scribe
    await sendActionNotification({
      recipientUserId: targetApp.scribe_id,
      title: '🎉 Scribe Match Confirmed!',
      message: `You are confirmed as the scribe for ${exam.subject || 'Exam'} on ${exam.exam_date || 'scheduled date'}.`,
      requestId: exam.id,
    });

    const confirmedName = targetApp.scribe_name || 'Your scribe';
    const msg = phrase('ai_scribe_confirmed', { scribe: confirmedName, subject: exam.subject || '' });
    speakAloud(msg);

    return {
      success: true,
      message: `Scribe ${confirmedName} matched successfully`,
      spokenResponse: msg,
      actionType: 'accept_scribe',
      data: targetApp,
    };
  } catch (err: any) {
    const errorMsg = phrase('ai_try_again');
    speakAloud(errorMsg);
    return { success: false, message: err?.message || errorMsg, spokenResponse: errorMsg, actionType: 'accept_scribe' };
  }
}

/**
 * 3. Send a message to the currently matched scribe
 */
export async function voiceSendMessageToScribe(messageText: string): Promise<VoiceActionResult> {
  try {
    const { data: { session } } = await api.auth.getSession();
    if (!session?.user?.id) {
      const msg = phrase('ai_login');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'send_message' };
    }

    // Find student's matched exam
    const { data: exams } = await api
      .from('exam_requests')
      .select('*')
      .eq('student_id', session.user.id)
      .eq('status', 'matched')
      .order('id', { ascending: false })
      .limit(1);

    if (!exams || exams.length === 0 || !exams[0].scribe_id) {
      const msg = phrase('ai_no_scribe_yet');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'send_message' };
    }

    const exam = exams[0];

    // Insert message into chat_messages
    const { error: msgErr } = await api
      .from('chat_messages')
      .insert({
        request_id: exam.id,
        sender_id: session.user.id,
        message: messageText.trim(),
        message_type: 'text',
        created_at: new Date().toISOString(),
      });

    if (msgErr) throw msgErr;

    // Get current student's name
    const { data: profile } = await api
      .from('profiles')
      .select('full_name, official_name')
      .eq('id', session.user.id)
      .single();

    const senderName = profile?.official_name || profile?.full_name || 'Student';

    // Notify scribe
    await sendActionNotification({
      recipientUserId: exam.scribe_id,
      title: `💬 ${senderName} (Student)`,
      message: messageText.trim(),
      requestId: exam.id,
    });

    const msg = phrase('ai_message_sent', { text: messageText.trim() });
    speakAloud(msg);

    return {
      success: true,
      message: msg,
      spokenResponse: msg,
      actionType: 'send_message',
    };
  } catch (err: any) {
    const errorMsg = phrase('ai_try_again');
    speakAloud(errorMsg);
    return { success: false, message: err?.message || errorMsg, spokenResponse: errorMsg, actionType: 'send_message' };
  }
}

/**
 * 4. Trigger Emergency SOS via voice
 */
export async function voiceTriggerEmergencySOS(): Promise<VoiceActionResult> {
  try {
    const { data: { session } } = await api.auth.getSession();
    if (!session?.user?.id) {
      const msg = phrase('ai_login');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'sos' };
    }

    // Find student's most recent request
    const { data: exams } = await api
      .from('exam_requests')
      .select('*')
      .eq('student_id', session.user.id)
      .order('id', { ascending: false })
      .limit(1);

    if (!exams || exams.length === 0) {
      const msg = phrase('ai_no_request');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'sos' };
    }

    const exam = exams[0];

    // Mark as emergency
    await api
      .from('exam_requests')
      .update({ is_emergency: 'yes', status: 'pending', scribe_id: null })
      .eq('id', exam.id);

    // Broadcast notifications to approved scribes
    const { data: scribes } = await api
      .from('profiles')
      .select('id')
      .eq('role', 'scribe')
      .eq('verification_status', 'approved');

    if (scribes && scribes.length > 0) {
      const notifs = scribes.map((s: any) => ({
        user_id: s.id,
        title: '🚨 Emergency SOS Scribe Alert!',
        message: `Immediate scribe needed for ${exam.subject || 'Exam'} today at ${exam.exam_venue || 'exam hall'}! Tap to accept.`,
        is_read: 0,
        created_at: new Date().toISOString(),
      }));
      await api.from('notifications').insert(notifs);
    }

    const msg = phrase('ai_sos_sent', { subject: exam.subject || '' });
    speakAloud(msg);

    return {
      success: true,
      message: msg,
      spokenResponse: msg,
      actionType: 'sos',
    };
  } catch (err: any) {
    const errorMsg = phrase('ai_try_again');
    speakAloud(errorMsg);
    return { success: false, message: err?.message || errorMsg, spokenResponse: errorMsg, actionType: 'sos' };
  }
}

/**
 * 5. Create Request via voice
 */
export async function voiceCreateRequest(): Promise<VoiceActionResult> {
  const msg = phrase('ai_open_form');
  speakAloud(msg);
  router.push('/console/student/request_form?mode=voice' as any);
  return {
    success: true,
    message: msg,
    spokenResponse: msg,
    actionType: 'create_request',
  };
}

/**
 * 6. Edit Request via voice
 */
export async function voiceEditRequest(): Promise<VoiceActionResult> {
  try {
    const { data: { session } } = await api.auth.getSession();
    if (!session?.user?.id) {
      const msg = phrase('ai_login');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'edit_request' };
    }

    const { data: exams, error } = await api
      .from('exam_requests')
      .select('*')
      .eq('student_id', session.user.id)
      .neq('status', 'cancelled')
      .neq('status', 'completed')
      .order('id', { ascending: false });

    if (error || !exams || exams.length === 0) {
      const msg = phrase('ai_no_requests');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'edit_request' };
    }

    if (exams.length === 1) {
      const exam = exams[0];
      const msg = phrase('ai_open_edit', { subject: exam.subject || '' });
      speakAloud(msg);
      router.push(`/console/student/request_form?id=${exam.id}` as any);
      return { success: true, message: msg, spokenResponse: msg, actionType: 'edit_request', data: exam };
    }

    // Multiple requests: navigate to requests tab and prompt
    const msg = phrase('ai_open_requests_edit', { count: exams.length });
    speakAloud(msg);
    router.push('/console/student?tab=requests' as any);
    return { success: true, message: msg, spokenResponse: msg, actionType: 'edit_request', data: exams };
  } catch (err: any) {
    const errorMsg = phrase('ai_network_error');
    speakAloud(errorMsg);
    return { success: false, message: err?.message || errorMsg, spokenResponse: errorMsg, actionType: 'edit_request' };
  }
}

/**
 * 7. Delete Request via voice
 */
export async function voiceDeleteRequest(): Promise<VoiceActionResult> {
  try {
    const { data: { session } } = await api.auth.getSession();
    if (!session?.user?.id) {
      const msg = phrase('ai_login');
      speakAloud(msg);
      return { success: false, message: msg, spokenResponse: msg, actionType: 'delete_request' };
    }

    const msg = phrase('ai_open_requests_delete');
    speakAloud(msg);
    router.push('/console/student?tab=requests' as any);
    return {
      success: true,
      message: msg,
      spokenResponse: msg,
      actionType: 'delete_request',
    };
  } catch (err: any) {
    const errorMsg = phrase('ai_try_again');
    speakAloud(errorMsg);
    return { success: false, message: err?.message || errorMsg, spokenResponse: errorMsg, actionType: 'delete_request' };
  }
}

/**
 * Main Natural Voice Command Dispatcher
 * Parses a spoken sentence and routes to the appropriate handler.
 */
export async function parseAndExecuteVoiceCommand(rawTranscript: string): Promise<VoiceActionResult> {
  const t = rawTranscript.toLowerCase().trim();
  if (__DEV__) console.log(`🎙️ Voice Command Received: "${t}"`);

  // 1. Create Exam Request / Find Scribe
  if (
    t.includes('create request') ||
    t.includes('create exam') ||
    t.includes('new request') ||
    t.includes('add request') ||
    t.includes('book scribe') ||
    t.includes('book a scribe') ||
    t.includes('find scribe') ||
    t.includes('find a scribe')
  ) {
    return voiceCreateRequest();
  }

  // 2. Edit Request
  if (
    t.includes('edit request') ||
    t.includes('edit exam') ||
    t.includes('update request') ||
    t.includes('modify request') ||
    t.includes('change request') ||
    t.includes('change exam')
  ) {
    return voiceEditRequest();
  }

  // 3. Delete Request
  if (
    t.includes('delete request') ||
    t.includes('delete exam') ||
    t.includes('cancel request') ||
    t.includes('remove request') ||
    t.includes('remove exam')
  ) {
    return voiceDeleteRequest();
  }

  // 4. Inquire about scribe applications
  if (
    t.includes('check scribe') ||
    t.includes('check scribes') ||
    t.includes('scribe application') ||
    t.includes('scribe applications') ||
    t.includes('who applied') ||
    t.includes('show application') ||
    t.includes('show applications') ||
    t.includes('view application') ||
    t.includes('view applications') ||
    t.includes('view applicant')
  ) {
    return voiceCheckScribeApplications();
  }

  // 5. Accept Scribe
  if (t.includes('accept') || t.includes('confirm scribe') || t.includes('hire')) {
    // Extract name after "accept" or "confirm"
    let candidateName = '';
    const acceptMatch = t.match(/accept\s+([a-z\s]+)/i);
    if (acceptMatch) {
      candidateName = acceptMatch[1].replace(/on anulekh|in anulekh|for my exam|as scribe|scribe/g, '').trim();
    } else {
      const confirmMatch = t.match(/confirm\s+([a-z\s]+)/i);
      if (confirmMatch) {
        candidateName = confirmMatch[1].replace(/on anulekh|in anulekh|for my exam|as scribe|scribe/g, '').trim();
      }
    }
    return voiceAcceptScribe(candidateName);
  }

  // 6. Send Message / Chat with scribe
  if (t.includes('message') || t.includes('tell scribe') || t.includes('send message') || t.includes('chat with scribe')) {
    // Extract message body
    let messageBody = '';
    const msgMatch = t.match(/(?:message|tell scribe|send message|chat with scribe)(?:\s*(?:to\s*my\s*scribe|my\s*scribe|to\s*scribe|that|:)?)\s+(.+)/i);
    if (msgMatch && msgMatch[1]) {
      messageBody = msgMatch[1].replace(/on anulekh|in anulekh/g, '').trim();
    }

    if (!messageBody) {
      // Just open chat screen
      router.push('/console/common/chat' as any);
      const spoken = phrase('ai_open_chat');
      speakAloud(spoken);
      return { success: true, message: spoken, spokenResponse: spoken, actionType: 'send_message' };
    }

    return voiceSendMessageToScribe(messageBody);
  }

  // 7. Emergency SOS
  if (t.includes('emergency') || t.includes('trigger sos') || t.includes('sos alert') || t.includes('need urgent scribe')) {
    return voiceTriggerEmergencySOS();
  }

  // 8. Fallback Help
  const help = phrase('ai_greeting');
  speakAloud(help);
  return {
    success: false,
    message: help,
    spokenResponse: help,
    actionType: 'unknown',
  };
}
