import type {
  BrandingConfig,
  LeaderProfile,
  OfficeId,
  OfficeUnit,
  OfficialAnnouncementTheme,
  PosterTheme,
} from '../types/udoso';

export const BOOTSTRAP_ADMIN_EMAIL = 'udoso2026cnms@gmail.com';

export const DEFAULT_HEADER_BAR_COLORS: [string, string, string, string, string] = [
  '#3B82F6',
  '#1E293B',
  '#F59E0B',
  '#1E293B',
  '#3B82F6',
];

export const DEFAULT_BRANDING: Omit<BrandingConfig, 'updatedByUid' | 'updatedAt'> = {
  footerLine1: 'Serikali ya Wanafunzi Chuo Kikuu cha Dodoma, S.L.P 259',
  footerLine2: 'Ndaki ya Sayansi Asilia na Hisabati (CNMS)',
  footerContact: 'Simu: +255774303194, Barua Pepe: udoso@udom.ac.tz',
  academicYear: '2026/2027',
  publicPortalUrl: 'https://udoso2026cnms.github.io/udoso-cnms-portal/',
  voiceApiBaseUrl: '',
  headerBarColors: [...DEFAULT_HEADER_BAR_COLORS],
  headerBarHeightPx: 3,
  headerBarWidthPct: 92,
};

export const OFFICIAL_HEADER_BAR_SEGMENTS: Array<{
  color: string;
  hexNoHash: string;
  pct: number;
  label: string;
}> = [
  { color: '#3B82F6', hexNoHash: '3B82F6', pct: 22, label: 'Bluu Angavu (Kushoto)' },
  { color: '#1E293B', hexNoHash: '1E293B', pct: 16, label: 'Nyeusi (Kushoto)' },
  { color: '#F59E0B', hexNoHash: 'F59E0B', pct: 24, label: 'Njano-Chungwa (Kati)' },
  { color: '#1E293B', hexNoHash: '1E293B', pct: 16, label: 'Nyeusi (Kulia)' },
  { color: '#3B82F6', hexNoHash: '3B82F6', pct: 22, label: 'Bluu Angavu (Kulia)' },
];

export const HEADER_BAR_PRESETS: Array<{
  name: string;
  colors: [string, string, string, string, string];
}> = [
  {
    name: 'Bluu Angavu Rasmi (Chaguo Msingi)',
    colors: ['#3B82F6', '#1E293B', '#F59E0B', '#1E293B', '#3B82F6'],
  },
  {
    name: 'Bluu Bahari Nyepesi',
    colors: ['#60A5FA', '#0F172A', '#FB923C', '#0F172A', '#60A5FA'],
  },
  {
    name: 'Kobalti & Dhahabu',
    colors: ['#0284C7', '#1E293B', '#EAB308', '#1E293B', '#0284C7'],
  },
  {
    name: 'Zumaridi & Dhahabu',
    colors: ['#10B981', '#1E293B', '#F59E0B', '#1E293B', '#10B981'],
  },
];

