import { devices, expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { RootState } from '@react-three/fiber'
import type { Mesh } from 'three'
import { fileURLToPath } from 'node:url'

declare global {
  interface Window {
    studioTest: RootState
    testFace: boolean
    testCameraDenied: boolean
    capturedStill?: { morph: number; cameraX: number }
    greetingAudio?: HTMLMediaElement
  }
}

async function instrumentScene(page: Page) {
  // Read render state in tests without exposing it in the shipped app.
  await page.route('**/src/components/MemojiScene.tsx*', async (route) => {
    const response = await route.fetch()
    const source = await response.text()
    expect(source).toContain('shadows: true,')
    await route.fulfill({
      response,
      body: source.replace('shadows: true,', 'onCreated: (state) => window.studioTest = state, shadows: true,'),
    })
  })
  await page.route('**/src/components/FetumojiModel.tsx*', async (route) => {
    const response = await route.fetch()
    const source = await response.text()
    expect(source).toContain('const blinkTimerRef = useRef(3.2);')
    await route.fulfill({
      response,
      body: source.replace('const blinkTimerRef = useRef(3.2);', 'const blinkTimerRef = useRef(Infinity);'),
    })
  })
}

async function waitForModel(page: Page) {
  await page.waitForFunction(() => window.studioTest?.scene.getObjectByName('FetumojiHead_1'))
}

async function chooseView(page: Page, view: 'Front' | 'Back') {
  await page.getByRole('button', { name: view, exact: true }).click()
  await page.waitForFunction((name) => {
    const { x, z } = window.studioTest.camera.position
    return name === 'Back' ? z < -4.40 && Math.abs(x - 1.5) < 0.06 : z > 4.60 && Math.abs(x) < 0.04
  }, view)
}

async function choosePose(page: Page, name: string, jawOpen: number) {
  await page.getByRole('button', { name, exact: true }).click()
  await page.waitForFunction((target) => {
    const mesh = window.studioTest.scene.getObjectByName('FetumojiHead_1') as Mesh
    const morph = mesh.morphTargetDictionary!.jawOpen
    return Math.abs(mesh.morphTargetInfluences![morph] - target) < 0.012
  }, jawOpen)
}

test('saved looks restore layered accessories, backgrounds, custom poses and tattoos', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  await page.getByRole('button', { name: 'Eyewear', exact: true }).click()
  for (const label of ['Apple Round', 'Band-Aid', 'Face Gems']) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
  await page.waitForFunction(() => ['Acc_GlassesRound', 'Acc_NosePatch', 'Acc_FaceGems'].every(
    (name) => window.studioTest.scene.getObjectByName(name)?.visible
  ))

  await expect(page.getByRole('button', { name: 'Studio', exact: true })).toHaveCount(0)
  await page.getByRole('group', { name: 'Background colors' }).getByRole('button', { name: 'Plum', exact: true }).click()

  await page.getByRole('button', { name: 'Tattoos', exact: true }).click()
  await page.getByTitle('Add Star tattoo', { exact: true }).click()
  await page.getByRole('button', { name: 'Face', exact: true }).click()
  await page.getByRole('slider', { name: 'Jaw Open' }).fill('0.46')
  await expect(page.getByText('Custom expression', { exact: true })).toBeVisible()
  // Saving remains available while a tool other than Outfits is open.
  await page.getByRole('button', { name: 'Save look', exact: true }).click()
  await page.getByRole('textbox', { name: 'Look name' }).fill('Golden detail')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Saved looks', exact: true })).toBeVisible()
  await page.reload()
  await waitForModel(page)
  await expect(page.getByText('Custom expression', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Outfits', exact: true }).click()
  await page.getByRole('button', { name: 'Pure', exact: true }).click()
  await page.getByRole('button', { name: 'Saved looks', exact: true }).click()
  await page.getByRole('button', { name: 'Golden detail', exact: true }).click()
  await page.getByRole('button', { name: 'Face', exact: true }).click()
  await expect(page.getByRole('slider', { name: 'Jaw Open' })).toHaveValue('0.46')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('fetumoji.studio')!))
  expect(stored.current.config).toMatchObject({
    eyewear: 'round', nosePatch: true, faceGems: true, bgColor: '#66516f', tattoos: [{ kind: 'star' }],
  })

  const secondTab = await page.context().newPage()
  try {
    await secondTab.route('**/second-tab', (route) => route.fulfill({ contentType: 'text/html', body: '<html></html>' }))
    await secondTab.goto(new URL('/second-tab', page.url()).href)
    await secondTab.evaluate((look) => {
      localStorage.setItem('fetumoji.look.second%20tab', JSON.stringify({ name: 'Second tab', look }))
    }, stored.current)
    await page.getByRole('button', { name: 'Outfits', exact: true }).click()
    await page.getByRole('button', { name: 'Saved looks', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Second tab', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Saved looks', exact: true }).press('Escape')
    await page.getByRole('button', { name: 'Neutral', exact: true }).click()
    expect(await secondTab.evaluate(() => Boolean(localStorage.getItem('fetumoji.look.second%20tab')))).toBe(true)
  } finally {
    await secondTab.close()
  }
})

