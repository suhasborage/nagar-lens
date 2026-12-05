interface NagarLensMarkProps {
  className?: string;
}

export function NagarLensMark({ className = 'w-7 h-7' }: NagarLensMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Magnifying lens ring */}
      <circle
        cx="27"
        cy="27"
        r="21"
        stroke="#2563EB"
        strokeWidth="5.25"
      />
      {/* Magnifying handle */}
      <line
        x1="42.5"
        y1="42.5"
        x2="56.5"
        y2="56.5"
        stroke="#2563EB"
        strokeWidth="6.25"
        strokeLinecap="round"
      />
      {/* Left building (blue) */}
      <rect x="14.5" y="25.5" width="7" height="14.5" rx="1.6" fill="#2563EB" />
      <rect x="17" y="29" width="2" height="3" rx="0.5" fill="#FFFFFF" />
      <rect x="17" y="34.25" width="2" height="3" rx="0.5" fill="#FFFFFF" />

      {/* Center taller building (blue) */}
      <rect x="23.5" y="16.5" width="7" height="23.5" rx="1.6" fill="#2563EB" />
      <rect x="26" y="29" width="2" height="3" rx="0.5" fill="#FFFFFF" />
      <rect x="26" y="34.25" width="2" height="3" rx="0.5" fill="#FFFFFF" />

      {/* Right building (emerald green) */}
      <rect x="32.5" y="21.5" width="7" height="18.5" rx="1.6" fill="#16A34A" />
      <rect x="35" y="29" width="2" height="3" rx="0.5" fill="#FFFFFF" />
      <rect x="35" y="34.25" width="2" height="3" rx="0.5" fill="#FFFFFF" />
    </svg>
  );
}

interface NagarLensLogoProps {
  size?: 'sm' | 'md' | 'lg';
}

export function NagarLensLogo({ size = 'md' }: NagarLensLogoProps) {
  const iconClass =
    size === 'lg' ? 'w-9 h-9' : size === 'sm' ? 'w-6 h-6' : 'w-7 h-7';
  const textClass =
    size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap select-none">
      <NagarLensMark className={`${iconClass} shrink-0`} />
      <span className={`font-display font-bold tracking-tight leading-none ${textClass}`}>
        <span className="text-slate-900">Nagar</span>
        <span className="text-[#2563EB]">Lens</span>
      </span>
    </span>
  );
}
