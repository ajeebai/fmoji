// Regenerate the wardrobe strip from the actual model and expression library.
// Start Vite, then run node scripts/render-expressions.mjs http://127.0.0.1:5174
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'

const browser = await chromium.launch({ args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 920, height: 540 } })
  await page.route('**/src/components/MemojiScene.tsx*', async route => {
    const response = await route.fetch()
    const source = await response.text()
    await route.fulfill({ response, body: source.replace('shadows: true,', 'onCreated: state => window.sceneState = state, shadows: true,') })
  })
  page.on('pageerror', console.error)
  page.setDefaultTimeout(100000)
  await page.goto(process.argv[2] || 'http://127.0.0.1:5173')
  await page.waitForFunction(() => window.sceneState?.scene.getObjectByName('FetumojiHead_1'))
  const icons = await page.evaluate(async () => {
    const { EXPRESSION_PRESETS } = await import('/src/presets.ts')
    const { scene, camera, gl } = window.sceneState
    const rig = scene.getObjectByName('FetumojiRig')
    scene.getObjectByName('StudioContactShadow').visible = false
    gl.setSize(216, 216, false)
    camera.aspect = 1
    camera.position.set(0, -0.20, 3.84)
    camera.lookAt(0, -0.20, 0)
    camera.zoom = 1
    camera.updateProjectionMatrix()
    return EXPRESSION_PRESETS.map(({ id, head, shapes }) => {
      rig.rotation.set(head.pitch ?? 0, head.yaw ?? 0, head.roll ?? 0)
      const travel = (shapes.jawOpen ?? 0) * 0.12
      scene.getObjectByName('MouthCavityBackdrop').position.set(0, -travel, -travel)
      rig.traverse(mesh => {
        if (!mesh.morphTargetDictionary) return
        for (const [key, index] of Object.entries(mesh.morphTargetDictionary)) {
          mesh.morphTargetInfluences[index] = shapes[key] ?? (key === 'speechSeal' && id === 'neutral' ? 0.74 : 0)
        }
      })
      for (const name of ['EyeLeft', 'EyeRight']) {
        const eye = scene.getObjectByName(name)
        eye.rotation.set(-(head.gazeY ?? 0) * 0.22, (head.gazeX ?? 0) * 0.28, 0)
      }
      gl.render(scene, camera)
      return [id, gl.domElement.toDataURL('image/webp', 0.94).split(',')[1]]
    })
  })
  await mkdir('public/expressions', { recursive: true })
  for (const [id, data] of icons) {
    await writeFile('public/expressions/' + id + '.webp', Buffer.from(data, 'base64'))
  }
} finally {
  await browser.close()
}