test('exports capture the displayed pose, record a turntable and report a lost context', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  await page.getByRole('button', { name: 'Export formats', exact: true }).click()
  const ready = page.waitForEvent('download')
  await page.getByRole('button', { name: /Transparent PNG/ }).evaluate((button) => {
    const { gl, scene, camera } = window.studioTest
    const mesh = scene.getObjectByName('FetumojiHead_1') as Mesh
    const jaw = mesh.morphTargetDictionary!.jawOpen
    mesh.morphTargetInfluences![jaw] = 0.37
    camera.position.x = 1.2
    const render = gl.render.bind(gl)
    gl.render = (currentScene, currentCamera) => {
      if (gl.getPixelRatio() === 2 && !window.capturedStill) {
        window.capturedStill = { morph: mesh.morphTargetInfluences![jaw], cameraX: currentCamera.position.x }
      }
      render(currentScene, currentCamera)
    }
    requestAnimationFrame(() => {
      mesh.morphTargetInfluences![jaw] = 0.81
      camera.position.x = 0.42
    })
    const exportButton = button as HTMLButtonElement
    exportButton.click()
  })
  await ready
  expect(await page.evaluate(() => window.capturedStill)).toEqual({ morph: 0.37, cameraX: 1.2 })

  await page.getByRole('button', { name: 'Export formats', exact: true }).click()
  const [video] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: /360° Turntable Video/ }).click(),
  ])
  expect(video.suggestedFilename()).toMatch(/\.(webm|mp4)$/)
  await expect(page.getByText('Saved 360° turntable video', { exact: true })).toBeVisible()

  await page.evaluate(() => { window.studioTest.gl.getContext().isContextLost = () => true })
  await page.getByRole('button', { name: 'Export formats', exact: true }).click()
  await page.getByRole('button', { name: /Transparent PNG/ }).click()
  await expect(page.getByText('The studio lost its graphics connection.', { exact: false })).toBeVisible()
})

test('live camera recovers from denied permission, waits, tracks and recenters', async ({ page }) => {
  await instrumentScene(page)
  await page.addInitScript(() => {
    window.testCameraDenied = true
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        if (window.testCameraDenied) throw new DOMException('Permission denied', 'NotAllowedError')
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 32
        const ctx = canvas.getContext('2d')!
        const stream = canvas.captureStream(8)
        const timer = setInterval(() => {
          if (stream.getVideoTracks()[0].readyState === 'ended') clearInterval(timer)
          ctx.fillStyle = Math.random() > 0.5 ? '#aaa' : '#fff'
          ctx.fillRect(0, 0, 32, 32)
        }, 70)
        return stream
      },
    })
  })
  await page.route('**/node_modules/.vite/deps/@mediapipe_tasks-vision.js*', async (route) => {
    await route.fulfill({
      contentType: 'text/javascript',
      body: `
        export const FilesetResolver = { forVisionTasks: async () => ({}) };
        export const FaceLandmarker = {
          createFromOptions: async () => ({
            close() {},
            detectForVideo() {
              return window.testFace ? {
                faceBlendshapes: [{ categories: [{ categoryName: 'jawOpen', score: 0.65 }] }]
              } : {};
            }
          })
        };
      `,
    })
  })
  await page.goto('/')
  await waitForModel(page)
  await page.getByRole('button', { name: 'Live Camera', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Camera permission denied')
  await page.evaluate(() => { window.testCameraDenied = false })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Waiting for a face', { exact: true })).toBeVisible()
  await page.evaluate(() => { window.testFace = true })
  await expect(page.getByText('Tracking face', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Recenter', exact: true }).click()
  await page.waitForFunction(() => Math.abs(window.studioTest.camera.position.x) < 0.06)
  await page.evaluate(() => { window.testFace = false })
  await expect(page.getByText('Waiting for a face', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Stop live camera' }).click()
  await expect(page.getByRole('button', { name: 'Live Camera', exact: true })).toBeVisible()
})

test('visual regressions for the face, rear beanie and Instagram export', async ({ page }) => {
  await page.route('**/src/components/AnimeFxProps.tsx*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'export function AnimeFxProps() { return null }' }),
  )
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  await page.getByRole('button', { name: 'Outfits', exact: true }).click()
  await chooseView(page, 'Front')
  const stage = (await page.getByRole('main', { name: 'Avatar preview' }).boundingBox())!
  const clip = { x: Math.ceil(stage.x), y: 43, width: Math.floor(stage.width), height: 650 }
  const screenshots = {
    clip,
    stylePath: fileURLToPath(new URL('./visual-snapshot.css', import.meta.url)),
    maxDiffPixelRatio: 0.009,
    threshold: 0.18,
  }
  await choosePose(page, 'Neutral', 0)
  await expect(page).toHaveScreenshot('neutral.png', screenshots)
  const tongueReach = () => page.evaluate(() => {
    const tip = (name: string) => {
      const mesh = window.studioTest.scene.getObjectByName(name) as Mesh
      const point = mesh.position.clone()
      let front = -Infinity
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        front = Math.max(front, mesh.getVertexPosition(i, point).z)
      }
      return front
    }
    return tip('Tongue') - tip('TeethLower')
  })
  await choosePose(page, 'Laugh', 0.86)
  await expect.poll(tongueReach).toBeLessThan(0)
  await expect(page).toHaveScreenshot('laugh.png', screenshots)
  await choosePose(page, 'Cheeky', 0.66)
  await expect.poll(tongueReach).toBeGreaterThan(0.16)
  await expect(page).toHaveScreenshot('cheeky.png', screenshots)
  await choosePose(page, 'Neutral', 0)
  await page.getByRole('button', { name: 'Headwear', exact: true }).click()
  await page.getByRole('button', { name: 'Knit Beanie', exact: true }).click()
  await chooseView(page, 'Back')
  await expect(page).toHaveScreenshot('rear-beanie.png', screenshots)

  const backgrounds = page.getByRole('group', { name: 'Background colors' })
  await backgrounds.getByRole('button', { name: 'Midnight', exact: true }).click()
  await page.evaluate(() => {
    const { camera, controls } = window.studioTest.get()
    const orbit = controls as unknown as import('three-stdlib').OrbitControls
    orbit.target.set(0, 0.33, 0)
    camera.position.set(2.66, 0.31, -1.50)
    orbit.update()
  })
  await expect(page).toHaveScreenshot('beanie-crest-seam.png', screenshots)
  await page.getByRole('button', { name: 'Sailor Cap', exact: true }).click()
  await expect(page).toHaveScreenshot('sailor-cap-crest-seam.png', screenshots)
  await backgrounds.getByRole('button', { name: 'Studio White', exact: true }).click()
  await page.evaluate(() => {
    const orbit = window.studioTest.get().controls as unknown as import('three-stdlib').OrbitControls
    orbit.target.set(0, -0.22, 0)
    orbit.update()
  })
  await page.getByRole('button', { name: 'None', exact: true }).click()
  await page.getByRole('button', { name: 'Outfits', exact: true }).click()
  await chooseView(page, 'Front')

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const bounds = await page.locator('#instagram-pfp-frame').boundingBox()
  expect(bounds).not.toBeNull()
  const frame = bounds!
  await page.waitForFunction(() => (window.studioTest.camera as import('three').PerspectiveCamera).view?.enabled)
  await expect(page).toHaveScreenshot('instagram-preview.png', {
    clip: { x: Math.ceil(frame.x), y: Math.ceil(frame.y), width: Math.floor(frame.width) - 1, height: Math.floor(frame.height) - 1 },
    animations: 'disabled', maxDiffPixelRatio: 0.012, threshold: 0.2,
  })
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Save 1080px' }).click(),
  ])
  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream!) chunks.push(chunk)
  const png = Buffer.concat(chunks)
  expect(png.readUInt32BE(16)).toBe(1080)
  expect(png.readUInt32BE(20)).toBe(1080)
  expect(png).toMatchSnapshot('instagram-export.png', { maxDiffPixelRatio: 0.009, threshold: 0.18 })
})

