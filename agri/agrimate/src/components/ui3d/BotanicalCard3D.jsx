import { useRef, useState } from 'react';

/**
 * Interactive 3D perspective glass/forest card with subtle mouse-tracked tilt
 * and specular sheen highlight.
 */
export default function BotanicalCard3D({
  children,
  variant = 'ivory',
  intensity = 5,
  className = '',
  style = {},
  onClick,
  disableTilt = false,
}) {
  const cardRef = useRef(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleMove = (e) => {
    if (disableTilt || !cardRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const ry = (x - 0.5) * intensity * 2;
    const rx = (0.5 - y) * intensity * 2;
    setTilt({ rx, ry, gx: x * 100, gy: y * 100, active: true });
  };

  const reset = () => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const baseClass = variant === 'forest' ? 'forest-card' : 'card';

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={reset}
      onClick={onClick}
      className={`${baseClass} ${className}`}
      style={{
        position: 'relative',
        minWidth: 0,
        maxWidth: '100%',
        transformStyle: 'preserve-3d',
        transform: tilt.active
          ? `perspective(1200px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translateY(-3px)`
          : 'perspective(1200px) rotateX(0deg) rotateY(0deg) translateY(0px)',
        transition: tilt.active
          ? 'transform 0.12s ease-out, box-shadow 0.25s ease'
          : 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.35s ease',
        boxShadow: tilt.active
          ? variant === 'forest'
            ? '0 30px 60px -16px rgba(14, 40, 25, 0.52), inset 0 1px 0 rgba(255,255,255,0.22)'
            : '0 28px 58px -14px rgba(21, 59, 36, 0.2), 0 8px 20px -4px rgba(21, 59, 36, 0.08), inset 0 1px 0 rgba(255,255,255,0.95)'
          : undefined,
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    >
      {/* Dynamic subtle specular sheen */}
      {!disableTilt && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            pointerEvents: 'none',
            opacity: tilt.active ? 1 : 0,
            transition: 'opacity 0.25s ease',
            background:
              variant === 'forest'
                ? `radial-gradient(circle 280px at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.12), transparent 70%)`
                : `radial-gradient(circle 300px at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.55), transparent 70%)`,
            zIndex: 0,
          }}
        />
      )}
      <div style={{ position: 'relative', zIndex: 1, height: '100%', minWidth: 0, maxWidth: '100%' }}>
        {children}
      </div>
    </div>
  );
}
