'use strict'
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { app } = require('electron')
const out = path.resolve(__dirname, '../.work')
const dir = path.join(out, process.argv.includes('--auth') ? 'auth-test-profile' : 'test-profile')
fs.mkdirSync(dir, { recursive: true })
app.setPath('userData', dir)
const { boot } = require('../app/main.cjs')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let win, lib, players
const run = (expr) => win.webContents.executeJavaScript(expr, true)
const count = (selector) => run(`document.querySelectorAll(${JSON.stringify(selector)}).length`)
const click = async (selector) => {
  const ok = await run(
    `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el || el.disabled)return false; if(el.matches('[role=tab]'))el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));else el.click();return true})()`,
  )
  assert.ok(ok, 'Missing control ' + selector)
  await wait(100)
}
const until = async (fn, desc, timeout = 5000) => {
  const deadline = Date.now() + timeout
  do {
    if (await fn()) return
    await wait(100)
  } while (Date.now() < deadline)
  throw Error(desc)
}
async function choose(id, name) {
  await run(
    `document.querySelector('#${id} button').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`,
  )
  await until(() => count('[role=option]'), 'No options for ' + id)
  const option = await run(
    `Array.from(document.querySelectorAll('[role=option]')).findIndex(el=>el.textContent.includes(${JSON.stringify(name)}))`,
  )
  assert.ok(option >= 0, 'Missing ' + name)
  await run(
    `document.querySelectorAll('[role=option]')[${option}].dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`,
  )
  await wait(260)
}
const input = (id, value) =>
  run(
    `(()=>{const el=document.getElementById(${JSON.stringify(id)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  )
const capture = async (name) => {
  await wait(300)
  await win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })
  await wait(850)
  const img = await win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })
  assert.ok(!img.isEmpty())
  const sized = img.resize({ width: win.getContentSize()[0] })
  fs.writeFileSync(path.join(out, name + '.png'), sized.toPNG())
  if (await count('[data-fanke-modal]'))
    assert.ok(
      await run(`(()=>{
    const r=document.querySelector('[data-fanke-modal]').getBoundingClientRect()
    return Math.abs(r.x*2+r.width-innerWidth)<3&&Math.abs(r.y*2+r.height-innerHeight)<3
  })()`),
      'Dialog off center: ' + name,
    )
}
const logs = []
app.on('web-contents-created', (_, wc) => {
  wc.setBackgroundThrottling(false)
  wc.setAudioMuted(true)
  wc.on('render-process-gone', (_e, details) => console.error('Renderer exited', details.reason))
  wc.on('preload-error', (_e, _file, err) => {
    console.error(err)
    logs.push(String(err))
  })
  wc.on('console-message', (e) => {
    if (wc.getURL().startsWith('fanke:') && e.level === 'error') {
      if (!logs.length) console.log('Page error', e.message.slice(0, 540))
      logs.push(e.message.slice(0, 165))
    }
  })
})
async function smoke() {
  const destinations = []
  require('electron').shell.openExternal = async (url) => {
    destinations.push(url)
  }
  ;({ win, lib, players } = await boot({ hidden: true }))
  win.webContents.setBackgroundThrottling(false)
  let caption
  const overlay = win.setTitleBarOverlay.bind(win)
  win.setTitleBarOverlay = (options) => {
    caption = options.color
    overlay(options)
  }
  await wait(800)
  await run("localStorage.clear();localStorage.setItem('language',JSON.stringify('zh'))")
  await win.webContents.loadURL('fanke://app/index.html')
  await until(() => count('#query'), 'Test shell did not load')
  await until(
    () => run(`localStorage.getItem('gamerPlayback')==='"client"'`),
    'Expected default in-app playback',
  )
  await win.webContents.insertCSS('* {transition:none!important;animation:none!important}')
  if (process.argv.includes('--auth')) {
    // Check the external handoff without opening a real browser or carrying OAuth data.
    await click('[data-action="accounts"]')
    await click('[data-action="google-login"]')
    await until(
      () => run(`localStorage.getItem('gamerPlayback')==='"browser"'`),
      'Browser playback was not selected',
    )
    assert.deepEqual(destinations, ['https://user.gamer.com.tw/login.php'])
    await click('[data-action="accounts"]')
    await click('[aria-label="动画疯播放位置"] [role="tab"]')
    await until(
      () => run(`localStorage.getItem('gamerPlayback')==='"client"'`),
      'Could not restore in-app playback',
    )
    await click('[data-action="dismiss"]')
    for (const site of ['bilibili', 'gamer']) {
      players.loginWindow(site)
      await wait(5000)
      const wc = players.login?.webContents
      assert.ok(wc, 'Failed to reach login ' + site)
      const result =
        await wc.executeJavaScript(`({url:location.origin+location.pathname,inputs:document.querySelectorAll('input').length,
        txt:document.body.innerText.slice(0,90),bridge:typeof fanke,node:typeof require})`)
      console.log(site, result)
      assert.equal(result.bridge, 'undefined')
      assert.equal(result.node, 'undefined')
      if (site === 'gamer') {
        const { x, y } = await wc.executeJavaScript(`(()=>{
          const google=document.querySelector('a[data-platform="google"]')
          google.scrollIntoView({block:'center'})
          const rect=google.getBoundingClientRect()
          return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)}
        })()`)
        await wc.capturePage(undefined, { stayHidden: true, stayAwake: true })
        for (const type of ['mouseDown', 'mouseUp'])
          wc.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
        await until(() => !players.login, 'No Google handoff from official form')
        assert.deepEqual(destinations, Array(2).fill('https://user.gamer.com.tw/login.php'))
        await until(
          () => run(`localStorage.getItem('gamerPlayback')==='"browser"'`),
          'Browser handoff not reflected in UI',
        )
        console.log('Both Google entry points requested the fixed login URL')
      } else players.login.destroy()
      await players.clear(site)
    }
    return
  }
  await click('[data-action="seasons"]')
  if (!(await count('[data-action="quarter"][data-value="8107"]'))) await choose('year', '2026')
  await click('[data-action="quarter"][data-value="8107"]')
  console.log('Main', win.getSize(), await run('document.body.innerText.slice(0,80)'))
  assert.ok(await count('.card'))
  await capture('home')
  if (process.argv.includes('--first')) return
  if (process.argv.includes('--free')) {
    await click('.card-hit[data-value="638081"]')
    await until(() => count('.ep'), 'No episodes')
    await click('.ep')
    await wait(8500)
    const wc = players.current?.view.webContents
    assert.ok(wc)
    console.log(
      'Public title player',
      await wc.executeJavaScript(`({
      position:document.querySelector('video')?.currentTime,
      height:document.querySelector('video')?.clientHeight,
      player:document.querySelector('#video-container')?.getBoundingClientRect().toJSON(),
      text:document.body.innerText.slice(0,120)
    })`),
    )
    return
  }
  const originalCount = await count('.card')
  await click('.card .heart')
  await click('[data-value="favorites"]')
  assert.equal(await count('.card'), 1)
  await click('.card .heart')
  assert.equal(await count('.card'), 0)
  await click('[data-value="season"]')
  await click('[data-action="day"][data-value="4"]')
  assert.ok((await count('.card')) < originalCount)
  await click('[data-action="day"][data-value="-1"]')
  await click('[data-action="filter"]')
  await capture('filter')
  await choose('provider', '动画疯')
  await click('[data-action="apply"]')
  assert.equal(await count('.card'), 46)
  await click('[data-action="unset"]')
  assert.equal(await count('.card'), originalCount)
  await click('.card-hit[data-value="554779"]')
  await until(() => count('.source'), 'No resources')
  await until(() => count('.ep'), 'No episodes')
  assert.equal(await count('.source'), 3)
  assert.ok(
    await run(
      "document.body.innerText.includes('girigiri')&&document.body.innerText.includes('爱壹帆')&&!document.body.innerText.includes('Netflix')",
    ),
  )
  await click('[data-action="route"][data-value="1"]')
  await until(() => count('.ep'), 'Missing third-party episodes')
  await capture('detail')
  assert.equal(await count('[data-action="side-day"]'), 7)
  const lastDay = await run('document.querySelector("[data-action=side-day]").title')
  await click('[data-action="prev-week"]')
  assert.notEqual(await run('document.querySelector("[data-action=side-day]").title'), lastDay)
  await click('[data-action="next-week"]')
  await click('[data-action="side-day"][data-value="3"]')
  assert.equal(await count('.side-item'), 9)
  assert.equal(await count('.details'), 1)
  await click('.side-item[data-value="665390"]')
  await until(() => count('.source'), 'Missing resource for Thursday sample')
  await until(() => run("!document.querySelector('#episodes .i-Loader')"), 'Missing episode list', 16500)
  await capture('thursday')
  await run(
    `(()=>{const el=document.querySelector('input[type="date"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'2026-12-16');el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  )
  await until(
    () => count('[data-action="side-day"][data-value="2"][aria-pressed="true"]'),
    'Date picker did not update weekday',
  )
  await click('[data-action="side-day"][data-value="5"]')
  await click('.side-item[data-value="554779"]')
  await until(() => count('.source'), 'Missing original route')
  await click('[data-action="route"][data-value="1"]')
  assert.equal(await count('.side-item[aria-current="true"]'), 1)
  await capture('sidebar')
  await click('[data-action="all-days"]')
  assert.equal(await count('.side-item'), originalCount)
  await click('[data-action="add-link"]')
  await capture('manual')
  assert.equal(await count('[data-fanke-modal][data-slot=dialog-content] #manual-url[data-slot=input]'), 1)
  assert.equal(await count('[data-glass-host]:not(.week-tabs)'), 0)
  await input('manual-url', 'https://untrusted.example')
  await click('[data-action="save-link"]')
  assert.equal(await count('#manual-msg.invalid'), 1)
  await input('manual-url', 'https://www.bilibili.com/video/BV1aB2cD3eF4/')
  await click('[data-action="save-link"]')
  await click('[data-action="remove-link"]')
  await click('[data-action="remove-link-ok"]')
  assert.equal(await count('[data-action="remove-link"]'), 0)
  assert.equal(await count('[data-action="external"]'), 0)
  await click('[data-action="route"][data-value="2"]')
  await until(() => count('.ep'), 'Missing girigiri episodes')
  await click('[data-action="route"][data-value="0"]')
  if (process.argv.includes('--online')) await checkPlayers()
  await click('.back-button')
  await click('[data-value="timeline"]')
  assert.ok(await count('.time-row'))
  await wait(2900)
  await capture('timeline')
  await click('[data-value="grid"]')
  await click('[data-action="seasons"]')
  await capture('seasons')
  await click('.season-choices button:not(.active):not(:disabled)')
  await click('[data-action="accounts"]')
  await capture('accounts')
  await click('[data-action="dismiss"]')
  await click('[data-action="settings"]')
  await until(() => caption === '#b6b6ba', 'Light caption did not dim')
  await click('[data-value="en"]')
  await until(
    () =>
      run(
        "document.title==='Fanshu' && document.documentElement.lang==='en' && document.body.innerText.includes('Appearance') && document.body.innerText.includes('Watchlist')",
      ),
    'Language did not switch',
  )
  await click('[data-value="zh"]')
  await click('[data-value="dark"]')
  await until(() => caption === '#111116', 'Dark caption did not dim')
  await capture('dark')
  assert.equal(await count('html.dark [data-slot=tabs-trigger][data-state=active][data-value=dark]'), 1)
  await click('[data-action="dismiss"]')
  await until(() => caption === '#20212a', 'Dark caption did not reset')
  await capture('night')
  await click('[data-action="settings"]')
  await click('[data-value="light"]')
  await click('[data-action="dismiss"]')
  await until(() => caption === '#ffffff', 'Light caption did not reset')
  await click('.card-hit[data-value="525565"]')
  await until(() => count('.ep'), 'No episodes for the Bilibili sample')
  await until(
    () => run("!document.querySelector('#episodes .i-Loader')"),
    'Timeout on episode refresh',
    30000,
  )
  await capture('multi')
  await click('.back-button')
  win.setSize(960, 640)
  await wait(300)
  await capture('small')
  assert.ok(await run('document.body.scrollWidth<=innerWidth'))
  await click('[data-action="step"][data-value="1"]')
  await capture('spring')
  await click('[data-action="step"][data-value="1"]')
  await capture('summer')
  await click('.card-hit')
  await capture('narrow-detail')
  assert.deepEqual(destinations, [])
  assert.deepEqual(logs, [])
}
async function checkPlayers() {
  async function check(kind) {
    await until(() => count('.ep'), 'No episodes available')
    assert.ok(
      !(await run(`document.querySelector('[data-action=play]').textContent.includes('浏览器')`)),
      'Unexpected external playback',
    )
    await click('.ep')
    await until(() => players.current?.ready, 'Missing viewer ' + kind, 25000)
    await wait(5000)
    const view = players.current?.view
    assert.ok(view, 'Missing viewer ' + kind)
    const wc = view.webContents
    assert.equal(players.current.kind, kind)
    assert.notEqual(wc.session, win.webContents.session)
    const result = await wc.executeJavaScript(`({
      location:location.origin+location.pathname, title:document.title.slice(0,60),
      player:document.querySelector('#video-container, #bilibili-player, #bofqi, .bpx-player-container')?.id,
      video:document.querySelectorAll('video').length,
      height:document.querySelector('video')?.clientHeight,
      bridge:typeof window.fanke, node:typeof require, msg:document.body.innerText.slice(0,180)
    })`)
    console.log('Viewer', kind, result)
    assert.equal(result.node, 'undefined')
    assert.equal(result.bridge, 'undefined')
    const shot = await wc.capturePage(undefined, { stayHidden: true, stayAwake: true }).catch(() => null)
    if (shot && !shot.isEmpty())
      fs.writeFileSync(path.join(out, kind + '.png'), shot.resize({ width: 900 }).toPNG())
    await capture('playing')
    await click('[data-action="exit-play"]')
    assert.equal(players.current, null)
  }
  await click('.back-button')
  await run(
    "const search=document.querySelector('#query');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,'正反対な君と僕');search.dispatchEvent(new Event('input',{bubbles:true}))",
  )
  await until(() => count('.card-hit[data-value="525565"]'), 'Search did not change the catalog')
  await click('.card-hit[data-value="525565"]')
  await until(() => count('.source[data-value="0"]'), 'No routes')
  await click('.source[data-value="0"]')
  await check('bilibili')
  await click('[data-action="route"][data-value="1"]')
  await check('gamer')
  await click('.back-button')
  await click('[aria-label="清空搜索"]')
  await click('.card-hit')
}
smoke()
  .then(() => {
    console.log('Smoke OK')
    app.exit(0)
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
