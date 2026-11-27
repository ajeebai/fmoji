import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { AnimeFxType } from '../types'

interface AnimeFxProps {
  fxType: AnimeFxType
  visible: boolean
  triggerCount: number
}

function createStarGeo(outerR = 0.14, innerR = 0.042): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  const pts = 8
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2
    const r = i % 2 === 0 ? outerR : innerR
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 4,
  })
  geo.center()
  return geo
}

function createHeartGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape()
  s.moveTo(0, -0.09)
  s.bezierCurveTo(0.14, 0.01, 0.17, 0.15, 0.075, 0.175)
  s.bezierCurveTo(0.025, 0.185, 0, 0.14, 0, 0.11)
  s.bezierCurveTo(0, 0.14, -0.025, 0.185, -0.075, 0.175)
  s.bezierCurveTo(-0.17, 0.15, -0.14, 0.01, 0, -0.09)
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.026,
    bevelSegments: 5,
  })
  geo.center()
  return geo
}

function createSweatGeo(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 20; i++) {
    const t = i / 20
    const y = (t - 0.35) * 0.26
    const r =
      t < 0.35
        ? Math.sin((t / 0.35) * Math.PI * 0.5) * 0.078
        : Math.pow(1 - (t - 0.35) / 0.65, 1.35) * 0.078
    pts.push(new THREE.Vector2(Math.max(0.001, r), y))
  }
  return new THREE.LatheGeometry(pts, 24)
}

function createAngerBarGeo(): THREE.ExtrudeGeometry {
  // Single L-curved corner of the iconic 4-corner anime anger vein (💢)
  const s = new THREE.Shape()
  s.moveTo(0.016, 0.105)
  s.quadraticCurveTo(0.02, 0.022, 0.105, 0.016)
  s.lineTo(0.105, 0.052)
  s.quadraticCurveTo(0.055, 0.055, 0.052, 0.105)
  s.closePath()
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 3,
  })
  return geo
}

function createZGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape()
  const w = 0.085
  const h = 0.105
  const t = 0.028
  s.moveTo(-w, h)
  s.lineTo(w, h)
  s.lineTo(w, h - t)
  s.lineTo(-w + t * 1.4, -h + t)
  s.lineTo(w, -h + t)
  s.lineTo(w, -h)
  s.lineTo(-w, -h)
  s.lineTo(-w, -h + t)
  s.lineTo(w - t * 1.4, h - t)
  s.lineTo(-w, h - t)
  s.closePath()
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 3,
  })
  geo.center()
  return geo
}

/**
 * High-craft glossy 3D Pixar/anime expression accents that pop in with a crisp
 * one-shot spring overshoot on expression change and settle completely still!
 */
