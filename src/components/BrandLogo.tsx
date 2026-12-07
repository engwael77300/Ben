import React from 'react';

interface BrandLogoProps {
  className?: string;
  size?: number;
}

export function PbsHexCubeLogo({ className = '', size = 40 }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="شعار بلاستيك بن سعيد PBS"
    >
      {/* Outer Isometric Hexagon */}
      <polygon
        points="50,5 90,27.5 90,72.5 50,95 10,72.5 10,27.5"
        fill="#0F766E"
        stroke="#0D9488"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Top Cube Face */}
      <polygon
        points="50,11 84,30 50,49 16,30"
        fill="#14B8A6"
        fillOpacity="0.92"
      />
      {/* Right Cube Face (Darker Teal) */}
      <polygon
        points="50,49 84,30 84,69 50,89"
        fill="#115E59"
      />
      {/* Left Cube Face (Medium Teal) */}
      <polygon
        points="50,49 16,30 16,69 50,89"
        fill="#0F766E"
      />
      {/* Isometric Inner Cube Edges */}
      <path
        d="M50 11 L84 30 L84 69 L50 89 L16 69 L16 30 Z M16 30 L50 49 L84 30 M50 49 L50 89"
        stroke="#CCFBF1"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Geometric PBS Monogram inside Cube */}
      <text
        x="50"
        y="36"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="16"
        fontWeight="800"
        fontFamily="Cairo, sans-serif"
        letterSpacing="1"
      >
        PBS
      </text>
      {/* Subtle cube highlight accents on side faces */}
      <path d="M24 44 L42 54 M24 54 L42 64" stroke="#99F6E4" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M76 44 L58 54 M76 54 L58 64" stroke="#5EEAD4" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export const OFFICIAL_STORE_INFO = {
  fullName: 'بلاستيك بن سعيد — للتجارة والتعبئة والتغليف',
  shortName: 'بلاستيك بن سعيد',
  ibbAddress: 'فرع إب: إب - أبلان - جوار جامع الفاروق',
  qaidaAddress: 'فرع القاعدة: القاعدة - الشارع العام الخلفي',
  phones: '773006364 - 776644567',
};
