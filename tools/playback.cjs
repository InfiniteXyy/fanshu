'use strict'
// Opt-in end-to-end tests. A separate, muted user profile is used. No login, age or purchase actions.
const { app } = require('electron')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const out = path.resolve(__dirname, '../.work')
const profile = path.join(out, 'playback-profile')
fs.mkdirSync(profile, { recursive: true })
app.setPath('userData', profile)
const { boot } = require('../app/main.cjs')
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(test, reason, timeout = 18000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await test()) return
    await pause(200)
  }
  throw Error(reason)
}
const errors = []
app.on('web-contents-created', (_, wc) => {
  wc.setAudioMuted(true)
  wc.setBackgroundThrottling(false)
  wc.on('console-message', (e) => {
    if (wc.getURL().startsWith('fanke:') && e.level === 'error') errors.push(e.message.slice(0, 400))
  })
})
async function check() {
  require('electron').shell.openExternal = async () => {
    errors.push('Unexpected external playback')
  }
  const { win, players } = await boot({ hidden: true })
  setInterval(() => {
    const wc = players.current?.view.webContents
    if (wc && !wc.isDestroyed())
      wc.capturePage({ x: 0, y: 0, width: 2, height: 2 }, { stayHidden: true, stayAwake: true }).catch(
        () => {},
      )
  }, 300)
  const ui = (expr) => win.webContents.executeJavaScript(expr, true)
  const exists = (selector) => ui(`!!document.querySelector(${JSON.stringify(selector)})`)
  const click = async (selector) => {
    await until(() => exists(selector), 'Missing ' + selector, 5500)
    await ui(`document.querySelector(${JSON.stringify(selector)}).click()`)
    await pause(160)
  }
  await until(() => exists('#query'), 'No UI')
  await ui("localStorage.clear();localStorage.setItem('language',JSON.stringify('zh'))")
  await win.webContents.reload()
  await pause(800)
  const quarter = async (q) => {
    await click('[data-action="seasons"]')
    if (!(await exists('[data-action="quarter"][data-value="' + q + '"]'))) {
      await ui(
        `document.querySelector('#year button').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`,
      )
      await until(() => exists('[role=option]'), 'Year options unavailable')
      await ui(
        `[...document.querySelectorAll('[role=option]')].find(el=>el.textContent.includes(String(${Math.floor(q / 4)}))).dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`,
      )
      await pause(240)
    }
    await click('[data-action="quarter"][data-value="' + q + '"]')
  }
  const checkGuest = async (kind) => {
    await until(() => players.current?.ready && players.current.kind === kind, 'Cannot start ' + kind)
    const { view } = players.current
    const wc = view.webContents
    assert.notEqual(win.webContents.session, wc.session)
    assert.deepEqual(
      await wc.executeJavaScript('[typeof require,typeof fanke,typeof globalThis.fankeVideo]'),
      ['undefined', 'undefined', 'undefined'],
    )
    return wc
  }
  async function fullscreen(wc) {
    const view = players.current.view
    const old = view.getBounds()
    const position = () => wc.executeJavaScript("document.querySelector('video').currentTime")
    const time = await position()
    const full = async (native = false) => {
      await until(
        () =>
          win.isFullScreen() &&
          players.current.full &&
          (native ? players.current.html : players.exitButton?.getVisible()),
        'No fullscreen',
      )
      const [width, height] = win.getContentSize()
      assert.deepEqual(view.getBounds(), { x: 0, y: 0, width, height })
      assert.equal(players.current.view, view)
      console.log('Fullscreen', width, height)
    }
    const restored = async () => {
      await until(
        () => !win.isFullScreen() && !players.current.full && !players.exitButton,
        'Fullscreen stuck',
        4000,
      )
      await until(
        () => JSON.stringify(view.getBounds()) === JSON.stringify(old),
        'Original size not restored',
        4000,
      )
      assert.equal(players.current.view, view)
      assert.ok((await position()) >= time - 0.5)
    }
    const key = async (keyCode) => {
      wc.sendInputEvent({ type: 'keyDown', keyCode })
      wc.sendInputEvent({ type: 'keyUp', keyCode })
      await pause(350)
    }
    // In a hidden test window Chromium may defer fullscreenchange until the next compositor draw.
    const committed = (expected) =>
      until(
        async () => {
          await wc.capturePage(undefined, { stayHidden: true, stayAwake: true }).catch(() => {})
          return (await wc.executeJavaScript('!!document.fullscreenElement')) === expected
        },
        'Site fullscreen did not settle',
        4000,
      )
    const nativeClick = async () => {
      wc.sendInputEvent({ type: 'mouseDown', x: 2, y: 2, button: 'left', clickCount: 1 })
      wc.sendInputEvent({ type: 'mouseUp', x: 2, y: 2, button: 'left', clickCount: 1 })
      await pause(120)
      await wc.executeJavaScript('document.querySelector(".bpx-player-ctrl-full").click()', true)
      await full(true)
      await pause(350)
      await committed(true)
      assert.ok(
        await wc.executeJavaScript(
          'document.querySelector("video").getBoundingClientRect().height>=innerHeight*.90',
        ),
      )
      await key('Escape')
      await restored()
      await committed(false)
    }
    await nativeClick()
    await click('[data-action="fullscreen"]')
    await full()
    await committed(true)
    await until(
      () =>
        wc.executeJavaScript(
          'document.querySelector("video").getBoundingClientRect().height>=innerHeight*.90',
        ),
      'App fullscreen did not expand the Bilibili video',
      3500,
    )
    await key('Escape')
    await restored()
    await key('F11')
    await full()
    await pause(2400)
    assert.equal(players.exitButton.getVisible(), false)
    wc.sendInputEvent({ type: 'mouseMove', x: 500, y: 4 })
    await until(() => players.exitButton?.getVisible(), 'Top exit button did not reappear', 3000)
    players.exitButton.webContents.sendInputEvent({
      type: 'mouseDown',
      x: 80,
      y: 23,
      button: 'left',
      clickCount: 1,
    })
    await restored()
    await pause(420)
    // Generate a user gesture inside the existing player and invoke the site's own fullscreen button.
    await nativeClick()
    console.log('Same player and time after Esc, F11, mouse, site fullscreen', time, await position())
  }
  async function youtube() {
    await quarter(8106)
    await click('.card-hit[data-value="571895"]')
    await click('.source[data-value="1"]')
    await click('[data-action="play"]:not(:disabled)')
    const wc = await checkGuest('youtube')
    const links = 'ytd-playlist-video-renderer a#video-title,a[href^="/watch?"]'
    await until(
      () => wc.executeJavaScript(`!!document.querySelector('${links}')`),
      'Playlist not loaded',
      24000,
    )
    console.log(
      'YouTube playlist entries',
      await wc.executeJavaScript(
        `new Set([...document.querySelectorAll('a[href^="/watch?"]')].map(a=>new URL(a.href).searchParams.get('v')).filter(Boolean)).size`,
      ),
    )
    await wc.executeJavaScript(`document.querySelector('${links}').click()`, true)
    async function playing() {
      await until(
        () =>
          wc.executeJavaScript(`(()=>{
        const v=document.querySelector('#movie_player:not(.ad-showing) video')
        return location.pathname==='/watch' && v?.videoWidth>0 && v.currentTime>1 && !v.paused && !v.error
      })()`),
        'YouTube player did not start',
        55000,
      )
      console.log(
        'YouTube',
        await wc.executeJavaScript(`[document.title,document.querySelector('video').currentTime]`),
        await players.status(),
      )
    }
    await playing()
    const id = new URL(wc.getURL()).searchParams.get('v')
    assert.match(id, /^[\w-]{11}$/)
    const reloaded = new Promise((resolve) => wc.once('dom-ready', resolve))
    await click('[data-action="refresh"]')
    await Promise.race([
      reloaded,
      pause(14000).then(() => {
        throw Error('YouTube refresh timeout')
      }),
    ])
    await playing()
    assert.equal(new URL(wc.getURL()).searchParams.get('v'), id)
    await click('[data-control=ai] [role=switch]')
    await until(
      async () =>
        ['active', 'unsupported', 'protected', 'large', 'failed'].includes((await players.status())?.ai),
      'No AI response',
    )
    console.log('YouTube same episode after reload, AI', await players.status())
    await click('[data-control=ai] [role=switch]')
    await click('[data-action=fullscreen]')
    await until(
      () =>
        win.isFullScreen() &&
        wc.executeJavaScript(
          'document.fullscreenElement && document.querySelector("#movie_player video").getBoundingClientRect().height>=innerHeight*.90',
        ),
      'YouTube video did not fill the screen',
      5000,
    )
    console.log(
      'YouTube fullscreen size',
      await wc.executeJavaScript(
        `[document.querySelector('#movie_player video').clientWidth,document.querySelector('#movie_player video').clientHeight]`,
      ),
    )
    await click('[data-action=fullscreen]')
    await until(
      () => !win.isFullScreen() && !players.current.full,
      'YouTube did not leave fullscreen',
      4000,
    )
    assert.equal(players.current.view.webContents, wc)
    await click('[data-action=exit-play]')
    await click('.back-button')
  }
  if (process.argv.includes('--youtube')) {
    await youtube()
    assert.deepEqual(errors, [])
    return
  }
  if (!process.argv.includes('--community')) {
    await quarter(8104)
    await click('.card-hit[data-value="525565"]')
    await click('.ep')
    const wc = await checkGuest('bilibili')
    await until(async () => !!(await players.status())?.width, 'Video did not load')
    const before = await players.status()
    assert.ok(before.dm)
    await click('[data-action="side-day"][data-value="3"]')
    await click('[data-action="prev-week"]')
    assert.equal(wc, players.current.view.webContents)
    await click('[data-control=dm] [role=switch]')
    assert.equal((await players.status()).dm, false)
    assert.equal(
      await wc.executeJavaScript(
        "getComputedStyle(document.querySelector('.bpx-player-render-dm-wrap')).visibility",
      ),
      'hidden',
    )
    await click('[data-control=dm] [role=switch]')
    assert.equal((await players.status()).dm, true)
    await click('[title="弹幕设置"]')
    assert.equal(players.current.view.getVisible(), false)
    assert.equal(await exists('[role=slider]'), true)
    await click('[data-action=dismiss]')
    assert.equal(players.current.view.getVisible(), true)
    await click('[data-control=ai] [role=switch]')
    await until(
      async () => ['active', 'protected', 'failed', 'unsupported'].includes((await players.status())?.ai),
      'No AI status',
    )
    const status = await players.status()
    console.log('Player', status)
    if (status.ai === 'active') {
      const size = await wc.executeJavaScript(
        `(()=>{const c=document.querySelector('[data-fanke-cnn]');return [c.width,c.height,c.style.visibility]})()`,
      )
      assert.deepEqual(size, [status.width * 2, status.height * 2, 'visible'])
      console.log(
        'CNN output',
        size,
        'comments',
        await wc.executeJavaScript("document.querySelectorAll('.bili-danmaku-x-dm').length"),
      )
    }
    await fullscreen(wc)
    await click('[data-control=ai] [role=switch]')
    assert.equal((await players.status()).ai, 'off')
    await click('[data-action=exit-play]')
    assert.equal(players.current, null)
    await click('.back-button')
    await youtube()
  }
  if (!process.argv.includes('--official')) {
    await quarter(8107)
    await click('.card-hit[data-value="554779"]')
    await click('.source[data-value="1"]')
    await click('.ep')
    const iyfn = await checkGuest('iyfn')
    const firstSession = iyfn.session
    await until(
      () => iyfn.executeJavaScript("document.querySelector('#dp2 video')?.currentTime>1"),
      'No video on 爱壹帆',
    )
    assert.ok((await players.status()).episode)
    console.log('爱壹帆 loaded', await players.status())
    await click('.source[data-value="2"]')
    const giri = await checkGuest('giri')
    assert.notEqual(giri.session, firstSession)
    const frame = () =>
      giri.mainFrame.framesInSubtree.find((fr) => fr.url.startsWith('https://pl.girigirilove.com/'))
    await until(
      () => frame()?.executeJavaScript("document.querySelector('video')?.videoWidth>0"),
      'No girigiri video',
      27000,
    )
    const video = frame()
    await video.executeJavaScript("document.querySelector('video').play()", true)
    await until(
      () => video.executeJavaScript("document.querySelector('video').currentTime>.5"),
      'No girigiri playback',
    )
    await until(
      () => video.executeJavaScript(String.raw`/已装填\s*\d+\s*条弹幕/.test(document.body.innerText)`),
      'No native comments',
      14500,
    )
    console.log(
      'girigiri',
      await video.executeJavaScript(
        String.raw`[document.querySelector('video').videoWidth,document.querySelector('video').currentTime,document.body.innerText.match(/已装填\s*\d+\s*条弹幕/)?.[0]]`,
      ),
    )
    await click('[data-action=exit-play]')
  }
  assert.deepEqual(errors, [])
}
check()
  .then(() => {
    console.log('Playback OK')
    app.exit(0)
  })
  .catch((err) => {
    console.error(err, errors)
    app.exit(1)
  })
