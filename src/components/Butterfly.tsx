import { useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneCaptureState } from '../types'
import type { ButterflyActing } from './accessoryActing'

const WING_BOUNDS = { width: 0.155, bottom: -0.108, height: 0.244 }
const FLIGHT_DURATION = 9.6
const FLIGHT = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.74, 0.38, 1.20),
  new THREE.Vector3(-0.57, 0.29, 1.41),
  new THREE.Vector3(-0.23, 0.62, 1.24),
  new THREE.Vector3(0.40, 0.48, 1.29),
  new THREE.Vector3(0.49, 0.25, 1.48),
  new THREE.Vector3(-0.01, 0.40, 1.51),
], true)

function createWings() {
  const fore = new THREE.Shape()
  fore.moveTo(0.004, 0.004)
  fore.bezierCurveTo(0.027, 0.063, 0.088, 0.127, 0.143, 0.132)
  fore.bezierCurveTo(0.161, 0.131, 0.151, 0.089, 0.140, 0.061)
  fore.bezierCurveTo(0.128, 0.028, 0.101, 0.008, 0.068, -0.014)
  fore.bezierCurveTo(0.045, -0.029, 0.017, -0.016, 0.004, 0.004)
  const hind = new THREE.Shape()
  hind.moveTo(0.005, 0)
  hind.bezierCurveTo(0.041, 0.034, 0.104, 0.005, 0.112, -0.030)
  hind.bezierCurveTo(0.114, -0.042, 0.111, -0.054, 0.097, -0.060)
  hind.bezierCurveTo(0.099, -0.069, 0.094, -0.077, 0.081, -0.078)
  hind.bezierCurveTo(0.076, -0.085, 0.073, -0.090, 0.068, -0.106)
  hind.bezierCurveTo(0.063, -0.110, 0.060, -0.099, 0.057, -0.086)
  hind.bezierCurveTo(0.048, -0.089, 0.036, -0.085, 0.028, -0.074)
  hind.bezierCurveTo(0.014, -0.055, 0.006, -0.025, 0.005, 0)

  const size = 384
  function paintWing(shape: THREE.Shape, upper: boolean) {
    const geometry = new THREE.ShapeGeometry(shape, 18)
    const uv = geometry.attributes.uv
    const p = geometry.attributes.position
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, p.getX(i) / WING_BOUNDS.width, (p.getY(i) - WING_BOUNDS.bottom) / WING_BOUNDS.height)
      p.setZ(i, 0.005 * Math.sin(p.getX(i) / WING_BOUNDS.width * Math.PI))
    }
    geometry.computeVertexNormals()

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const toX = (x: number) => x / WING_BOUNDS.width * size
    const toY = (y: number) => (1 - (y - WING_BOUNDS.bottom) / WING_BOUNDS.height) * size
    const margin = shape.getPoints(36)
    ctx.beginPath()
    margin.forEach(({ x, y }, i) => {
      if (i === 0) ctx.moveTo(toX(x), toY(y))
      else ctx.lineTo(toX(x), toY(y))
    })
    ctx.closePath()

    const enamel = ctx.createRadialGradient(
      toX(upper ? 0.041 : 0.039), toY(upper ? 0.040 : -0.031), 5,
      toX(upper ? 0.055 : 0.068), toY(upper ? 0.061 : -0.044), upper ? 215 : 156,
    )
    enamel.addColorStop(0, '#e6fcff')
    enamel.addColorStop(0.22, '#78f0e5')
    enamel.addColorStop(0.54, '#39a7e9')
    enamel.addColorStop(0.82, '#46459b')
    enamel.addColorStop(1, '#211b3b')
    ctx.fillStyle = enamel
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.strokeStyle = '#221b3c'
    ctx.lineWidth = upper ? 21 : 16
    ctx.stroke()

    const veins = upper
      ? [[0.132, 0.115], [0.143, 0.085], [0.129, 0.055], [0.113, 0.025], [0.082, 0.003]]
      : [[0.107, -0.036], [0.094, -0.065], [0.069, -0.093], [0.043, -0.075]]
    for (const [x, y] of veins) {
      ctx.beginPath()
      ctx.moveTo(toX(0.021), toY(0))
      ctx.quadraticCurveTo(toX(x * 0.53), toY(y * 0.22 + 0.014), toX(x), toY(y))
      ctx.strokeStyle = '#20365399'
      ctx.lineWidth = 2.5
      ctx.stroke()
    }
    const spots = upper
      ? [[0.136, 0.114, 3.2], [0.137, 0.097, 4], [0.134, 0.079, 3.5],
        [0.127, 0.062, 3.1], [0.119, 0.048, 2.4], [0.109, 0.035, 2.2]]
      : [[0.105, -0.041, 2.7], [0.095, -0.057, 3.6], [0.083, -0.069, 3.4],
        [0.065, -0.080, 2.7], [0.049, -0.080, 2.4], [0.038, -0.073, 2.3]]
    for (const [x, y, radius] of spots) {
      ctx.beginPath()
      ctx.ellipse(toX(x), toY(y), radius * 1.3, radius, -0.24, 0, Math.PI * 2)
      ctx.fillStyle = '#e8f4dc'
      ctx.fill()
    }
    for (let i = 0; i < 1900; i++) {
      const x = (i * 167.43) % size
      const y = (i * 81.27) % size
      ctx.fillStyle = i % 2 === 0 ? '#d9ffff30' : '#20234629'
      ctx.fillRect(x, y, 1.8, 1)
    }
    ctx.restore()
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    return { geometry, texture }
  }
  return { fore: paintWing(fore, true), hind: paintWing(hind, false) }
}

