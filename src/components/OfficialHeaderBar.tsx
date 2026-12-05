import React from 'react';
import { OFFICIAL_HEADER_BAR_SEGMENTS } from '../data/cnmsConstants';

interface OfficialHeaderBarProps {
  className?: string;
  colors?: string[];
  heightPx?: number;
  widthPct?: number;
}

/**
 * Single sleek professional multi-color institutional divider bar:
 * Soft Royal Blue -> Slate Black -> Golden Amber -> Slate Black -> Soft Royal Blue.
 * Customizable in Admin branding settings and per official document.
 */
export const OfficialHeaderBar: React.FC<OfficialHeaderBarProps> = ({
  className = '',
  colors,
  heightPx = 3,
  widthPct = 92,
}) => {
  const safeHeight = Math.max(1, Math.min(12, Math.round(heightPx || 3)));
  const safeWidth = Math.max(40, Math.min(100, Math.round(widthPct || 92)));
  const resolvedColors =
    colors && colors.length === 5
      ? colors
      : OFFICIAL_HEADER_BAR_SEGMENTS.map((s) => s.color);

  return (
    <div
      className={`mx-auto flex overflow-hidden rounded-[1px] ${className}`}
      style={{ height: `${safeHeight}px`, width: `${safeWidth}%` }}
      aria-hidden="true"
    >
      {OFFICIAL_HEADER_BAR_SEGMENTS.map((seg, idx) => (
        <div
          key={idx}
          style={{
            width: `${seg.pct}%`,
            backgroundColor: resolvedColors[idx] || seg.color,
            height: '100%',
          }}
        />
      ))}
    </div>
  );
};
