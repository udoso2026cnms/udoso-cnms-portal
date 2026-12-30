export type UserRole = 'admin' | 'leader';

export type OfficeId =
  | 'ofisi_ya_gavana'
  | 'elimu_uvumbuzi'
  | 'fedha_mikopo'
  | 'afya_jinsia'
  | 'ulinzi_usafirishaji'
  | 'makazi_mazingira'
  | 'michezo_habari'
  | 'katiba_sheria';

export interface BrandingConfig {
  udomLogoDataUrl?: string;
  udosoLogoDataUrl?: string;
  footerLine1: string;
  footerLine2: string;
  footerContact: string;
  academicYear: string;
  publicPortalUrl?: string;
  voiceApiBaseUrl?: string;
  headerBarColors?: string[];
  headerBarHeightPx?: number;
  headerBarWidthPct?: number;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface AdminSecurityConfig {
  deletePinSalt: string;
  deletePinHash: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface OfficeAccess {
  officeId: OfficeId;
  memberEmails: string[];
  updatedAt?: unknown;
}

export interface OfficeUnit {
  id: OfficeId;
  name: string;
  shortName: string;
  order: number;
  qrContactText?: string;
  updatedAt?: unknown;
}

export interface OfficeAsset {
  officeId: OfficeId;
  stampDataUrl?: string;
  qrBarcodeDataUrl?: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface LeaderProfile {
  id: string;
  fullName: string;
  title: string;
  officeId: OfficeId;
  officeName: string;
  order: number;
  isAdminRole: boolean;
  active: boolean;
  updatedAt?: unknown;
}

export interface LeaderSignatureAsset {
  leaderId: string;
  signatureDataUrl?: string;
  photoDataUrl?: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface LeaderPrivateContact {
  email: string;
  phone: string;
  boundUid?: string;
  updatedAt?: unknown;
}

export interface EmailBinding {
  emailLower: string;
  leaderId: string;
  officeId: OfficeId;
  role: UserRole;
  fullName: string;
  title: string;
  active: boolean;
  updatedAt?: unknown;
}

export interface UserAccount {
  uid: string;
  emailLower: string;
  emailSlug: string;
  leaderId: string;
  officeId: OfficeId;
  role: UserRole;
  fullName: string;
  title: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccessRequest {
  uid: string;
  emailLower: string;
  requestedLeaderId: string;
  displayName: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DirectiveScope = 'personal' | 'office' | 'all';
export type DirectiveSourceType =
  | 'uploaded_image'
  | 'uploaded_pdf'
  | 'official_studio'
  | 'text_notice';

export type WhatsAppShareMode = 'system' | 'external' | '';

export interface DirectiveAnnouncement {
  id: string;
  title: string;
  summary: string;
  scope: DirectiveScope;
  targetOfficeId: string;
  targetLeaderId: string;
  sourceType: DirectiveSourceType;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentDataUrl?: string;
  studioAnnouncementId?: string;
  createdByUid: string;
  createdByEmail: string;
  createdByName: string;
  createdByOfficeId: string;
  allowedEmails: string[];
  waYear1Shared: boolean;
  waYear1SharedBy?: string;
  waYear1SharedAt?: string;
  waYear1Mode?: WhatsAppShareMode;
  waYear2Shared: boolean;
  waYear2SharedBy?: string;
  waYear2SharedAt?: string;
  waYear2Mode?: WhatsAppShareMode;
  waYear3Shared: boolean;
  waYear3SharedBy?: string;
  waYear3SharedAt?: string;
  waYear3Mode?: WhatsAppShareMode;
  waExtraSharedIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WhatsAppGroupLinkItem {
  id: string;
  label: string;
  url: string;
}

export interface WhatsAppGroupsConfig {
  leadersGroupName?: string;
  leadersGroupUrl?: string;
  year1Name: string;
  year1Url: string;
  year2Name: string;
  year2Url: string;
  year3Name: string;
  year3Url: string;
  extraGroups?: WhatsAppGroupLinkItem[];
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface ReportMonthSettings {
  monthKey: string;
  trackingStartDate: string;
  recordDeadlineIso?: string;
  recordDeadlineTimestamp?: unknown;
  deadlineIso: string;
  deadlineTimestamp?: unknown;
  isForceClosed: boolean;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface AiTrainingConfig {
  generalRules: string;
  reportRules: string;
  announcementRules: string;
  letterRules: string;
  referenceTemplates: string;
  updatedByUid: string;
  updatedByName?: string;
  updatedAt?: unknown;
}

export type MeetingAudienceType = 'leaders' | 'students' | 'mixed';
export type MeetingStatus = 'upcoming' | 'live' | 'completed' | 'cancelled';

export interface MeetingDoc {
  id: string;
  officeId: OfficeId;
  officeName: string;
  title: string;
  description: string;
  venue: string;
  meetingDate: string;
  meetingTime: string;
  audienceType: MeetingAudienceType;
  targetStudentYear: 'all' | '1' | '2' | '3' | '4';
  attendeesLabel: string;
  agendas: string[];
  expectedRowsCount: number;
  status: MeetingStatus;
  createdByUid: string;
  createdByEmail: string;
  createdByName: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicMeetingDoc {
  id: string;
  officeId: OfficeId;
  officeName: string;
  organizerName: string;
  title: string;
  description: string;
  venue: string;
  meetingDate: string;
  meetingTime: string;
  audienceType: MeetingAudienceType;
  targetStudentYear: 'all' | '1' | '2' | '3' | '4';
  attendeesLabel: string;
  agendas: string[];
  status: MeetingStatus;
  academicYear: string;
  updatedAt?: unknown;
}

export interface MeetingResponseDoc {
  id: string;
  meetingId: string;
  officeId: OfficeId;
  rsvpStatus: 'attending' | 'excused';
  attendeeType: 'leader' | 'student';
  fullName: string;
  phone: string;
  leaderTitle: string;
  program: string;
  studyYear: string;
  regNo: string;
  reason: string;
  reviewStatus: 'pending' | 'noted' | 'approved' | 'declined';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PresentationThemeId = 'navy' | 'slate' | 'emerald' | 'crimson' | 'clean';

export type PresentationTransitionEffect =
  | 'fade'
  | 'drop'
  | 'slide_up'
  | 'slide_right'
  | 'zoom'
  | 'blur_dissolve';

export type SlideInteractionMode = 'none' | 'poll' | 'qa';

export interface PresentationSlide {
  id: string;
  index: number;
  meetingId: string;
  title: string;
  subtitle?: string;
  points: string[];
  privatePoints?: string[];
  notes?: string;
  isSlideHidden?: boolean;
  imageDataUrl?: string;
  layout: 'bullets' | 'title_cover' | 'image_focus' | 'split' | 'thank_you';
  transitionEffect?: PresentationTransitionEffect;
  interactionMode?: SlideInteractionMode;
  interactionQuestion?: string;
  interactionOptions?: string[];
  interactionOpen?: boolean;
  showResultsToAudience?: boolean;
  pollCounts?: number[];
  totalResponsesCount?: number;
  updatedAt?: unknown;
}

export interface PresenterPrivateSlide extends PresentationSlide {
  officeId: OfficeId;
  privatePoints: string[];
  notes: string;
  isSlideHidden: boolean;
}

export interface PublicPresentationState {
  meetingId: string;
  officeId: OfficeId;
  officeName: string;
  title: string;
  presenterName: string;
  sourceMode: 'builder' | 'pptx' | 'images';
  themeId: PresentationThemeId;
  transitionEffect?: PresentationTransitionEffect;
  dimPreviousPoints?: boolean;
  slideCount: number;
  isLive: boolean;
  currentSlideIndex: number;
  visiblePointCount: number;
  audioSessionActive?: boolean;
  presenterMicOn?: boolean;
  approvedSpeakerId?: string;
  approvedSpeakerName?: string;
  audioSessionEpoch?: number;
  updatedAt?: unknown;
}

export interface PresentationViewerDoc {
  id: string;
  meetingId: string;
  officeId: OfficeId;
  attendeeType: 'leader' | 'student';
  fullName: string;
  phone: string;
  leaderTitle: string;
  program: string;
  studyYear: string;
  regNo: string;
  joinedAtLabel: string;
  createdAt?: unknown;
}

export interface SlideResponseDoc {
  id: string;
  meetingId: string;
  officeId: OfficeId;
  slideId: string;
  slideIndex: number;
  responseType: 'poll' | 'qa';
  viewerId: string;
  viewerName: string;
  viewerRoleLabel: string;
  attendeeType: 'leader' | 'student';
  selectedOption: string;
  selectedOptionIndex: number;
  answerText: string;
  createdAt?: unknown;
}

export interface AudioHandDoc {
  viewerId: string;
  meetingId: string;
  officeId: OfficeId;
  viewerName: string;
  viewerRoleLabel: string;
  status: 'waiting' | 'speaking';
  updatedAt?: unknown;
}

export interface AudioPeerDoc {
  id: string;
  meetingId: string;
  officeId: OfficeId;
  viewerId: string;
  sessionEpoch: number;
  offerSdp: string;
  offerCandidates: string[];
  answerSdp: string;
  answerCandidates: string[];
  status: 'offering' | 'answered' | 'closed';
  updatedAt?: unknown;
}

export interface RichTextSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sup?: boolean;
  sub?: boolean;
  color?: string;
  bgColor?: string;
  fontSizePt?: number;
  fontFamily?: string;
}

export interface RichDocBlock {
  id: string;
  type:
    | 'paragraph'
    | 'heading1'
    | 'heading2'
    | 'bullet_list'
    | 'ordered_list'
    | 'table'
    | 'divider';
  align?: 'left' | 'center' | 'right' | 'justify';
  indent?: number;
  lineHeight?: number;
  segments?: RichTextSegment[];
  items?: RichTextSegment[][];
  tableRows?: RichTextSegment[][][];
  tableHasHeader?: boolean;
}

export interface OfficialAnnouncementTheme {
  id: string;
  officeId: OfficeId;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentBg: string;
  borderColor: string;
  titleColor: string;
  badgeText: string;
}

export type StampPlacement =
  | 'beside_signature'
  | 'below_name_center'
  | 'right_margin'
  | 'overlap_right'
  | 'beside_right'
  | 'center_above';

export interface OfficialAnnouncementDoc {
  id: string;
  officeId: OfficeId;
  officeName: string;
  themeId: string;
  dateText: string;
  title: string;
  blocks: RichDocBlock[];
  bodyFontFamily?: string;
  bodyLineHeight?: number;
  headerBarColors?: string[];
  headerBarHeightPx?: number;
  headerBarWidthPct?: number;
  signatoryLeaderIds: string[];
  includeStamp: boolean;
  includeQr: boolean;
  stampPlacement?: StampPlacement;
  stampRotation?: number;
  stampSizePx?: number;
  signatureRotation?: number;
  signatureSizePx?: number;
  stampOffsetX?: number;
  stampOffsetY?: number;
  stampDateEnabled?: boolean;
  stampDateText?: string;
  stampDateColor?: 'blue' | 'black';
  createdByUid: string;
  createdByEmail: string;
  createdByName: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MeetingMinuteDoc {
  id: string;
  officeId: OfficeId;
  officeName: string;
  meetingDateIso: string;
  meetingDateLabel: string;
  meetingTime: string;
  venue: string;
  chairperson: string;
  secretaryCoordinator: string;
  participantsSummary: string;
  title: string;
  blocks: RichDocBlock[];
  bodyFontFamily?: string;
  bodyLineHeight?: number;
  headerBarColors?: string[];
  headerBarHeightPx?: number;
  headerBarWidthPct?: number;
  signatoryLeaderIds: string[];
  signOffDateText: string;
  signOffDateColor: 'blue' | 'black';
  includeSignOffDateInk: boolean;
  includeStamp: boolean;
  includeQr: boolean;
  stampPlacement?: StampPlacement;
  stampRotation?: number;
  stampSizePx?: number;
  signatureRotation?: number;
  signatureSizePx?: number;
  stampOffsetX?: number;
  stampOffsetY?: number;
  stampDateEnabled?: boolean;
  stampDateText?: string;
  stampDateColor?: 'blue' | 'black';
  footerLine1Override?: string;
  footerLine2Override?: string;
  footerContactOverride?: string;
  status: 'draft' | 'final';
  createdByUid: string;
  createdByEmail: string;
  createdByName: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyActivityLog {
  id: string;
  officeId: OfficeId;
  monthKey: string;
  dateKey: string;
  displayDate: string;
  isNoActivity: boolean;
  tukio: string;
  utekelezaji: string;
  hatua: string;
  createdByUid: string;
  createdByEmail: string;
  createdByName: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReportRow {
  sn: number;
  tarehe: string;
  tukio: string;
  utekelezaji: string;
  hatua: string;
}

export interface ReportSignatoryInfo {
  fullName: string;
  title: string;
}

export interface MonthlyReport {
  id: string;
  monthKey: string;
  monthLabelSw: string;
  officeId: OfficeId;
  officeName: string;
  officeOrder: number;
  heading: string;
  rows: ReportRow[];
  preparedByLeaders: ReportSignatoryInfo[];
  status: 'draft' | 'submitted' | 'merged';
  submittedByUid: string;
  submittedByEmail: string;
  submittedByName: string;
  submittedOnTime?: boolean;
  lateByMinutes?: number;
  submissionWarning?: string;
  submittedAtIso?: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MergedReportSection {
  officeId: OfficeId;
  officeOrder: number;
  sectionTitle: string;
  rows: ReportRow[];
}

export interface MergedReport {
  id: string;
  monthKey: string;
  monthLabelSw: string;
  heading: string;
  sections: MergedReportSection[];
  preparedByName: string;
  preparedByTitle: string;
  mergedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PosterOccasion = 'birthday' | 'congratulations' | 'appreciation';

export interface PosterTheme {
  id: string;
  officeId: OfficeId;
  name: string;
  bgFrom: string;
  bgTo: string;
  accentColor: string;
  cardBg: string;
  textColor: string;
  subTextColor: string;
  frameColor: string;
}

export interface CongratsPoster {
  id: string;
  officeId: OfficeId;
  officeName: string;
  themeId: string;
  occasionType: PosterOccasion;
  recipientName: string;
  recipientRole: string;
  headline: string;
  message: string;
  photoDataUrl?: string;
  createdByUid: string;
  createdByEmail: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicSurveyDoc {
  id: string;
  title: string;
  subtitle: string;
  introduction: string;
  academicYear: string;
  inServiceWhatsAppUrl: string;
  isOpen: boolean;
  udomLogoDataUrl?: string;
  udosoLogoDataUrl?: string;
  headerBarColors?: string[];
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface SurveyResponseDoc {
  id: string;
  surveyId: string;
  fullName: string;
  gender: 'mwanamke' | 'mwanaume';
  regNo: string;
  studyYear: 'mwaka_1' | 'mwaka_2' | 'mwaka_3';
  programCode: string;
  programLabel: string;
  residenceType: 'in_campus' | 'out_of_campus';
  campusBlock: string;
  offCampusLocation: string;
  registrationCompleted: boolean;
  registrationIncompleteReason: string;
  isEmployed: boolean;
  employmentSector: 'serikalini' | 'private' | '';
  hasDisability: boolean;
  disabilityDetails: string;
  hasUrgentChallenge: boolean;
  urgentChallengeDetails: string;
  isHeslbBeneficiary: boolean;
  hasTalentOrIdea: boolean;
  talentOrIdeaDetails: string;
  whatsappPhone: string;
  inServiceGroupJoined: boolean;
  submittedAtIso: string;
  createdAt?: unknown;
}

export type ReportDownloadRequestStatus = 'pending' | 'approved' | 'consumed' | 'rejected';

export interface ReportDownloadRequest {
  id: string;
  monthKey: string;
  monthLabelSw: string;
  officeId: OfficeId;
  officeName: string;
  requestedByUid: string;
  requestedByEmail: string;
  requestedByName: string;
  reason: string;
  status: ReportDownloadRequestStatus;
  requestCount: number;
  requestedAtIso: string;
  approvedByUid: string;
  approvedByName: string;
  approvedAtIso: string;
  consumedAtIso: string;
  consumedFormat: '' | 'pdf' | 'docx';
  adminNote: string;
  allowedEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LeaderEvaluationWarningStatus =
  | 'none'
  | 'commendation'
  | 'reminder'
  | 'warning'
  | 'allowance_review';

export interface LeaderEvaluationDoc {
  id: string;
  monthKey: string;
  leaderId: string;
  officeId: OfficeId;
  offlineBonusPts: number;
  warningStatus: LeaderEvaluationWarningStatus;
  adminNote: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface OfficePerformanceSummaryItem {
  officeId: OfficeId;
  officeName: string;
  shortName: string;
  order: number;
  leaderCount: number;
  activeDaysLogged: number;
  noActivityDays: number;
  totalRequiredDays: number;
  reportStatus: 'not_submitted' | 'draft' | 'submitted_on_time' | 'submitted_late' | 'merged';
  directivesCount: number;
  crSharesCount: number;
  announcementsCount: number;
  meetingsCount: number;
  officeScore: number;
  gradeLabel: string;
  statusLabel: string;
  hasImbalance: boolean;
}

export interface OfficePerformanceSnapshotDoc {
  id: string;
  monthKey: string;
  monthLabelSw: string;
  isPublished: boolean;
  publishedByUid: string;
  publishedByName: string;
  offices: OfficePerformanceSummaryItem[];
  publishedAtIso: string;
  updatedAt?: unknown;
}

export type LeaderDoorPlaqueGender = 'female' | 'male';
export type LeaderDoorPlaqueThemeId = 'royal_navy' | 'emerald_gold' | 'classic_white';
export type LeaderDoorPlaqueQrMode =
  | 'direct_three_qr'
  | 'direct_whatsapp'
  | 'direct_call'
  | 'direct_sms'
  | 'vcard_offline'
  | 'live_card';

export interface LeaderDoorPlaqueDoc {
  leaderId: string;
  officeId: OfficeId;
  officeName: string;
  fullName: string;
  title: string;
  gender: LeaderDoorPlaqueGender;
  blockNumber: '10' | '11' | '12' | '13' | '14';
  roomNumber: string;
  phone: string;
  showPhoto: boolean;
  photoDataUrl?: string;
  themeId: LeaderDoorPlaqueThemeId;
  qrMode: LeaderDoorPlaqueQrMode;
  badgeText: string;
  warningHeadline: string;
  warningInstruction: string;
  academicYear: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export type StudentFeedbackTargetId = OfficeId | 'general_udoso';
export type StudentFeedbackCategory =
  | 'changamoto'
  | 'maoni'
  | 'pongezi'
  | 'swali'
  | 'nyingine';
export type StudentFeedbackStatus = 'new' | 'in_review' | 'resolved';

export interface StudentFeedbackDoc {
  id: string;
  referenceCode: string;
  targetOfficeId: StudentFeedbackTargetId;
  targetOfficeName: string;
  category: StudentFeedbackCategory;
  subject: string;
  message: string;
  shareName: boolean;
  studentName: string;
  shareStudyYear: boolean;
  studyYear: '' | 'mwaka_1' | 'mwaka_2' | 'mwaka_3';
  shareProgram: boolean;
  programCode: string;
  programLabel: string;
  sharePhone: boolean;
  phone: string;
  sourceLabel: string;
  status: StudentFeedbackStatus;
  resolutionNote: string;
  handledByName: string;
  submittedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

