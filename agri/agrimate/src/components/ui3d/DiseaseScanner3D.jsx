import { Component, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CheckCircle2, AlertTriangle, Sparkles } from 'lucide-react';

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

function createLeafGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.15);
  shape.bezierCurveTo(0.75, -0.82, 0.92, -0.05, 0.56, 0.65);
  shape.bezierCurveTo(0.32, 1.05, 0.1, 1.25, 0, 1.38);
  shape.bezierCurveTo(-0.1, 1.25, -0.32, 1.05, -0.56, 0.65);
  shape.bezierCurveTo(-0.92, -0.05, -0.75, -0.82, 0, -1.15);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geo.center();

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const cup = Math.abs(x) * 0.14 - (y * y) * 0.06;
    pos.setZ(i, z + cup);
  }
  geo.computeVertexNormals();
  return geo;
}

function LeafSpecimenMesh({ scanning }) {
  const groupRef = useRef(null);
  const ringRef = useRef(null);
  const scanBeamRef = useRef(null);
  const leafGeo = useMemo(() => createLeafGeometry(), []);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(t * 0.65) * 0.38 + t * (scanning ? 0.85 : 0.22);
      groupRef.current.position.y = 0.22 + Math.sin(t * 1.6) * 0.07;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.45;
    }
    if (scanBeamRef.current) {
      scanBeamRef.current.position.y = -0.7 + ((Math.sin(t * (scanning ? 3.2 : 1.5)) + 1) * 0.5) * 1.7;
    }
  });

  return (
    <>
      <ambientLight intensity={1.1} />
      <directionalLight position={[3, 5, 4]} intensity={2.1} color="#fffbe8" />
      <pointLight position={[-2.5, 2, 2.5]} intensity={1.4} color="#76e38f" />
      <pointLight position={[0, -1.5, 1.5]} intensity={1.9} color="#34d399" />

      {/* Leaf Specimen */}
      <group ref={groupRef}>
        <mesh geometry={leafGeo} castShadow>
          <meshPhysicalMaterial
            color="#4da741"
            emissive="#14451f"
            emissiveIntensity={0.28}
            roughness={0.32}
            metalness={0.05}
            clearcoat={0.45}
            clearcoatRoughness={0.25}
          />
        </mesh>
        {/* Central midrib vein */}
        <mesh position={[0, -0.08, 0.04]}>
          <cylinderGeometry args={[0.022, 0.036, 2.2, 12]} />
          <meshStandardMaterial color="#b7e778" emissive="#2f7024" emissiveIntensity={0.3} roughness={0.4} />
        </mesh>
        {/* Stem */}
        <mesh position={[0, -1.25, 0]}>
          <cylinderGeometry args={[0.035, 0.048, 0.46, 12]} />
          <meshStandardMaterial color="#3c8a35" roughness={0.5} />
        </mesh>
      </group>

      {/* Holographic laser scan ring */}
      <mesh ref={scanBeamRef} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.2, 0]}>
        <torusGeometry args={[0.92, scanning ? 0.024 : 0.014, 12, 48]} />
        <meshBasicMaterial color={scanning ? '#34f59d' : '#6ee7b7'} transparent opacity={scanning ? 0.92 : 0.52} />
      </mesh>

      {/* Glowing Botanical Pedestal Base */}
      <group position={[0, -1.25, 0]}>
        <mesh>
          <cylinderGeometry args={[1.38, 1.52, 0.16, 48]} />
          <meshStandardMaterial color="#184329" roughness={0.3} metalness={0.35} />
        </mesh>
        <mesh position={[0, 0.09, 0]}>
          <cylinderGeometry args={[1.18, 1.24, 0.06, 48]} />
          <meshStandardMaterial color="#2a6b41" emissive="#1c5c34" emissiveIntensity={0.65} roughness={0.25} />
        </mesh>
        <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.13, 0]}>
          <torusGeometry args={[1.22, 0.024, 12, 64]} />
          <meshBasicMaterial color="#5ef2a0" transparent opacity={0.85} />
        </mesh>
      </group>
    </>
  );
}

function LeafFallbackIllustration({ scanning }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
      <svg width="146" height="170" viewBox="0 0 160 180" fill="none" style={{ animation: 'floatGentle 4.5s ease-in-out infinite', filter: 'drop-shadow(0 16px 24px rgba(21,59,36,0.28))' }}>
        <defs>
          <linearGradient id="fallbackLeafG" x1="30" y1="10" x2="130" y2="150" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8FD44A" />
            <stop offset="55%" stopColor="#4A9B3F" />
            <stop offset="100%" stopColor="#1D5C2B" />
          </linearGradient>
        </defs>
        <path d="M80 14C116 34 132 76 116 118C107 139 92 146 80 148C68 146 53 139 44 118C28 76 44 34 80 14Z" fill="url(#fallbackLeafG)" />
        <path d="M80 16V165" stroke="#D2F29D" strokeWidth="4" strokeLinecap="round" />
        <path d="M80 48L104 35M80 74L112 58M80 100L106 86M80 48L56 35M80 74L48 58M80 100L54 86" stroke="rgba(232,250,200,0.48)" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <div style={{
        width: 150, height: 22, borderRadius: '50%',
        background: 'radial-gradient(ellipse at center, rgba(61,163,93,0.45) 0%, rgba(21,59,36,0.25) 65%, transparent 100%)',
        border: '1.5px solid rgba(94,242,160,0.55)',
        boxShadow: '0 0 24px rgba(74,222,128,0.4)',
        marginTop: -10,
      }} />
      {scanning && (
        <div style={{
          position: 'absolute', left: '16%', right: '16%', height: 3, borderRadius: 999,
          background: 'linear-gradient(90deg, transparent, #34f59d, transparent)',
          boxShadow: '0 0 14px #34f59d',
          animation: 'scanSweep 1.8s ease-in-out infinite',
        }} />
      )}
    </div>
  );
}

