export const DEFAULT_PUBLIC_PORTAL_URL = 'https://udoso2026cnms.github.io/udoso-cnms-portal/';

const RESTRICTED_PREVIEW_HOST_PATTERN =
  /(run\.app|aistudio\.google\.com|googleusercontent\.com|webcontainer|stackblitz|codesandbox|localhost|127\.0\.0\.1)/i;

export function isRestrictedPreviewHost(hostname: string): boolean {
  if (!hostname) return true;
  return RESTRICTED_PREVIEW_HOST_PATTERN.test(hostname.trim());
}

export function normalizePortalBaseUrl(rawUrl?: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (isRestrictedPreviewHost(parsed.hostname)) {
      return null;
    }
    const cleanPath = parsed.pathname.endsWith('/')
      ? parsed.pathname
      : `${parsed.pathname}/`;
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function resolvePublicPortalBaseUrl(configuredPublicUrl?: string): string {
  const configured = normalizePortalBaseUrl(configuredPublicUrl);
  if (configured) return configured;

  if (typeof window !== 'undefined' && window.location) {
    if (!isRestrictedPreviewHost(window.location.hostname)) {
      const currentNormalized = normalizePortalBaseUrl(
        `${window.location.origin}${window.location.pathname}`,
      );
      if (currentNormalized) return currentNormalized;
    }
  }

  return DEFAULT_PUBLIC_PORTAL_URL;
}

export function buildMeetingQrUrl(meetingId: string, configuredPublicUrl?: string): string {
  const base = resolvePublicPortalBaseUrl(configuredPublicUrl);
  return `${base}?meeting=${encodeURIComponent(meetingId)}`;
}

export function buildLivePresentationQrUrl(
  meetingId: string,
  configuredPublicUrl?: string,
): string {
  const base = resolvePublicPortalBaseUrl(configuredPublicUrl);
  return `${base}?live=${encodeURIComponent(meetingId)}`;
}

export function buildLeaderPlaqueQrUrl(
  leaderId: string,
  configuredPublicUrl?: string,
): string {
  const base = resolvePublicPortalBaseUrl(configuredPublicUrl);
  return `${base}?kiongozi=${encodeURIComponent(leaderId)}`;
}

export function buildFeedbackQrUrl(
  targetOfficeId?: string,
  configuredPublicUrl?: string,
): string {
  const base = resolvePublicPortalBaseUrl(configuredPublicUrl);
  if (targetOfficeId && targetOfficeId.trim()) {
    return `${base}?maoni=${encodeURIComponent(targetOfficeId.trim())}`;
  }
  return `${base}?maoni=1`;
}

export function buildPaymentQrUrl(
  lipaNamba: string,
  configuredPublicUrl?: string,
): string {
  const clean = lipaNamba.replace(/\D/g, '').trim();
  const base = resolvePublicPortalBaseUrl(configuredPublicUrl);
  return `${base}?lipa=${encodeURIComponent(clean)}`;
}