export function Butterfly({ acting, captureRef }: {
  acting: MutableRefObject<ButterflyActing>
  captureRef: MutableRefObject<SceneCaptureState>
}) {
  const root = useRef<THREE.Group>(null)
  const left = useRef<THREE.Group>(null)
  const right = useRef<THREE.Group>(null)
  const time = useRef(0)
  const wings = useMemo(createWings, [])
  const antennae = useMemo(() => [-1, 1].map((side) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(side * 0.005, 0.046, 0.002),
      new THREE.Vector3(side * 0.006, 0.068, 0.001),
      new THREE.Vector3(side * 0.027, 0.080, 0.006),
    )
    return new THREE.TubeGeometry(curve, 16, 0.00145, 5)
  }), [])
  useEffect(() => () => {
    for (const wing of Object.values(wings)) {
      wing.geometry.dispose()
      wing.texture.dispose()
    }
    antennae.forEach((antenna) => antenna.dispose())
  }, [wings, antennae])

  useFrame((_, delta) => {
    if (!root.current || !left.current || !right.current || captureRef.current.freezePose) return
    time.current += Math.min(delta, 0.16)
    const t = time.current
    const lap = t % FLIGHT_DURATION
    const phase = lap / FLIGHT_DURATION * Math.PI * 2
    FLIGHT.getPoint((phase - 0.42 * Math.sin(phase)) / (2 * Math.PI), root.current.position)
    root.current.position.y += 0.021 * Math.sin(t * 5.0)
    root.current.position.x += 0.016 * Math.sin(t * 4.3 + 0.6)
    root.current.rotation.set(-0.25 + 0.17 * Math.sin(phase), -0.31 * Math.cos(phase), -0.41 * Math.sin(phase + 0.9))
    acting.current.position.copy(root.current.position)
    acting.current.attention = THREE.MathUtils.smoothstep(t, 0.14, 0.78) *
      (0.16 + 0.84 * THREE.MathUtils.smoothstep(lap, 0.08, 1.10) * (1 - THREE.MathUtils.smoothstep(lap, 5.95, 7.34)))
    const flap = 0.56 + 0.52 * Math.sin(t * 36 + 1.35 * Math.sin(t * 3.3))
    left.current.rotation.y = flap
    right.current.rotation.y = -flap
  }, -2)

  return <group ref={root} name="Butterfly" position={[-0.74, 0.38, 1.20]}>
    {[left, right].map((ref, i) => (
      <group ref={ref} key={i} scale={[i === 0 ? 1 : -1, 1, 1]} name={i === 0 ? 'ButterflyWingLeft' : 'ButterflyWingRight'}>
        {Object.entries(wings).map(([name, wing]) => (
          <mesh key={name} geometry={wing.geometry} position-z={name === 'fore' ? 0.005 : 0}>
            <meshPhysicalMaterial map={wing.texture} side={THREE.DoubleSide} roughness={0.54}
              iridescence={0.35} iridescenceIOR={1.36} iridescenceThicknessRange={[180, 310]}
              emissive="#233965" emissiveIntensity={0.12} />
          </mesh>
        ))}
      </group>
    ))}
    <mesh scale={[0.008, 0.047, 0.007]}>
      <sphereGeometry args={[1, 16, 12]} />
      <meshStandardMaterial color="#23304c" roughness={0.57} />
    </mesh>
    <mesh position={[0, 0.039, 0.001]} scale={[0.009, 0.011, 0.008]}>
      <sphereGeometry args={[1, 16, 12]} />
      <meshStandardMaterial color="#263e59" roughness={0.5} />
    </mesh>
    {antennae.map((geometry, i) => (
      <mesh key={i} geometry={geometry}>
        <meshStandardMaterial color="#26334c" roughness={0.6} />
      </mesh>
    ))}
  </group>
}
