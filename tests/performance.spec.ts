import { expect, test } from '@playwright/test'
import { FacePerformance, observe } from '../src/performance/face'

test('a wink survives one frame, stays on the mirrored side and leaves the open eye in control', () => {
  const solver = new FacePerformance()
  solver.solve({ scores: {} }, 0, 1)
  const { shapes, head } = solver.solve({ scores: {
    eyeBlinkLeft: 0.83, eyeWideLeft: 0.9, eyeLookInLeft: 0.92, eyeLookInRight: 0.32,
    browOuterUpRight: 0.6, mouthSmileLeft: 0.87,
  } }, 33, 1)
  expect(shapes.eyeBlinkRight).toBeGreaterThan(0.97)
  expect(shapes.eyeBlinkLeft).toBe(0)
  expect(shapes.eyeWideRight).toBe(0)
  expect(shapes.browOuterUpLeft).toBeGreaterThan(0.55)
  expect(head.gazeX).toBeLessThan(-0.45)
  expect(shapes.mouthSmileRight).toBeGreaterThan(shapes.mouthSmileLeft + 0.65)
  expect(solver.solve({ scores: {} }, 66, 1).shapes.eyeBlinkRight).toBeLessThan(0.03)
})

test('lip contact, vowel release, neutral calibration and recovery use independent timing', () => {
  const solver = new FacePerformance()
  const relaxed = { scores: { mouthSmileLeft: 0.14, jawOpen: 0.04, browInnerUp: 0.21 }, opening: 0.012 }
  for (let t = 0; t < 350; t += 33) solver.solve(relaxed, t, 1)
  solver.center()
  expect(solver.solve(relaxed, 370, 1).shapes.browInnerUp).toBeCloseTo(0)
  const open = solver.solve({ ...relaxed, opening: 0.22, scores: { jawOpen: 0.58 } }, 405, 1)
  expect(open.shapes.jawOpen).toBeGreaterThan(0.53)
  expect(open.shapes.speechSeal).toBeLessThan(0.1)
  const closed = solver.solve({ opening: 0.011, scores: { mouthClose: 0.92, jawOpen: 0.19 } }, 445, 1)
  expect(closed.shapes.jawOpen).toBeLessThan(0.07)
  expect(closed.shapes.speechSeal).toBeGreaterThan(0.9)
  solver.solve({ scores: { eyeBlinkLeft: 1, mouthFunnel: 1 } }, 490, 1)
  for (let t = 700; t <= 1600; t += 33) solver.release(t)
  expect(solver.release(1700).shapes.eyeBlinkRight).toBeLessThan(0.001)
})

test('the motion sample retains only lip aperture, weights and head transform', () => {
  const points = Array.from({ length: 478 }, () => ({ x: 0, y: 0, z: 0 }))
  points[263].x = 0.3
  points[14].y = 0.08
  const frame = observe({
    faceBlendshapes: [{ categories: [{ categoryName: 'jawOpen', score: 0.5, index: 1, displayName: '' }], headIndex: 0, headName: '' }],
    faceLandmarks: [points], facialTransformationMatrixes: [],
  }, 4 / 3)
  expect(frame?.opening).toBeCloseTo(0.2)
  expect(frame).not.toHaveProperty('faceLandmarks')
})