for (const device of ['iPhone 13', 'Pixel 7'] as const) {
  test(`${device} phone layout and profile preview`, async ({ browser, baseURL }) => {
    const page = await browser.newPage(devices[device])
    try {
      await instrumentScene(page)
      await page.goto(baseURL!)
      await waitForModel(page)
      const toolbarFits = await page.locator('header').evaluate((header) =>
        [...header.querySelectorAll('button, select')].filter((el) => (el as HTMLElement).offsetWidth)
          .every((el) => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth)
      )
      expect(toolbarFits).toBe(true)
      const touch = await page.context().newCDPSession(page)
      const sendTouches = (
        type: 'touchStart' | 'touchMove' | 'touchEnd',
        touchPoints: { x: number; y: number; id: number }[]
      ) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
      if (device === 'iPhone 13') {
        await choosePose(page, 'Happy', 0.5)
        await page.getByRole('button', { name: 'Tattoos', exact: true }).click()
        await page.getByTitle('Add Star tattoo', { exact: true }).click()
        await page.waitForFunction(() => {
          const scene = window.studioTest.get()
          return scene.internal.interaction.some((object) => object.name === 'Scene' &&
            !!(object as { __r3f?: { handlers?: { onPointerDown?: unknown } } }).__r3f?.handlers?.onPointerDown)
        })
        const cameraBefore = await page.evaluate(() => window.studioTest.camera.position.toArray())
        const start = await page.evaluate(() => {
          const { scene, camera, gl } = window.studioTest
          const skin = scene.getObjectByName('FetumojiHead_1') as Mesh
          const point = skin.localToWorld(skin.position.clone().set(0, -0.33, 0.94)).project(camera)
          const view = gl.domElement.getBoundingClientRect()
          return { x: view.left + view.width * (point.x + 1) / 2, y: view.top + view.height * (1 - point.y) / 2, id: 1 }
        })
        await sendTouches('touchStart', [start])
        await sendTouches('touchMove', [{ x: start.x + 30, y: start.y + 22, id: 1 }])
        await sendTouches('touchMove', [{ x: start.x + 47, y: start.y + 28, id: 1 }])
        await sendTouches('touchEnd', [])
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('fetumoji.studio')!)
          .current.config.tattoos[0]?.anchor, undefined, { timeout: 5_000 })
        const cameraAfter = await page.evaluate(() => window.studioTest.camera.position.toArray())
        expect(cameraAfter.every((value, index) => Math.abs(value - cameraBefore[index]) < 0.02)).toBe(true)
        await page.getByRole('button', { name: 'Outfits', exact: true }).click()
      }

      await page.getByRole('button', { name: 'Export', exact: true }).click()
          const circle = await page.locator('#instagram-pfp-frame').boundingBox()
      expect(circle?.width).toBeGreaterThan(200)
      await expect(page.getByRole('button', { name: 'Save 1080px' })).toBeVisible()
      if (device === 'iPhone 13') {
        const frame = circle!
        const y = frame.y + frame.height * 0.38
        const left = frame.x + frame.width * 0.35
        const right = frame.x + frame.width * 0.65
        const radius = await page.evaluate(() => window.studioTest.camera.position.length())
        await sendTouches('touchStart', [{ x: left, y, id: 1 }, { x: right, y, id: 2 }])
        await sendTouches('touchMove', [{ x: left - 20, y, id: 1 }, { x: right + 20, y, id: 2 }])
        await sendTouches('touchMove', [{ x: left - 45, y, id: 1 }, { x: right + 45, y, id: 2 }])
        await sendTouches('touchEnd', [])
        await page.waitForFunction((before) => window.studioTest.camera.position.length() < before - 0.1, radius)
      }
    } finally {
      await page.close()
    }
  })
}

