import { useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import * as THREE from 'three'
import type { BellPerformance } from '../hooks/useServiceBell'
import type { SceneCaptureState } from '../types'

const gumProfile = [
  [0, -1.02], [0.11, -1.015], [0.18, -0.975], [0.28, -0.913], [0.51, -0.795],
  [0.75, -0.60], [0.91, -0.34], [0.98, -0.035], [0.92, 0.28], [0.75, 0.57],
  [0.49, 0.79], [0.22, 0.921], [0, 0.956],
].map(([r, z]) => new THREE.Vector2(r, z))

export function BubbleGum({ skin, inflation, bellPerformanceRef, captureRef }: {
  skin: THREE.Mesh
  inflation: MutableRefObject<number>
  bellPerformanceRef: MutableRefObject<BellPerformance | null>
  captureRef: MutableRefObject<SceneCaptureState>
}) {
  const bubble = useRef<THREE.Mesh>(null)
  const breath = useRef(0)
  const film = useMemo(() => {
    const profile = new THREE.SplineCurve(gumProfile).getPoints(48)
    for (const point of profile) point.x = Math.max(0, point.x)
    const geometry = new THREE.LatheGeometry(profile, 56).rotateX(Math.PI / 2)
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i)
      const fullness = THREE.MathUtils.smoothstep(z, -0.94, 0.40)
      p.setXY(i, p.getX(i) + 0.075 * fullness, p.getY(i) - 0.088 * fullness)
    }
    geometry.computeVertexNormals()
    return geometry
  }, [])
  useEffect(() => () => film.dispose(), [film])
  const lips = useMemo(() => {
    // Find two nearby lip vertices on the normalized sculpt, then read their
    // deformed positions during a puff.
    const position = skin.geometry.attributes.position
    const point = new THREE.Vector3()
    const indices = [[0, -0.585, 0.987], [0, -0.626, 0.973]].map(([x, y, z]) => {
      const target = new THREE.Vector3(x, y, z)
      let bestDistance = Infinity
      let closest = 0
      for (let i = 0; i < position.count; i++) {
        const distance = point.fromBufferAttribute(position, i).distanceToSquared(target)
        if (distance < bestDistance) {
          closest = i
          bestDistance = distance
        }
      }
      return closest
    })
    return { indices, upper: new THREE.Vector3(), lower: new THREE.Vector3() }
  }, [skin])

  useFrame(({ clock }, delta) => {
    if (!bubble.current || captureRef.current.freezePose) return
    const target = bellPerformanceRef.current ? 0 : inflation.current
    const fill = breath.current = THREE.MathUtils.damp(
      breath.current, target, target > breath.current ? 6 : 28, Math.min(0.12, delta),
    )
    bubble.current.visible = fill > 0.06
    if (!bubble.current.visible) return
    skin.getVertexPosition(lips.indices[0], lips.upper)
    skin.getVertexPosition(lips.indices[1], lips.lower)
    const radius = fill * 0.19
    const sway = 0.012 * Math.sin(clock.elapsedTime * 3.6)
    const depth = radius * (0.79 + 0.12 * fill)
    bubble.current.position.copy(lips.upper.lerp(lips.lower, 0.46))
    bubble.current.position.z += depth
    bubble.current.scale.set(radius * (1 + sway), radius * (0.92 - sway), depth)
  })

  return (
    <mesh ref={bubble} name="BubbleGum" geometry={film} visible={false}>
      <meshPhysicalMaterial color="#f18eaa" transmission={0.41} thickness={0.27} roughness={0.23}
        ior={1.38} iridescence={0.09} clearcoat={0.40} clearcoatRoughness={0.24}
        attenuationColor="#fa749b" attenuationDistance={0.52} envMapIntensity={0.82} />
    </mesh>
  )
}

const bellProfile = [
  [0.177, 0.031], [0.196, 0.029], [0.201, 0.038], [0.194, 0.052], [0.174, 0.062],
  [0.163, 0.086], [0.151, 0.122], [0.131, 0.161], [0.104, 0.191], [0.072, 0.211], [0.030, 0.223],
].map(([r, h]) => new THREE.Vector2(r, h))

export function ServiceBell({ performanceRef, onRing, captureRef }: {
  performanceRef: MutableRefObject<BellPerformance | null>
  onRing?: () => void
  captureRef: MutableRefObject<SceneCaptureState>
}) {
  const plunger = useRef<THREE.Group>(null)
  useFrame(() => {
    if (!plunger.current || captureRef.current.freezePose) return
    const time = performanceRef.current?.time() ?? 1
    plunger.current.position.y = 0.226 - 0.026 * Math.sin(Math.PI * THREE.MathUtils.clamp(time / 0.17, 0, 1))
  })

  return (
    <group name="ServiceBell" position={[0.72, -1.02, 0.52]} scale={0.88} onClick={onRing ? (event) => {
      if (event.delta > 5) return
      event.stopPropagation()
      onRing()
    } : undefined}>
      <mesh position={[0, 0.019, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.221, 0.237, 0.038, 64]} />
        <meshPhysicalMaterial color="#49152c" roughness={0.32} clearcoat={0.55} />
      </mesh>
      <mesh position={[0, 0.034, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.216, 0.007, 10, 64]} />
        <meshStandardMaterial color="#c28c51" metalness={0.91} roughness={0.23} />
      </mesh>
      <mesh castShadow>
        <latheGeometry args={[bellProfile, 64]} />
        <meshPhysicalMaterial color="#cfa76a" metalness={0.92} roughness={0.25} clearcoat={0.4} side={THREE.DoubleSide} />
      </mesh>
      <group ref={plunger} name="ServiceBellPlunger" position={[0, 0.226, 0]}>
        <mesh>
          <cylinderGeometry args={[0.018, 0.019, 0.053, 24]} />
          <meshStandardMaterial color="#88623a" metalness={0.9} roughness={0.24} />
        </mesh>
        <mesh position={[0, 0.029, 0]} scale={[0.045, 0.021, 0.045]} castShadow>
          <sphereGeometry args={[1, 32, 16]} />
          <meshPhysicalMaterial color="#e2ba79" metalness={0.89} roughness={0.19} clearcoat={0.35} />
        </mesh>
      </group>
      <ContactShadows position={[0, -0.005, 0]} opacity={0.36} scale={0.70} far={0.38} blur={2.1}
        frames={1} resolution={64} />
    </group>
  )
}
