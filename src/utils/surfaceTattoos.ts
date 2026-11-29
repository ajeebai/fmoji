import * as THREE from 'three'
import type { TattooAnchor, TattooStamp } from '../types'
import { TATTOO_CAPACITY } from './faceArtCanvas'

const MAX_PROJECTIONS = TATTOO_CAPACITY * 2
const TATTOO_WIDTH = 0.24

export const tattooShaderUniforms = `
  uniform sampler2D uTattooMap;
  uniform int uTattooCount;
  uniform vec4 uTattooCenter[${MAX_PROJECTIONS}];
  uniform vec4 uTattooNormal[${MAX_PROJECTIONS}];
  uniform vec4 uTattooTangent[${MAX_PROJECTIONS}];
  uniform float uTattooHighlight[${MAX_PROJECTIONS}];
`

export const tattooShaderColor = `
  for ( int i = 0; i < ${MAX_PROJECTIONS}; i++ ) {
    if ( i >= uTattooCount ) break;
    vec4 center = uTattooCenter[i];
    vec3 offset = vBasisPos - center.xyz;
    if ( dot( offset, offset ) > center.w * center.w * 0.62 ) continue;
    vec4 axis = uTattooNormal[i];
    float depth = abs( dot( offset, axis.xyz ) );
    if ( depth > center.w * 0.48 || dot( normalize( vBasisNormal ), axis.xyz ) < 0.12 ) continue;
    vec4 tangent = uTattooTangent[i];
    vec2 local = vec2( dot( offset, tangent.xyz ) * axis.w,
      dot( offset, cross( axis.xyz, tangent.xyz ) ) ) / center.w;
    if ( max( abs( local.x ), abs( local.y ) ) >= 0.495 ) continue;
    vec2 tile = vec2( mod( tangent.w, 3.0 ), floor( tangent.w / 3.0 ) );
    vec2 uv = ( tile + local + 0.5 ) / vec2( 3.0, 2.0 );
    vec4 ink = texture2D( uTattooMap, uv );
    float mask = 1.0 - smoothstep( center.w * 0.28, center.w * 0.48, depth );
    diffuseColor.rgb = mix( diffuseColor.rgb, ink.rgb, ink.a * mask );
    float dash = step( 0.35, fract( atan( local.y, local.x + 0.0001 ) * 2.4 ) );
    float ring = 1.0 - smoothstep( 0.004, 0.016, abs( length( local ) - 0.405 ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.0, 0.23, 1.0 ),
      mask * dash * ring * uTattooHighlight[i] );
  }
`

export function createTattooUniforms() {
  return {
    uTattooCount: { value: 0 },
    uTattooCenter: { value: Array.from({ length: MAX_PROJECTIONS }, () => new THREE.Vector4()) },
    uTattooNormal: { value: Array.from({ length: MAX_PROJECTIONS }, () => new THREE.Vector4()) },
    uTattooTangent: { value: Array.from({ length: MAX_PROJECTIONS }, () => new THREE.Vector4()) },
    uTattooHighlight: { value: new Float32Array(MAX_PROJECTIONS) },
  }
}

/** Recover neutral-mesh coordinates to keep the tattoo attached through every morph. */
export function surfaceAnchor(hit: THREE.Intersection): TattooAnchor | null {
  const mesh = hit.object as THREE.Mesh
  if (!mesh.isMesh || !hit.face) return null

  const { a, b, c } = hit.face
  const local = mesh.worldToLocal(hit.point.clone())
  const weights = THREE.Triangle.getBarycoord(local,
    mesh.getVertexPosition(a, new THREE.Vector3()),
    mesh.getVertexPosition(b, new THREE.Vector3()),
    mesh.getVertexPosition(c, new THREE.Vector3()),
    new THREE.Vector3()
  )
  if (!weights) return null

  const interpolate = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const vector = new THREE.Vector3()
    return new THREE.Vector3()
      .addScaledVector(vector.fromBufferAttribute(attribute, a), weights.x)
      .addScaledVector(vector.fromBufferAttribute(attribute, b), weights.y)
      .addScaledVector(vector.fromBufferAttribute(attribute, c), weights.z)
  }
  return {
    position: interpolate(mesh.geometry.attributes.position).toArray(),
    normal: interpolate(mesh.geometry.attributes.normal).normalize().toArray(),
  }
}

export function presetTattooAnchor(neutralSkin: THREE.Mesh, { u, v }: TattooStamp) {
  const angle = (u - 0.5) * 2.5
  const outward = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
  const origin = outward.clone().multiplyScalar(4)
  origin.y = v * 1.84 - 0.92
  const [hit] = new THREE.Raycaster(origin, outward.negate()).intersectObject(neutralSkin, false)
  return hit ? surfaceAnchor(hit) : null
}

export function mirrorTattooAnchor(anchor: TattooAnchor): TattooAnchor {
  const [x, y, z] = anchor.position
  const [nx, ny, nz] = anchor.normal
  return { position: [-x, y, z], normal: [-nx, ny, nz] }
}

export function tattooHitDistance(anchor: TattooAnchor, stamp: TattooAnchor) {
  const normalized = new THREE.Vector3(...anchor.normal)
  if (normalized.dot(new THREE.Vector3(...stamp.normal)) < 0.18) return Infinity
  return new THREE.Vector3(...anchor.position).distanceTo(new THREE.Vector3(...stamp.position))
}

export function writeTattooProjection(
  uniforms: ReturnType<typeof createTattooUniforms>,
  stamp: TattooStamp,
  anchor: TattooAnchor,
  tile: number,
  mirror: boolean,
  highlight: number
) {
  const index = uniforms.uTattooCount.value++
  const normal = new THREE.Vector3(...anchor.normal)
  const tangent = new THREE.Vector3().crossVectors(
    Math.abs(normal.y) < 0.94 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, -Math.sign(normal.y)),
    normal
  ).normalize().applyAxisAngle(normal, THREE.MathUtils.degToRad(stamp.rotation) * (mirror ? 1 : -1))
  uniforms.uTattooCenter.value[index].set(...anchor.position, TATTOO_WIDTH * stamp.size)
  uniforms.uTattooNormal.value[index].set(normal.x, normal.y, normal.z, mirror ? -1 : 1)
  uniforms.uTattooTangent.value[index].set(tangent.x, tangent.y, tangent.z, tile)
  uniforms.uTattooHighlight.value[index] = highlight
}
