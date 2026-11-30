import { useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneCaptureState } from '../types'

const gumProfile = [
  [0, -1.02], [0.11, -1.015], [0.18, -0.975], [0.28, -0.913], [0.51, -0.795],
  [0.75, -0.60], [0.91, -0.34], [0.98, -0.035], [0.92, 0.28], [0.75, 0.57],
  [0.49, 0.79], [0.22, 0.921], [0, 0.956],
].map(([r, z]) => new THREE.Vector2(r, z))

export function BubbleGum({ skin, inflation, captureRef }: {
  skin: THREE.Mesh
  inflation: MutableRefObject<number>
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
    const target = inflation.current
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
