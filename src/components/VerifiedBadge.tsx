import React, { useState } from 'react';

interface VerifiedBadgeProps {
  title?: string;
  size?: 'sm' | 'md';
}

/**
 * Twitter/X-style purple verification checkmark badge for verified Campus Pages,
 * Staff/Lecturers, and Admin-verified accounts.
 */
export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  title = 'Verified on SKOOL GRID',
  size = 'sm',
}) => {
  const dim = size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <span
      className="inline-flex items-center justify-center shrink-0 align-middle"
      title={title}
      aria-label={title}
    >
      <svg
        viewBox="0 0 22 22"
        className={`${dim} text-violet-600`}
        fill="currentColor"
        role="img"
        aria-hidden="true"
      >
        <path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" />
      </svg>
    </span>
  );
};

interface AvatarBadgeProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'emerald' | 'violet' | 'slate';
}

export const AvatarBadge: React.FC<AvatarBadgeProps> = ({
  name,
  src,
  size = 'md',
  tone = 'slate',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'SG';

  const sizeClass =
    size === 'lg'
      ? 'w-12 h-12 text-sm'
      : size === 'sm'
      ? 'w-8 h-8 text-xs'
      : 'w-10 h-10 text-xs';

  const toneClass =
    tone === 'violet'
      ? 'bg-violet-700 text-white'
      : tone === 'emerald'
      ? 'bg-emerald-800 text-white'
      : 'bg-slate-800 text-white';

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${toneClass} rounded-full flex items-center justify-center font-bold font-display shrink-0 select-none`}
      aria-label={name}
    >
      {initials}
    </div>
  );
};
