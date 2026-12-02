import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneCaptureState } from '../types'

const { smoothstep } = THREE.MathUtils
const JETS = 18
const SPARKS = 36
const jetOutlines = [
  [[-.29, 0], [-.42, .17], [-.28,.39], [-.34,.52], [-.13,.77], [-.17,.88],
    [.065,1.37], [.115,.93], [.255,.74], [.182,.53], [.33,.38], [.245,.06]],
  [[-.25,0], [-.31,.15], [-.13,.32], [-.22,.49], [-.05,.72], [.015,1.05],
    [.17,.69], [.13,.54], [.31,.36], [.24,.235], [.37,.07]],
  [[-.32,0], [-.39,.16], [-.25,.34], [-.20,.59], [.035,.82], [.14,1.49],
    [.16,1.04], [.28,.83], [.19,.66], [.31,.46], [.20,.18], [.255,0]],
]

const glowVertex = `
  varying vec2 vGlow;
  void main() {
    vGlow = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
  }
`
const glowFragment = `
  uniform float charge;
  varying vec2 vGlow;
  void main() {
    vec2 p = (vGlow - vec2(0.5,0.44)) * 2.0;
    float radius = length(p * vec2(1.04,0.86));
    float glow = exp(-pow((radius - 0.61)/0.19, 2.0)) *
      smoothstep(-0.86,-0.52,p.y) * (1.0 - smoothstep(0.87,1.0, max(abs(p.x), p.y)));
    gl_FragColor = vec4(1.0, 0.45, 0.025, glow * charge * 0.37);
    #include <colorspace_fragment>
  }
`

function flameBlade(outline: number[][]) {
  const shape = new THREE.Shape()
  outline.forEach(([x,y], i) => i === 0 ? shape.moveTo(x,y) : shape.lineTo(x,y))
  shape.closePath()
  const mesh = new THREE.ShapeGeometry(shape)
  const position = mesh.attributes.position
  const tint = new Float32Array(position.count * 4)
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    const x = position.getX(i) * (0.33 + 0.67 * smoothstep(y, 0, 0.28))
    position.setXYZ(i, x, y, 0.055 * y * y - 0.045 * Math.abs(x))
    tint.set([1, 1, 1, smoothstep(y, 0.018, 0.31)], i * 4)
  }
  mesh.setAttribute('color', new THREE.BufferAttribute(tint, 4))
  return mesh
}

function forkedArc(index: number) {
  const paths: THREE.Vector3[][] = [[]]
  const base = index * Math.PI * 2 / 10
  const parity = index % 2 ? -1 : 1
  const low = [-0.78, -0.52, -0.19, 0.26][index % 4]
  for (let j = 0; j < 9; j++) {
    const t = j / 8
    const zig = j % 2 ? 0.11 : -0.075
    const angle = base + parity * (0.52 * t + zig + 0.049 * Math.sin(j * 10 + index))
    const radius = 1.12 + 0.085 * Math.sin(Math.PI * t) + zig * 0.62
    const y = low + t * (0.65 + 0.21 * (index % 3)) + 0.055 * Math.cos(j * 4)
    paths[0].push(new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius))
  }
  const root = paths[0][3]
  const side = new THREE.Vector3(Math.sin(base), 0, Math.cos(base))
  const tangent = new THREE.Vector3(Math.cos(base), 0, -Math.sin(base))
  paths.push([
    root,
    root.clone().addScaledVector(side, 0.069).addScaledVector(tangent, -0.092 * parity),
    root.clone().addScaledVector(side, 0.14).addScaledVector(tangent, -0.045 * parity).add(new THREE.Vector3(0, 0.086, 0)),
    root.clone().addScaledVector(side, 0.19).addScaledVector(tangent, -0.19 * parity).add(new THREE.Vector3(0, 0.21, 0)),
  ])
  return paths.map((path, branch) => {
    const curve = new THREE.CurvePath<THREE.Vector3>()
    for (let i = 1; i < path.length; i++) curve.add(new THREE.LineCurve3(path[i - 1], path[i]))
    return [new THREE.TubeGeometry(curve, 32, branch ? 0.0078 : 0.0124, 6),
      new THREE.TubeGeometry(curve, 32, branch ? 0.0035 : 0.0060, 6)]
  })
}

