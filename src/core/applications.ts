/**
 * core/applications — a student's actions on scribe applications, shared by the Home tab cards and
 * the full applications page (console/student/view_applications).
 *
 *  - `fetchPendingApplications(requests)`: pending applications for the given requests (one request), each tagged with
 *    its request (`request`) so a card can show the subject.
 *  - `acceptApplication(app, request, table)`: accepts one scribe — the others are rejected, the request
 *    becomes `matched` with that scribe, and everyone involved is notified.
 *  - `rejectApplication(app, request)`: rejects one application and tells that scribe.
 */
import { api } from '@/core/api';

type Table = 'exam_requests' | 'assignment_requests';

/** Adds an unread notification for `userId`. */
const notify = (userId: string, title: string, message: string) =>
  api.from('notifications').insert({
    user_id: userId,
    title,
    message,
    is_read: 0,
    created_at: new Date().toISOString(),
  });

/** Pending applications for these requests, in one request (`in` filter). */
export async function fetchPendingApplications(requests: any[]): Promise<any[]> {
  const byId = new Map(requests.map((r) => [String(r.id), r]));
  const { data } = await api
    .from('scribe_applications')
    .select('*')
    .in('request_id', requests.map((r) => r.id))
    .eq('status', 'pending');
  return (data || [])
    .filter((app: any) => byId.has(String(app.request_id)))
    .map((app: any) => ({ ...app, request: byId.get(String(app.request_id)) }));
}

/** Accepts `app` for `request`. Throws if the request could not be updated. */
export async function acceptApplication(app: any, request: any, table: Table = 'exam_requests') {
  // The other applicants, to tell them they were not chosen.
  const { data: others } = await api
    .from('scribe_applications')
    .select('*')
    .eq('request_id', request.id)
    .eq('status', 'pending')
    .neq('id', app.id);

  // 1-2. This application accepted, every other one for the request rejected.
  await api.from('scribe_applications').update({ status: 'accepted' }).eq('id', app.id);
  await api.from('scribe_applications').update({ status: 'rejected' }).eq('request_id', request.id).neq('id', app.id);

  // 3. The request is matched with this scribe.
  const { error } = await api.from(table).update({ status: 'matched', scribe_id: app.scribe_id }).eq('id', request.id);
  if (error) throw error;

  // 4-6. Notifications: accepted scribe, the student, and the scribes not chosen.
  await notify(app.scribe_id, 'Application Accepted! 🎉',
    `Your application to scribe for "${request.subject}" has been accepted. You are now confirmed!`);
  await notify(request.student_id, 'Scribe Confirmed',
    `You have confirmed ${app.scribe_name} as your scribe for "${request.subject}".`);
  for (const other of others || []) {
    await notify(other.scribe_id, 'Application Update',
      `Your application to scribe for "${request.subject}" was not accepted.`);
  }

  // 7. An emergency (SOS) request is filled: tell the standby scribes they are no longer needed.
  if (request.is_emergency === 'yes') {
    const { data: standby } = await api.from('profiles').select('id').eq('role', 'scribe').eq('urgent_calls', 'yes');
    if (standby && standby.length > 0) {
      await api.from('notifications').insert(standby.map((s: any) => ({
        user_id: s.id,
        title: '✅ SOS Request Filled',
        message: `The emergency request for "${request.subject}" today has been matched successfully. No need for anyone now, thank you!`,
        is_read: 0,
        created_at: new Date().toISOString(),
      })));
    }
  }
}

/** Rejects `app` and tells the scribe. Throws if the application could not be updated. */
export async function rejectApplication(app: any, request: any) {
  const { error } = await api.from('scribe_applications').update({ status: 'rejected' }).eq('id', app.id);
  if (error) throw error;
  await notify(app.scribe_id, 'Application Update',
    `Your application to scribe for "${request.subject}" was not accepted.`);
}