export const INITIAL_OFFICES: Omit<OfficeUnit, 'updatedAt'>[] = [
  {
    id: 'ofisi_ya_gavana',
    name: 'OFISI YA GAVANA CNMS',
    shortName: 'Ofisi ya Gavana CNMS',
    order: 1,
    qrContactText:
      'OFISI YA GAVANA CNMS (UDOSO 2026/2027)\nGavana: Paul Elias Mashini\nNaibu Gavana: Judemarry Methodius\nKatibu Mkuu Mtendaji: Michael Fabian Jibulika (0774303194)\nBarua Pepe: udoso@udom.ac.tz',
  },
  {
    id: 'elimu_uvumbuzi',
    name: 'SEKRETARIETI YA ELIMU NA UVUMBUZI CNMS',
    shortName: 'Elimu na Uvumbuzi CNMS',
    order: 2,
    qrContactText: 'UDOSO CNMS - Elimu na Uvumbuzi CNMS | 0743339820 / 0716682675',
  },
  {
    id: 'fedha_mikopo',
    name: 'SEKRETARIETI YA FEDHA NA MIKOPO CNMS',
    shortName: 'Fedha na Mikopo CNMS',
    order: 3,
    qrContactText: 'UDOSO CNMS - Fedha na Mikopo CNMS | 0758881071 / 0760567950',
  },
  {
    id: 'afya_jinsia',
    name: 'SEKRETARIETI YA AFYA, CHAKULA, JINSIA NA WATU WENYE MAHITAJI MAALUMU CNMS',
    shortName: 'Afya, Chakula & Jinsia CNMS',
    order: 4,
    qrContactText: 'UDOSO CNMS - Afya, Chakula, Jinsia & Mahitaji Maalumu CNMS | 0756466729 / 0760921329',
  },
  {
    id: 'ulinzi_usafirishaji',
    name: 'SEKRETARIETI YA ULINZI NA USAFIRISHAJI CNMS',
    shortName: 'Ulinzi na Usafirishaji CNMS',
    order: 5,
    qrContactText: 'UDOSO CNMS - Ulinzi na Usafirishaji CNMS | 0695503301',
  },
  {
    id: 'makazi_mazingira',
    name: 'SEKRETARIETI YA MAKAZI, MIUNDOMBINU, MAJI, UMEME NA MAZINGIRA CNMS',
    shortName: 'Makazi & Miundombinu CNMS',
    order: 6,
    qrContactText: 'UDOSO CNMS - Makazi, Miundombinu, Maji, Umeme & Mazingira CNMS | 0793219724',
  },
  {
    id: 'michezo_habari',
    name: 'SEKRETARIETI YA MICHEZO, HABARI NA MAWASILIANO CNMS',
    shortName: 'Michezo & Habari CNMS',
    order: 7,
    qrContactText: 'UDOSO CNMS - Michezo, Habari na Mawasiliano CNMS | 0610754022',
  },
  {
    id: 'katiba_sheria',
    name: 'SEKRETARIETI YA KATIBA, SHERIA NA UTAWALA BORA CNMS',
    shortName: 'Katiba & Sheria CNMS',
    order: 8,
    qrContactText: 'UDOSO CNMS - Katiba, Sheria na Utawala Bora CNMS | 0746289746',
  },
];

export interface InitialLeaderSeed extends Omit<LeaderProfile, 'updatedAt'> {
  defaultPhone: string;
  defaultEmail: string;
}

