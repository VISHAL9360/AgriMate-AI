import { motion } from 'framer-motion';

/**
 * Interactive 3D-perspective Soil Strata Column for Soil Analysis.
 * Displays Topsoil (Nitrogen), Humus/Root Zone (Phosphorus), Mineral Layer (Potassium),
 * and Moisture/pH equilibrium depth.
 */
export default function SoilStrata3D({
  nitrogen = 65,
  phosphorus = 42,
  potassium = 78,
  pH = 6.8,
  texture = 'Loamy Soil',
}) {
  const layers = [
    {
      name: 'Topsoil & Organic Layer',
      metric: `Nitrogen ${nitrogen}%`,
      height: 54,
      grad: 'linear-gradient(135deg, #3D5B34 0%, #2C4625 100%)',
      topColor: '#5B8749',
      accent: '#A7E87A',
    },
    {
      name: 'Root & Phosphorus Zone',
      metric: `Phosphorus ${phosphorus}%`,
      height: 50,
      grad: 'linear-gradient(135deg, #6E4E32 0%, #523821 100%)',
      topColor: '#8B6542',
      accent: '#F5C45E',
    },
    {
      name: 'Mineral & Potassium Bed',
      metric: `Potassium ${potassium}%`,
      height: 48,
      grad: 'linear-gradient(135deg, #8B6A44 0%, #6A4D2F 100%)',
      topColor: '#A88258',
      accent: '#7FD1EE',
    },
    {
      name: 'Subsoil Moisture & pH',
      metric: `pH ${pH}`,
      height: 44,
      grad: 'linear-gradient(135deg, #354D46 0%, #1F342F 100%)',
      topColor: '#48685F',
      accent: '#78E2B0',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '8px 0' }}>
      {/* Sprout emerging from 3D topsoil */}
      <motion.div
        animate={{ y: [0, -4, 0] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        style={{ marginBottom: -14, zIndex: 4 }}
      >
        <svg width="56" height="44" viewBox="0 0 64 52" fill="none">
          <path d="M32 50V20" stroke="#2F7A3C" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M32 28C16 26 10 14 18 6C28 8 34 18 32 28Z" fill="#5CB85C" />
          <path d="M32 24C46 20 52 10 44 4C34 6 30 16 32 24Z" fill="#82D153" />
        </svg>
      </motion.div>

      {/* Stacked 3D Perspective Soil Layers */}
      <div
        style={{
          width: '100%',
          maxWidth: 270,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          transform: 'perspective(900px) rotateX(6deg)',
          transformStyle: 'preserve-3d',
        }}
      >
        {layers.map((layer, idx) => (
          <motion.div
            key={layer.name}
            whileHover={{ scale: 1.03, x: 4 }}
            transition={{ duration: 0.2 }}
            style={{
              height: layer.height,
              borderRadius: 14,
              background: layer.grad,
              borderTop: `3px solid ${layer.topColor}`,
              boxShadow: '0 10px 20px -8px rgba(21, 59, 36, 0.35), inset 0 1px 0 rgba(255,255,255,0.16)',
              padding: '0 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              zIndex: 4 - idx,
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#F9FBF7' }}>{layer.name}</div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.68)' }}>Depth {(idx + 1) * 15} cm</div>
            </div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: layer.accent,
                background: 'rgba(0,0,0,0.24)',
                padding: '3px 9px',
                borderRadius: 999,
              }}
            >
              {layer.metric}
            </span>
          </motion.div>
        ))}
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, color: '#49684B', letterSpacing: '0.03em' }}>
        3D Soil Core Profile · {texture}
      </div>
    </div>
  );
}
