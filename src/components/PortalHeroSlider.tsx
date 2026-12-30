import { useEffect, useState } from 'react';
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
  customIcons?: Record<string, string>;
}

export function PortalHeroSlider({ portalName, slides, customIcons }: PortalHeroSliderProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = index < slides.length ? index : 0;
  const active = slides[safeIndex];

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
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
      className="no-print mb-5"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className="relative overflow-hidden rounded-[6px] text-white shadow-[0_3px_12px_rgba(0,0,0,0.12)] transition-colors duration-300 ease-out"
        style={{ backgroundColor: active.accentBg }}
      >
        {/* Soft natural depth wave along bottom edge */}
        <svg
          viewBox="0 0 960 220"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <path
            d="M0,165 C180,120 340,195 540,155 C720,118 850,155 960,132 L960,220 L0,220 Z"
            fill="#000000"
            opacity="0.16"
          />
          <path
            d="M0,192 C220,156 440,210 690,175 C820,156 900,172 960,164 L960,220 L0,220 Z"
            fill="#000000"
            opacity="0.14"
          />
          <polygon points="580,0 960,0 960,220 480,220" fill="#ffffff" opacity="0.06" />
        </svg>

        <div
          key={active.id}
          className="portal-slide-enter relative z-10 flex items-center justify-between gap-4 px-5 sm:px-8 pt-6 pb-9 sm:py-7 min-h-[178px]"
        >
          <div className="space-y-1.5 text-left max-w-md">
            <div className="font-sans text-[11.5px] font-normal text-white/85">
              {portalName} · {active.eyebrow}
            </div>
            <h2 className="font-display text-[21px] sm:text-[26px] font-bold leading-snug text-white">
              {active.title}
            </h2>
            <p className="font-sans text-[12.5px] sm:text-[13.5px] font-normal text-white/90 leading-relaxed">
              {active.subtitle}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={active.onAction}
                className="inline-flex items-center px-4 py-1.5 rounded-[4px] bg-white/95 text-[#1c221e] font-sans text-[12px] font-bold hover:bg-white hover:shadow-sm transition-all cursor-pointer"
              >
                {active.ctaLabel}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={active.onAction}
            className="group relative shrink-0 rounded-full bg-white p-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.22)] hover:scale-[1.03] active:scale-[0.97] transition-transform duration-200 cursor-pointer hidden min-[400px]:flex"
            aria-label={active.ctaLabel}
          >
            <PortalMedallion
              variant={active.medallion}
              customSrc={customIcons?.[active.medallion]}
              size="md"
              showCursor={false}
            />
          </button>
        </div>

        {/* Authentic bottom-left horizontal dash indicators */}
        {slides.length > 1 && (
          <div
            className="relative z-10 flex items-center gap-2 px-5 sm:px-8 pb-4 -mt-5"
            role="tablist"
            aria-label="Featured services"
          >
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
                  className={`h-[4px] rounded-full transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'w-7 bg-white'
                      : 'w-5 bg-white/45 hover:bg-white/75'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