export function AnimeFxProps({ fxType, visible, triggerCount }: AnimeFxProps) {
  const groupRef = useRef<THREE.Group>(null)
  const scaleSpring = useRef({ val: 0, vel: 0 })

  const geos = useMemo(
    () => ({
      starBig: createStarGeo(0.145, 0.044),
      starSmall: createStarGeo(0.085, 0.026),
      heart: createHeartGeo(),
      sweat: createSweatGeo(),
      angerBar: createAngerBarGeo(),
      zBlock: createZGeo(),
    }),
    []
  )

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose())
    }
  }, [geos])

  // Trigger a crisp one-shot pop whenever the active FX changes
  useEffect(() => {
    if (visible && fxType !== 'none') {
      scaleSpring.current.val = 0.01
      scaleSpring.current.vel = 6.5
    }
  }, [fxType, visible, triggerCount])

  useFrame((_, delta) => {
    if (!groupRef.current) return
    const dt = Math.min(delta, 0.035)
    const target = visible && fxType !== 'none' ? 1.0 : 0.0
    const s = scaleSpring.current
    const force = (target - s.val) * 210 - s.vel * 16.5
    s.vel += force * dt
    s.val += s.vel * dt
    const sc = Math.max(0.0001, s.val)
    groupRef.current.scale.setScalar(sc)
    groupRef.current.visible = sc > 0.01
  })

  if (!visible || fxType === 'none') return null

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      {fxType === 'sparkles' && (
        <group position={[0.92, 0.68, 0.32]}>
          <mesh geometry={geos.starBig} rotation={[0, -0.25, 0.14]} castShadow>
            <meshPhysicalMaterial
              color="#ffd447"
              emissive="#ffae00"
              emissiveIntensity={0.22}
              metalness={0.72}
              roughness={0.14}
              clearcoat={1}
            />
          </mesh>
          <mesh
            geometry={geos.starSmall}
            position={[-0.2, 0.22, 0.06]}
            rotation={[0, -0.2, -0.22]}
            castShadow
          >
            <meshPhysicalMaterial
              color="#fff1a8"
              emissive="#ffd23f"
              emissiveIntensity={0.25}
              metalness={0.55}
              roughness={0.12}
              clearcoat={1}
            />
          </mesh>
          <mesh
            geometry={geos.starSmall}
            position={[-1.82, -0.18, 0.12]}
            scale={0.85}
            rotation={[0, 0.3, 0.2]}
            castShadow
          >
            <meshPhysicalMaterial
              color="#ffd447"
              emissive="#ffae00"
              emissiveIntensity={0.2}
              metalness={0.72}
              roughness={0.14}
              clearcoat={1}
            />
          </mesh>
        </group>
      )}

      {fxType === 'heart' && (
        <group position={[-0.86, 0.42, 0.48]} rotation={[0, 0.25, 0.16]}>
          <mesh geometry={geos.heart} castShadow>
            <meshPhysicalMaterial
              color="#ff3366"
              emissive="#ff1a55"
              emissiveIntensity={0.18}
              roughness={0.14}
              clearcoat={1}
              clearcoatRoughness={0.06}
            />
          </mesh>
          <mesh geometry={geos.heart} position={[-0.18, 0.24, -0.06]} scale={0.55} rotation={[0, 0, -0.25]}>
            <meshPhysicalMaterial
              color="#ff7aa2"
              emissive="#ff477e"
              emissiveIntensity={0.14}
              roughness={0.14}
              clearcoat={1}
            />
          </mesh>
        </group>
      )}

      {fxType === 'sweat' && (
        <group position={[0.76, 0.34, 0.62]} rotation={[0.08, -0.35, -0.14]}>
          <mesh geometry={geos.sweat} castShadow>
            <meshPhysicalMaterial
              color="#7dd3fc"
              emissive="#38bdf8"
              emissiveIntensity={0.12}
              roughness={0.05}
              metalness={0.05}
              transmission={0.35}
              clearcoat={1}
              clearcoatRoughness={0.02}
              ior={1.38}
            />
          </mesh>
        </group>
      )}

      {fxType === 'anger' && (
        <group position={[0.64, 0.48, 0.72]} rotation={[0.1, -0.42, 0.12]} scale={0.92}>
          {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((rot, idx) => (
            <mesh key={idx} geometry={geos.angerBar} rotation={[0, 0, rot]} castShadow>
              <meshPhysicalMaterial
                color="#ff2d55"
                emissive="#d90429"
                emissiveIntensity={0.22}
                roughness={0.18}
                clearcoat={0.9}
              />
            </mesh>
          ))}
        </group>
      )}

      {fxType === 'shock' && (
        <group position={[0.88, 0.66, 0.32]} rotation={[0, -0.25, -0.18]}>
          <mesh position={[0, 0.08, 0]} castShadow>
            <capsuleGeometry args={[0.042, 0.16, 8, 16]} />
            <meshPhysicalMaterial
              color="#ff9f1c"
              emissive="#ff6b00"
              emissiveIntensity={0.24}
              roughness={0.16}
              clearcoat={1}
            />
          </mesh>
          <mesh position={[0, -0.11, 0]} castShadow>
            <sphereGeometry args={[0.046, 16, 16]} />
            <meshPhysicalMaterial
              color="#ff9f1c"
              emissive="#ff6b00"
              emissiveIntensity={0.24}
              roughness={0.16}
              clearcoat={1}
            />
          </mesh>
        </group>
      )}

      {fxType === 'zzz' && (
        <group position={[0.82, 0.62, 0.34]} rotation={[0, -0.24, 0]}>
          <mesh geometry={geos.zBlock} position={[-0.14, -0.14, 0.04]} scale={0.65} rotation={[0, 0, -0.14]}>
            <meshPhysicalMaterial color="#a5b4fc" roughness={0.22} clearcoat={0.85} />
          </mesh>
          <mesh geometry={geos.zBlock} position={[0.03, 0.04, 0]} scale={0.88} rotation={[0, 0, 0.1]}>
            <meshPhysicalMaterial color="#818cf8" roughness={0.2} clearcoat={0.85} />
          </mesh>
          <mesh geometry={geos.zBlock} position={[0.24, 0.24, -0.04]} scale={1.12} rotation={[0, 0, -0.08]}>
            <meshPhysicalMaterial color="#6366f1" roughness={0.18} clearcoat={0.9} />
          </mesh>
        </group>
      )}
    </group>
  )
}
