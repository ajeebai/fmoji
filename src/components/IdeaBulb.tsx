import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneCaptureState } from '../types'

export function IdeaBulb({ captureRef, notice }: {
  captureRef: React.MutableRefObject<SceneCaptureState>
  notice: React.MutableRefObject<number>
}) {
  const lamp = useRef<THREE.Group>(null)
  const ceramic = useRef<THREE.MeshPhysicalMaterial>(null)
  const light = useRef<THREE.PointLight>(null)
  const rays = useRef<THREE.Group>(null)
  const clock = useRef(0)
  const shapes = useMemo(() => {
    const profile = [[0,-0.082], [0.060,-0.082], [0.067,-0.047], [0.091,-0.005], [0.124,0.036],
      [0.135,0.093], [0.113,0.157], [0.061,0.195], [0,0.209]]
    const shell = new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([r,y]) => new THREE.Vector2(r,y)))
      .getPoints(44).map((p) => p.setX(Math.max(p.x, 0))), 48)
    const filament = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 75 }, (_, i) => {
      const t = i / 74
      const a = t * Math.PI * 2 * 8
      return new THREE.Vector3(-0.048 + 0.096*t, 0.072 + 0.014 * Math.sin(a) + 0.028 * Math.sin(t * Math.PI), 0.013 * Math.cos(a))
    })), 74, 0.0028, 6, false)
    return { shell, filament }
  }, [])
  useEffect(() => () => { shapes.shell.dispose(); shapes.filament.dispose() }, [shapes])

  useFrame((_, delta) => {
    if (!lamp.current || !ceramic.current || !light.current || !rays.current || captureRef.current.freezePose) return
    const t = clock.current += Math.min(0.12, delta)
    const cycle = t % 7.8
    const strike = THREE.MathUtils.smoothstep(cycle, 0.19, 0.63)
    const pulse = strike * (1 - THREE.MathUtils.smoothstep(cycle, 1.5, 2.18))
    notice.current = pulse
    const bright = 0.17 + (0.39 + 0.22 * pulse) * strike
    ceramic.current.emissiveIntensity = bright
    light.current.intensity = 0.85 * bright
    lamp.current.position.set(0.96 + 0.026 * Math.sin(t * 1.8), 0.68 + 0.029 * Math.sin(t * 2.7) + pulse * 0.042, 0.58)
    lamp.current.rotation.set(-0.06, -0.3, -0.24 + 0.075 * Math.sin(t * 2.7))
    rays.current.scale.setScalar(0.80 + 0.22 * pulse)
    rays.current.visible = pulse > 0.17
  }, -2)
  useEffect(() => () => { notice.current = 0 }, [notice])

  return (
    <group ref={lamp} name="IdeaBulb" position={[0.96, 0.68, 0.58]}>
      <pointLight ref={light} position={[-0.07, 0.06, 0.02]} color="#ffcd73" distance={1.1} decay={2} intensity={0} />
      <mesh geometry={shapes.shell}>
        <meshPhysicalMaterial ref={ceramic} color="#fff5b6" emissive="#ffa630" emissiveIntensity={0.22}
          roughness={0.145} transmission={0.68} thickness={0.085} ior={1.43} clearcoat={0.78} />
      </mesh>
      <mesh geometry={shapes.filament}><meshBasicMaterial color="#fff5a4" toneMapped={false} /></mesh>
      {[-0.05, 0.05].map((x) => (
        <mesh key={x} position={[x * 0.75,-0.005,0]} rotation={[0,0,-x * 2.4]}>
          <cylinderGeometry args={[0.0026, 0.0034, 0.165, 8]} />
          <meshStandardMaterial color="#7c5f38" metalness={0.56} roughness={0.42} />
        </mesh>
      ))}
      <mesh position={[0,-0.111,0]}>
        <cylinderGeometry args={[0.062,0.045,0.073,36]} />
        <meshPhysicalMaterial color="#aab4c1" metalness={0.9} roughness={0.24} />
      </mesh>
      {[-0.136,-0.119,-0.102,-0.085].map((y, i) => (
        <mesh key={y} position={[0,y,0]} rotation={[Math.PI/2,0,0]}>
          <torusGeometry args={[0.046 + i*0.0046,0.0048,8,36]} />
          <meshStandardMaterial color="#ced6e0" metalness={0.90} roughness={0.25} />
        </mesh>
      ))}
      <group ref={rays} position={[0,0.075,0.015]}>
        {[-1.22,-0.60,0,0.64,1.27].map((angle) => (
          <group key={angle} rotation={[0,0,angle]}>
            <mesh position={[0,0.206,0]}>
              <capsuleGeometry args={[0.0076,0.046,5,9]} />
              <meshBasicMaterial color="#ffbf4d" toneMapped={false} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}
