import { motion } from 'framer-motion';

function LeafSvg({ size = 44, angle = 0, opacity = 0.85, hue = 'light' }) {
  const gradId = `leaf-${hue}-${size}-${Math.abs(angle)}`;
  const start = hue === 'deep' ? '#256038' : '#7BC143';
  const end = hue === 'deep' ? '#4B9755' : '#2E723C';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      style={{
        transform: `rotate(${angle}deg)`,
        opacity,
        filter: 'drop-shadow(0 12px 18px rgba(18, 52, 31, 0.22))',
      }}
    >
      <defs>
        <linearGradient id={gradId} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={start} />
          <stop offset="100%" stopColor={end} />
        </linearGradient>
      </defs>
      <path
        d="M52 10C34 11 18 22 14 40C13 45 14 49 15 52C18 53 23 54 28 52C44 46 53 30 52 10Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M12 54C20 42 32 28 48 14"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M27 38C25 32 26 27 28 23M35 30C33 25 34 21 36 18M31 35C36 36 40 35 44 33"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Ambient 3D floating botanical leaves placed delicately around corners
 * to create layered depth without distracting from content.
 */
export default function FloatingBotanicalDecor() {
  const leaves = [
    { top: '4%', right: '18%', size: 42, angle: -24, dur: 7, delay: 0, hue: 'light' },
    { top: '13%', left: '53%', size: 28, angle: 36, dur: 8.5, delay: 0.6, hue: 'deep' },
    { bottom: '6%', left: '1%', size: 78, angle: -18, dur: 9, delay: 0.3, hue: 'deep' },
    { bottom: '4%', right: '3%', size: 46, angle: 42, dur: 7.5, delay: 1.1, hue: 'light' },
  ];

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 1,
        overflow: 'hidden',
      }}
    >
      {leaves.map((leaf, i) => (
        <motion.div
          key={i}
          animate={{
            y: [0, -10, 0],
            rotate: [0, 4, -2, 0],
          }}
          transition={{
            duration: leaf.dur,
            repeat: Infinity,
            delay: leaf.delay,
            ease: 'easeInOut',
          }}
          style={{
            position: 'absolute',
            top: leaf.top,
            bottom: leaf.bottom,
            left: leaf.left,
            right: leaf.right,
          }}
        >
          <LeafSvg size={leaf.size} angle={leaf.angle} hue={leaf.hue} opacity={0.72} />
        </motion.div>
      ))}
    </div>
  );
}
