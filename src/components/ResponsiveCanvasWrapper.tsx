import React, { useEffect, useRef, useState } from 'react';

interface ResponsiveCanvasWrapperProps {
  baseWidth: number;
  baseHeight: number;
  children: React.ReactNode;
  className?: string;
}

/**
 * Scales a fixed-dimension print/export canvas (e.g. 794x1123 A4 or 600x680 Poster)
 * proportionally to fit phones & tablets without horizontal overflow, while keeping the
 * underlying DOM node at native pixel dimensions for crisp PNG/PDF exports.
 */
export const ResponsiveCanvasWrapper: React.FC<ResponsiveCanvasWrapperProps> = ({
  baseWidth,
  baseHeight,
  children,
  className = '',
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const updateScale = () => {
      const availWidth = el.clientWidth;
      if (availWidth > 0) {
        setScale(Math.min(1, availWidth / baseWidth));
      }
    };

    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [baseWidth]);

  const scaledHeight = Math.ceil(baseHeight * scale);
  const scaledWidth = Math.ceil(baseWidth * scale);

  return (
    <div ref={outerRef} className={`w-full flex justify-center ${className}`}>
      <div
        className="relative overflow-hidden"
        style={{ width: scaledWidth, height: scaledHeight }}
      >
        <div
          style={{
            width: baseWidth,
            height: baseHeight,
            transform: scale < 1 ? `scale(${scale})` : undefined,
            transformOrigin: 'top left',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