test('crafted accessories layer and the knit binding can be recolored', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  await page.getByRole('button', { name: 'Eyewear', exact: true }).click()
  await page.getByRole('button', { name: 'Browline Frames', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Browline Frames', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.studio-tile img').first()).toBeVisible()
  await page.waitForFunction(() => {
    const frame = window.studioTest.scene.getObjectByName('Acc_Browline')
    return frame?.visible && frame.position.z > 0.005
  })
  const frameZ = () => page.evaluate(() => window.studioTest.scene.getObjectByName('Acc_Browline')!.position.z)
  const rest = await frameZ()
  await page.getByRole('button', { name: 'Band-Aid', exact: true }).click()
  await page.getByRole('button', { name: 'Enamel Brow Bar', exact: true }).click()
  await page.getByRole('button', { name: 'Silver', exact: true }).click()
  await page.waitForFunction((previous) => {
    const { scene } = window.studioTest
    return scene.getObjectByName('Acc_NosePatch')?.visible && scene.getObjectByName('Acc_BrowBar')?.visible &&
      scene.getObjectByName('Acc_Browline')!.position.z > previous + 0.004
  }, rest)

  await page.getByRole('button', { name: 'Jewelry', exact: true }).click()
  await page.getByRole('button', { name: 'Double-Rail Cuffs', exact: true }).click()
  const readHeadShape = () => page.evaluate(() => {
    const head = window.studioTest.scene.getObjectByName('FetumojiHead_1') as Mesh
    const point = head.position.clone()
    const vertices = []
    const count = head.geometry.attributes.position.count
    for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 128))) {
      vertices.push(head.getVertexPosition(i, point).toArray())
    }
    return { vertices, weights: head.morphTargetInfluences?.slice() }
  })
  const bareHead = await readHeadShape()
  await page.getByRole('button', { name: 'Headwear', exact: true }).click()
  await page.getByRole('button', { name: 'Knit Beanie', exact: true }).click()
  await page.getByRole('button', { name: 'Knit binding', exact: true }).click()
  await page.getByRole('textbox', { name: 'Knit binding hex' }).fill('#65729c')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Knit binding' })).toBeHidden()
  await page.waitForFunction(() => {
    const { scene } = window.studioTest
    let trim = ''
    scene.getObjectByName('CrestBeanie')?.traverse((object) => {
      const mesh = object as Mesh<import('three').BufferGeometry, import('three').MeshPhysicalMaterial>
      if (mesh.material?.name === 'AccBeanieBinding') trim = mesh.material.color.getHexString()
    })
    return scene.getObjectByName('Acc_EarCuffs')?.visible && scene.getObjectByName('Acc_Beanie')?.visible &&
      trim === '65729c'
  })

  const hattedHead = await readHeadShape()
  const maxChange = (before: number[], after: number[]) =>
    Math.max(...before.map((value, i) => Math.abs(value - after[i])))
  expect(maxChange(bareHead.vertices.flat(), hattedHead.vertices.flat())).toBeLessThan(0.00001)
  expect(maxChange(bareHead.weights!, hattedHead.weights!)).toBeLessThan(0.00001)

  await page.reload()
  await waitForModel(page)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('fetumoji.studio')!).current.config)
  expect(stored).toMatchObject({ eyewear: 'browline', browBar: true, hardwareFinish: 'silver', earrings: 'earCuffs',
    headwear: 'beanie', beanieTrimColor: '#65729c' })
})

test('Borrowed Hands grip, stretch and release the cheeks, then replay', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  const pick = (name: string) => page.getByRole('button', { name, exact: true })
  await pick('Accessories').click()
  await pick('Borrowed Hands').click()
  const waitForGrip = () => page.waitForFunction(() => {
    const { scene } = window.studioTest
    const head = scene.getObjectByName('FetumojiHead_1') as Mesh
    const weights = head.morphTargetInfluences!
    const channels = head.morphTargetDictionary!
    return weights[channels.cheekPullLeft] > 0.75 && weights[channels.cheekPullRight] > 0.75 &&
      scene.getObjectByName('BorrowedHandLeft')?.visible && scene.getObjectByName('BorrowedHandRight')?.visible
  })
  const waitForRelease = () => page.waitForFunction(() => {
    const { scene } = window.studioTest
    const head = scene.getObjectByName('FetumojiHead_1') as Mesh
    return head.morphTargetInfluences![head.morphTargetDictionary!.cheekPullLeft] === 0 &&
      head.morphTargetInfluences![head.morphTargetDictionary!.cheekPullRight] === 0 &&
      scene.getObjectByName('BorrowedHandLeft')?.visible === false &&
      scene.getObjectByName('BorrowedHandRight')?.visible === false
  })
  await waitForGrip()
  await waitForRelease()
  await pick('Pull cheeks').click()
  await waitForGrip()
  await waitForRelease()

  await pick('Cigar').click()
  await page.waitForFunction(() => window.studioTest.scene.getObjectByName('Cigar')?.visible)
  await pick('Butterfly').click()
  await page.waitForFunction(() => {
    const { scene } = window.studioTest
    const butterfly = scene.getObjectByName('Butterfly')
    const wing = scene.getObjectByName('ButterflyWingLeft')
    return butterfly && butterfly.position.y > 0.52 && wing && Math.abs(wing.rotation.y) > 0.6
  })
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('fetumoji.studio')!).current.config)
  expect(stored).toMatchObject({ borrowedHands: true, cigar: true, butterfly: true })
})

