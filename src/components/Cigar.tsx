import { useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneCaptureState } from '../types'
import { closestSkinVertex } from './propSurface'
import type { CigarActing } from './accessoryActing'

const UP = new THREE.Vector3(0, 1, 0)
const LENGTH = 0.29
const SMOKE_PUFFS = 7

function createSmokeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  for (const [x, y, radius] of [[31, 33, 25], [37, 25, 20], [24, 28, 15]]) {
    const gradient = ctx.createRadialGradient(x, y, 3, x, y, radius)
    gradient.addColorStop(0, 'rgba(255,255,255,.50)')
    gradient.addColorStop(0.46, 'rgba(255,255,255,.20)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  }
  return new THREE.CanvasTexture(canvas)
}

export function Cigar({ skin, acting, captureRef }: {
  skin: THREE.Mesh
  acting: MutableRefObject<CigarActing>
  captureRef: MutableRefObject<SceneCaptureState>
}) {
  const root = useRef<THREE.Group>(null)
  const roll = useRef<THREE.Group>(null)
  const smoke = useRef<(THREE.Sprite | null)[]>([])
  const time = useRef(0)
  const corner = useMemo(() => ({
    index: closestSkinVertex(skin, [0.205, -0.608, 0.934]),
    point: new THREE.Vector3(),
  }), [skin])
  const finish = useMemo(() => {
    const rollProfile = [[0, -0.038], [0.014, -0.034], [0.020, -0.017], [0.024, 0.032],
      [0.029, 0.104], [0.033, 0.241], [0.032, 0.272], [0.027, 0.281], [0, 0.281]]
    const roll = new THREE.LatheGeometry(new THREE.SplineCurve(rollProfile.map(
      ([r, y]) => new THREE.Vector2(r, y),
    )).getPoints(54).map((p) => p.setX(Math.max(p.x, 0))), 48)
    const points = Array.from({ length: 121 }, (_, i) => {
      const t = i / 120
      const a = t * Math.PI * 2 * 3.25
      const r = 0.0228 + 0.0113 * Math.sin(t * Math.PI * 0.56)
      return new THREE.Vector3(r * Math.cos(a), -0.012 + t * 0.276, r * Math.sin(a))
    })
    const wrap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 120, 0.00085, 6, false)
    const ash = new THREE.CylinderGeometry(0.025, 0.032, 0.026, 40, 4)
    const positions = ash.attributes.position
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i)
      const z = positions.getZ(i)
      const a = Math.atan2(z, x)
      positions.setY(i, positions.getY(i) + 0.002 * Math.cos(a * 11) + 0.0013 * Math.sin(a * 19))
    }
    ash.computeVertexNormals()
    return { roll, wrap, ash, smoke: createSmokeTexture() }
  }, [])
  useEffect(() => () => {
    finish.roll.dispose()
    finish.wrap.dispose()
    finish.ash.dispose()
    finish.smoke.dispose()
  }, [finish])
  const axis = useMemo(() => new THREE.Vector3(), [])

  useFrame((_, delta) => {
    if (!root.current || !roll.current || captureRef.current.freezePose) return
    const { visible, grip, draw, exhale } = acting.current
    root.current.visible = visible
    if (!root.current.visible) return
    skin.getVertexPosition(corner.index, corner.point)
    root.current.position.copy(corner.point)
    root.current.position.z += 0.019
    // Lift follows the mouth corner as the lips tighten, then falls as they soften.
    axis.set(0.83, -0.29 + 0.072 * grip + 0.21 * draw - 0.035 * exhale, 0.49).normalize()
    roll.current.quaternion.setFromUnitVectors(UP, axis)
    time.current += Math.min(delta, 0.16)
    smoke.current.forEach((wisp, i) => {
      if (!wisp) return
      const age = (time.current * 0.42 + i / SMOKE_PUFFS) % 1
      const curl = Math.sin(age * 5.1 + Math.sin(time.current * 0.39) * 0.5)
      wisp.position.copy(axis).multiplyScalar(LENGTH)
      wisp.position.x += age * (0.020 + 0.13 * curl)
      wisp.position.y += age * 0.43
      wisp.position.z += age * 0.05
      wisp.scale.set(0.030 + age * 0.20, 0.042 + age * 0.24, 1)
      wisp.material.rotation = curl * 0.6
      wisp.material.opacity = (0.27 + 0.28 * exhale) * Math.sin(Math.PI * age) * (1 - age)
    })
  })

  return <group ref={root} name="Cigar" visible={false}>
    <group ref={roll}>
      <mesh geometry={finish.roll}>
        <meshStandardMaterial color="#64361f" roughness={0.75} />
      </mesh>
      <mesh geometry={finish.wrap}>
        <meshStandardMaterial color="#854725" roughness={0.73} />
      </mesh>
      <mesh position={[0, 0.074, 0]}>
        <cylinderGeometry args={[0.0281, 0.0270, 0.029, 40, 1, true]} />
        <meshStandardMaterial color="#252046" roughness={0.52} />
      </mesh>
      {[0.0605, 0.087].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.028, 0.0014, 8, 40]} />
          <meshStandardMaterial color="#dfe1e9" roughness={0.25} metalness={0.68} />
        </mesh>
      ))}
      <mesh position={[0, 0.072, 0.028]} scale={[0.010, 0.009, 0.002]}>
        <sphereGeometry args={[1, 16, 10]} />
        <meshStandardMaterial color="#bbc3dd" roughness={0.38} metalness={0.49} />
      </mesh>
      <mesh position={[0, 0.272, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.0301, 0.0029, 7, 48]} />
        <meshStandardMaterial color="#a34a30" emissive="#d44419" emissiveIntensity={0.26} roughness={0.83} />
      </mesh>
      <mesh position={[0, 0.285, 0]} geometry={finish.ash}>
        <meshStandardMaterial color="#514c4e" roughness={0.98} />
      </mesh>
    </group>
    {Array.from({ length: SMOKE_PUFFS }, (_, i) => (
      <sprite key={i} ref={(node) => { smoke.current[i] = node }}>
        <spriteMaterial map={finish.smoke} color="#d6dbe6" transparent depthWrite={false} opacity={0} />
      </sprite>
    ))}
  </group>
}
