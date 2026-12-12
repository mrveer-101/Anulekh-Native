# Refactor plan: splitting the large screen files (Group C)

Status: planned, not started. Written 13 Dec 2026 after the dead-code and batching clean-up
(Groups A and B).

## Why

Six screen files are 1,200–2,100 lines each. That makes every change slow and risky. This is
especially true where student and scribe screens repeat the same parts.

| File | Lines | What is inside |
|---|---|---|
| `app/console/student/request_form.tsx` | 2,141 | form sections, calendar, venue search, admit-card AI upload, 2 modals |
| `components/shared/SharedSettingsView.tsx` | 2,118 | profile, photo, language, notifications demo, sign-out, delete account, email/password OTP |
| `components/scribe/ScribeExploreView.tsx` | 1,728 | search, filters, exam + assignment cards, filter modal, SOS info modal |
| `app/console/common/chat.tsx` | 1,493 | messages, input bar, attachments, details / declaration / attachment modals |
| `components/student/StudentRequestsView.tsx` | 1,349 | list sections, assignment card, scribe-profile modal |
| `components/scribe/ScribeCommitmentsView.tsx` | 1,234 | calendar, commitment cards, withdraw flow, modal |

## Safety rules for every step

1. **One file per step.** Only *move* code, never change behaviour. Props in, callbacks out.
2. **Checks before each commit:**
   - `npx tsc --noEmit` passes with 0 errors.
   - ESLint shows no new problems.
   - Every console page returns 200 with no Metro errors.
   - `npx expo export --platform android` succeeds.
3. **One commit per step,** so any step can be undone alone with `git revert`.
4. **Visual check:** the person testing opens the changed screen before the next step starts.

## Steps (lowest risk first)

1. **Pull modals out into their own components.** Modals are self-contained, so this has the lowest risk.
   - StudentRequestsView → `ScribeProfileModal`.
   - chat.tsx → `ChatDetailsModal`, `DeclarationModal`, `AttachmentSheet`.
   - ScribeExploreView → `FilterSheet`, `SosInfoModal`.
   - request_form → `CalendarModal`, `VenueSearchModal`.
2. **Shared small UI into `components/ui`.** The same small parts are rebuilt in several files:
   - SectionHeader, FieldLabel, Chip;
   - status pill, subject icon tile, Maps button.
3. **Settings split into sections:**
   - `ProfileSection` (name, phone, photo);
   - `LanguageSection`;
   - `NotificationsSection`;
   - `SecuritySection` (email and password OTP);
   - `DangerZone` (sign-out, delete account).

   SharedSettingsView then only arranges these sections.
4. **Data loading into hooks.** Each screen's `fetchX` function and its cache code move to a hook, for example `useScribeHomeData()`. The screen file then only draws the UI.
5. **Merge student/scribe duplicates.** Plan/Schedule views and request card shells share most of their layout. One component would take a `role` prop. This step needs the most care and the most visual checking, so it goes last.

Expected result: no screen file over about 700 lines, and the same building blocks used on both
portals.

## Separate decision: notification polling

`core/notificationWatcher.ts` asks the server for new notifications **every 3 seconds** while the
app is open. Every open phone does this all the time. Options:

- Pause when the app is in the background (no visible change for users).
- Check every 10–15 seconds, and every 3 seconds only while a chat screen is open.

This changes how quickly notifications arrive, so it needs a product decision before anyone builds it.
