interface IconProps {
  className?: string;
}

const base = "shrink-0";

export function IconTriage({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <rect x="2" y="2.5" width="5" height="11" rx="1" />
      <rect x="9" y="2.5" width="5" height="5" rx="1" />
      <rect x="9" y="9.5" width="5" height="4" rx="1" />
    </svg>
  );
}

export function IconBoard({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <rect x="2" y="2.5" width="3.5" height="11" rx="0.75" />
      <rect x="6.5" y="2.5" width="3.5" height="7.5" rx="0.75" />
      <rect x="11" y="2.5" width="3" height="9.5" rx="0.75" />
    </svg>
  );
}

export function IconLedger({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <rect x="2" y="2.5" width="12" height="11" rx="1" />
      <line x1="2" y1="6" x2="14" y2="6" />
      <line x1="6.5" y1="6" x2="6.5" y2="13.5" />
      <line x1="2" y1="9.75" x2="14" y2="9.75" />
    </svg>
  );
}

export function IconSearch({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <circle cx="7" cy="7" r="4.5" />
      <line x1="10.4" y1="10.4" x2="14" y2="14" />
    </svg>
  );
}

export function IconShield({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M8 2L3 4.2v3.7c0 3.1 2.1 5.3 5 6.1 2.9-.8 5-3 5-6.1V4.2L8 2z" />
      <path d="M5.8 8.1l1.5 1.5 3-3" />
    </svg>
  );
}

export function IconInfo({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <circle cx="8" cy="8" r="6" />
      <line x1="8" y1="7" x2="8" y2="11" />
      <circle cx="8" cy="4.75" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconSidebarToggle({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <rect x="2" y="2.5" width="12" height="11" rx="1" />
      <line x1="6" y1="2.5" x2="6" y2="13.5" />
    </svg>
  );
}

export function IconChevronDown({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M4 6l4 4 4-4" />
    </svg>
  );
}

export function IconClose({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <line x1="4" y1="4" x2="12" y2="12" />
      <line x1="12" y1="4" x2="4" y2="12" />
    </svg>
  );
}

export function IconExternalLink({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M6.5 3.5H3.5v9h9v-3" />
      <path d="M9 3h4v4" />
      <line x1="13" y1="3" x2="7.5" y2="8.5" />
    </svg>
  );
}

export function IconBookmark({ filled = false, className = "w-3.5 h-3.5" }: IconProps & { filled?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.5"
      className={`${base} ${className}`}
    >
      <path d="M4 2.5h8v11L8 10.75 4 13.5v-11z" />
    </svg>
  );
}

export function IconCopy({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
      <path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
    </svg>
  );
}

export function IconArrowRight({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <line x1="3" y1="8" x2="12.5" y2="8" />
      <path d="M9 4.5L12.5 8 9 11.5" />
    </svg>
  );
}

export function IconDownload({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <line x1="8" y1="2.5" x2="8" y2="10.5" />
      <path d="M4.75 7.5L8 10.75 11.25 7.5" />
      <path d="M3 12.5h10" />
    </svg>
  );
}

export function IconCheck({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" className={`${base} ${className}`}>
      <path d="M3.5 8.5l3 3 6-6.5" />
    </svg>
  );
}

export function IconTrash({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
    </svg>
  );
}

export function IconNote({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <rect x="3" y="2.5" width="10" height="11" rx="1" />
      <line x1="5.5" y1="6" x2="10.5" y2="6" />
      <line x1="5.5" y1="9" x2="10.5" y2="9" />
      <line x1="5.5" y1="11.5" x2="8.5" y2="11.5" />
    </svg>
  );
}

export function IconMail({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <rect x="2" y="3.5" width="12" height="9" rx="1" />
      <path d="M2.5 4.5L8 8.75L13.5 4.5" />
    </svg>
  );
}

export function IconPhone({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M4.2 2.5h2.2l1 2.7-1.4 1.1a8.5 8.5 0 0 0 3.7 3.7l1.1-1.4 2.7 1v2.2a1 1 0 0 1-1 1C6.8 13.5 2.5 9.2 2.5 3.5a1 1 0 0 1 1.7-1z" />
    </svg>
  );
}

export function IconMapPin({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M8 14s4.5-4.1 4.5-7.5a4.5 4.5 0 1 0-9 0C3.5 9.9 8 14 8 14z" />
      <circle cx="8" cy="6.5" r="1.5" />
    </svg>
  );
}

export function IconAlert({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M8 2.2L14 13H2L8 2.2z" />
      <line x1="8" y1="6.2" x2="8" y2="9.5" />
      <circle cx="8" cy="11.3" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconBook({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M2.5 3.25h4.25A1.75 1.75 0 0 1 8.5 5v8.25a1.25 1.25 0 0 0-1.25-1.25H2.5V3.25z" />
      <path d="M13.5 3.25H9.25A1.75 1.75 0 0 0 7.5 5v8.25a1.25 1.25 0 0 1 1.25-1.25h4.75V3.25z" />
    </svg>
  );
}

export function IconHelp({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <circle cx="8" cy="8" r="6" />
      <path d="M6.25 6.25a1.75 1.75 0 1 1 2.7 1.47c-.58.38-.95.77-.95 1.53" />
      <circle cx="8" cy="11.5" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconChevronRight({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${base} ${className}`}>
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}
