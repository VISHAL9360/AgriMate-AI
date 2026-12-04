/**
 * 3D-shaded botanical crop emblem SVGs for Wheat, Maize, Rice/Paddy,
 * Cotton, Mustard, Soybean, Sugarcane, and fallback crops.
 */
export default function CropIllustration3D({ crop = 'Wheat', size = 48 }) {
  const key = String(crop).toLowerCase();

  if (key.includes('maize') || key.includes('corn')) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(23,62,39,0.16))', flexShrink: 0 }}>
        <defs>
          <linearGradient id="cornBody" x1="20" y1="10" x2="44" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE15D" />
            <stop offset="100%" stopColor="#E69D14" />
          </linearGradient>
        </defs>
        <ellipse cx="32" cy="29" rx="11" ry="20" transform="rotate(-12 32 29)" fill="url(#cornBody)" />
        <path d="M22 22C28 20 35 20 40 22M21 30C28 28 36 28 42 30M23 38C29 36 36 36 41 38" stroke="rgba(180,95,0,0.35)" strokeWidth="2" />
        <path d="M18 32C14 44 22 54 33 54C26 48 24 38 18 32Z" fill="#46964B" />
        <path d="M46 28C50 42 42 54 31 54C39 48 41 37 46 28Z" fill="#2E7437" />
      </svg>
    );
  }

  if (key.includes('rice') || key.includes('paddy')) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(23,62,39,0.16))', flexShrink: 0 }}>
        <defs>
          <linearGradient id="paddyGold" x1="16" y1="12" x2="48" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5D36C" />
            <stop offset="100%" stopColor="#C48B28" />
          </linearGradient>
        </defs>
        <path d="M22 54C20 40 24 24 34 12" stroke="#5A8C3C" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M36 54C38 40 42 26 48 16" stroke="#46762D" strokeWidth="2.5" strokeLinecap="round" />
        {[
          [31, 16, -24], [35, 21, 18], [28, 25, -26], [33, 30, 22], [26, 35, -20],
          [46, 20, -18], [44, 26, 24], [41, 32, -22], [40, 38, 20],
        ].map(([cx, cy, rot], idx) => (
          <ellipse key={idx} cx={cx} cy={cy} rx="3.4" ry="6.4" transform={`rotate(${rot} ${cx} ${cy})`} fill="url(#paddyGold)" />
        ))}
      </svg>
    );
  }

  if (key.includes('cotton')) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(23,62,39,0.16))', flexShrink: 0 }}>
        <path d="M32 42V56" stroke="#3D6B37" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M18 42C24 38 40 38 46 42L32 50L18 42Z" fill="#2E6F40" />
        <circle cx="24" cy="28" r="10" fill="#F9FBF7" stroke="#DCE6D8" strokeWidth="1.5" />
        <circle cx="40" cy="28" r="10" fill="#F3F7F0" stroke="#DCE6D8" strokeWidth="1.5" />
        <circle cx="32" cy="21" r="11" fill="#FFFFFF" stroke="#E2ECE0" strokeWidth="1.5" />
        <circle cx="32" cy="31" r="9" fill="#FFFFFF" />
      </svg>
    );
  }

  if (key.includes('mustard') || key.includes('soy')) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(23,62,39,0.16))', flexShrink: 0 }}>
        <path d="M32 54V18" stroke="#3E7C3A" strokeWidth="3" strokeLinecap="round" />
        <circle cx="32" cy="18" r="7" fill="#F4C430" />
        <circle cx="21" cy="26" r="6" fill="#E6AE24" />
        <circle cx="43" cy="26" r="6" fill="#F7D34A" />
        <path d="M32 44C22 44 17 37 21 31C27 32 32 37 32 44Z" fill="#46964B" />
        <path d="M32 44C42 44 47 37 43 31C37 32 32 37 32 44Z" fill="#2E7437" />
      </svg>
    );
  }

  if (key.includes('sugarcane')) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(23,62,39,0.16))', flexShrink: 0 }}>
        <rect x="24" y="14" width="7" height="40" rx="3.5" fill="#7AB648" />
        <rect x="34" y="18" width="7" height="36" rx="3.5" fill="#5D9A36" />
        <path d="M24 27H31M24 40H31M34 31H41M34 44H41" stroke="#D9F0AE" strokeWidth="2" />
        <path d="M27 16C20 10 13 12 11 18C18 18 24 19 27 16Z" fill="#46964B" />
        <path d="M38 19C46 12 52 14 54 20C48 20 42 21 38 19Z" fill="#2E7437" />
      </svg>
    );
  }

  /* Default: Golden Wheat Ears */
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(23,62,39,0.16))', flexShrink: 0 }}>
      <defs>
        <linearGradient id="wheatEar" x1="20" y1="10" x2="46" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5D061" />
          <stop offset="100%" stopColor="#C88A24" />
        </linearGradient>
      </defs>
      <path d="M25 56L34 14M38 56L45 20" stroke="#A67A2E" strokeWidth="2.4" strokeLinecap="round" />
      {[
        [33, 16, -26], [36, 22, 26], [30, 24, -26], [33, 30, 26], [27, 32, -26], [30, 38, 26],
        [44, 22, -22], [47, 28, 22], [41, 30, -22], [44, 36, 22], [39, 39, -22],
      ].map(([cx, cy, rot], idx) => (
        <ellipse key={idx} cx={cx} cy={cy} rx="3.4" ry="6.2" transform={`rotate(${rot} ${cx} ${cy})`} fill="url(#wheatEar)" />
      ))}
    </svg>
  );
}
