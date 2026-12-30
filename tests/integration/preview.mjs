// Run against an existing local document. Never print the temporary join URL.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const id = process.env.TEST_DOCUMENT
const file = process.env.VIEWER_FILE
const useWorker = !!file || process.env.VIEWER !== 'web'
if (!file) assert.match(id || '', /^[a-f0-9]{16}$/, 'Set TEST_DOCUMENT to a local document ID')
const base = 'http://127.0.0.1:4180'
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force-device-scale-factor=2'] })
const page = await browser.newPage({ locale: 'ru-RU', viewport: { width: 1250, height: 800 }, deviceScaleFactor: 2 })
const post = data => page.request.post(base + '/api/workspace', { headers: { origin: base }, data })
try {
  assert.ok(
    (
      await post({
        action: 'login',
        email: process.env.OWNER_EMAIL || 'owner@workspace.local',
        password: readFileSync('.local/private/owner.password', 'utf8').trim(),
      })
    ).ok(),
  )
  const url = file
    ? '/viewer?page=' + encodeURIComponent(process.env.VIEWER_PAGE || '')
    : '/view/' + id + (useWorker ? '' : '?engine=web')
  const uploads = []
  if (file)
    page.on('request', request => {
      if (request.method() !== 'GET') uploads.push(request.method())
    })
  await page.goto(base + url)
  if (file) await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.pan').waitFor({ timeout: 90000 })
  const engine = page.workers().find(w => w.url().includes('viewer-engine.worker'))
  assert.equal(!!engine, useWorker)
  assert.equal(await page.locator('iframe').count(), useWorker ? 0 : 1)
  console.log({
    mode: file ? 'file' : useWorker ? 'worker' : 'embed',
    readyMs: Math.round(await page.evaluate(() => performance.now())),
  })
  const worker = page.workers().find(w => w.url().includes('paint.worker'))
  assert.ok(worker)
  await worker.evaluate(() => {
    // Count actual composition passes separately from the outer window's animation clock.
    self.paints = []
    self.bitmaps = new Set()
    const drawImage = OffscreenCanvasRenderingContext2D.prototype.drawImage
    OffscreenCanvasRenderingContext2D.prototype.drawImage = function (bitmap, ...args) {
      self.bitmaps.add(bitmap)
      return drawImage.call(this, bitmap, ...args)
    }
    const draw = OffscreenCanvasRenderingContext2D.prototype.fillRect
    OffscreenCanvasRenderingContext2D.prototype.fillRect = function (...args) {
      self.paints.push(performance.now())
      return draw.apply(this, args)
    }
  })
  const camera = () =>
    engine
      ? engine.evaluate(() => {
          const { detail, duration } = performance.getEntriesByName('raster').at(-1)
          const { level, hits, misses, draws, bytes, updated } = detail
          return {
            ...detail.view,
            pixels: detail.w * detail.h,
            updated,
            level,
            hits,
            misses,
            draws,
            bytes,
            renderMs: Math.round(duration),
            elapsed: Math.round(detail.elapsed),
          }
        })
      : page.frames()[1].evaluate(async () => {
          const { zoom, cx, cy, vw, vh } = await window.figcraft.execute('view.get', {})
          return { zoom, cx, cy, vw, vh }
        })
  await page.waitForTimeout(1000)
  const initial = await camera()
  console.log({ initial })
  assert.equal(initial.vw, 1250)
  await page.evaluate(() => {
    window.gaps = []
    const canvas = document.querySelector('.snapshot')
    let gestureEnded
    window.settle = []
    const record = () => {
      gestureEnded = performance.now()
    }
    document.addEventListener('wheel', record, { capture: true })
    document.addEventListener('pointerup', record, { capture: true })
    new MutationObserver(() => {
      if (!canvas.classList.contains('moving') && gestureEnded) {
        window.settle.push(Math.round(performance.now() - gestureEnded))
        gestureEnded = undefined
      }
    }).observe(canvas, { attributes: true, attributeFilter: ['class'] })
    let last = performance.now()
    requestAnimationFrame(function tick(t) {
      window.gaps.push(Math.round(t - last))
      last = t
      requestAnimationFrame(tick)
    })
  })
  await page.mouse.move(600, 380)
  for (const delta of [-10, -10, -10, 15]) {
    const start = Date.now()
    await page.keyboard.down('Control')
    for (let j = 0; j < 20; j++) await page.mouse.wheel(0, delta)
    await page.keyboard.up('Control')
    const duration = Date.now() - start
    await page.waitForTimeout(480)
    const gap = await page.evaluate(() => Math.max(...window.gaps.splice(0)))
    const paints = await worker.evaluate(() => self.paints.splice(0).length)
    console.log({ duration, maxFrameGapMs: gap, workerPaints: paints })
    assert.ok(paints > 0)
  }
  await page.locator('.snapshot.moving').waitFor({ state: 'hidden' })
  const zoomed = await camera()
  console.log({ zoomed, acknowledgedZoomMs: await page.evaluate(() => window.settle.splice(0)) })
  assert.ok(Math.abs(zoomed.zoom / initial.zoom - Math.exp(1.5)) < 0.01)
  await page.mouse.down()
  await page.mouse.move(735, 345, { steps: 20 })
  await page.locator('.snapshot.moving').waitFor()
  await page.mouse.up()
  await page.locator('.snapshot.moving').waitFor({ state: 'hidden' })
  const panned = await camera()
  console.log({ panned, acknowledgedPanMs: await page.evaluate(() => window.settle.at(-1)) })
  assert.ok(Math.abs((panned.cx - zoomed.cx) * zoomed.zoom + 135) < 1)
  assert.ok(Math.abs((panned.cy - zoomed.cy) * zoomed.zoom - 35) < 1)
  const layers = await worker.evaluate(() => self.bitmaps.size)
  assert.ok(layers >= 2, 'Expected detailed and overview layers')
  if (useWorker && panned.level !== undefined) {
    const zoomBy = async delta => {
      const before = await page.evaluate(() => window.settle.length)
      await page.keyboard.down('Control')
      await page.mouse.wheel(0, delta)
      await page.keyboard.up('Control')
      await page.waitForFunction(count => window.settle.length > count, before)
      return camera()
    }
    const away = await zoomBy(-50)
    assert.notEqual(away.level, panned.level)
    const back = await zoomBy(50)
    const acknowledgedBackMs = await page.evaluate(() => window.settle.at(-1))
    assert.ok(Math.abs(back.zoom - panned.zoom) < 1e-8)
    assert.equal(back.level, panned.level)
    assert.ok(back.hits > 0 && back.bytes <= 96 * 1024 * 1024)
    assert.equal(back.misses, 0)
    assert.equal(back.draws, 0)
    assert.equal(back.updated, 0)
    const nearby = await zoomBy(-1)
    assert.ok(nearby.zoom > back.zoom)
    assert.equal(nearby.level, back.level)
    assert.equal(nearby.draws, 0)
    console.log({
      away,
      back,
      nearby,
      acknowledgedBackMs,
      acknowledgedNearbyMs: await page.evaluate(() => window.settle.at(-1)),
    })
  }
  if (file) {
    assert.deepEqual(uploads, [])
    const pages = page.getByRole('combobox', { name: 'Страница', exact: true })
    if (await pages.count()) {
      await pages.click()
      const options = page.getByRole('option')
      const current = await options.evaluateAll(items =>
        items.findIndex(item => item.getAttribute('aria-selected') === 'true'),
      )
      assert.ok(current >= 0)
      const other = current === 0 ? 1 : 0
      for (const index of [other, current]) {
        await options.nth(index).click()
        await page.locator('.layer [role=status]').waitFor({ state: 'hidden' })
        await pages.click()
        await options
          .nth(index)
          .and(page.getByRole('option', { selected: true }))
          .waitFor()
      }
      await page.keyboard.press('Escape')
      console.log('Switched pages in memory')
    }
  } else if (useWorker) {
    assert.ok((await post({ action: 'logout' })).ok())
    await page.locator('.snapshot').waitFor({ state: 'detached', timeout: 20000 })
    await page.getByText('Просмотр завершён.', { exact: false }).waitFor()
    console.log('Session closed on logout')
  }
  console.log('Pan and zoom verified. Distinct bitmaps used:', layers)
} finally {
  await post({ action: 'logout' }).catch(() => {})
  await browser.close()
}
