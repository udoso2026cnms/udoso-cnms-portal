import React from 'react';
import { Award, BarChart3, CheckCircle2, EyeOff, Lock, MessageSquareText, Sparkles, Users } from 'lucide-react';
import { DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import type {
  PresentationSlide,
  PresentationThemeId,
  PresentationTransitionEffect,
} from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

export const STAGE_THEMES: Record<
  PresentationThemeId,
  {
    bg: string;
    card: string;
    text: string;
    sub: string;
    accentText: string;
    accentBg: string;
    bulletDot: string;
    divider: string;
    badge: string;
    softPanel: string;
  }
> = {
  navy: {
    bg: 'bg-slate-950',
    card: 'bg-gradient-to-br from-slate-900 via-slate-950 to-blue-950/90 border-slate-700/80',
    text: 'text-white',
    sub: 'text-slate-300',
    accentText: 'text-amber-400',
    accentBg: 'bg-amber-400 text-slate-950',
    bulletDot: 'bg-amber-400',
    divider: 'border-white/15',
    badge: 'bg-blue-900/60 text-amber-300 border-amber-400/30',
    softPanel: 'bg-white/5 border-white/10',
  },
  slate: {
    bg: 'bg-slate-900',
    card: 'bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 border-slate-700',
    text: 'text-white',
    sub: 'text-slate-300',
    accentText: 'text-sky-400',
    accentBg: 'bg-sky-400 text-slate-950',
    bulletDot: 'bg-sky-400',
    divider: 'border-white/15',
    badge: 'bg-slate-800 text-sky-300 border-sky-400/30',
    softPanel: 'bg-white/5 border-white/10',
  },
  emerald: {
    bg: 'bg-emerald-950',
    card: 'bg-gradient-to-br from-emerald-900 via-emerald-950 to-slate-950 border-emerald-700/80',
    text: 'text-white',
    sub: 'text-emerald-100/85',
    accentText: 'text-amber-300',
    accentBg: 'bg-amber-300 text-emerald-950',
    bulletDot: 'bg-emerald-300',
    divider: 'border-emerald-200/15',
    badge: 'bg-emerald-900/70 text-amber-300 border-amber-300/30',
    softPanel: 'bg-white/5 border-emerald-200/15',
  },
  crimson: {
    bg: 'bg-rose-950',
    card: 'bg-gradient-to-br from-rose-900 via-rose-950 to-slate-950 border-rose-800',
    text: 'text-white',
    sub: 'text-rose-100/85',
    accentText: 'text-amber-300',
    accentBg: 'bg-amber-300 text-rose-950',
    bulletDot: 'bg-amber-300',
    divider: 'border-rose-200/15',
    badge: 'bg-rose-900/70 text-amber-300 border-amber-300/30',
    softPanel: 'bg-white/5 border-rose-200/15',
  },
  clean: {
    bg: 'bg-slate-100',
    card: 'bg-white border-slate-200',
    text: 'text-slate-900',
    sub: 'text-slate-600',
    accentText: 'text-blue-900',
    accentBg: 'bg-blue-900 text-white',
    bulletDot: 'bg-blue-900',
    divider: 'border-slate-200',
    badge: 'bg-blue-50 text-blue-900 border-blue-200',
    softPanel: 'bg-slate-50 border-slate-200',
  },
};

export const TRANSITION_OPTIONS: Array<{
  id: PresentationTransitionEffect;
  label: string;
}> = [
  { id: 'drop', label: 'Kudondoka Kutoka Juu (Drop)' },
  { id: 'fade', label: 'Kufifia Laini (Fade)' },
  { id: 'slide_up', label: 'Kupanda Kutoka Chini (Slide Up)' },
  { id: 'slide_right', label: 'Kuteleza Pembeni (Slide)' },
  { id: 'zoom', label: 'Kupanuka (Zoom)' },
  { id: 'blur_dissolve', label: 'Kuyeyuka & Kufifia (Dissolve)' },
];

interface PresentationSlideStageProps {
  slide: PresentationSlide | null;
  slideIndex: number;
  totalSlides: number;
  visiblePointCount: number;
  showAllPoints?: boolean;
  isPresenterView?: boolean;
  presenterPollCounts?: number[];
  presenterTotalResponses?: number;
  themeId: PresentationThemeId;
  globalTransition?: PresentationTransitionEffect;
  dimPreviousPoints?: boolean;
  officeName: string;
  presenterName?: string;
  academicYear?: string;
  udomLogoDataUrl?: string;
  udosoLogoDataUrl?: string;
  headerBarColors?: string[];
  size?: 'stage' | 'fullscreen' | 'public';
}

export const PresentationSlideStage: React.FC<PresentationSlideStageProps> = ({
  slide,
  slideIndex,
  totalSlides,
  visiblePointCount,
  showAllPoints = false,
  isPresenterView = false,
  presenterPollCounts,
  presenterTotalResponses,
  themeId,
  globalTransition = 'drop',
  dimPreviousPoints = false,
  officeName,
  presenterName,
  academicYear = '2026/2027',
  udomLogoDataUrl,
  udosoLogoDataUrl,
  headerBarColors,
  size = 'stage',
}) => {
  const theme = STAGE_THEMES[themeId] || STAGE_THEMES.navy;
  const activeEffect: PresentationTransitionEffect =
    slide?.transitionEffect || globalTransition || 'drop';

  if (!slide) {
    return (
      <div
        className={`w-full border rounded-2xl p-8 text-center flex items-center justify-center min-h-[280px] ${theme.card} ${theme.text}`}
      >
        <p className="text-sm font-semibold">Hakuna slide iliyochaguliwa.</p>
      </div>
    );
  }

  const allPoints = (slide.points || []).filter((p) => p.trim().length > 0);
  const pointsToShow = showAllPoints
    ? allPoints
    : allPoints.slice(0, Math.max(0, visiblePointCount));

  // Private presenter-only points are rendered strictly when isPresenterView === true
  const privatePoints = isPresenterView
    ? (slide.privatePoints || []).filter((p) => p.trim().length > 0)
    : [];

  const stagePad =
    size === 'fullscreen'
      ? 'p-6 sm:p-10 lg:p-14'
      : size === 'public'
        ? 'p-5 sm:p-9 lg:p-11'
        : 'p-5 sm:p-8';

  const emblemSize = size === 'fullscreen' ? 68 : size === 'public' ? 54 : 48;

  const slideAnimClass = `udoso-stage-${activeEffect}`;
  const pointAnimClass = `udoso-point-${activeEffect}`;
  const barColors =
    headerBarColors && headerBarColors.length === 5
      ? headerBarColors
      : DEFAULT_HEADER_BAR_COLORS;

  const renderPresenterPrivacyBlocks = () => {
    if (!isPresenterView) return null;
    if (privatePoints.length === 0 && !slide.isSlideHidden) return null;

    return (
      <div className="mt-4 space-y-2">
        {slide.isSlideHidden && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-950/90 border border-rose-400/50 text-rose-200 text-[11px] font-bold">
            <EyeOff className="w-3.5 h-3.5" />
            SLIDE HII IMEFICHWA — INAONEKANA KWAKO PEKEE (HAIONEKANI KWA WAJUMBE)
          </div>
        )}
        {privatePoints.length > 0 && (
          <div
            className={`rounded-xl border p-3.5 text-left ${
              themeId === 'clean'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-amber-950/50 border-amber-400/40 text-amber-100'
            }`}
          >
            <p
              className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider mb-1.5 ${
                themeId === 'clean' ? 'text-amber-800' : 'text-amber-300'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Maandishi Yako Pekee Kwenye Slide Hii (Wajumbe Hawaoni)
            </p>
            <ul className="space-y-1 text-xs sm:text-sm">
              {privatePoints.map((pt, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  const renderInteractiveStagePreview = () => {
    const mode = slide.interactionMode || 'none';
    if (mode === 'none') return null;

    const options = (slide.interactionOptions || []).filter((o) => o.trim().length > 0);
    const counts = isPresenterView && presenterPollCounts
      ? presenterPollCounts
      : slide.pollCounts || [];
    const totalCount = isPresenterView && typeof presenterTotalResponses === 'number'
      ? presenterTotalResponses
      : slide.totalResponsesCount ?? counts.reduce((acc, n) => acc + n, 0);
    const showTallies = mode === 'poll' && (isPresenterView || Boolean(slide.showResultsToAudience));

    return (
      <div className={`mt-5 border rounded-xl p-4 text-left space-y-3 ${theme.softPanel}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={`inline-flex items-center gap-1.5 font-bold ${theme.accentText}`}>
            {mode === 'poll' ? (
              <BarChart3 className="w-4 h-4" />
            ) : (
              <MessageSquareText className="w-4 h-4" />
            )}
            {mode === 'poll' ? 'Ushiriki: Kura / Uchaguzi wa Moja kwa Moja' : 'Ushiriki: Swali la Wajumbe'}
          </span>
          <span className={`font-mono-tabular text-[11px] ${theme.sub}`}>
            {slide.interactionOpen ? 'Inapokea Majibu Sasa' : 'Imefungwa'}
            {totalCount > 0 ? ` · Majibu ${totalCount}` : ''}
          </span>
        </div>

        {slide.interactionQuestion && (
          <p className={`font-semibold ${size === 'fullscreen' ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'}`}>
            {slide.interactionQuestion}
          </p>
        )}

        {mode === 'poll' && options.length > 0 && (
          <div className="space-y-2">
            {options.map((opt, idx) => {
              const count = counts[idx] || 0;
              const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
              return (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                    <span className="font-medium">
                      {idx + 1}. {opt}
                    </span>
                    {showTallies && (
                      <span className={`font-mono-tabular text-xs font-semibold ${theme.accentText}`}>
                        {count} ({pct}%)
                      </span>
                    )}
                  </div>
                  {showTallies && (
                    <div className="w-full h-2 rounded-full bg-black/20 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${theme.bulletDot}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {mode === 'qa' && (
          <p className={`text-xs ${theme.sub}`}>
            {slide.interactionOpen
              ? 'Wajumbe wanaweza kuandika majibu au maoni yao moja kwa moja kwenye skrini zao.'
              : 'Mpokeaji wa majibu bado hajafungua dirisha la kujibu kwenye slide hii.'}
          </p>
        )}
      </div>
    );
  };

  // LAYOUT 1: WELCOME COVER (KARIBUNI KWENYE KIKAO)
  if (slide.layout === 'title_cover') {
    return (
      <div
        key={`stage-${slide.id}-${activeEffect}`}
        className={`w-full border rounded-2xl shadow-2xl relative overflow-hidden flex flex-col justify-between ${theme.card} ${theme.text} ${stagePad} ${slideAnimClass}`}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <UdomEmblem
              dataUrl={udomLogoDataUrl}
              alt="UDOM"
              size={emblemSize}
              variant="card"
            />
            <div className="text-center flex-1 min-w-0">
              <p
                className={`text-[10px] sm:text-xs font-bold uppercase tracking-[0.18em] ${theme.accentText}`}
              >
                Chuo Kikuu cha Dodoma · UDOSO-CNMS
              </p>
              <p className={`text-xs sm:text-sm font-bold uppercase mt-0.5 truncate ${theme.sub}`}>
                {officeName}
              </p>
            </div>
            <UdosoEmblem
              dataUrl={udosoLogoDataUrl}
              alt="UDOSO"
              size={emblemSize}
              variant="card"
            />
          </div>
          <OfficialHeaderBar colors={barColors} heightPx={3} widthPct={90} />
        </div>

        <div className="py-5 sm:py-8 text-center space-y-3 sm:space-y-4">
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${theme.badge}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Karibuni Kwenye Kikao
          </span>

          <h2
            className={`font-display font-extrabold leading-tight tracking-tight max-w-4xl mx-auto ${
              size === 'fullscreen'
                ? 'text-3xl sm:text-5xl lg:text-6xl'
                : 'text-2xl sm:text-3xl lg:text-4xl'
            }`}
          >
            {slide.title}
          </h2>

          {slide.subtitle && (
            <p
              className={`max-w-3xl mx-auto font-medium ${
                size === 'fullscreen' ? 'text-base sm:text-xl' : 'text-xs sm:text-base'
              } ${theme.sub}`}
            >
              {slide.subtitle}
            </p>
          )}
        </div>

        <div className="space-y-3">
          {pointsToShow.length > 0 && (
            <div className={`border rounded-xl p-3.5 sm:p-4 ${theme.softPanel}`}>
              <p
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider mb-2 ${theme.accentText}`}
              >
                <Users className="w-3.5 h-3.5" />
                Wahusika Walioitisha Kikao &amp; Vyeo Vyao
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                {pointsToShow.map((pt, idx) => (
                  <div
                    key={`${slide.id}-pt-${idx}`}
                    className={`flex items-start gap-2 text-xs sm:text-sm leading-snug ${pointAnimClass} ${
                      dimPreviousPoints && idx < pointsToShow.length - 1
                        ? 'opacity-60'
                        : 'opacity-100'
                    }`}
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${theme.bulletDot}`}
                    />
                    <span>{pt}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {allPoints.length > 0 && !showAllPoints && visiblePointCount === 0 && (
            <p className={`text-center text-xs italic ${theme.sub}`}>
              Bofya &ldquo;Hoja Ijayo&rdquo; kuonyesha majina na vyeo vya walioitisha kikao...
            </p>
          )}

          {renderPresenterPrivacyBlocks()}

          <div
            className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px] ${theme.divider} ${theme.sub}`}
          >
            <span>Mtoa Mada: {presenterName || officeName}</span>
            <span className="font-mono-tabular">
              Mwaka wa Masomo {academicYear} · Slide {slideIndex + 1}/{totalSlides}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // LAYOUT 2: CLOSING THANK YOU SLIDE (ASANTENI KWA KUSHIRIKI)
  if (slide.layout === 'thank_you') {
    return (
      <div
        key={`stage-${slide.id}-${activeEffect}`}
        className={`w-full border rounded-2xl shadow-2xl relative overflow-hidden flex flex-col justify-between text-center ${theme.card} ${theme.text} ${stagePad} ${slideAnimClass}`}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <UdomEmblem
              dataUrl={udomLogoDataUrl}
              alt="UDOM"
              size={emblemSize - 4}
              variant="card"
            />
            <span
              className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${theme.badge}`}
            >
              <Award className="w-3.5 h-3.5" />
              Hitimisho la Kikao
            </span>
            <UdosoEmblem
              dataUrl={udosoLogoDataUrl}
              alt="UDOSO"
              size={emblemSize - 4}
              variant="card"
            />
          </div>
          <OfficialHeaderBar colors={barColors} heightPx={3} widthPct={88} />
        </div>

        <div className="py-5 sm:py-8 space-y-3 sm:space-y-4">
          <h2
            className={`font-display font-extrabold tracking-tight leading-tight ${
              size === 'fullscreen'
                ? 'text-3xl sm:text-5xl lg:text-6xl'
                : 'text-2xl sm:text-4xl'
            } ${theme.accentText}`}
          >
            {slide.title}
          </h2>

          {slide.subtitle && (
            <p
              className={`max-w-3xl mx-auto font-semibold ${
                size === 'fullscreen' ? 'text-base sm:text-xl' : 'text-sm sm:text-base'
              }`}
            >
              {slide.subtitle}
            </p>
          )}

          {pointsToShow.length > 0 && (
            <div className="max-w-3xl mx-auto grid grid-cols-1 gap-2.5 pt-2 text-left">
              {pointsToShow.map((pt, idx) => (
                <div
                  key={`${slide.id}-pt-${idx}`}
                  className={`border rounded-xl px-4 py-2.5 flex items-start gap-2.5 text-xs sm:text-base leading-relaxed ${theme.softPanel} ${pointAnimClass} ${
                    dimPreviousPoints && idx < pointsToShow.length - 1
                      ? 'opacity-65'
                      : 'opacity-100'
                  }`}
                >
                  <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${theme.accentText}`} />
                  <span>{pt}</span>
                </div>
              ))}
            </div>
          )}

          {allPoints.length > 0 && !showAllPoints && visiblePointCount === 0 && (
            <p className={`text-xs italic ${theme.sub}`}>
              Bofya &ldquo;Hoja Ijayo&rdquo; kuonyesha ujumbe wa shukrani...
            </p>
          )}

          {renderPresenterPrivacyBlocks()}
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-[11px] ${theme.divider} ${theme.sub}`}
        >
          <span>{officeName}</span>
          <span>
            UDOSO-CNMS · Chuo Kikuu cha Dodoma ({academicYear})
          </span>
        </div>
      </div>
    );
  }

  // LAYOUT 3, 4, 5: BULLETS, SPLIT, IMAGE_FOCUS
  const hasImage = Boolean(slide.imageDataUrl);
  const showSideBySide =
    hasImage && (slide.layout === 'split' || allPoints.length > 0) && slide.layout !== 'image_focus';

  return (
    <div
      key={`stage-${slide.id}-${activeEffect}`}
      className={`w-full border rounded-2xl shadow-2xl relative overflow-hidden flex flex-col justify-between ${theme.card} ${theme.text} ${stagePad} ${slideAnimClass}`}
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className={`font-bold uppercase tracking-wider ${theme.accentText}`}>
            {officeName}
          </span>
          <div className="flex items-center gap-2">
            {isPresenterView && slide.isSlideHidden && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-900 text-rose-100 border border-rose-400/50 font-bold">
                <EyeOff className="w-3 h-3" />
                SIRI
              </span>
            )}
            <span className={`font-mono-tabular px-2 py-0.5 rounded border ${theme.softPanel} ${theme.sub}`}>
              Slide {slideIndex + 1} / {Math.max(1, totalSlides)}
            </span>
          </div>
        </div>

        <div className={`border-b pb-3 ${theme.divider}`}>
          <h2
            className={`font-display font-bold leading-snug ${
              size === 'fullscreen'
                ? 'text-2xl sm:text-4xl lg:text-5xl'
                : 'text-xl sm:text-2xl lg:text-3xl'
            }`}
          >
            {slide.title}
          </h2>
          {slide.subtitle && (
            <p
              className={`mt-1 ${
                size === 'fullscreen' ? 'text-sm sm:text-lg' : 'text-xs sm:text-sm'
              } ${theme.sub}`}
            >
              {slide.subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="py-4 sm:py-6 flex-1 flex flex-col justify-center">
        <div
          className={`grid gap-6 items-center ${
            showSideBySide ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          {(allPoints.length > 0 || !hasImage) && (
            <div className={showSideBySide ? 'lg:col-span-7 space-y-4' : 'space-y-4'}>
              {pointsToShow.length > 0 && (
                <ul className={size === 'fullscreen' ? 'space-y-4 sm:space-y-5' : 'space-y-3'}>
                  {pointsToShow.map((pt, idx) => {
                    const isLatest = idx === pointsToShow.length - 1;
                    const dimmed = dimPreviousPoints && !isLatest;
                    return (
                      <li
                        key={`${slide.id}-pt-${idx}`}
                        className={`flex items-start gap-3.5 leading-relaxed transition-opacity duration-300 ${pointAnimClass} ${
                          size === 'fullscreen'
                            ? 'text-lg sm:text-2xl lg:text-3xl'
                            : 'text-sm sm:text-base lg:text-lg'
                        } ${dimmed ? 'opacity-45' : 'opacity-100'}`}
                      >
                        <span
                          className={`mt-2 sm:mt-2.5 w-2.5 h-2.5 rounded-full shrink-0 ${theme.bulletDot}`}
                        />
                        <span className={isLatest && dimPreviousPoints ? 'font-semibold' : ''}>
                          {pt}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {allPoints.length > 0 && !showAllPoints && visiblePointCount === 0 && (
                <p className={`text-xs sm:text-sm italic ${theme.sub}`}>
                  Subiri mtoa mada aonyeshe hoja inayofuata...
                </p>
              )}
            </div>
          )}

          {hasImage && (
            <div
              className={
                showSideBySide
                  ? 'lg:col-span-5 flex justify-center'
                  : 'flex justify-center'
              }
            >
              <img
                src={slide.imageDataUrl}
                alt={slide.title}
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                className={`w-full object-contain rounded-xl border border-white/15 pointer-events-none select-none ${
                  size === 'fullscreen' ? 'max-h-[62vh]' : 'max-h-[340px]'
                }`}
              />
            </div>
          )}
        </div>

        {renderInteractiveStagePreview()}
        {renderPresenterPrivacyBlocks()}
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t text-[11px] ${theme.divider} ${theme.sub}`}
      >
        <span>{presenterName ? `Mtoa Mada: ${presenterName}` : 'UDOSO-CNMS'}</span>
        <span>UDOSO-CNMS · Chuo Kikuu cha Dodoma</span>
      </div>
    </div>
  );
};
