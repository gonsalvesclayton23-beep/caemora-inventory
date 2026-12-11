// DSH-12: small flags for the dashboard clocks, drawn in the page (flag emoji show as "GB" / "IN" letters on Windows).

/** The Union Jack (2:1). */
export function UkFlag({ className = 'h-4 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 30" className={`${className} rounded-sm shadow-sm`} role="img" aria-label="UK flag">
      <clipPath id="cims-uk-s"><path d="M0,0 v30 h60 v-30 z" /></clipPath>
      <clipPath id="cims-uk-t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
      <g clipPath="url(#cims-uk-s)">
        <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#cims-uk-t)" stroke="#C8102E" strokeWidth="4" />
        <path d="M30,0 v30 M0,15 h60" stroke="#FFFFFF" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
      </g>
    </svg>
  );
}

/** India's tiranga (3:2): saffron, white with the navy Ashoka Chakra (24 spokes), green. */
export function IndiaFlag({ className = 'h-4 w-6' }: { className?: string }) {
  const spokes = Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI) / 12;
    return <line key={i} x1="45" y1="30" x2={(45 + 7.5 * Math.cos(a)).toFixed(2)} y2={(30 + 7.5 * Math.sin(a)).toFixed(2)} stroke="#000080" strokeWidth="0.6" />;
  });
  return (
    <svg viewBox="0 0 90 60" className={`${className} rounded-sm shadow-sm`} role="img" aria-label="India flag">
      <rect width="90" height="20" fill="#FF9933" />
      <rect y="20" width="90" height="20" fill="#FFFFFF" />
      <rect y="40" width="90" height="20" fill="#138808" />
      <circle cx="45" cy="30" r="8" fill="none" stroke="#000080" strokeWidth="1.2" />
      <circle cx="45" cy="30" r="1.4" fill="#000080" />
      {spokes}
    </svg>
  );
}
