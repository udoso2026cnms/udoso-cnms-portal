export const DEFAULT_SURVEY_ID = 'cnms-census-2026';

export const IN_SERVICE_WHATSAPP_URL =
  'https://chat.whatsapp.com/GU04jkAWAXv36qTFU4XkCU?s=sw&p=a&iam=2';

export interface SurveyProgramOption {
  code: string;
  label: string;
  years: Array<'mwaka_1' | 'mwaka_2' | 'mwaka_3'>;
}

export const CNMS_PROGRAM_OPTIONS: SurveyProgramOption[] = [
  {
    code: 'bsc_math_stat',
    label: 'BSC MATH AND STAT',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_statistics',
    label: 'BSC STATISTICS',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_actuarial_statistics',
    label: 'BSC ACTUARIAL STATISTICS',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_mathematics',
    label: 'BSC MATHEMATICS',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_biology',
    label: 'BSC BIOLOGY',
    years: ['mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_chemistry',
    label: 'BSC CHEMISTRY',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_biotechnology_bioinformatics',
    label: 'BSC BIOTECHNOLOGY AND BIOINFORMATICS',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_physics',
    label: 'BSC PHYSICS',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_entomology',
    label: 'BSC ENTOMOLOGY',
    years: ['mwaka_1'],
  },
  {
    code: 'bsc_education_coed',
    label: 'BSC EDUCATION (Ilihamia CoED)',
    years: ['mwaka_2', 'mwaka_3'],
  },
  {
    code: 'bsc_aquaculture_aquatic_science',
    label: 'BSC AQUACULTURE AND AQUATIC SCIENCE',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'diploma_forensic_science',
    label: 'DIPLOMA IN FORENSIC SCIENCE',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
  {
    code: 'diploma_forest_management',
    label: 'DIPLOMA IN FOREST MANAGEMENT',
    years: ['mwaka_1', 'mwaka_2', 'mwaka_3'],
  },
];

export interface CampusBlockOption {
  code: string;
  label: string;
  gender: 'mwanamke' | 'mwanaume';
}

export const IN_CAMPUS_BLOCK_OPTIONS: CampusBlockOption[] = [
  { code: 'block_10', label: 'Block 10', gender: 'mwanamke' },
  { code: 'block_11', label: 'Block 11', gender: 'mwanamke' },
  { code: 'block_12', label: 'Block 12', gender: 'mwanaume' },
  { code: 'block_13', label: 'Block 13', gender: 'mwanaume' },
  { code: 'block_14', label: 'Block 14', gender: 'mwanaume' },
];

export const DEFAULT_SURVEY_INTRODUCTION =
  'Ofisi ya Katibu Mkuu Mtendaji (UDOSO-CNMS) inakusanya taarifa rasmi za wanafunzi wote wa Ndaki ya Sayansi Asilia na Hisabati (CNMS) kwa lengo la kuboresha huduma za usajili, makazi, mikopo, ustawi wa wanafunzi wenye mahitaji maalumu, watumishi (In-Service), na kukuza vipaji ndani ya Chuo Kikuu cha Dodoma. Kila mwanafunzi wa CNMS anapaswa kujaza taarifa zake kwa usahihi. Taarifa zote zitatunzwa kwa usiri na kutumika kwa madhumuni ya kiuongozi na huduma za wanafunzi pekee.';

export function getProgramsForStudyYear(
  studyYear: 'mwaka_1' | 'mwaka_2' | 'mwaka_3' | '',
): SurveyProgramOption[] {
  if (!studyYear) return [];
  return CNMS_PROGRAM_OPTIONS.filter((p) => p.years.includes(studyYear));
}

export function getBlocksForGender(
  gender: 'mwanamke' | 'mwanaume' | '',
): CampusBlockOption[] {
  if (!gender) return [];
  return IN_CAMPUS_BLOCK_OPTIONS.filter((b) => b.gender === gender);
}
