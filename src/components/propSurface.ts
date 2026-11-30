import * as THREE from 'three'

export function closestSkinVertex(skin: THREE.Mesh, coordinates: [number, number, number]) {
  const position = skin.geometry.attributes.position
  const target = new THREE.Vector3(...coordinates)
  const point = new THREE.Vector3()
  let closest = 0
  let distance = Infinity
  for (let i = 0; i < position.count; i++) {
    const next = point.fromBufferAttribute(position, i).distanceToSquared(target)
    if (next < distance) {
      closest = i
      distance = next
    }
  }
  return closest
}
