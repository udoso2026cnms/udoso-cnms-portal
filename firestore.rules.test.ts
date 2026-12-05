// Security Rules Test Specification (Dirty Dozen Adversarial Payloads)
// Designed for @firebase/rules-unit-testing against firestore.rules.

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Privilege Escalation via userAccounts self-assign admin',
    collection: 'userAccounts/attacker_uid',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'attacker_uid',
      emailLower: 'attacker@gmail.com',
      emailSlug: 'e_attacker',
      leaderId: 'michael_jibulika',
      officeId: 'ofisi_ya_gavana',
      role: 'admin',
      fullName: 'Attacker',
      title: 'Admin',
      active: true,
    },
  },
  {
    name: '2. Email Spoofing with email_verified: false',
    collection: 'settings/branding',
    auth: { uid: 'spoof', email: 'udoso2026cnms@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Shadow Field Injection on activityLogs',
    collection: 'activityLogs/log_1',
    expected: 'PERMISSION_DENIED',
    extraField: { isVerified: true },
  },
  {
    name: '4. ID Poisoning with 500-char doc ID',
    collection: `directives/${'a'.repeat(500)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. PII Leak Attempt on another leader private contact',
    collection: 'leaders/sabato_magendo/private/contact',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Blanket List Query on emailDirectory by non-admin',
    collection: 'emailDirectory',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Cross-Office Activity Log Creation',
    collection: 'activityLogs/log_cross',
    actorOfficeId: 'fedha_mikopo',
    payloadOfficeId: 'elimu_uvumbuzi',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. WhatsApp Share Lock Tampering (reverting true -> false)',
    collection: 'directives/dir_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Merged Monthly Report Tampering by non-admin',
    collection: 'monthlyReports/2026-10__elimu_uvumbuzi',
    operation: 'update',
    existingStatus: 'merged',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Merged Report Creation by non-admin',
    collection: 'mergedReports/2026-10',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Timestamp Forgery (backdated createdAt)',
    collection: 'directives/dir_backdate',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Resource Exhaustion (> 750KB attachmentDataUrl)',
    collection: 'directives/dir_huge',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '13. Post-Submission Activity Log Tampering by non-admin',
    collection: 'activityLogs/log_after_submit',
    operation: 'update',
    monthlyReportStatus: 'submitted',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '14. Non-Admin Delete Attempt on activityLogs or directives',
    collection: 'activityLogs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '15. Non-Admin Read/Write on settings/adminSecurity',
    collection: 'settings/adminSecurity',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '16. Cross-Office Read on officeAccess/{otherOfficeId}',
    collection: 'officeAccess/fedha_mikopo',
    actorOfficeId: 'elimu_uvumbuzi',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
];
