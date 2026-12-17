import { useId } from 'react';

/** CivicaX mark: a snow-capped peak above the river — the valley the platform watches. */
export function LogoMark({ className = 'h-8 w-8' }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3B7BFF" />
          <stop offset="1" stopColor="#22D3B4" />
        </linearGradient>
        <linearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9.5" fill={`url(#${id}-g)`} />
      <rect width="32" height="32" rx="9.5" fill={`url(#${id}-s)`} />
      <path d="M5.5 20.5 12.6 10.2l4.1 5.6 2.7-3.3 7.1 8" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M10.9 12.7 12.6 10.2l1.8 2.5-1 .1-.8.9-.8-.9z" fill="#fff" />
      <path d="M6.5 24.6c2.4-1.7 4.4-1.7 6.8 0s4.4 1.7 6.8 0 3.6-1.5 5.4-.4" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Mark + wordmark. The wordmark takes the surrounding text colour. */
export function Logo({ className = '', size = 'md' }) {
  const s = size === 'sm' ? { mark: 'h-7 w-7', text: 'text-[16px]' } : { mark: 'h-8 w-8', text: 'text-[18px]' };
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={s.mark} />
      <span className={`font-brand leading-none ${s.text}`}>Civica<span className="lp-brand-x">X</span></span>
    </span>
  );
}
