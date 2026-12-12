/**
 * Shared Scribe Declaration helper — opens the native OS Share sheet on mobile
 * (allowing Save to Files, Print, AirDrop, or Share) or shows confirmation on web.
 */
import { Platform, Share } from 'react-native';
import { alertBox } from '@/core/alertBox';

export interface DeclarationShareDetails {
  studentName?: string;
  scribeName?: string;
  subject?: string;
  examDate?: string;
  venue?: string;
  agreementText?: string;
  fallbackTitle?: string;
  fallbackMessage?: string;
}

/** Formats the verified scribe declaration and triggers the native Share sheet. */
export async function shareDeclaration(details: DeclarationShareDetails): Promise<void> {
  const lines = [
    'ANULEKH — VERIFIED SCRIBE DECLARATION',
    '----------------------------------------',
    details.studentName ? `Student: ${details.studentName}` : null,
    details.scribeName ? `Volunteer Scribe: ${details.scribeName}` : null,
    details.subject ? `Subject: ${details.subject}` : null,
    details.examDate ? `Exam Date: ${details.examDate}` : null,
    details.venue ? `Venue: ${details.venue}` : null,
    '',
    details.agreementText ||
      'Both parties confirm adherence to institutional examination rules and Anulekh accessibility guidelines.',
    '',
    'Status: Verified Scribe Assignment — ANULEKH ONLINE',
  ].filter((l): l is string => l !== null);

  const message = lines.join('\n');

  if (Platform.OS === 'web') {
    alertBox(details.fallbackTitle || 'Declaration', message);
    return;
  }

  try {
    await Share.share({
      title: details.fallbackTitle || 'Anulekh Scribe Declaration',
      message,
    });
  } catch {
    alertBox(
      details.fallbackTitle || 'Declaration',
      details.fallbackMessage || 'Unable to open share sheet.'
    );
  }
}
