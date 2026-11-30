import { useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneCaptureState } from '../types'
import { closestSkinVertex } from './propSurface'

export const CHEEK_PULL_DURATION = 3.34
export const HAND_SIDES = [1, -1] as const

export function cheekPull(time: number) {
  return THREE.MathUtils.smoothstep(time, 0.79, 1.48) *
    (1 - THREE.MathUtils.smoothstep(time, 1.92, 2.36))
}

function sculptFinger(points: [number, number, number, number][]) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'catmullrom', 0.38)
  const steps = 36
  const sides = 14
  const frames = curve.computeFrenetFrames(steps, false)
  const profile = new THREE.SplineCurve(points.map((point, i) => new THREE.Vector2(i / (points.length - 1), point[3])))
  const positions: number[] = []
  const indices: number[] = []
  const v = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const center = curve.getPointAt(t)
    const radius = Math.max(0.0002, profile.getPoint(curve.getUtoTmapping(t, 0)).y)
    for (let j = 0; j < sides; j++) {
      const angle = 2 * Math.PI * j / sides
      v.copy(center).addScaledVector(frames.normals[i], radius * Math.cos(angle))
        .addScaledVector(frames.binormals[i], radius * Math.sin(angle))
      positions.push(v.x, v.y, v.z)
      if (i < steps) {
        const a = i * sides + j
        const b = i * sides + (j + 1) % sides
        indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function BorrowedHands({ skin, elapsed, captureRef }: {
  skin: THREE.Mesh
  elapsed: MutableRefObject<number>
  captureRef: MutableRefObject<SceneCaptureState>
}) {
  const hands = useRef<(THREE.Group | null)[]>([])
  const upperDigits = useRef<(THREE.Group | null)[]>([])
  const lowerDigits = useRef<(THREE.Group | null)[]>([])

  const contacts = useMemo(() => HAND_SIDES.map((side) => ({
    upper: closestSkinVertex(skin, [side * 0.432, -0.443, 0.82]),
    lower: closestSkinVertex(skin, [side * 0.432, -0.492, 0.82]),
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
  })), [skin])

  const sculpt = useMemo(() => {
    // Distal pads close toward one another along the two sides of the dimple.
    const index = sculptFinger([
      [0, 0, 0, 0.040], [-0.054, 0.048, 0.010, 0.034], [-0.111, 0.053, 0.018, 0.030],
      [-0.148, 0.025, 0.011, 0.027], [-0.159, 0.004, -0.004, 0.019], [-0.157, -0.006, -0.015, 0],
    ])
    const thumb = sculptFinger([
      [0, 0, 0, 0.044], [-0.051, -0.042, 0.012, 0.037], [-0.108, -0.032, 0.021, 0.032],
      [-0.138, -0.005, 0.008, 0.024], [-0.145, 0.007, -0.007, 0],
    ])
    const curled = [
      sculptFinger([[0.193, 0.025, 0.048, 0.035], [0.148, 0.098, 0.062, 0.032],
        [0.104, 0.116, 0.085, 0.028], [0.082, 0.079, 0.091, 0.018], [0.094, 0.063, 0.089, 0]]),
      sculptFinger([[0.214, 0.020, 0.065, 0.030], [0.185, 0.086, 0.097, 0.030],
        [0.145, 0.091, 0.118, 0.025], [0.135, 0.057, 0.118, 0.015], [0.147, 0.050, 0.112, 0]]),
      sculptFinger([[0.229, 0.002, 0.076, 0.029], [0.217, 0.067, 0.108, 0.025],
        [0.181, 0.068, 0.131, 0.019], [0.172, 0.041, 0.124, 0]]),
    ]
    const porcelain = new THREE.MeshPhysicalMaterial({
      color: '#f5e5cf', roughness: 0.32, clearcoat: 0.39, clearcoatRoughness: 0.3,
    })
    return { index, thumb, curled, porcelain }
  }, [])
  useEffect(() => () => {
    sculpt.index.dispose()
    sculpt.thumb.dispose()
    for (const digit of sculpt.curled) digit.dispose()
    sculpt.porcelain.dispose()
  }, [sculpt])

  useFrame(() => {
    if (captureRef.current.freezePose) return
    HAND_SIDES.forEach((side, i) => {
      const hand = hands.current[i]
      const index = upperDigits.current[i]
      const thumb = lowerDigits.current[i]
      if (!hand || !index || !thumb) return
      const t = elapsed.current - i * 0.07
      hand.visible = t >= 0 && t < CHEEK_PULL_DURATION - 0.07
      if (!hand.visible) return
      const arrive = THREE.MathUtils.smoothstep(t, 0, 0.72)
      const depart = THREE.MathUtils.smoothstep(t, 2.36, CHEEK_PULL_DURATION - 0.07)
      const close = THREE.MathUtils.smoothstep(t, 0.47, 0.79) *
        (1 - THREE.MathUtils.smoothstep(t, 1.96, 2.30))
      const { upper, lower, a, b } = contacts[i]
      skin.getVertexPosition(upper, a)
      skin.getVertexPosition(lower, b)
      const travel = 1 - arrive + depart
      const centerX = (a.x + b.x) / 2
      const centerY = (a.y + b.y) / 2
      const nearZ = Math.max(a.z, b.z)
      hand.position.set(
        centerX + side * (-0.015 + travel * 0.62),
        centerY - 0.21 * travel + 0.018 * Math.sin(travel * Math.PI),
        nearZ + 0.014 + 0.19 * travel,
      )
      hand.rotation.z = side * travel * -0.34
      // Keep both pads on the animated surface, including over asymmetric smiles.
      index.position.set(0.155 + side * (a.x - centerX), a.y - centerY - 0.003 * close, a.z - nearZ + 0.012)
      thumb.position.set(0.141 + side * (b.x - centerX), b.y - centerY + 0.006 * close, b.z - nearZ + 0.018)
      index.rotation.z = -(1 - close) * 0.39
      thumb.rotation.z = (1 - close) * 0.47
    })
  })

  return <group name="BorrowedHands">
    {HAND_SIDES.map((side, i) => (
      <group key={side} name={side > 0 ? 'BorrowedHandLeft' : 'BorrowedHandRight'}
        ref={(node) => { hands.current[i] = node }} visible={false} scale={[side, 1, 1]}>
        <mesh position={[0.191, -0.004, 0.050]} rotation={[0, 0.18, 0.17]} scale={[0.099, 0.082, 0.059]} material={sculpt.porcelain}>
          <sphereGeometry args={[1, 28, 20]} />
        </mesh>
        <group ref={(node) => { upperDigits.current[i] = node }}>
          <mesh geometry={sculpt.index} material={sculpt.porcelain} />
        </group>
        <group ref={(node) => { lowerDigits.current[i] = node }}>
          <mesh geometry={sculpt.thumb} material={sculpt.porcelain} />
        </group>
        {sculpt.curled.map((geometry, digit) => <mesh key={digit} geometry={geometry} material={sculpt.porcelain} />)}
        <group position={[0.278, -0.039, 0.053]} rotation={[0, 0.09, 1.23]}>
          <mesh>
            <latheGeometry args={[[
              [0, -0.057], [0.051, -0.057], [0.060, -0.051], [0.063, -0.037], [0.062, 0.026],
              [0.058, 0.043], [0.043, 0.049], [0, 0.049],
            ].map(([r, y]) => new THREE.Vector2(r, y)), 36]} />
            <meshStandardMaterial color="#456084" roughness={0.83} />
          </mesh>
          {[-0.032, 0.023].map((y) => (
            <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.061, 0.0026, 6, 36]} />
              <meshStandardMaterial color="#a0a9b5" roughness={0.57} />
            </mesh>
          ))}
        </group>
      </group>
    ))}
  </group>
}
