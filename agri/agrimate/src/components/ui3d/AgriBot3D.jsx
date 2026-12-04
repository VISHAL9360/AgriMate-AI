import { motion } from 'framer-motion';

/**
 * Friendly 3D-shaded white & forest-emerald botanical robot holding a sprout,
 * matching the AgriCare AI companion visual aesthetic.
 */
export default function AgriBot3D({ size = 128, state = 'idle' }) {
  const isThinking = state === 'thinking';
  const eyeColor = isThinking ? '#FBBF24' : '#53F6A2';

  return (
    <motion.div
      animate={{ y: isThinking ? [0, -7, 0] : [0, -5, 0] }}
      transition={{ duration: isThinking ? 0.9 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
      style={{
        width: size,
        height: size,
        position: 'relative',
        flexShrink: 0,
        userSelect: 'none',
        filter: 'drop-shadow(0 16px 24px rgba(21, 59, 36, 0.22))',
      }}
    >
      <svg viewBox="0 0 180 180" width="100%" height="100%" fill="none">
        <defs>
          <radialGradient id="botWhiteBody" cx="35%" cy="25%" r="72%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#EBF2EB" />
            <stop offset="100%" stopColor="#C8D9C8" />
          </radialGradient>
          <radialGradient id="botGreenChest" cx="40%" cy="30%" r="68%">
            <stop offset="0%" stopColor="#5FC45A" />
            <stop offset="100%" stopColor="#1E5C2E" />
          </radialGradient>
          <linearGradient id="botVisor" x1="50" y1="38" x2="130" y2="84" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1F2E28" />
            <stop offset="100%" stopColor="#09130F" />
          </linearGradient>
          <linearGradient id="sproutLeaf" x1="20" y1="54" x2="46" y2="90" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8FD44A" />
            <stop offset="100%" stopColor="#2E7437" />
          </linearGradient>
        </defs>

        {/* Ground Shadow */}
        <ellipse cx="90" cy="166" rx="44" ry="8" fill="rgba(21, 59, 36, 0.14)" />

        {/* Back Botanical Leaves */}
        <path d="M22 152C18 124 38 110 56 124C52 146 38 158 22 152Z" fill="#3B8746" />
        <path d="M158 148C164 116 140 100 120 116C124 140 142 154 158 148Z" fill="#2E6F3C" />

        {/* Legs */}
        <rect x="65" y="136" width="18" height="22" rx="9" fill="url(#botWhiteBody)" />
        <rect x="97" y="136" width="18" height="22" rx="9" fill="url(#botWhiteBody)" />
        <rect x="61" y="150" width="24" height="10" rx="5" fill="#29693A" />
        <rect x="95" y="150" width="24" height="10" rx="5" fill="#29693A" />

        {/* Torso */}
        <rect x="54" y="88" width="72" height="54" rx="26" fill="url(#botWhiteBody)" />
        <circle cx="90" cy="115" r="14" fill="url(#botGreenChest)" />
        <path d="M90 108C94 109 96 113 94 118C90 119 86 117 86 113C86 110 88 108 90 108Z" fill="#DDF7CC" />

        {/* Right Arm (resting wave) */}
        <motion.g
          animate={{ rotate: [0, -6, 0] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '128px 98px' }}
        >
          <rect x="124" y="94" width="18" height="36" rx="9" transform="rotate(-14 124 94)" fill="url(#botWhiteBody)" />
        </motion.g>

        {/* Left Arm holding seedling sprout */}
        <motion.g
          animate={{ rotate: [0, 5, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '52px 98px' }}
        >
          <rect x="34" y="90" width="22" height="14" rx="7" transform="rotate(-18 34 90)" fill="url(#botWhiteBody)" />
          {/* Stem + Sprout Leaves */}
          <path d="M36 92V66" stroke="#2D7538" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M36 74C24 72 18 62 24 54C32 54 38 64 36 74Z" fill="url(#sproutLeaf)" />
          <path d="M36 70C46 66 52 56 46 49C38 50 33 60 36 70Z" fill="#6BBF47" />
        </motion.g>

        {/* Antenna */}
        <rect x="88" y="13" width="4" height="16" rx="2" fill="#9BB39E" />
        <circle cx="90" cy="11" r="6" fill="#46A758" />
        <circle cx="88" cy="9" r="2" fill="#E6FCE9" />

        {/* Head */}
        <rect x="44" y="25" width="92" height="62" rx="30" fill="url(#botWhiteBody)" />
        {/* Ear pods */}
        <rect x="37" y="45" width="9" height="22" rx="4.5" fill="#2E7437" />
        <rect x="134" y="45" width="9" height="22" rx="4.5" fill="#2E7437" />

        {/* Visor */}
        <rect x="54" y="36" width="72" height="40" rx="18" fill="url(#botVisor)" />
        {/* Visor reflection */}
        <path d="M64 42H112" stroke="rgba(255,255,255,0.18)" strokeWidth="2.5" strokeLinecap="round" />

        {/* Glowing Eyes */}
        <motion.rect
          x="68"
          y="50"
          width="14"
          height="10"
          rx="5"
          fill={eyeColor}
          animate={{ scaleY: [1, 1, 0.15, 1] }}
          transition={{ duration: 3.4, times: [0, 0.9, 0.95, 1], repeat: Infinity }}
          style={{ transformOrigin: '75px 55px' }}
        />
        <motion.rect
          x="98"
          y="50"
          width="14"
          height="10"
          rx="5"
          fill={eyeColor}
          animate={{ scaleY: [1, 1, 0.15, 1] }}
          transition={{ duration: 3.4, times: [0, 0.9, 0.95, 1], repeat: Infinity }}
          style={{ transformOrigin: '105px 55px' }}
        />
        {/* Smile arc */}
        <path d="M84 66C87 69 93 69 96 66" stroke={eyeColor} strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </motion.div>
  );
}
