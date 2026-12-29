import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { PortalMedallion, type MedallionVariant } from './PortalMedallions';

export interface HeroSlide {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  medallion: MedallionVariant;
  accentBg: string;
  onAction: () => void;
}

interface PortalHeroSliderProps {
  portalName: string;
  slides: HeroSlide[];
}

export function PortalHeroSlider({ portalName, slides }: PortalHeroSliderProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = index < slides.length ? index : 0;
  const active = slides[safeIndex];

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  if (!active) return null;

  return (
    <div
      className="no-print mb-6"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className="relative overflow-hidden rounded-xl border border-[#145e2d]/30 text-white shadow-[0_6px_20px_rgba(20,94,45,0.14)]"
        style={{ backgroundColor: active.accentBg }}
      >
        {/* Subtle geometric emerald facets */}
        <svg
          viewBox="0 0 960 220"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <polygon points="0,0 320,0 140,220 0,220" fill="#ffffff" opacity="0.06" />
          <polygon points="240,0 560,0 380,220 120,220" fill="#000000" opacity="0.06" />
          <polygon points="520,0 960,0 780,220 420,220" fill="#ffffff" opacity="0.05" />
          <polygon points="740,0 960,0 960,220 620,220" fill="#000000" opacity="0.09" />
        </svg>

        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-4 px-5 sm:px-8 py-5 sm:py-6 min-h-[168px]">
          <div className="space-y-1.5 text-center sm:text-left max-w-lg">
            <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-white/80">
              {portalName} · {active.eyebrow}
            </div>
            <h2 className="font-display text-[22px] sm:text-[26px] font-bold leading-tight tracking-[-0.02em] text-white">
              {active.title}
            </h2>
            <p className="text-[12.5px] sm:text-[13px] text-white/85 leading-relaxed">
              {active.subtitle}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={active.onAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-white text-[#14532d] text-xs font-bold hover:bg-[#ecfdf5] shadow-xs transition-colors cursor-pointer"
              >
                {active.ctaLabel}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={active.onAction}
            className="group relative shrink-0 rounded-2xl bg-white/12 backdrop-blur-[2px] border border-white/25 p-3.5 sm:p-4 hover:bg-white/18 transition-colors cursor-pointer"
            aria-label={active.ctaLabel}
          >
            <PortalMedallion variant={active.medallion} size="lg" showCursor={false} />
          </button>
        </div>
      </div>

      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-2 mt-3" role="tablist" aria-label="Featured services">
          {slides.map((slide, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={slide.title}
                onClick={() => setIndex(idx)}
                className={`h-2.5 rounded-full transition-[width,background-color] duration-200 cursor-pointer ${
                  isActive
                    ? 'w-6 bg-[#15803d]'
                    : 'w-2.5 bg-[#94d3ab] hover:bg-[#4ade80]'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