export const INITIAL_LEADERS: InitialLeaderSeed[] = [
  {
    id: 'paul_mashini',
    fullName: 'Paul Elias Mashini',
    title: 'Gavana',
    officeId: 'ofisi_ya_gavana',
    officeName: 'OFISI YA GAVANA CNMS',
    order: 1,
    isAdminRole: false,
    active: true,
    defaultPhone: '',
    defaultEmail: '',
  },
  {
    id: 'judemarry_methodius',
    fullName: 'Judemarry Methodius',
    title: 'Naibu Gavana',
    officeId: 'ofisi_ya_gavana',
    officeName: 'OFISI YA GAVANA CNMS',
    order: 2,
    isAdminRole: false,
    active: true,
    defaultPhone: '',
    defaultEmail: '',
  },
  {
    id: 'michael_jibulika',
    fullName: 'Michael Fabian Jibulika',
    title: 'Katibu Mkuu Mtendaji',
    officeId: 'ofisi_ya_gavana',
    officeName: 'OFISI YA GAVANA CNMS',
    order: 3,
    isAdminRole: true,
    active: true,
    defaultPhone: '0774303194',
    defaultEmail: BOOTSTRAP_ADMIN_EMAIL,
  },
  {
    id: 'sabato_magendo',
    fullName: 'Sabato S. Magendo',
    title: 'Katibu Elimu na Uvumbuzi',
    officeId: 'elimu_uvumbuzi',
    officeName: 'SEKRETARIETI YA ELIMU NA UVUMBUZI CNMS',
    order: 4,
    isAdminRole: false,
    active: true,
    defaultPhone: '0743339820',
    defaultEmail: '',
  },
  {
    id: 'dalin_mabuyu',
    fullName: 'Dalin D. Mabuyu',
    title: 'Naibu Katibu Elimu na Uvumbuzi',
    officeId: 'elimu_uvumbuzi',
    officeName: 'SEKRETARIETI YA ELIMU NA UVUMBUZI CNMS',
    order: 5,
    isAdminRole: false,
    active: true,
    defaultPhone: '0716682675',
    defaultEmail: '',
  },
  {
    id: 'neema_katoto',
    fullName: 'Neema R. Katoto',
    title: 'Katibu Fedha na Mikopo',
    officeId: 'fedha_mikopo',
    officeName: 'SEKRETARIETI YA FEDHA NA MIKOPO CNMS',
    order: 6,
    isAdminRole: false,
    active: true,
    defaultPhone: '0758881071',
    defaultEmail: '',
  },
  {
    id: 'japhet_lukas',
    fullName: 'Japhet L. Lukas',
    title: 'Naibu Katibu Fedha na Mikopo',
    officeId: 'fedha_mikopo',
    officeName: 'SEKRETARIETI YA FEDHA NA MIKOPO CNMS',
    order: 7,
    isAdminRole: false,
    active: true,
    defaultPhone: '0760567950',
    defaultEmail: '',
  },
  {
    id: 'bathromeo_kanyungu',
    fullName: 'Bathromeo W. Kanyungu',
    title: 'Katibu Michezo, Habari na Mawasiliano',
    officeId: 'michezo_habari',
    officeName: 'SEKRETARIETI YA MICHEZO, HABARI NA MAWASILIANO CNMS',
    order: 8,
    isAdminRole: false,
    active: true,
    defaultPhone: '0610754022',
    defaultEmail: '',
  },
  {
    id: 'robert_masule',
    fullName: 'Robert C. Masule',
    title: 'Katibu Afya, Chakula, Jinsia na Watu Wenye Mahitaji Maalumu',
    officeId: 'afya_jinsia',
    officeName: 'SEKRETARIETI YA AFYA, CHAKULA, JINSIA NA WATU WENYE MAHITAJI MAALUMU CNMS',
    order: 9,
    isAdminRole: false,
    active: true,
    defaultPhone: '0756466729',
    defaultEmail: '',
  },
  {
    id: 'isabela_kalalika',
    fullName: 'Isabela P. Kalalika',
    title: 'Naibu Katibu Afya, Chakula, Jinsia na Watu Wenye Mahitaji Maalumu',
    officeId: 'afya_jinsia',
    officeName: 'SEKRETARIETI YA AFYA, CHAKULA, JINSIA NA WATU WENYE MAHITAJI MAALUMU CNMS',
    order: 10,
    isAdminRole: false,
    active: true,
    defaultPhone: '0760921329',
    defaultEmail: '',
  },
  {
    id: 'razack_nkondi',
    fullName: 'Razack B. Nkondi',
    title: 'Katibu Ulinzi na Usafirishaji',
    officeId: 'ulinzi_usafirishaji',
    officeName: 'SEKRETARIETI YA ULINZI NA USAFIRISHAJI CNMS',
    order: 11,
    isAdminRole: false,
    active: true,
    defaultPhone: '0695503301',
    defaultEmail: '',
  },
  {
    id: 'pasicali_alex',
    fullName: 'Pasicali E. Alex',
    title: 'Katibu Makazi, Miundombinu, Maji, Umeme na Mazingira',
    officeId: 'makazi_mazingira',
    officeName: 'SEKRETARIETI YA MAKAZI, MIUNDOMBINU, MAJI, UMEME NA MAZINGIRA CNMS',
    order: 12,
    isAdminRole: false,
    active: true,
    defaultPhone: '0793219724 / 0765289724',
    defaultEmail: '',
  },
  {
    id: 'muzna_shomary',
    fullName: 'Muzna H. Shomary',
    title: 'Katibu Katiba, Sheria na Utawala Bora',
    officeId: 'katiba_sheria',
    officeName: 'SEKRETARIETI YA KATIBA, SHERIA NA UTAWALA BORA CNMS',
    order: 13,
    isAdminRole: false,
    active: true,
    defaultPhone: '0746289746',
    defaultEmail: '',
  },
];