test('Y2K Pods migrate to Jewelry and layer with hats, glasses and earrings', async ({ page }) => {
  await instrumentScene(page)
  await page.addInitScript(() => {
    if (!localStorage.getItem('fetumoji.studio')) {
      localStorage.setItem('fetumoji.studio', JSON.stringify({
        version: 1, current: { config: { headwear: 'headphones', headwearColor: '#c6dbed' } },
      }))
    }
  })
  await page.goto('/')
  await waitForModel(page)
  const pick = (name: string) => page.getByRole('button', { name, exact: true })
  await pick('Headwear').click()
  await expect(pick('Y2K Pods')).toHaveCount(0)
  await pick('Knit Beanie').click()
  await pick('Jewelry').click()
  await expect(pick('Y2K Pods')).toHaveAttribute('aria-pressed', 'true')
  await expect(pick('Earbud color')).toBeVisible()
  await pick('Y2K Pods').click()
  await page.waitForFunction(() => window.studioTest.scene.getObjectByName('Acc_Headphones')?.visible === false)
  await pick('Y2K Pods').click()
  await pick('Eyewear').click()
  await pick('Aviator').click()
  await pick('Jewelry').click()
  await pick('Chrome Hoops').click()
  await page.waitForFunction(() => {
    const { scene } = window.studioTest
    const headphones = scene.getObjectByName('Acc_Headphones')
    if (!headphones?.visible || !scene.getObjectByName('Acc_Pilot')?.visible || !scene.getObjectByName('Acc_Beanie')?.visible ||
        !scene.getObjectByName('Acc_EarHoops')?.visible) return false
    return ['L', 'R'].every((side) => {
      let translucent = false
      headphones.getObjectByName(`Y2KPod${side}Shell`)?.traverseVisible((object) => {
        const mesh = object as Mesh<import('three').BufferGeometry, import('three').MeshPhysicalMaterial>
        const material = mesh.material
        if (material?.name === 'AccPodShell' && material.transmission > 0.2 && material.color.getHexString() === 'c6dbed') {
          translucent = true
        }
      })
      return translucent && headphones.getObjectByName(`Y2KPod${side}StemInlay`)
    })
  })
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('fetumoji.studio')!).current.config)
  expect(stored).toMatchObject({ headwear: 'beanie', earbuds: true, earbudColor: '#c6dbed', earrings: 'hoops', eyewear: 'pilot' })

  await pick('Double-Rail Cuffs').click()
  await page.waitForFunction(() => ['Acc_EarCuffs', 'Acc_Headphones'].every(
    (name) => window.studioTest.scene.getObjectByName(name)?.visible,
  ))
})

test('chrome hardware, the wind-up key and Accessories persist with saved looks', async ({ page }) => {
  await instrumentScene(page)
  await page.addInitScript(() => {
    if (!localStorage.getItem('fetumoji.studio')) {
      localStorage.setItem('fetumoji.studio', JSON.stringify({
        version: 1, current: { config: { earrings: 'studs', hardwareFinish: 'gold', serviceBell: true } },
      }))
    }
  })
  await page.goto('/')
  await waitForModel(page)
  const pick = (name: string) => page.getByRole('button', { name, exact: true })
  await pick('Jewelry').click()
  await expect(pick('Chrome Studs')).toHaveAttribute('aria-pressed', 'true')
  await expect(pick('Silver')).toHaveAttribute('aria-pressed', 'true')
  await page.waitForFunction(() => {
    const studs = window.studioTest.scene.getObjectByName('Acc_EarStuds')
    const mesh = studs?.children[0] as Mesh<import('three').BufferGeometry, import('three').MeshPhysicalMaterial>
    return studs?.visible && mesh.material.name === 'AccHardware' &&
      mesh.material.color.getHexString() === 'dce4ee' && mesh.material.metalness > 0.95
  })

  await pick('Headwear').click()
  await pick('Wind-up Key').click()
  await page.waitForFunction(() => {
    const { camera, scene } = window.studioTest
    return camera.position.z < -4.3 && scene.getObjectByName('Acc_WindUpKey')?.visible &&
      (scene.getObjectByName('WindUpKeyPivot')?.rotation.z ?? 0) > 1.45
  })
  await pick('Neutral').click()
  await page.waitForFunction(() => (window.studioTest.scene.getObjectByName('WindUpKeyPivot')?.rotation.z ?? 0) > 2.9)

  await chooseView(page, 'Front')
  await pick('Accessories').click()
  await expect(pick('Service Bell')).toHaveCount(0)
  await pick('Bubble Gum').click()
  await page.waitForFunction(() => {
    const gum = window.studioTest.scene.getObjectByName('BubbleGum')
    return gum?.visible && gum.scale.x > 0.16 && gum.position.z > 1.10
  })
  await pick('Ear Trumpet').click()
  await page.waitForFunction(() => window.studioTest.scene.getObjectByName('Acc_EarTrumpet')?.visible)
  await page.reload()
  await waitForModel(page)
  await pick('Accessories').click()
  await expect(pick('Bubble Gum')).toHaveAttribute('aria-pressed', 'true')
  await expect(pick('Ear Trumpet')).toHaveAttribute('aria-pressed', 'true')
  const current = await page.evaluate(() => JSON.parse(localStorage.getItem('fetumoji.studio')!).current.config)
  expect(current).not.toHaveProperty('serviceBell')
})

