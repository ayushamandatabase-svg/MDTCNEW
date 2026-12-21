import React, { useState } from 'react';
import { Package } from 'lucide-react';
import { SECTION_FALLBACK_IMAGES } from '../lib/types';

interface ProductThumbProps {
  src?: string | null;
  section?: string;
  alt: string;
  className?: string;
  showSectionFallback?: boolean;
}

export function ProductThumb({
  src,
  section,
  alt,
  className = 'w-14 h-14 rounded-lg',
  showSectionFallback = false,
}: ProductThumbProps) {
  const [failed, setFailed] = useState(false);
  const fallbackImg = showSectionFallback && section ? SECTION_FALLBACK_IMAGES[section] : '';
  const activeSrc = !failed && src ? src : fallbackImg;

  if (activeSrc) {
    return (
      <div className={`relative overflow-hidden bg-white border border-slate-200 shrink-0 ${className}`}>
        <img
          src={activeSrc}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain p-0.5"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center bg-slate-100 border border-slate-200 text-slate-400 shrink-0 ${className}`}
      title={alt}
    >
      <Package className="w-1/3 h-1/3 max-w-[22px] max-h-[22px]" />
    </div>
  );
}
