// Bake and validate every tile using the exact piece URLs and materials used in the app.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5191 } })
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'chromium', args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  await page.route('**/thumbnails.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="module" src="/@vite/client"></script>' }))
  page.on('pageerror', console.error)
  await page.goto(server.resolvedUrls.local[0] + 'thumbnails.html')
  const images = await page.evaluate(async () => {
    const { renderWardrobe } = await import('/scripts/wardrobe-thumbnails.ts')
    return renderWardrobe()
  })
  await mkdir('public/wardrobe', { recursive: true })
  for (const [id, data] of Object.entries(images)) {
    await writeFile('public/wardrobe/' + id + '.webp', Buffer.from(data, 'base64'))
  }
  console.log('Rendered ' + Object.keys(images).length + ' pieces.')
} finally {
  await browser?.close()
  await server.close()
}