test('the greeting leads with gaze, unfolds the trumpet while listening and settles after speech', async ({ page }) => {
  await instrumentScene(page)
  await page.addInitScript(() => {
    localStorage.setItem('fetumoji.studio', JSON.stringify({
      version: 1, current: { config: { earTrumpet: true, cigar: true } },
    }))
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (!this.src.endsWith('/speech/greeting-performance.wav')) return play.call(this)
      return play.call(this).then(() => {
        this.pause()
        this.currentTime = 0.55
        window.greetingAudio = this
      })
    }
  })
  await page.goto('/')
  await waitForModel(page)
  const pick = (name: string) => page.getByRole('button', { name, exact: true })
  await page.waitForFunction(() => window.studioTest.scene.getObjectByName('Cigar')?.visible)
  await pick('Speech').click()
  await pick('Mute audio').click()
  await pick('Play greeting').click()
  const frame = () => page.evaluate(() => {
    const { scene } = window.studioTest
    const skin = scene.getObjectByName('FetumojiHead_1') as Mesh
    const morph = (name: string) => skin.morphTargetInfluences![skin.morphTargetDictionary![name]]
    return {
      gaze: scene.getObjectByName('EyeLeft')!.rotation.y,
      yaw: scene.getObjectByName('FetumojiRig')!.rotation.y,
      trumpet: scene.getObjectByName('EarTrumpetPivot')!.rotation.z,
      jaw: morph('jawOpen'),
      seal: morph('speechSeal'),
      curve: morph('eyeBlinkLeftCurve'),
      muted: window.greetingAudio?.muted,
      cigarVisible: scene.getObjectByName('Cigar')!.visible,
    }
  })
  const seek = (time: number) => page.evaluate((t) => { window.greetingAudio!.currentTime = t }, time)
  await expect.poll(async () => (await frame()).muted).toBe(true)
  await expect.poll(async () => (await frame()).gaze).toBeGreaterThan(0.04)
  await expect.poll(async () => Math.abs((await frame()).yaw)).toBeLessThan(0.04)
  await seek(0.952)
  await expect.poll(async () => (await frame()).curve).toBeGreaterThan(0.4)
  await seek(1.30)
  await expect.poll(async () => (await frame()).trumpet).toBeGreaterThan(0.72)
  await seek(1.94)
  await expect.poll(async () => (await frame()).jaw).toBeGreaterThan(0.055)
  await expect.poll(async () => (await frame()).cigarVisible).toBe(false)
  await pick('Mute audio').click()
  await expect.poll(async () => (await frame()).muted).toBe(false)
  await seek(2.30)
  await expect.poll(async () => (await frame()).jaw).toBeGreaterThan(0.15)
  await expect.poll(async () => (await frame()).trumpet).toBeLessThan(0.15)
  await seek(4.94)
  await expect.poll(async () => (await frame()).seal).toBeGreaterThan(0.73)
  await expect.poll(async () => (await frame()).jaw).toBeLessThan(0.02)
  await pick('Stop greeting').click()
  await expect(pick('Play greeting')).toBeEnabled()
  await expect.poll(async () => (await frame()).cigarVisible).toBe(true)
})