test('record, review and recover a performance without including camera pixels', async ({ page }) => {
  test.setTimeout(240000)
  await page.setViewportSize({ width: 1100, height: 740 })
  await page.addInitScript(() => {
    const state = window as any
    state.score = 0.04
    state.audioRequests = 0
    state.tracks = []
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async (options: MediaStreamConstraints) => {
        let stream: MediaStream
        if (options.audio) {
          if (!state.audioRequests++) throw new DOMException('Denied', 'NotAllowedError')
          const context = new AudioContext()
          const tone = context.createOscillator()
          const dest = context.createMediaStreamDestination()
          tone.connect(dest)
          tone.start()
          stream = dest.stream
        } else {
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 120
          const ctx = canvas.getContext('2d')!
          stream = canvas.captureStream(30)
          const timer = window.setInterval(() => {
            if (!stream.active) clearInterval(timer)
            ctx.fillStyle = '#00ff00'
            ctx.fillRect(0, 0, 120, 120)
          }, 35)
        }
        state.tracks.push(...stream.getTracks())
        return stream
      },
    })
  })
  await page.route('**/src/performance/detector.ts*', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export async function createDetector() {
      return { close() {}, async detect() { return { scores: { jawOpen: window.score, mouthSmileRight: 0.6 } } } }
    }`,
  }))
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const screenshot = async (name: string) => {
    if (process.env.REVIEW_TAKES) await page.screenshot({ path: '/private/tmp/fmoji-' + name + '.png', timeout: 60000 })
  }
  await page.goto('/')
  await page.waitForSelector('.studio-tile img')
  await screenshot('wardrobe')
  await click('Live Camera')
  await expect(page.getByText('Tracking face', { exact: true })).toBeVisible({ timeout: 45000 })
  await expect(page.getByRole('group', { name: 'Expressions' })).toBeHidden()
  await click('Self view')
  await screenshot('mirror')
  expect(await page.evaluate(() => (window as any).audioRequests)).toBe(0)
  await click('Record with voice')
  await expect(page.getByRole('alert')).toContainText('Microphone unavailable')
  await click('Record with voice')
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible()
  await page.waitForTimeout(1200)
  await page.evaluate(() => { (window as any).score = 0.72 })
  await page.waitForTimeout(1600)
  await screenshot('recording')
  await click('Stop recording')
  const player = page.getByLabel('Recorded performance')
  await expect(player).toBeVisible({ timeout: 45000 })
  await page.waitForFunction(() => (document.querySelector('.take-review') as HTMLVideoElement)?.readyState >= 2)
  expect(await page.evaluate(() => (window as any).tracks.every((track: MediaStreamTrack) => track.readyState === 'ended'))).toBeTruthy()
  await screenshot('first-frame')
  const result = await player.evaluate((video: HTMLVideoElement) => {
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(video, 0, 0, 100, 100)
    const pixels = ctx.getImageData(0, 0, 100, 100).data
    let green = 0, dark = 0
    for (let n = 0; n < pixels.length; n += 4) {
      if (pixels[n + 1] > 180 && pixels[n] < 50 && pixels[n + 2] < 50) green++
      if (pixels[n + 1] < 100) dark++
    }
    return { w: video.videoWidth, h: video.videoHeight, duration: video.duration, green, dark }
  })
  expect(result.w).toBe(1080)
  expect(result.h).toBe(1080)
  expect(result.green).toBe(0)
  expect(result.dark).toBeGreaterThan(12)
  expect(result.dark).toBeLessThan(1500)
  expect(Number.isFinite(result.duration)).toBeTruthy()
  await click('Play take')
  await page.waitForFunction(() => (document.querySelector('.take-review') as HTMLVideoElement)?.currentTime > 0.1)
  await page.getByLabel('Scrub take').press('End')
  await page.waitForFunction(() => {
    const v = document.querySelector('.take-review') as HTMLVideoElement
    return v.paused && !v.seeking && v.currentTime > 1
  })
  const finalDark = await player.evaluate((video: HTMLVideoElement) => {
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(video, 0, 0, 100, 100)
    const pixels = ctx.getImageData(0, 0, 100, 100).data
    let dark = 0
    for (let n = 0; n < pixels.length; n += 4) if (pixels[n + 1] < 100) dark++
    return dark
  })
  expect(finalDark).toBeGreaterThan(result.dark + 24)
  expect(await page.locator('.take-film img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(880)
  await screenshot('review')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Save video' }).click()])
  const file = await download.createReadStream()
  const data = []
  for await (const block of file) data.push(block)
  const bytes = Buffer.concat(data)
  expect(bytes.length).toBeGreaterThan(9000)
  expect(bytes.includes('A_OPUS') || bytes.includes('soun')).toBe(true)
  await click('Use pose')
  await expect(page.getByRole('group', { name: 'Expressions' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('fetumoji.studio')!).current.shapes.jawOpen)).toBeGreaterThan(0.65)
  await click('Last take')
  await click('New take')
  await expect(page.getByText('Tracking face', { exact: true })).toBeVisible({ timeout: 45000 })
  await click('Record voice')
  await click('Record silently')
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible()
  await page.waitForTimeout(1200)
  await click('Stop recording')
  await expect(page.getByLabel('Silent')).toBeVisible()
  expect(await page.evaluate(() => (window as any).audioRequests)).toBe(2)
  await click('Discard take')
  await click('Delete take')
  await expect(page.getByRole('button', { name: 'Last take' })).toBeHidden()
})

test('a smile with open lids keeps the eyes readable and does not pull the brow into anger', () => {
  const solver = new FacePerformance()
  const { shapes } = solver.solve({
    scores: { eyeBlinkLeft: 0.26, eyeSquintLeft: 0.71, browDownLeft: 0.77, mouthSmileLeft: 0.94 },
    lids: { Left: 0.245, Right: 0.25 },
  }, 0, 1)
  expect(shapes.eyeBlinkRight).toBeLessThan(0.03)
  expect(shapes.eyeSquintRight).toBeLessThan(0.32)
  expect(shapes.browDownRight).toBeLessThan(0.25)
  expect(solver.solve({
    scores: { eyeBlinkLeft: 0.67 }, lids: { Left: 0.05, Right: 0.28 },
  }, 33, 1).shapes.eyeBlinkRight).toBeGreaterThan(0.97)
})
