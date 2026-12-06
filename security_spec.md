# Security Specification & Payload-First TDD — UDOSO-CNMS

## 1. Data Invariants
1. **Admin Authority**: Only the bootstrapped Admin (`udoso2026cnms@gmail.com` with `email_verified == true`) or an account with `role == 'admin'` verified via `/emailDirectory` can modify `/settings/branding`, `/offices/{officeId}`, `/leaders/{leaderId}`, `/emailDirectory/{emailSlug}`, and `/mergedReports/{monthKey}`.
2. **Zero Self-Escalation**: A user creating `/userAccounts/{uid}` MUST have `uid == request.auth.uid` and MUST pass a relational `get()` against `/emailDirectory/$(incoming().emailSlug)` proving `emailLower == request.auth.token.email.lower()`, `leaderId == incoming().leaderId`, `officeId == incoming().officeId`, `role == incoming().role`, and `active == true`.
3. **PII Isolation**: Leader emails and phone numbers in `/leaders/{leaderId}/private/contact` are strictly readable ONLY by Admin or the leader whose `boundUid == request.auth.uid`.
4. **Office & Personal Scoping**: Queries (`allow list`) on `/directives`, `/officialAnnouncements`, `/activityLogs`, `/monthlyReports`, and `/congratsPosters` enforce `isActiveLeader() && (isAdmin() || request.auth.token.email.lower() in resource.data.allowedEmails)` using a single request-constant `userAccounts/{uid}` lookup.
5. **WhatsApp Anti-Duplication Lock**: Once a group flag (`waYear1Shared`, `waYear2Shared`, `waYear3Shared`) is `true` on `/directives/{directiveId}`, non-admin users CANNOT overwrite it back to `false` or overwrite the existing sharer's name/timestamp.
6. **Immutable Ownership & Server Timestamps**: `createdAt`, `createdByUid`, and `createdByEmail` are immutable on update and `createdAt == request.time` / `updatedAt == request.time` are enforced.
7. **Submission & Terminal Report Locking**: Once `/monthlyReports/{monthKey}__{officeId}` reaches `status == 'submitted'` or `status == 'merged'`, OR once `/reportSettings/{monthKey}` deadline (`deadlineTimestamp` / `isForceClosed`) expires, non-admin users cannot mutate the report OR add/edit daily logs in `/activityLogs` for that office and month.
8. **Admin-Only Deletion & Scoped Office Access**: Only `isAdmin()` can delete documents in `/activityLogs`, `/monthlyReports`, `/mergedReports`, `/directives`, `/officialAnnouncements`, `/congratsPosters`, and `/meetings`, and `/settings/adminSecurity` stores only a salted SHA-256 hash readable/writable strictly by `isAdmin()`. `/officeAccess/{officeId}` is readable only by `isAdmin()` or active leaders belonging to that exact `officeId`. `/settings/whatsappGroups` and `/reportSettings/{monthKey}` are readable by active leaders and writable strictly by `isAdmin()`.
9. **Meeting QR Privacy & PII Isolation**: `/publicMeetings/{meetingId}` stores zero emails, UIDs, or `allowedEmails`, and allows only single-document `allow get` (`allow list: if false`). Student/leader RSVPs (`/meetings/{meetingId}/responses/{responseId}`) and live presentation viewer check-ins (`/meetings/{meetingId}/presentationViewers/{viewerId}`) allow public `create` ONLY when the parent public doc exists and passes strict field validation, while `get`/`list` remain strictly restricted to Admin or active leaders of the meeting's `officeId`.
10. **Live Presentation Gate**: `/publicPresentations/{meetingId}/slides/{slideId}` is readable by public attendees ONLY while `isLive == true` (or by Admin / active leaders of the meeting's `officeId`), and writable strictly by Admin or active leaders of that `officeId`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation**: Non-admin user attempts to create `/userAccounts/{uid}` with `role: 'admin'` without matching `/emailDirectory` entry -> `PERMISSION_DENIED`.
2. **Email Spoofing (`email_verified: false`)**: Attacker signs in with unverified `udoso2026cnms@gmail.com` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Authenticated leader attempts to create `/activityLogs/{id}` with extra ghost field `isVerified: true` -> `PERMISSION_DENIED`.
4. **ID Poisoning**: User attempts to write to `/directives/${'a'.repeat(500)}` or ID with `../` -> `PERMISSION_DENIED`.
5. **PII Leak Attempt**: Leader A attempts `get` on `/leaders/leader_b/private/contact` -> `PERMISSION_DENIED`.
6. **Blanket List Query Scrape**: Leader or unauthenticated user attempts `list` on `/emailDirectory`, `/accessRequests`, `/publicMeetings`, `/meetings/{id}/responses`, or `/meetings/{id}/presentationViewers` -> `PERMISSION_DENIED`.
7. **Cross-Office Activity Tampering**: Leader from `fedha_mikopo` attempts to create `/activityLogs/{id}` with `officeId: 'elimu_uvumbuzi'` -> `PERMISSION_DENIED`.
8. **WhatsApp Share Overwrite**: Leader attempts to reset `waYear1Shared: true` back to `false` on `/directives/{id}` -> `PERMISSION_DENIED`.
9. **Merged Report Tampering**: Non-admin leader attempts to edit `/monthlyReports/{id}` after `status == 'merged'` -> `PERMISSION_DENIED`.
10. **Merged Report Creation by Non-Admin**: Regular leader attempts to write `/mergedReports/2026-10` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Leader attempts to create `/directives/{id}` with backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
12. **Resource Exhaustion**: Leader or public user attempts to send 1MB+ string in `tukio`, `attachmentDataUrl`, or meeting `reason` -> `PERMISSION_DENIED`.
13. **Post-Deadline Activity Log Tampering**: Non-admin leader attempts to write `/activityLogs/{id}` after `/reportSettings/{monthKey}` deadline has passed or `isForceClosed == true` -> `PERMISSION_DENIED`.
14. **Offline Slide Leakage**: Unauthenticated user attempts to `get` or `list` `/publicPresentations/{id}/slides/{slideId}` while `isLive == false` -> `PERMISSION_DENIED`.
