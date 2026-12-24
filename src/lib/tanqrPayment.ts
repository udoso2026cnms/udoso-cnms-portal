import QRCode from 'qrcode';

export type PaymentQrMode = 'text_details' | 'ussd_dial';

export interface HalopesaQrParams {
  lipaNamba: string;
  accountName?: string;
  amountNote?: string;
  mode?: PaymentQrMode;
}

/**
 * Plain-text multi-network payment card payload.
 * - Opens NO website and NEVER redirects into the UDOSO portal.
 * - Works 100% offline on ANY smartphone camera, Google Lens, or WhatsApp.
 * - Shows the single Halotel (HaloPesa) Lipa Namba plus exact USSD codes for
 *   ALL major Tanzania networks (Halotel, Yas, Vodacom, Airtel, TTCL) & Banks.
 */
export function buildAllNetworksPaymentQrText(params: {
  lipaNamba: string;
  accountName?: string;
  amountNote?: string;
}): string {
  const cleanLipa = params.lipaNamba.replace(/\D/g, '').trim() || '23528254';
  const name = (params.accountName || 'Michael Fabian Jibulika').trim();
  const amount = (params.amountNote || 'Kuanzia Tsh 10,000/=').trim();

  return [
    `LIPA NAMBA: ${cleanLipa}`,
    'Mtandao: Halotel (HaloPesa)',
    `Jina: ${name}`,
    `Kiasi: ${amount}`,
    '',
    'Mitandao Yote:',
    'Halotel: *150*88#',
    'Yas: *150*01#',
    'Voda: *150*00#',
    'Airtel: *150*60#',
    'TTCL: *150*71#',
    'Benki: TIPS/HaloPesa',
  ].join('\n');
}

/**
 * Generates a reliable, offline QR code PNG data URL for HaloPesa Lipa Namba
 * contributions WITHOUT linking to the UDOSO portal:
 * - 'text_details' (default): Displays Lipa Namba + all Tanzania networks right
 *   on the phone screen immediately upon scanning (works offline on any phone).
 * - 'ussd_dial': Opens tel:*150*88# in the dialer for Halotel users.
 */
export async function generateHalopesaPaymentQrDataUrl(
  params: HalopesaQrParams,
): Promise<{ payload: string; dataUrl: string }> {
  const mode = params.mode || 'text_details';
  const payload =
    mode === 'ussd_dial'
      ? 'tel:*150*88%23'
      : buildAllNetworksPaymentQrText({
          lipaNamba: params.lipaNamba,
          accountName: params.accountName,
          amountNote: params.amountNote,
        });

  const dataUrl = await QRCode.toDataURL(payload, {
    errorCorrectionLevel: mode === 'text_details' ? 'L' : 'M',
    margin: 2,
    width: mode === 'text_details' ? 420 : 360,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  return { payload, dataUrl };
}