export function PowerAura({ captureRef }: { captureRef: React.MutableRefObject<SceneCaptureState> }) {
  const haze = useRef<THREE.Mesh>(null)
  const jets = useRef<THREE.Group>(null)
  const bolts = useRef<THREE.Group>(null)
  const particles = useRef<THREE.InstancedMesh>(null)
  const light = useRef<THREE.PointLight>(null)
  const time = useRef(0)
  const art = useMemo(() => ({
    glow: { charge: { value: 0 } },
    blades: jetOutlines.map(flameBlade),
    arcs: Array.from({ length: 10 }, (_, i) => forkedArc(i)),
    view: new THREE.Vector3(),
    cameraAt: new THREE.Vector3(),
    ember: new THREE.Object3D(),
  }), [])
  useEffect(() => () => [...art.blades, ...art.arcs.flat(2)].forEach((shape) => shape.dispose()), [art])

  useFrame(({ camera }, delta) => {
    if (captureRef.current.freezePose || !jets.current || !bolts.current || !particles.current || !light.current || !haze.current) return
    const t = time.current += Math.min(0.11, delta)
    const reach = smoothstep(t, 0.06, 0.56)
    art.glow.charge.value = reach
    light.current.intensity = reach * (4.2 + 0.52 * Math.sin(t * 9))
    camera.getWorldDirection(art.view)
    haze.current.quaternion.copy(camera.quaternion)
    haze.current.position.copy(art.view.multiplyScalar(0.57))
    camera.getWorldPosition(art.cameraAt)
    const cameraBearing = Math.atan2(art.cameraAt.x, art.cameraAt.z)

    jets.current.children.forEach((node, i) => {
      const u = (t * (1.35 + 0.091 * (i % 4)) + i * 0.381) % 1
      const out = smoothstep(u, 0.0, 0.24) * (1 - smoothstep(u, 0.72, 1))
      const angle = i * Math.PI * 2 / JETS - 0.14 * u
      const facing = Math.cos(angle - cameraBearing)
      const radius = 0.89 + (i % 4) * 0.066 + 0.10 * u
      const maskFace = 1 - 0.985 * smoothstep(facing, 0.17, 0.70)
      const pulse = out * maskFace * reach
      node.visible = pulse > 0.018
      if (!node.visible) return
      node.position.set(Math.sin(angle) * radius, -1.01 + (0.52 + (i % 4) * 0.06) * u, Math.cos(angle) * radius)
      node.rotation.set(0.09 + 0.09*u, angle + (i % 2 ? 0.49 : -0.49), 0.26 + 0.29*u)
      node.scale.set((0.46 + 0.31*out) * (i % 3 === 0 ? 1.27 : 1),
        (0.54 + 0.81*u) * (i % 3 === 0 ? 1.32 : 1), 1)
      node.children.forEach((layer, n) => {
        const mesh = layer as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
        mesh.material.opacity = pulse * [0.91,0.96,1][n]
      })
    })

    bolts.current.children.forEach((node, i) => {
      const clock = t * (2.06 + 0.184 * (i % 4)) + i * 0.251
      const phase = clock % 1
      node.rotation.y = Math.floor(clock) * (i % 2 ? 0.55 : -0.78)
      node.visible = reach > 0.37 && (phase < 0.22 || phase > 0.29 && phase < 0.385)
      node.position.y = 0.055 * Math.cos(t * 7 + i)
    })

    for (let i = 0; i < SPARKS; i++) {
      const falloff = (t * (0.83 + (i % 6) * 0.074) + i * 0.285) % 1
      const a = i * 2.39996 + 0.22 * falloff
      const r = 0.94 + (i % 6) * 0.056 + falloff * 0.13
      art.ember.position.set(Math.sin(a) * r, -1.02 + 2.38 * falloff, Math.cos(a) * r)
      const alpha = reach * (1 - falloff) * smoothstep(falloff, 0.02, 0.19)
      art.ember.scale.set(alpha, alpha * (4.0 + (i % 3) * 1.2), alpha)
      art.ember.rotation.set(0.11, a, 0.23)
      art.ember.updateMatrix()
      particles.current.setMatrixAt(i, art.ember.matrix)
    }
    particles.current.instanceMatrix.needsUpdate = true
  })

  return (
    <group name="SuperSaiyanAura">
      <pointLight ref={light} position={[0, 0.12, -0.59]} color="#ffac42" intensity={0} distance={3.4} decay={2} />
      <mesh ref={haze} renderOrder={0}>
        <planeGeometry args={[3.06,3.13]} />
        <shaderMaterial vertexShader={glowVertex} fragmentShader={glowFragment} uniforms={art.glow}
          transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={jets} name="RisingEnergyBlades">
        {Array.from({length: JETS}, (_, i) => (
          <group key={i} visible={false}>
            {['#ff9309','#ffdf38','#fffac8'].map((color, layer) => (
              <mesh key={color} geometry={art.blades[i % art.blades.length]} renderOrder={layer + 1}
                position={[0,layer * 0.031,layer * 0.017]} scale={[1 - layer * 0.228,1 - layer * 0.098,1]}>
                <meshBasicMaterial color={color} transparent vertexColors depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
      <group ref={bolts} name="ForkedElectricArcs">
        {art.arcs.map((paths, i) => (
          <group key={i} visible={false}>
            {paths.map(([outer, inner], k) => <group key={k}>
              <mesh geometry={outer} renderOrder={4}>
                <meshBasicMaterial color="#3280ff" transparent opacity={0.77} depthWrite={false} toneMapped={false} />
              </mesh>
              <mesh geometry={inner} renderOrder={5}>
                <meshBasicMaterial color="#e9f7ff" transparent depthWrite={false} toneMapped={false} />
              </mesh>
            </group>)}
          </group>
        ))}
      </group>
      <instancedMesh ref={particles} args={[undefined, undefined, SPARKS]} frustumCulled={false}>
        <octahedronGeometry args={[0.012,0]} />
        <meshBasicMaterial color="#ffc34b" toneMapped={false} />
      </instancedMesh>
    </group>
  )
}
