export function Icon({ name, className = 'h-4 w-4' }: { name: string; className?: string }) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  switch (name) {
    case 'overview':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      );
    case 'airport':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M3 20h18" />
          <path d="M6 20V9l6-5 6 5v11" />
          <path d="M9 20v-5h6v5" />
        </svg>
      );
    case 'taxi':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M4 17h16" />
          <path d="M6 17V9h12v8" />
          <circle cx="8.5" cy="19" r="1.4" />
          <circle cx="15.5" cy="19" r="1.4" />
          <path d="M9 9V6h6v3" />
        </svg>
      );
    case 'flightdeck':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M12 2v20" />
          <path d="M4 10l8 4 8-4" />
          <path d="M7 20l5-5 5 5" />
        </svg>
      );
    case 'runway':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M7 3v18M17 3v18" />
          <path d="M12 5v3M12 10v3M12 15v3" />
        </svg>
      );
    case 'ops':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M3 12h4l2-7 4 14 2-7h6" />
        </svg>
      );
    case 'scenario':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case 'aircraft':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M12 3l2 6h6l-5 4 2 7-5-4-5 4 2-7-5-4h6z" />
        </svg>
      );
    case 'database':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <ellipse cx="12" cy="6" rx="8" ry="3" />
          <path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
          <path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
        </svg>
      );
    case 'tutorial':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
          <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5" />
          <path d="M8 7h8M8 10.5h6" />
        </svg>
      );
    case 'play':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M8 5l11 7-11 7z" />
        </svg>
      );
    case 'pause':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <rect x="6" y="5" width="4" height="14" rx="1" />
          <rect x="14" y="5" width="4" height="14" rx="1" />
        </svg>
      );
    case 'reset':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M3 12a9 9 0 1 0 3-6.7" />
          <path d="M3 4v5h5" />
        </svg>
      );
    case 'chevron':
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <path d="M9 6l6 6-6 6" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} {...common}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      );
  }
}
