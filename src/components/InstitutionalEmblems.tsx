import React from 'react';

interface EmblemProps {
  dataUrl?: string;
  alt: string;
  size?: number;
  className?: string;
  variant?: 'plain' | 'card';
}

export const UdomEmblem: React.FC<EmblemProps> = ({
  dataUrl,
  alt,
  size = 76,
  className = '',
  variant = 'plain',
}) => {
  const wrapperClass =
    variant === 'card'
      ? `bg-white rounded-full p-1.5 shadow-sm inline-flex items-center justify-center shrink-0 ${className}`
      : `inline-flex items-center justify-center shrink-0 ${className}`;

  const inlineDims = size > 0 ? { width: size, height: size } : undefined;

  if (dataUrl) {
    return (
      <div className={wrapperClass} style={inlineDims}>
        <img
          src={dataUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain block"
        />
      </div>
    );
  }

  return (
    <div className={wrapperClass} style={inlineDims}>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 120 120"
        role="img"
        aria-label={alt}
        className="block"
      >
        <circle cx="60" cy="60" r="56" fill="#FFFFFF" stroke="#1E40AF" strokeWidth="3.5" />
        <circle cx="60" cy="60" r="49" fill="none" stroke="#D97706" strokeWidth="1.5" />
        <path
          d="M36 42 H84 V66 C84 80 60 91 60 91 C60 91 36 80 36 66 Z"
          fill="#EFF6FF"
          stroke="#1E3A8A"
          strokeWidth="2.5"
        />
        <path d="M36 56 H84" stroke="#D97706" strokeWidth="2" />
        <text
          x="60"
          y="52"
          textAnchor="middle"
          fontSize="11"
          fontWeight="bold"
          fill="#1E3A8A"
          fontFamily="Times New Roman, serif"
        >
          UDOM
        </text>
        <text
          x="60"
          y="71"
          textAnchor="middle"
          fontSize="7"
          fontWeight="bold"
          fill="#92400E"
          fontFamily="Times New Roman, serif"
        >
          CNMS
        </text>
        <text
          x="60"
          y="24"
          textAnchor="middle"
          fontSize="6.5"
          fontWeight="bold"
          fill="#1E3A8A"
          fontFamily="Times New Roman, serif"
        >
          UNIVERSITY OF DODOMA
        </text>
        <text
          x="60"
          y="103"
          textAnchor="middle"
          fontSize="6"
          fontStyle="italic"
          fill="#B45309"
          fontFamily="Times New Roman, serif"
        >
          Embracing Knowledge
        </text>
      </svg>
    </div>
  );
};

export const UdosoEmblem: React.FC<EmblemProps> = ({
  dataUrl,
  alt,
  size = 82,
  className = '',
  variant = 'plain',
}) => {
  // Square emblem container (UDOSO logo is square/crest shaped, never circular)
  const wrapperClass =
    variant === 'card'
      ? `bg-white rounded-xl p-1.5 shadow-sm inline-flex items-center justify-center shrink-0 ${className}`
      : `inline-flex items-center justify-center shrink-0 ${className}`;

  const inlineDims = size > 0 ? { width: size, height: size } : undefined;

  if (dataUrl) {
    return (
      <div className={wrapperClass} style={inlineDims}>
        <img
          src={dataUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain block"
        />
      </div>
    );
  }

  return (
    <div className={wrapperClass} style={inlineDims}>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 120 120"
        role="img"
        aria-label={alt}
        className="block"
      >
        {/* Crisp Square Institutional Frame */}
        <rect
          x="4"
          y="4"
          width="112"
          height="112"
          rx="10"
          fill="#FFFFFF"
          stroke="#1E3A8A"
          strokeWidth="3.2"
        />
        <rect
          x="10"
          y="10"
          width="100"
          height="100"
          rx="6"
          fill="#F8FAFC"
          stroke="#CA8A04"
          strokeWidth="1.6"
        />

        {/* Top Header Inside Square Emblem */}
        <text
          x="60"
          y="23"
          textAnchor="middle"
          fontSize="6"
          fontWeight="bold"
          fill="#0F172A"
          fontFamily="Times New Roman, serif"
        >
          UNIVERSITY OF DODOMA
        </text>
        <text
          x="60"
          y="33"
          textAnchor="middle"
          fontSize="6.4"
          fontWeight="bold"
          fill="#1E3A8A"
          fontFamily="Times New Roman, serif"
        >
          STUDENTS&apos; ORGANIZATION
        </text>

        {/* Central Crest & Gold UDOSO Banner */}
        <path
          d="M35 40 H85 V68 C85 81 60 90 60 90 C60 90 35 81 35 68 Z"
          fill="#FFFFFF"
          stroke="#1E3A8A"
          strokeWidth="2"
        />
        <rect x="27" y="48" width="66" height="19" rx="2.5" fill="#CA8A04" />
        <text
          x="60"
          y="61"
          textAnchor="middle"
          fontSize="12"
          fontWeight="bold"
          fill="#FFFFFF"
          fontFamily="Times New Roman, serif"
        >
          UDOSO
        </text>
        <text
          x="60"
          y="79"
          textAnchor="middle"
          fontSize="7"
          fontWeight="bold"
          fill="#1E3A8A"
          fontFamily="Times New Roman, serif"
        >
          CNMS · UDOM
        </text>

        {/* Bottom Square Motto Ribbon */}
        <rect x="15" y="93" width="90" height="13" rx="2" fill="#1E3A8A" />
        <text
          x="60"
          y="102"
          textAnchor="middle"
          fontSize="5.4"
          fontWeight="bold"
          fill="#FFFFFF"
          fontFamily="Times New Roman, serif"
        >
          RESPONSIBILITY AND RIGHT
        </text>
      </svg>
    </div>
  );
};