// 5 distinct professional color themes per office/secretariat (8 x 5 = 40 unique themes)
export const OFFICE_ANNOUNCEMENT_THEMES: Record<OfficeId, OfficialAnnouncementTheme[]> = {
  ofisi_ya_gavana: [
    { id: 'gav_1', officeId: 'ofisi_ya_gavana', name: 'Rasmi Dhahabu & Bluu', primaryColor: '#1E3A8A', secondaryColor: '#D97706', accentBg: '#F8FAFC', borderColor: '#1E3A8A', titleColor: '#1E3A8A', badgeText: '#FFFFFF' },
    { id: 'gav_2', officeId: 'ofisi_ya_gavana', name: 'Mamlaka ya Kifalme', primaryColor: '#0F172A', secondaryColor: '#B45309', accentBg: '#FFFBEB', borderColor: '#B45309', titleColor: '#0F172A', badgeText: '#FFFFFF' },
    { id: 'gav_3', officeId: 'ofisi_ya_gavana', name: 'Buluu ya Bahari Kuu', primaryColor: '#1D4ED8', secondaryColor: '#F59E0B', accentBg: '#EFF6FF', borderColor: '#1D4ED8', titleColor: '#1E40AF', badgeText: '#FFFFFF' },
    { id: 'gav_4', officeId: 'ofisi_ya_gavana', name: 'Saini ya Makamu', primaryColor: '#312E81', secondaryColor: '#CA8A04', accentBg: '#F5F3FF', borderColor: '#312E81', titleColor: '#312E81', badgeText: '#FFFFFF' },
    { id: 'gav_5', officeId: 'ofisi_ya_gavana', name: 'Klasiki Nyeusi & Shaba', primaryColor: '#18181B', secondaryColor: '#A16207', accentBg: '#FAFAF9', borderColor: '#27272A', titleColor: '#18181B', badgeText: '#FFFFFF' },
  ],
  elimu_uvumbuzi: [
    { id: 'elimu_1', officeId: 'elimu_uvumbuzi', name: 'Nuru ya Taaluma', primaryColor: '#0369A1', secondaryColor: '#0EA5E9', accentBg: '#F0F9FF', borderColor: '#0369A1', titleColor: '#0C4A6E', badgeText: '#FFFFFF' },
    { id: 'elimu_2', officeId: 'elimu_uvumbuzi', name: 'Wino wa Utafiti', primaryColor: '#075985', secondaryColor: '#38BDF8', accentBg: '#F8FAFC', borderColor: '#0284C7', titleColor: '#075985', badgeText: '#FFFFFF' },
    { id: 'elimu_3', officeId: 'elimu_uvumbuzi', name: 'Uvumbuzi wa Kobalti', primaryColor: '#0E7490', secondaryColor: '#06B6D4', accentBg: '#ECFEFF', borderColor: '#0E7490', titleColor: '#155E75', badgeText: '#FFFFFF' },
    { id: 'elimu_4', officeId: 'elimu_uvumbuzi', name: 'Maktaba Kuu', primaryColor: '#1E293B', secondaryColor: '#0284C7', accentBg: '#F1F5F9', borderColor: '#0369A1', titleColor: '#0F172A', badgeText: '#FFFFFF' },
    { id: 'elimu_5', officeId: 'elimu_uvumbuzi', name: 'Mwanga wa Sayansi', primaryColor: '#0C4A6E', secondaryColor: '#14B8A6', accentBg: '#F0FDFA', borderColor: '#0C4A6E', titleColor: '#0C4A6E', badgeText: '#FFFFFF' },
  ],
  fedha_mikopo: [
    { id: 'fedha_1', officeId: 'fedha_mikopo', name: 'Hazina ya Zumaridi', primaryColor: '#065F46', secondaryColor: '#10B981', accentBg: '#ECFDF5', borderColor: '#065F46', titleColor: '#064E3B', badgeText: '#FFFFFF' },
    { id: 'fedha_2', officeId: 'fedha_mikopo', name: 'Bajeti ya Msitu', primaryColor: '#14532D', secondaryColor: '#D97706', accentBg: '#F0FDF4', borderColor: '#15803D', titleColor: '#14532D', badgeText: '#FFFFFF' },
    { id: 'fedha_3', officeId: 'fedha_mikopo', name: 'Hesabu Safi', primaryColor: '#047857', secondaryColor: '#34D399', accentBg: '#F8FAFC', borderColor: '#059669', titleColor: '#065F46', badgeText: '#FFFFFF' },
    { id: 'fedha_4', officeId: 'fedha_mikopo', name: 'Mikopo ya Mzeituni', primaryColor: '#3F6212', secondaryColor: '#84CC16', accentBg: '#F7FEE7', borderColor: '#4D7C0F', titleColor: '#365314', badgeText: '#FFFFFF' },
    { id: 'fedha_5', officeId: 'fedha_mikopo', name: 'Benki ya Chuo', primaryColor: '#115E59', secondaryColor: '#F59E0B', accentBg: '#F0FDFA', borderColor: '#0F766E', titleColor: '#134E4A', badgeText: '#FFFFFF' },
  ],
  afya_jinsia: [
    { id: 'afya_1', officeId: 'afya_jinsia', name: 'Ustawi wa Waridi', primaryColor: '#9F1239', secondaryColor: '#F43F5E', accentBg: '#FFF1F2', borderColor: '#BE123C', titleColor: '#881337', badgeText: '#FFFFFF' },
    { id: 'afya_2', officeId: 'afya_jinsia', name: 'Huduma ya Afya', primaryColor: '#BE185D', secondaryColor: '#EC4899', accentBg: '#FDF2F8', borderColor: '#9D174D', titleColor: '#831843', badgeText: '#FFFFFF' },
    { id: 'afya_3', officeId: 'afya_jinsia', name: 'Lishe & Matumaini', primaryColor: '#0F766E', secondaryColor: '#FB7185', accentBg: '#F0FDFA', borderColor: '#0F766E', titleColor: '#115E59', badgeText: '#FFFFFF' },
    { id: 'afya_4', officeId: 'afya_jinsia', name: 'Usawa wa Kijamii', primaryColor: '#86198F', secondaryColor: '#E879F9', accentBg: '#FDF4FF', borderColor: '#701A75', titleColor: '#701A75', badgeText: '#FFFFFF' },
    { id: 'afya_5', officeId: 'afya_jinsia', name: 'Kituo cha Msaada', primaryColor: '#991B1B', secondaryColor: '#F97316', accentBg: '#FEF2F2', borderColor: '#B91C1C', titleColor: '#7F1D1D', badgeText: '#FFFFFF' },
  ],
  ulinzi_usafirishaji: [
    { id: 'ulinzi_1', officeId: 'ulinzi_usafirishaji', name: 'Ngao ya Chuma', primaryColor: '#334155', secondaryColor: '#DC2626', accentBg: '#F8FAFC', borderColor: '#334155', titleColor: '#0F172A', badgeText: '#FFFFFF' },
    { id: 'ulinzi_2', officeId: 'ulinzi_usafirishaji', name: 'Doria ya Usiku', primaryColor: '#1E293B', secondaryColor: '#EA580C', accentBg: '#F1F5F9', borderColor: '#1E293B', titleColor: '#0F172A', badgeText: '#FFFFFF' },
    { id: 'ulinzi_3', officeId: 'ulinzi_usafirishaji', name: 'Tahadhari Nyekundu', primaryColor: '#7F1D1D', secondaryColor: '#475569', accentBg: '#FEF2F2', borderColor: '#991B1B', titleColor: '#7F1D1D', badgeText: '#FFFFFF' },
    { id: 'ulinzi_4', officeId: 'ulinzi_usafirishaji', name: 'Usafiri Salama', primaryColor: '#374151', secondaryColor: '#F59E0B', accentBg: '#F9FAFB', borderColor: '#4B5563', titleColor: '#1F2937', badgeText: '#FFFFFF' },
    { id: 'ulinzi_5', officeId: 'ulinzi_usafirishaji', name: 'Kikosi cha CNMS', primaryColor: '#292524', secondaryColor: '#B91C1C', accentBg: '#FAFAF9', borderColor: '#44403C', titleColor: '#1C1917', badgeText: '#FFFFFF' },
  ],
  makazi_mazingira: [
    { id: 'makazi_1', officeId: 'makazi_mazingira', name: 'Mazingira Kijani', primaryColor: '#166534', secondaryColor: '#0284C7', accentBg: '#F0FDF4', borderColor: '#15803D', titleColor: '#14532D', badgeText: '#FFFFFF' },
    { id: 'makazi_2', officeId: 'makazi_mazingira', name: 'Maji & Uhai', primaryColor: '#0284C7', secondaryColor: '#16A34A', accentBg: '#F0F9FF', borderColor: '#0369A1', titleColor: '#075985', badgeText: '#FFFFFF' },
    { id: 'makazi_3', officeId: 'makazi_mazingira', name: 'Nishati & Umeme', primaryColor: '#B45309', secondaryColor: '#15803D', accentBg: '#FFFBEB', borderColor: '#D97706', titleColor: '#92400E', badgeText: '#FFFFFF' },
    { id: 'makazi_4', officeId: 'makazi_mazingira', name: 'Mabweni ya Kijani', primaryColor: '#15803D', secondaryColor: '#22C55E', accentBg: '#F7FEE7', borderColor: '#166534', titleColor: '#14532D', badgeText: '#FFFFFF' },
    { id: 'makazi_5', officeId: 'makazi_mazingira', name: 'Miundombinu Imara', primaryColor: '#365314', secondaryColor: '#0EA5E9', accentBg: '#F8FAFC', borderColor: '#4D7C0F', titleColor: '#365314', badgeText: '#FFFFFF' },
  ],
  michezo_habari: [
    { id: 'michezo_1', officeId: 'michezo_habari', name: 'Habari Motomoto', primaryColor: '#C2410C', secondaryColor: '#F59E0B', accentBg: '#FFF7ED', borderColor: '#EA580C', titleColor: '#9A3412', badgeText: '#FFFFFF' },
    { id: 'michezo_2', officeId: 'michezo_habari', name: 'Uwanja wa CNMS', primaryColor: '#D97706', secondaryColor: '#2563EB', accentBg: '#FFFBEB', borderColor: '#B45309', titleColor: '#92400E', badgeText: '#FFFFFF' },
    { id: 'michezo_3', officeId: 'michezo_habari', name: 'Redio & Mawasiliano', primaryColor: '#EA580C', secondaryColor: '#0F172A', accentBg: '#FFF7ED', borderColor: '#C2410C', titleColor: '#9A3412', badgeText: '#FFFFFF' },
    { id: 'michezo_4', officeId: 'michezo_habari', name: 'Kombe la Ushindi', primaryColor: '#9A3412', secondaryColor: '#FBBF24', accentBg: '#FEFCE8', borderColor: '#9A3412', titleColor: '#7C2D12', badgeText: '#FFFFFF' },
    { id: 'michezo_5', officeId: 'michezo_habari', name: 'Taarifa Mpya', primaryColor: '#B45309', secondaryColor: '#DC2626', accentBg: '#FFFBEB', borderColor: '#D97706', titleColor: '#78350F', badgeText: '#FFFFFF' },
  ],
  katiba_sheria: [
    { id: 'katiba_1', officeId: 'katiba_sheria', name: 'Mizani ya Haki', primaryColor: '#4C1D95', secondaryColor: '#D97706', accentBg: '#F5F3FF', borderColor: '#5B21B6', titleColor: '#4C1D95', badgeText: '#FFFFFF' },
    { id: 'katiba_2', officeId: 'katiba_sheria', name: 'Katiba ya Zambarau', primaryColor: '#5B21B6', secondaryColor: '#8B5CF6', accentBg: '#FAF5FF', borderColor: '#6D28D9', titleColor: '#4C1D95', badgeText: '#FFFFFF' },
    { id: 'katiba_3', officeId: 'katiba_sheria', name: 'Utawala Bora', primaryColor: '#3730A3', secondaryColor: '#F59E0B', accentBg: '#EEF2FF', borderColor: '#4338CA', titleColor: '#312E81', badgeText: '#FFFFFF' },
    { id: 'katiba_4', officeId: 'katiba_sheria', name: 'Mahakama ya Wanafunzi', primaryColor: '#581C87', secondaryColor: '#C084FC', accentBg: '#FAF5FF', borderColor: '#6B21A8', titleColor: '#581C87', badgeText: '#FFFFFF' },
    { id: 'katiba_5', officeId: 'katiba_sheria', name: 'Kanuni & Maadili', primaryColor: '#1E1B4B', secondaryColor: '#CA8A04', accentBg: '#F8FAFC', borderColor: '#312E81', titleColor: '#1E1B4B', badgeText: '#FFFFFF' },
  ],
};

