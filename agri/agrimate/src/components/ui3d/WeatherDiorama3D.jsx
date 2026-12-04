import { motion } from 'framer-motion';

/**
 * Volumetric 3D-shaded weather illustration inspired by the AgriCare sun + fluffy clouds widget.
 */
export default function WeatherDiorama3D({ icon = 'sun', size = 112 }) {
  const isRain = icon === 'rain' || icon === 'storm';
  const isCloud = icon === 'cloud' || isRain;
  const isStorm = icon === 'storm';

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size * 0.78,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
        flexShrink: 0,
      }}
    >
      {/* Ambient Sun Glow */}
      {!isStorm && (
        <motion.div
          animate={{ scale: [1, 1.08, 1], opacity: [0.55, 0.85, 0.55] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          style={{
            position: 'absolute',
            top: isCloud ? -2 : 4,
            right: isCloud ? 10 : 'auto',
            width: size * 0.56,
            height: size * 0.56,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(255, 206, 62, 0.55) 0%, transparent 72%)',
            filter: 'blur(6px)',
          }}
        />
      )}

      {/* 3D Sun Sphere */}
      {!isStorm && (
        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
          style={{
            position: 'absolute',
            top: isCloud ? 4 : 10,
            right: isCloud ? 14 : 'auto',
            width: size * 0.44,
            height: size * 0.44,
            borderRadius: '50%',
            background: 'radial-gradient(circle at 34% 32%, #FFF3B0 0%, #FFD447 42%, #F59E0B 100%)',
            boxShadow: '0 10px 24px rgba(245, 158, 11, 0.42), inset -4px -5px 10px rgba(217, 119, 6, 0.35)',
          }}
        />
      )}

      {/* Volumetric 3D Cloud Cluster */}
      {(isCloud || icon === 'sun') && (
        <motion.div
          animate={{ y: [0, 3, 0], x: [0, 2, 0] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
          style={{
            position: 'relative',
            width: size * 0.84,
            height: size * 0.46,
            marginTop: size * 0.24,
            filter: 'drop-shadow(0 12px 16px rgba(23, 62, 39, 0.16))',
          }}
        >
          {/* Left puff */}
          <div
            style={{
              position: 'absolute',
              left: 4,
              bottom: 0,
              width: size * 0.38,
              height: size * 0.38,
              borderRadius: '50%',
              background: isStorm
                ? 'radial-gradient(circle at 35% 30%, #DCE4E0, #98A99F)'
                : 'radial-gradient(circle at 35% 28%, #FFFFFF 0%, #F0F4EE 65%, #D8E3D5 100%)',
            }}
          />
          {/* Top center puff */}
          <div
            style={{
              position: 'absolute',
              left: '26%',
              top: -size * 0.08,
              width: size * 0.44,
              height: size * 0.44,
              borderRadius: '50%',
              background: isStorm
                ? 'radial-gradient(circle at 35% 30%, #E5ECE8, #8FA397)'
                : 'radial-gradient(circle at 35% 25%, #FFFFFF 0%, #F4F7F2 68%, #DCE6D9 100%)',
            }}
          />
          {/* Right puff */}
          <div
            style={{
              position: 'absolute',
              right: 4,
              bottom: 0,
              width: size * 0.34,
              height: size * 0.34,
              borderRadius: '50%',
              background: isStorm
                ? 'radial-gradient(circle at 35% 30%, #D4DDD8, #8A9C92)'
                : 'radial-gradient(circle at 35% 28%, #FFFFFF 0%, #EDF2EC 70%, #D3DFD0 100%)',
            }}
          />
          {/* Cloud base */}
          <div
            style={{
              position: 'absolute',
              left: '14%',
              right: '12%',
              bottom: 0,
              height: size * 0.22,
              borderRadius: 999,
              background: isStorm
                ? 'linear-gradient(180deg, #B8C6BE, #8B9D93)'
                : 'linear-gradient(180deg, #F8FAF6 0%, #DFE8DC 100%)',
            }}
          />
        </motion.div>
      )}

      {/* Animated Rain Drops */}
      {isRain && (
        <div style={{ position: 'absolute', bottom: -2, display: 'flex', gap: 10 }}>
          {[0, 1, 2].map((d) => (
            <motion.div
              key={d}
              animate={{ y: [0, 10], opacity: [0.9, 0] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.25 }}
              style={{
                width: 4,
                height: 10,
                borderRadius: 999,
                background: 'linear-gradient(180deg, #60A5FA, #2563EB)',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