test('speech follows audio time, including closures, lip contact, seeking and stop', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  await page.getByRole('button', { name: 'Speech', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Play speech', exact: true })).toBeEnabled()
  const speech = page.getByRole('slider', { name: 'Speech position', exact: true })
  await expect(speech).toBeEnabled()

  const morph = (name: string, minimum: number, maximum = 1.06, objectName = 'FetumojiHead_1') => page.waitForFunction(([key, lo, hi, object]) => {
    const mesh = window.studioTest.scene.getObjectByName(object) as Mesh
    const weight = mesh.morphTargetInfluences![mesh.morphTargetDictionary![key]]
    return weight >= lo && weight <= hi
  }, [name, minimum, maximum, objectName] as const)

  await page.getByRole('button', { name: 'Sleepy', exact: true }).click()
  await morph('eyeSleepyLeft', 0.85)
  await expect(page.getByLabel('Speech sample').locator('option')).toHaveCount(12)
  await speech.fill('0.61')
  await morph('eyeSleepyLeft', 0, 0.04)
  await page.waitForFunction(() => (window.studioTest.scene.getObjectByName('EyeLeft')?.rotation.y ?? 0) > 0.05)
  await speech.fill('1.37')
  await morph('eyeBlinkLeft', 0.75)
  await speech.fill('1.77')
  await page.waitForFunction(() => (window.studioTest.scene.getObjectByName('EyeLeft')?.rotation.y ?? 0) < -0.045)

  await speech.fill('0.14')
  await morph('speechSeal', 0.99)
  await morph('jawOpen', 0, 0.025)
  await speech.fill('1.01')
  await morph('speechBite', 0.96)
  await morph('speechSeal', 0, 0.025)

  await page.locator('audio').evaluate((audio) => { audio.playbackRate = 0.5 })
  await page.getByRole('button', { name: 'Play speech', exact: true }).click()
  await page.waitForFunction(() => {
    const audio = document.querySelector('audio')
    return audio && !audio.paused && audio.currentTime > 1.02
  })
  await page.getByRole('button', { name: 'Pause speech', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Play speech', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Stop speech', exact: true }).click()
  await expect(speech).toHaveValue('0')
  await morph('speechBite', 0, 0.025)
  await morph('eyeSleepyLeft', 0.85)
  await page.getByRole('button', { name: 'M / B / P', exact: true }).click()
  await morph('speechSeal', 0.99)
  await page.getByRole('button', { name: 'TH', exact: true }).click()
  await morph('speechTongue', 0.81, 0.84, 'Tongue')
  await morph('jawOpen', 0.23, 0.25)

  await page.getByRole('button', { name: 'Play speech', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause speech', exact: true })).toBeVisible()
  const audio = await page.locator('audio').elementHandle()
  await page.getByRole('button', { name: 'Headwear', exact: true }).click()
  expect(await audio.evaluate((element) => element.paused)).toBe(true)
})


test('the expanded wardrobe equips real catalog pieces and separates a face tap from orbit drag', async ({ page }) => {
  await instrumentScene(page)
  await page.addInitScript(() => {
    localStorage.setItem('fetumoji.studio', JSON.stringify({ version: 1, current: { config: {
      headwear: 'bucketHat', lighting: 'noir', makeup: 'cyberChrome', makeupColor: '#00ffff', lipGloss: 1,
    } } }))
  })
  await page.goto('/')
  await waitForModel(page)
  const pick = (label: string) => page.getByRole('button', { name: label, exact: true })
  const stage = page.getByRole('main', { name: 'Avatar preview' })
  const wardrobe = page.getByRole('region', { name: 'Wardrobe' })
  await expect(wardrobe.getByRole('button', { name: 'Felt Beret' })).toHaveAttribute('aria-pressed', 'true')
  await expect(wardrobe.getByRole('button', { name: 'Bucket Hat' })).toHaveCount(0)
  await expect(pick('Makeup')).toHaveCount(0)
  const savedConfig = () => page.evaluate(() => JSON.parse(localStorage.getItem('fetumoji.studio')!).current.config)
  const savedLighting = async () => (await savedConfig()).lighting
  await expect.poll(savedLighting).toBe('apple')
  expect(await savedConfig()).not.toHaveProperty('makeup')
  expect(await savedConfig()).not.toHaveProperty('lipGloss')
  await pick('Outfits').click()
  for (const [outfit, light] of [['Y2K Cyber', 'skylight'], ['Moon Radio', 'skylight'], ['After Hours', 'softbox']]) {
    await pick(outfit).click()
    await expect.poll(savedLighting).toBe(light)
  }
  await pick('Reset').click()
  for (const [category, count] of [['Outfits', 18], ['Headwear', 18], ['Eyewear', 20], ['Jewelry', 21]] as const) {
    await pick(category).click()
    await expect(page.locator('.studio-wardrobe-body .studio-tile')).toHaveCount(count)
  }

  await pick('Headwear').click()
  await pick('Paper Ferry').click()
  await page.waitForFunction(() => window.studioTest.scene.getObjectByName('Acc_PaperBoat')?.visible)
  await pick('Halo').click()
  await page.waitForFunction(() => {
    const halo = window.studioTest.scene.getObjectByName('Acc_Halo')
    return halo?.visible && halo.children.length === 1 && halo.children[0].name === 'SculptedHalo'
  })
  await pick('Court Visor').click()
  await page.waitForFunction(() => {
    const { scene } = window.studioTest
    return scene.getObjectByName('Acc_CourtCap')?.visible && scene.getObjectByName('Acc_CourtCapFelt')?.userData.openCrown
  })
  await pick('Rally Cap').click()
  await pick('Eyewear').click()
  await pick('Catline').click()
  await pick('Jewelry').click()
  await pick('Pearl Drops').click()
  await page.waitForFunction(() => ['Acc_RallyCap', 'Acc_Catline', 'Acc_PearlDrop'].every(
    (key) => {
      const group = window.studioTest.scene.getObjectByName(key)
      let visibleMesh = false
      group?.traverseVisible((part) => { visibleMesh ||= (part as Mesh).isMesh === true })
      return visibleMesh
    },
  ))
  await pick('Tattoos').click()
  await expect(page.locator('button[title^="Add "][title$=" tattoo"]')).toHaveCount(19)
  await page.getByTitle('Add Wing tattoo', { exact: true }).click()
  await pick('Face').click()
  await expect(wardrobe.getByRole('slider')).toHaveCount(18)
  await expect(wardrobe.getByRole('group', { name: 'Background colors' }).getByRole('button')).toHaveCount(22)
  await pick('Background color').click()
  const picker = page.getByRole('dialog', { name: 'Background color' })
  await picker.getByRole('slider', { name: 'Hue' }).fill('90')
  await picker.getByRole('textbox', { name: 'Background color hex' }).fill('#d4ebec')
  await expect.poll(async () => (await savedConfig()).bgColor).toBe('#d4ebec')
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()

  await pick('Reset').click()
  await chooseView(page, 'Front')
  const frame = (await stage.boundingBox())!
  const x = frame.x + frame.width * 0.5
  const y = frame.y + frame.height * 0.46
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 42, y + 14, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByText('🎲 Surprise Look!', { exact: true })).toHaveCount(0)
  await chooseView(page, 'Front')
  await page.mouse.click(x, y)
  await expect(page.getByText('🎲 Surprise Look!', { exact: true })).toBeVisible()
  await pick('Hide wardrobe').click()
  await expect(pick('Show wardrobe')).toBeVisible()
  await expect(pick('Saved looks')).toBeHidden()
  await pick('Show wardrobe').click()
  await expect(pick('Saved looks')).toBeVisible()
  await pick('Export').click()
  await expect(page.locator('#instagram-pfp-frame')).toBeVisible()
  await expect(pick('Save 1080px')).toBeVisible()
})

test('earring charms swing from independent mounts and come to rest', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  const pick = (label: string) => page.getByRole('button', { name: label, exact: true })
  await pick('Jewelry').click()
  await pick('Lost Keys').click()
  await page.waitForFunction(() => window.studioTest.scene.getObjectByName('Acc_LostKeys')?.visible)
  await pick('Smirk').click()
  await page.waitForFunction(() => {
    const { scene } = window.studioTest
    const left = scene.getObjectByName('Acc_LostKeysSwing_L')
    const right = scene.getObjectByName('Acc_LostKeysSwing_R')
    return left && right && Math.abs(left.rotation.x - right.rotation.x) > 0.012 &&
      Math.abs(left.rotation.z) > 0.006 && Math.abs(right.rotation.z) > 0.006
  })
  await pick('Neutral').click()
  await page.waitForFunction(() => ['L', 'R'].every(side => {
    const pivot = window.studioTest.scene.getObjectByName(`Acc_LostKeysSwing_${side}`)
    return pivot && Math.abs(pivot.rotation.x) < 0.005 && Math.abs(pivot.rotation.z) < 0.005
  }))
  await pick('Chrome Studs').click()
  await page.waitForFunction(() => {
    const { scene } = window.studioTest
    const studs = scene.getObjectByName('Acc_EarStuds')
    return studs?.visible && !studs.children.some(part => part.userData.pendulum)
  })
})

test('cheek color follows expression presets and custom face controls', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  const blush = () => page.evaluate(() => {
    const { scene, gl } = window.studioTest
    const skin = scene.getObjectByName('FetumojiHead_1') as Mesh
    return gl.properties.get(skin.material).uniforms.uDollBlush.value as number
  })
  await expect.poll(blush).toBeLessThan(0.05)
  await choosePose(page, 'Laugh', 0.86)
  await expect.poll(blush).toBeGreaterThan(0.95)
  await choosePose(page, 'Neutral', 0)
  await expect.poll(blush).toBeLessThan(0.05)
  await page.getByRole('button', { name: 'Face', exact: true }).click()
  await page.getByRole('slider', { name: 'Smile', exact: true }).fill('0.52')
  await expect.poll(blush).toBeGreaterThan(0.35)
  await expect.poll(blush).toBeLessThan(0.65)
})

