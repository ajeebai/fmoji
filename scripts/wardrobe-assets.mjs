// Split the Blender export without decompressing or requantizing the meshes.
// Keep anchors, pivots, custom attributes and sparse morph data byte-for-byte.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

function splitWardrobe(file) {
  const end = 20 + file.readUInt32LE(12)
  const source = JSON.parse(file.toString('utf8', 20, end))
  const binary = file.subarray(end + 8)
  const root = source.nodes[source.scenes[source.scene].nodes[0]]
  if (root.name !== 'AccessoriesRoot' || source.images || source.skins || source.animations) {
    throw new Error('Expected one unskinned, untextured AccessoriesRoot from Blender')
  }

  return root.children.map(child => {
    const name = source.nodes[child].name
    const doc = { ...source, nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [] }
    const parts = []
    let offset = 0
    // Remap each source index once, including shared vertex buffers and materials.
    function collect(table, transform) {
      const indices = new Map()
      return id => {
        if (indices.has(id)) return indices.get(id)
        const entry = structuredClone(source[table][id])
        const index = doc[table].push(entry) - 1
        indices.set(id, index)
        transform?.(entry)
        return index
      }
    }
    const view = collect('bufferViews', entry => {
      const start = entry.byteOffset ?? 0
      const pad = (4 - entry.byteLength % 4) % 4
      parts.push(binary.subarray(start, start + entry.byteLength), Buffer.alloc(pad))
      entry.byteOffset = offset
      offset += entry.byteLength + pad
    })
    const accessor = collect('accessors', entry => {
      if (entry.bufferView !== undefined) entry.bufferView = view(entry.bufferView)
      if (entry.sparse) {
        for (const part of [entry.sparse.indices, entry.sparse.values]) part.bufferView = view(part.bufferView)
      }
    })
    const material = collect('materials')
    const mesh = collect('meshes', entry => {
      for (const p of entry.primitives) {
        for (const attributes of [p.attributes, ...p.targets ?? []]) {
          for (const key of Object.keys(attributes)) attributes[key] = accessor(attributes[key])
        }
        if (p.indices !== undefined) p.indices = accessor(p.indices)
        if (p.material !== undefined) p.material = material(p.material)
        const compressed = p.extensions?.KHR_draco_mesh_compression
        if (compressed) compressed.bufferView = view(compressed.bufferView)
      }
    })
    const node = collect('nodes', entry => {
      if (entry.children) entry.children = entry.children.map(node)
      if (entry.mesh !== undefined) entry.mesh = mesh(entry.mesh)
    })
    doc.scenes = [{ nodes: [0] }]
    doc.scene = 0
    doc.nodes.push({ ...root, children: [] })
    doc.nodes[0].children.push(node(child))
    doc.buffers = [{ byteLength: offset }]

    const json = Buffer.from(JSON.stringify(doc))
    const length = (json.length + 3) & ~3
    const header = Buffer.alloc(20 + length + 8, 0x20)
    header.write('glTF')
    header.writeUInt32LE(2, 4)
    header.writeUInt32LE(header.length + offset, 8)
    header.writeUInt32LE(length, 12)
    header.write('JSON', 16)
    json.copy(header, 20)
    header.writeUInt32LE(offset, 20 + length)
    header.write('BIN\0', 24 + length)
    const data = Buffer.concat([header, ...parts])
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 12)
    return { name, path: '/models/gear/' + name + '-' + hash + '.glb', data }
  })
}

export function wardrobeAssets() {
  const pieces = splitWardrobe(readFileSync(new URL('../public/models/fetumoji_accessories.glb', import.meta.url)))
  const paths = Object.fromEntries(pieces.map(({ name, path }) => [name, path]))
  return {
    name: 'wardrobe-assets',
    config: () => ({ define: { __GEAR_URLS__: JSON.stringify(paths) } }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const piece = pieces.find(({ path }) => path === req.url)
        if (!piece) return next()
        res.setHeader('Content-Type', 'model/gltf-binary')
        res.end(piece.data)
      })
    },
    generateBundle() {
      for (const { path, data } of pieces) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: data })
      }
    },
  }
}
