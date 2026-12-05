import QRCode from 'qrcode';
import type { LeaderPrivateContact, LeaderProfile } from '../types/udoso';

export function buildGavanaContactsQrText(
  leaders: LeaderProfile[],
  privateContacts: Record<string, LeaderPrivateContact>,
  academicYear = '2026/2027',
): string {
  const gavana = leaders.find((l) => l.id === 'paul_mashini');
  const naibu = leaders.find((l) => l.id === 'judemarry_methodius');
  const katibu = leaders.find((l) => l.id === 'michael_jibulika');

  const formatLine = (
    fallbackRole: string,
    fallbackName: string,
    leader: LeaderProfile | undefined,
    fallbackPhone = '',
  ) => {
    const id = leader?.id || '';
    const phone = privateContacts[id]?.phone?.trim() || fallbackPhone;
    const name = leader?.fullName || fallbackName;
    const role = leader?.title || fallbackRole;
    return phone ? `${role}: ${name} - Simu: ${phone}` : `${role}: ${name}`;
  };

  return [
    `OFISI YA GAVANA CNMS - UDOSO ${academicYear}`,
    'Chuo Kikuu cha Dodoma (CNMS)',
    formatLine('Gavana', 'Paul Elias Mashini', gavana),
    formatLine('Naibu Gavana', 'Judemarry Methodius', naibu),
    formatLine('Katibu Mkuu Mtendaji', 'Michael Fabian Jibulika', katibu, '0774303194'),
    'Barua Pepe: udoso@udom.ac.tz',
  ].join('\n');
}

export function buildOfficeContactsQrText(
  office: { id: string; name: string; qrContactText?: string },
  leaders: LeaderProfile[],
  privateContacts: Record<string, LeaderPrivateContact>,
  academicYear = '2026/2027',
): string {
  if (office.id === 'ofisi_ya_gavana') {
    return buildGavanaContactsQrText(leaders, privateContacts, academicYear);
  }
  const officeLeaders = leaders
    .filter((l) => l.officeId === office.id && l.active)
    .sort((a, b) => a.order - b.order);
  const leaderLines = officeLeaders.map((l) => {
    const phone = privateContacts[l.id]?.phone?.trim();
    const email = privateContacts[l.id]?.email?.trim();
    const parts = [`${l.title}: ${l.fullName}`];
    if (phone) parts.push(`Simu: ${phone}`);
    if (email) parts.push(`Email: ${email}`);
    return parts.join(' - ');
  });
  if (leaderLines.length === 0 && office.qrContactText) {
    return office.qrContactText;
  }
  return [
    `${office.name} - UDOSO ${academicYear}`,
    'Chuo Kikuu cha Dodoma (CNMS)',
    ...leaderLines,
    'Barua Pepe: udoso@udom.ac.tz',
  ].join('\n');
}

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 300,
    margin: 1,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}