test('tattoo outlines follow the pointer across mirrored stamps and clear off the skin', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  await chooseView(page, 'Front')
  const tattoos = page.getByRole('button', { name: 'Tattoos', exact: true })
  await tattoos.click()
  await page.getByTitle('Add Heart tattoo', { exact: true }).click()
  const marks = await page.evaluate(() => {
    const { scene, gl, camera } = window.studioTest
    const skin = scene.getObjectByName('FetumojiHead_1') as Mesh
    const { uTattooCenter } = gl.properties.get(skin.material).uniforms
    const view = gl.domElement.getBoundingClientRect()
    return uTattooCenter.value.slice(0, 2).map(({ x, y, z }: { x: number; y: number; z: number }) => {
      const point = skin.localToWorld(skin.position.clone().set(x, y, z)).project(camera)
      return { x: view.left + view.width * (point.x + 1) / 2, y: view.top + view.height * (1 - point.y) / 2 }
    }) as { x: number; y: number }[]
  })
  const highlights = () => page.evaluate(() => {
    const { scene, gl } = window.studioTest
    const skin = scene.getObjectByName('FetumojiHead_1') as Mesh
    const { uTattooCount, uTattooHighlight } = gl.properties.get(skin.material).uniforms
    return Array.from(uTattooHighlight.value.slice(0, uTattooCount.value))
  })
  await expect.poll(highlights).toEqual([0, 0])
  await page.mouse.move(marks[0].x, marks[0].y)
  await expect.poll(highlights).toEqual([0.5, 0])
  await page.mouse.move(marks[1].x, marks[1].y)
  await expect.poll(highlights).toEqual([0, 0.5])
  await page.mouse.move((marks[0].x + marks[1].x) / 2, marks[0].y)
  await expect.poll(highlights).toEqual([0, 0])
  await page.mouse.move(marks[0].x, marks[0].y)
  await expect.poll(highlights).toEqual([0.5, 0])
  await tattoos.hover()
  await expect.poll(highlights).toEqual([0, 0])
})


test('a continuous cap shell settles and layered eyewear stays seated', async ({ page }) => {
  await instrumentScene(page)
  await page.goto('/')
  await waitForModel(page)
  const pick = (label: string) => page.getByRole('button', { name: label, exact: true })
  const settling = (lo: number, hi: number) => page.waitForFunction(([min, max]) => {
    const shell = window.studioTest.scene.getObjectByName('Acc_RallyCapFelt')
    const model = window.studioTest.scene.getObjectByName('Acc_RallyCap')
    if (!shell?.userData.sewnShell || !model?.visible) return false
    let weight = 0
    shell.traverse((object) => {
      const mesh = object as Mesh
      const index = mesh.morphTargetDictionary?.clothSettle
      if (index !== undefined) weight = Math.max(weight, mesh.morphTargetInfluences![index])
    })
    return weight >= min && weight <= max
  }, [lo, hi] as const, { timeout: 8_000 })
  await pick('Rally Cap').click()
  await settling(0.18, 1)
  await settling(0, 0.025)
  await pick('Eyewear').click()
  await pick('Catline').click()
  await page.waitForFunction(() => {
    const item = window.studioTest.scene.getObjectByName('Acc_Catline')
    return item?.visible && item.position.z > 0.004
  })

  const readFit = () => page.evaluate(() => {
    const { scene, raycaster } = window.studioTest
    const frame = scene.getObjectByName('Acc_Catline')!
    const arm = frame.children.find((obj) => obj.name.includes('Arm_1')) as Mesh
    const pad = frame.children.find((obj) => obj.name.endsWith('NoseRightPad')) as Mesh
    const skin = scene.getObjectByName('FetumojiHead_1') as Mesh
    const point = frame.position.clone()
    const meshZ = (mesh: Mesh, heel = false) => {
      const geometry = mesh.geometry.attributes.position
      let index = 0
      if (heel) {
        for (let i = 1; i < geometry.count; i++) if (geometry.getZ(i) < geometry.getZ(index)) index = i
      }
      return mesh.localToWorld(mesh.getVertexPosition(index, point)).z
    }
    const vertices = arm.geometry.attributes.position
    let tip = 0
    for (let i = 1; i < vertices.count; i++) {
      if (vertices.getY(i) < vertices.getY(tip)) tip = i
    }
    const tipPosition = arm.localToWorld(arm.getVertexPosition(tip, point.clone()))
    const previousRay = raycaster.ray.clone()
    raycaster.set(tipPosition.clone().add(point.clone().set(1, 0, 0)), point.clone().set(-1, 0, 0))
    const ear = raycaster.intersectObject(skin)[0]
    raycaster.ray.copy(previousRay)
    return { front: frame.position.z, pad: meshZ(pad), heel: meshZ(arm, true),
      earCover: ear ? ear.point.x - tipPosition.x : 0 }
  })
  const bare = await readFit()
  expect(bare.earCover).toBeGreaterThan(0.025)
  await pick('Band-Aid').click()
  await expect.poll(async () => (await readFit()).front).toBeGreaterThan(bare.front + 0.008)
  const layered = await readFit()
  expect(layered.earCover).toBeGreaterThan(0.025)
  expect(Math.abs(layered.pad - bare.pad)).toBeLessThan(0.004)
  expect(Math.abs(layered.heel - bare.heel)).toBeLessThan(0.005)
})
