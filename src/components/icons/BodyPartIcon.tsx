import React from 'react';

interface BodyPartIconProps {
  part: string;
  className?: string;
}

export const BodyPartIcon: React.FC<BodyPartIconProps> = ({ part, className = 'w-5 h-5' }) => {
  const key = part.toLowerCase();

  if (key.includes('abs') || key.includes('core')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="6.5" y="4" width="4.5" height="4" rx="1.2" fill="currentColor" opacity="0.9" />
        <rect x="13" y="4" width="4.5" height="4" rx="1.2" fill="currentColor" opacity="0.9" />
        <rect x="6.5" y="9.5" width="4.5" height="4" rx="1.2" fill="currentColor" opacity="0.75" />
        <rect x="13" y="9.5" width="4.5" height="4" rx="1.2" fill="currentColor" opacity="0.75" />
        <path d="M7 15.2h4v2.6c0 1-.8 1.8-2 1.8s-2-.8-2-1.8v-2.6Z" fill="currentColor" opacity="0.6" />
        <path d="M13 15.2h4v2.6c0 1-.8 1.8-2 1.8s-2-.8-2-1.8v-2.6Z" fill="currentColor" opacity="0.6" />
      </svg>
    );
  }

  if (key.includes('bicep')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M5 17c0-3.5 1.8-6.5 4.8-7.4 1.6-.5 3.1.2 4.1 1.4.8-2.4 2.5-4.3 4.1-5.2l1.6 1.8c-1.4 1.5-2.1 3.7-2.1 5.9 0 3.3-2.5 5.5-6.2 5.5H5v-2Z"
          fill="currentColor"
          opacity="0.85"
        />
        <path d="M9.5 11.5c1.5-.8 3.2-.2 3.8 1.3" stroke="white" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
      </svg>
    );
  }

  if (key.includes('tricep')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M7 4.5h4.2l1.8 6.8 4.8 4.4-1.8 2.8-5.4-4.2L8.2 19H5V9.5L7 4.5Z"
          fill="currentColor"
          opacity="0.85"
        />
        <path d="M8.5 8.5l2.2 3.5" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (key.includes('chest')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M3.5 7.5C3.5 6 5 5 7 5h4v8.5H6.5C4.8 13.5 3.5 11.8 3.5 9.8V7.5Z" fill="currentColor" opacity="0.9" />
        <path d="M20.5 7.5C20.5 6 19 5 17 5h-4v8.5h4.5c1.7 0 3-1.7 3-3.7V7.5Z" fill="currentColor" opacity="0.9" />
        <path d="M6.5 15.5h11v2.5h-11z" fill="currentColor" opacity="0.45" />
      </svg>
    );
  }

  if (key.includes('shoulder')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M4 12.5C4 8.5 6.8 6 10 6h4c3.2 0 6 2.5 6 6.5v2H4v-2Z" fill="currentColor" opacity="0.35" />
        <circle cx="6.2" cy="10.2" r="3.2" fill="currentColor" opacity="0.95" />
        <circle cx="17.8" cy="10.2" r="3.2" fill="currentColor" opacity="0.95" />
        <rect x="9.5" y="13.5" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.6" />
      </svg>
    );
  }

  if (key.includes('back')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M4.5 6.5 12 4.5l7.5 2-2.6 10.2L12 19.5l-4.9-2.8L4.5 6.5Z" fill="currentColor" opacity="0.85" />
        <path d="M12 5.5v13" stroke="white" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
      </svg>
    );
  }

  if (key.includes('leg') || key.includes('quad') || key.includes('ham')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M6.5 4h4.5l-.8 9.2L8.8 20H5.8l.7-7.2V4Z" fill="currentColor" opacity="0.9" />
        <path d="M13 4h4.5v8.8l.7 7.2h-3l-1.4-6.8L13 4Z" fill="currentColor" opacity="0.9" />
      </svg>
    );
  }

  if (key.includes('glute')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M5.5 6.5h13v5.5c0 3.2-2.4 5.5-5.3 5.5-.5 0-1-.1-1.2-.3-.2.2-.7.3-1.2.3-2.9 0-5.3-2.3-5.3-5.5V6.5Z" fill="currentColor" opacity="0.85" />
        <path d="M12 7v9.5" stroke="white" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
      </svg>
    );
  }

  if (key.includes('forearm')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M6 15.5 12.5 7l4.2 3-5.2 8.5L6 15.5Z" fill="currentColor" opacity="0.88" />
        <circle cx="16.5" cy="7.5" r="2.3" fill="currentColor" opacity="0.65" />
      </svg>
    );
  }

  if (key.includes('calv') || key.includes('calf')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M8.5 4.5h4.2c1.2 2.4 1.8 4.8 1 7.2L11.5 19H8.8l-.5-6.8c-.4-2.5-.2-5 .2-7.7Z" fill="currentColor" opacity="0.9" />
      </svg>
    );
  }

  // Default All / Full Body athletic icon
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="5.5" r="2.2" fill="currentColor" />
      <path d="M6.5 9.5h11l-1.5 5.2 1.8 5.3h-2.5l-1.5-4.3h-3.6L8.7 20H6.2l1.8-5.3L6.5 9.5Z" fill="currentColor" opacity="0.88" />
    </svg>
  );
};