/**
 * 3D Disease Scanner Stage:
 * - When `imageSrc` is passed, shows the real uploaded leaf photo inside a 3D perspective specimen viewport with laser sweep.
 * - Otherwise renders an interactive Three.js 3D rotating leaf on a glowing holographic emerald pedestal.
 */
export default function DiseaseScanner3D({
  imageSrc = null,
  scanning = false,
  badgeTitle = 'Sample Preview',
  badgeSub = 'Ready for AI scan',
  badgeTone = 'healthy',
  height = 240,
  showBadge = true,
}) {
  const isHealthy = badgeTone === 'healthy';

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        height,
        borderRadius: 20,
        overflow: 'hidden',
        background:
          'radial-gradient(circle at 50% 48%, rgba(190, 232, 189, 0.55) 0%, rgba(226, 240, 224, 0.72) 55%, rgba(203, 225, 200, 0.65) 100%)',
        border: '1px solid rgba(31, 81, 50, 0.14)',
        boxShadow: 'inset 0 2px 14px rgba(21, 59, 36, 0.08), 0 12px 26px -12px rgba(21, 59, 36, 0.18)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Subtle circular radial platform aura */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          width: '72%',
          height: '72%',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(94, 212, 130, 0.25) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* HUD Corner Reticle Brackets */}
      {[
        { top: 16, left: 16, borderTop: '2.5px solid rgba(31, 81, 50, 0.55)', borderLeft: '2.5px solid rgba(31, 81, 50, 0.55)', borderTopLeftRadius: 8 },
        { top: 16, right: 16, borderTop: '2.5px solid rgba(31, 81, 50, 0.55)', borderRight: '2.5px solid rgba(31, 81, 50, 0.55)', borderTopRightRadius: 8 },
        { bottom: 16, left: 16, borderBottom: '2.5px solid rgba(31, 81, 50, 0.55)', borderLeft: '2.5px solid rgba(31, 81, 50, 0.55)', borderBottomLeftRadius: 8 },
        { bottom: 16, right: 16, borderBottom: '2.5px solid rgba(31, 81, 50, 0.55)', borderRight: '2.5px solid rgba(31, 81, 50, 0.55)', borderBottomRightRadius: 8 },
      ].map((pos, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: 24,
            height: 24,
            pointerEvents: 'none',
            zIndex: 4,
            ...pos,
          }}
        />
      ))}

      {imageSrc ? (
        <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <img
            src={imageSrc}
            alt="Plant leaf specimen"
            style={{
              maxHeight: '100%',
              maxWidth: '100%',
              objectFit: 'contain',
              borderRadius: 14,
              boxShadow: '0 18px 34px -10px rgba(21,59,36,0.32)',
              transform: 'perspective(900px) rotateX(2deg)',
            }}
          />
          {scanning && (
            <>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(21, 59, 36, 0.22)',
                  backdropFilter: 'blur(1.5px)',
                  zIndex: 3,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: 24,
                  right: 24,
                  height: 3,
                  borderRadius: 999,
                  background: 'linear-gradient(90deg, transparent, #34f59d, #a7f3d0, #34f59d, transparent)',
                  boxShadow: '0 0 18px rgba(52, 245, 157, 0.9)',
                  animation: 'scanSweep 1.6s ease-in-out infinite',
                  zIndex: 5,
                }}
              />
            </>
          )}
        </div>
      ) : (
        <div
          style={{
            width: '100%',
            maxWidth: '100%',
            height: '100%',
            minWidth: 0,
            overflow: 'hidden',
            position: 'relative',
            zIndex: 2,
          }}
        >
          <WebGLErrorBoundary fallback={<LeafFallbackIllustration scanning={scanning} />}>
            <Canvas
              camera={{ position: [0, 0.35, 3.7], fov: 40 }}
              dpr={[1, 1.5]}
              gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
              style={{ width: '100%', maxWidth: '100%', height: '100%', display: 'block', background: 'transparent' }}
            >
              <LeafSpecimenMesh scanning={scanning} />
            </Canvas>
          </WebGLErrorBoundary>
        </div>
      )}

      {/* Floating Glass Status Pill */}
      {showBadge && (
        <div
          style={{
            position: 'absolute',
            right: 14,
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 6,
            background: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(14px)',
            border: '1px solid rgba(255, 255, 255, 0.98)',
            outline: `1px solid ${isHealthy ? 'rgba(46, 139, 78, 0.18)' : 'rgba(214, 69, 69, 0.22)'}`,
            borderRadius: 16,
            padding: '10px 14px',
            boxShadow: '0 14px 28px -8px rgba(21, 59, 36, 0.2)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            maxWidth: 210,
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: isHealthy ? 'rgba(46, 139, 78, 0.14)' : 'rgba(214, 69, 69, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {scanning ? (
              <Sparkles size={15} color="#1F5132" />
            ) : isHealthy ? (
              <CheckCircle2 size={16} color="#2E8B4E" />
            ) : (
              <AlertTriangle size={15} color="#D64545" />
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#162C1E', lineHeight: 1.25 }}>
              {badgeTitle}
            </div>
            <div style={{ fontSize: 11, fontWeight: 600, color: isHealthy ? '#2E8B4E' : '#B42D2D', marginTop: 2 }}>
              {badgeSub}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