// 3 unique professional congratulatory / birthday poster themes per office (8 x 3 = 24 themes)
export const OFFICE_POSTER_THEMES: Record<OfficeId, PosterTheme[]> = {
  ofisi_ya_gavana: [
    { id: 'p_gav_1', officeId: 'ofisi_ya_gavana', name: 'Kifalme Dhahabu', bgFrom: '#0F172A', bgTo: '#1E3A8A', accentColor: '#F59E0B', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#E2E8F0', frameColor: '#FBBF24' },
    { id: 'p_gav_2', officeId: 'ofisi_ya_gavana', name: 'Nyeupe & Bluu Rasmi', bgFrom: '#F8FAFC', bgTo: '#EFF6FF', accentColor: '#1E3A8A', cardBg: '#1E3A8A', textColor: '#0F172A', subTextColor: '#475569', frameColor: '#D97706' },
    { id: 'p_gav_3', officeId: 'ofisi_ya_gavana', name: 'Usiku wa Uongozi', bgFrom: '#172554', bgTo: '#312E81', accentColor: '#FBBF24', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#CBD5E1', frameColor: '#F59E0B' },
  ],
  elimu_uvumbuzi: [
    { id: 'p_elimu_1', officeId: 'elimu_uvumbuzi', name: 'Mwanga wa Maarifa', bgFrom: '#0C4A6E', bgTo: '#0284C7', accentColor: '#38BDF8', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#E0F2FE', frameColor: '#7DD3FC' },
    { id: 'p_elimu_2', officeId: 'elimu_uvumbuzi', name: 'Tuzo ya Taaluma', bgFrom: '#F0F9FF', bgTo: '#E0F2FE', accentColor: '#0369A1', cardBg: '#0C4A6E', textColor: '#0C4A6E', subTextColor: '#334155', frameColor: '#0284C7' },
    { id: 'p_elimu_3', officeId: 'elimu_uvumbuzi', name: 'Bahari ya Uvumbuzi', bgFrom: '#164E63', bgTo: '#0E7490', accentColor: '#22D3EE', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#CFFAFE', frameColor: '#06B6D4' },
  ],
  fedha_mikopo: [
    { id: 'p_fedha_1', officeId: 'fedha_mikopo', name: 'Zumaridi & Dhahabu', bgFrom: '#064E3B', bgTo: '#047857', accentColor: '#FBBF24', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#D1FAE5', frameColor: '#34D399' },
    { id: 'p_fedha_2', officeId: 'fedha_mikopo', name: 'Pongezi za Mafanikio', bgFrom: '#ECFDF5', bgTo: '#D1FAE5', accentColor: '#065F46', cardBg: '#064E3B', textColor: '#064E3B', subTextColor: '#374151', frameColor: '#10B981' },
    { id: 'p_fedha_3', officeId: 'fedha_mikopo', name: 'Hazina ya Uongozi', bgFrom: '#14532D', bgTo: '#115E59', accentColor: '#F59E0B', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#CCFBF1', frameColor: '#FBBF24' },
  ],
  afya_jinsia: [
    { id: 'p_afya_1', officeId: 'afya_jinsia', name: 'Waridi ya Furaha', bgFrom: '#881337', bgTo: '#BE123C', accentColor: '#FDA4AF', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#FFE4E6', frameColor: '#FB7185' },
    { id: 'p_afya_2', officeId: 'afya_jinsia', name: 'Upendo & Ustawi', bgFrom: '#FFF1F2', bgTo: '#FCE7F3', accentColor: '#9F1239', cardBg: '#881337', textColor: '#881337', subTextColor: '#475569', frameColor: '#E11D48' },
    { id: 'p_afya_3', officeId: 'afya_jinsia', name: 'Heshima ya Kijamii', bgFrom: '#701A75', bgTo: '#9D174D', accentColor: '#F9A8D4', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#FAE8FF', frameColor: '#F472B6' },
  ],
  ulinzi_usafirishaji: [
    { id: 'p_ulinzi_1', officeId: 'ulinzi_usafirishaji', name: 'Heshima ya Ngao', bgFrom: '#1E293B', bgTo: '#334155', accentColor: '#F87171', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#CBD5E1', frameColor: '#EF4444' },
    { id: 'p_ulinzi_2', officeId: 'ulinzi_usafirishaji', name: 'Imara & Hodari', bgFrom: '#F8FAFC', bgTo: '#E2E8F0', accentColor: '#991B1B', cardBg: '#1E293B', textColor: '#0F172A', subTextColor: '#475569', frameColor: '#B91C1C' },
    { id: 'p_ulinzi_3', officeId: 'ulinzi_usafirishaji', name: 'Moto wa Ujasiri', bgFrom: '#450A0A', bgTo: '#7F1D1D', accentColor: '#FBBF24', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#FEE2E2', frameColor: '#F59E0B' },
  ],
  makazi_mazingira: [
    { id: 'p_makazi_1', officeId: 'makazi_mazingira', name: 'Asili & Uhai', bgFrom: '#14532D', bgTo: '#166534', accentColor: '#86EFAC', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#DCFCE7', frameColor: '#4ADE80' },
    { id: 'p_makazi_2', officeId: 'makazi_mazingira', name: 'Bustani ya CNMS', bgFrom: '#F0FDF4', bgTo: '#DCFCE7', accentColor: '#15803D', cardBg: '#14532D', textColor: '#14532D', subTextColor: '#374151', frameColor: '#16A34A' },
    { id: 'p_makazi_3', officeId: 'makazi_mazingira', name: 'Anga & Kijani', bgFrom: '#0F766E', bgTo: '#15803D', accentColor: '#FDE047', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#ECFCCB', frameColor: '#38BDF8' },
  ],
  michezo_habari: [
    { id: 'p_michezo_1', officeId: 'michezo_habari', name: 'Mwako wa Ushindi', bgFrom: '#7C2D12', bgTo: '#C2410C', accentColor: '#FDE047', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#FFEDD5', frameColor: '#FB923C' },
    { id: 'p_michezo_2', officeId: 'michezo_habari', name: 'Sherehe ya Machungwa', bgFrom: '#FFF7ED', bgTo: '#FFEDD5', accentColor: '#C2410C', cardBg: '#9A3412', textColor: '#7C2D12', subTextColor: '#475569', frameColor: '#EA580C' },
    { id: 'p_michezo_3', officeId: 'michezo_habari', name: 'Nyota ya Habari', bgFrom: '#92400E', bgTo: '#D97706', accentColor: '#FFFFFF', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#FEF3C7', frameColor: '#FBBF24' },
  ],
  katiba_sheria: [
    { id: 'p_katiba_1', officeId: 'katiba_sheria', name: 'Heshima ya Zambarau', bgFrom: '#3B0764', bgTo: '#5B21B6', accentColor: '#FBBF24', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#EDE9FE', frameColor: '#C084FC' },
    { id: 'p_katiba_2', officeId: 'katiba_sheria', name: 'Mizani Safi', bgFrom: '#FAF5FF', bgTo: '#EDE9FE', accentColor: '#4C1D95', cardBg: '#4C1D95', textColor: '#3B0764', subTextColor: '#475569', frameColor: '#7C3AED' },
    { id: 'p_katiba_3', officeId: 'katiba_sheria', name: 'Taji la Utawala', bgFrom: '#1E1B4B', bgTo: '#4C1D95', accentColor: '#FDE047', cardBg: '#FFFFFF', textColor: '#FFFFFF', subTextColor: '#DDD6FE', frameColor: '#F59E0B' },
  ],
};

export const SWAHILI_MONTHS: Record<string, string> = {
  '01': 'JANUARI',
  '02': 'FEBRUARI',
  '03': 'MACHI',
  '04': 'APRILI',
  '05': 'MEI',
  '06': 'JUNI',
  '07': 'JULAI',
  '08': 'AGOSTI',
  '09': 'SEPTEMBA',
  '10': 'OKTOBA',
  '11': 'NOVEMBA',
  '12': 'DESEMBA',
};

export function formatMonthLabelSw(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const m = SWAHILI_MONTHS[month] ?? month;
  return `${m} ${year}`;
}

export function formatDisplayDateFromIso(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
