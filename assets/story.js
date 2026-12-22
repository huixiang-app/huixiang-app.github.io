// 首页的房间：往下翻，窗一扇一扇开，一天过完，天黑；天又亮了，人走到手机跟前，看它怎么用；翻到最后回到同一间房，只开着一扇窗。
// 滚动条照常滚，这里只决定「翻到这儿，房间该是什么样子、人站在哪儿、哪段字在墙上」。
import { COUNT, LOOKS, TALL, createRoom, mixLook, seen, stand, windowAt } from './room.js?v=57ce2ddbbe'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ramp = (v, from, to) => clamp((v - from) / (to - from))
const ease = (t) => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t
/** 推开一扇窗的手感：起手慢，松手后滑一段才停。 */
const push = (t) => 1 - (1 - ease(t)) ** 1.7
// 光：二十八扇窗从 hush 开到 gold，正好是一个白天；入夜；天亮以后是新的一天，太阳换到左边，光往手机那边走
const DAY = ['dawn', 'hush', 'morning', 'noon', 'gold', 'dusk', 'late', 'night', 'early', 'break', 'open', 'high', 'low']

export async function story(root, last, write) {
  const view = root.querySelector('.room-view')
  const canvas = view.querySelector('canvas')
  const caption = view.querySelector('.caption')
  let room = matchMedia('(scripting: enabled)').matches && (await createRoom(canvas))
  if (!room) return void root.classList.add('still')
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const scenes = [...root.querySelectorAll('.scene')].map((el) => ({ el, name: el.classList[1], pin: el.querySelector('.pin'), words: el.querySelector('.words'), shown: -1 }))
  const on = Object.fromEntries(scenes.map((s) => [s.name, s]))
  const say = root.querySelector('.say') // 第一天墙上的那句话
  const hand = root.querySelector('.hand') // 手里的手机。它不淡入淡出：跟着页面上来，走的时候比墙快，因为离人近
  const rows = [...on.road.el.querySelectorAll('li')]
  const topics = [...on.screens.el.querySelectorAll('li')]
  const [dayNumber, dayText] = on.road.el.querySelector('.day').children
  const { day, steps } = JSON.parse(on.road.el.querySelector('#days').textContent)
  const things = [{ el: root.querySelector('.phones'), at: 'stand', round: 0.165 }, { el: root.querySelector('.paper'), at: 'yours', round: 0 }]
  const phones = [...things[0].el.children]
  const lastView = last.querySelector('.last-view')
  const bar = document.querySelector('.site-header')
  // iPhone 的 Safari 拿贴在屏幕上下边的颜色去涂状态栏和工具栏：上边一条、下边一条（样式里的 .rim），颜色跟着画面走
  const rims = CSS.supports('-webkit-touch-callout', 'none') ? [':not(.low)', '.low'].map((at) => [...root.querySelectorAll(`:is(.rim, .melt)${at}`)]) : []
  const asked = [] // 哪条边正等着画布的颜色：颜色隔一拍才回来，那时边上可能已经换成别的了
  const [ground, wall] = ['--ground', '--wall'].map((name) => getComputedStyle(root).getPropertyValue(name).match(/\w\w/g).map((v) => parseInt(v, 16)))

  let home = view // 画布现在挂在哪间房：前半页那间，或结尾那间
  let box // 画面多大
  let eyes // 人站的几个地方
  let looks
  let quality = 1 // 机器画不过来时往下降：少画些像素，不掉帧
  let gaps = [] // 最近二十来帧，各隔多少毫秒
  let trial // 刚降过一次：降之前的画质和快慢
  let capped = false
  let near = false // 翻过首屏才去取手机里的几张截图
  function measure() {
    const width = home.clientWidth
    const height = home.clientHeight
    const v = home.getBoundingClientRect()
    const found = [...home.querySelectorAll('.eye')].map((el) => {
      const r = el.getBoundingClientRect()
      const css = getComputedStyle(el)
      const side = +css.getPropertyValue('--side') || 1
      const [unit, x] = [r.width, r.left - v.left]
      return { name: el.classList[1]?.slice(3), unit, x, floor: r.height, side, cam: css.getPropertyValue('--walk') === '1' ? (width / 2 - x) / unit : 0, words: (width * (side < 0 ? 0.5 : 0.25) - x) / unit }
    })
    eyes = Object.assign(found, Object.fromEntries(found.map((e) => [e.name, e])))
    const tall = eyes[0].side < 0
    looks = Object.fromEntries(Object.entries(LOOKS).map(([name, l]) => [name, tall && TALL[name] ? { ...l, at: TALL[name] } : l]))
    box = { width, height, ratio: Math.max(0.9, Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.6e6 / (width * height))) * quality) }
    const [w, h] = [width, height].map((n) => Math.round(n * box.ratio))
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    const top = root.getBoundingClientRect().top
    for (const s of scenes) {
      const from = s.el.getBoundingClientRect().top - top
      s.from = from + parseFloat(getComputedStyle(s.el).paddingTop) // 字停住的那一刻
      s.to = from + s.el.offsetHeight - s.pin.offsetHeight // 字又动起来的那一刻
    }
    // 手机和纸：样式里摆好它们在自己那个机位上的样子，换算成在房间里的位置，人走动时才跟得上
    if (home === view && near) for (const t of things) {
      const { offsetLeft: left, offsetTop, offsetWidth, offsetHeight } = t.el
      t.rest = { left, base: offsetTop + offsetHeight, unit: eyes[t.at].unit }
      t.place = stand({ left, base: t.rest.base, width: offsetWidth, height: offsetHeight, round: offsetWidth * t.round }, eyes[t.at])
    }
  }

  /** 每画二十来帧看一眼中间那个数：跟不上就少画些像素；少画了也没变快，是浏览器本来就只给这么多帧（手机省电模式），再还原。 */
  function tune(gap) {
    if (gaps.push(gap) < 24) return
    const pace = gaps.sort((a, b) => a - b)[12]
    gaps = []
    if (trial) {
      capped = pace > trial.pace * 0.8
      if (capped) quality = trial.quality
      trial = undefined
    } else if (pace > 24 && box.ratio > 0.9 && !capped) {
      trial = { quality, pace }
      quality *= 0.62
    } else return
    measure()
  }

  /** 从一个地方走到下一个：窗距按比例变，别的跟着窗距走，墙上每一点都走直线，像真的往前走了一步。 */
  function camera(at) {
    const i = Math.min(Math.floor(at), eyes.length - 2)
    const [a, b] = [eyes[i], eyes[i + 1]]
    const t = at - i
    const unit = a.unit ** (1 - t) * b.unit ** t
    const s = Math.abs(b.unit - a.unit) > 0.5 ? (unit - a.unit) / (b.unit - a.unit) : t
    return { unit, side: a.side, ...Object.fromEntries(['x', 'floor', 'cam', 'words'].map((k) => [k, mix(a[k], b[k], s)])) }
  }

  const pose = () => ({ q: new Float32Array(COUNT), hour: 0, eye: 0, wind: 0, out: 0, drift: [0, 0] })
  const goal = pose()
  const now = pose()
  const flips = new Float32Array(COUNT) // 被点过的窗：0 没点，走到 1 就翻过来
  const flipped = new Uint8Array(COUNT)
  let count = 0
  let closing = 0
  let answered = 0 // 第一天：1 按了「开始」，窗先透一道缝；2 答完了
  let opening = 0 // 第一扇窗推开到哪儿了，按时间走
  let breath = 0 // 等人来点的时候，第一扇窗的窗沿亮几次
  let entrance = 1 // 进门那一下：窗挨个打开
  let ending = 0 // 结尾那扇窗
  let lit = 1 // 页头看得见几分

  /** 页头看得见几分；看不见了就不能点，和墙上的字一样。 */
  function lightBar(clear) {
    lit = clear
    bar.style.setProperty('--lit', clear)
    bar.classList.toggle('away', clear < 0.5)
  }

  /** 翻到 y，房间该是什么样子。 */
  function aim(y) {
    const vh = innerHeight
    const still = calm.matches
    const { first, road, night, back, screens, yours } = on
    closing = ramp(y, vh * 0.05, first.from - vh * 0.12)
    count = ramp(y, first.to + vh * 0.1, road.from) + 27 * ramp(y, road.from + vh * 0.08, road.to - vh * 0.14)
    const falling = ramp(y, road.to + vh * 0.06, night.from - vh * 0.1)
    const rising = ramp(y, night.to, back.from) // 天亮了，人也往手机那边走
    if (still) {
      closing = Math.round(closing)
      count = count > 1 ? Math.max(1, Math.round(count / 7) * 7) : Math.round(count)
    }
    for (let i = 0; i < COUNT; i++) {
      const before = 1 - ease(clamp(closing * 1.7 - ((COUNT - 1 - i) / (COUNT - 1)) * 0.7))
      goal.q[i] = Math.max(before, ease(clamp(count - i)))
    }
    goal.out = ramp(y, screens.to, yours.from) // 纸从手机背后出来
    goal.hour = closing + ramp(count, 1, COUNT) * 3 + falling * 3 + rising * 3 + ramp(y, screens.from, yours.from) * 2
    goal.eye = ease(ramp(y, vh * 0.2, first.from)) + ease(ramp(y, first.to, road.from + vh * 0.1)) + ease(falling) + ease(rising) + ease(goal.out)
    if (still) for (const k of ['eye', 'out']) goal[k] = Math.round(goal[k])
    goal.wind = still ? 0 : (y / vh) * 0.42
    // 字写在墙上：只在画面停住的时候原地出来、原地退，退完了人才往前走。最后一段跟着房间一起翻走，不用退
    for (const s of scenes) {
      const arrive = s === on.hero ? 1 : ramp(y, s.from - vh * 0.03, s.from + vh * 0.12)
      const leave = s === yours ? 1 : 1 - ramp(y, s.to - vh * (s === on.hero ? 0.2 : 0.12), s.to)
      const shown = Math.round(ease(Math.min(arrive, leave)) * 50) / 50
      if (shown === s.shown) continue
      s.shown = shown
      ;(s === first ? say : s.words).style.opacity = shown
      s.words.classList.toggle('away', shown < 0.5)
    }
    // 天黑和天亮的路上，墙色深深浅浅，什么颜色的字都看不清：页头和墙上的字一起退，换好颜色再一起出来
    const turning = y > road.to - vh * 0.12 && y < back.from + vh * 0.12
    const clear = turning ? Math.max(road.shown, night.shown, back.shown) : 1
    if (clear !== lit) lightBar(clear)
    // 竖屏上它是一张从底下升上来的纸，走的时候原路滑回去
    const past = y - first.to
    // 走远了就停在上面一点：竖屏那张纸底下还接着一截，不能垂回画面里
    hand.style.translate = past <= 0 ? '' : past < vh * 1.2 ? `0 ${(past * (eyes[0].side < 0 ? 3 : -1.1)).toFixed(1)}px` : '0 -70svh'
    const topic = Math.min(2, Math.floor(ramp(y, screens.from, screens.to) * 3))
    topics.forEach((li, i) => li.classList.toggle('now', i === topic))
    const page = y < (back.to + screens.from) / 2 ? 0 : topic + 1
    phones.forEach((li, i) => li.classList.toggle('on', i === page))
    tell(y, 1 - ramp(y, first.from - vh * 0.5, first.from - vh * 0.1))
  }

  // 墙上的小字：首屏一句；四段路时，走到哪天说哪件事；鼠标指着哪扇窗，就说哪扇
  const usual = caption.textContent
  let reading = -1
  let told = ''
  function tell(y, here) {
    const n = reading >= 0 ? reading : clamp(Math.ceil(count - 0.35) - 1, 0, COUNT - 1)
    caption.style.opacity = reading >= 0 && y < on.road.from ? 1 : here
    const key = [n, reading >= 0].join()
    if (key === told) return
    told = key
    rows.forEach((li, i) => {
      li.classList.toggle('now', i === Math.floor(n / 7))
      li.classList.toggle('past', i < Math.floor(n / 7))
    })
    const name = day.replace('{n}', n + 1)
    dayNumber.textContent = name
    write(dayText, steps[n])
    caption.textContent = reading >= 0 ? `${name}  ${steps[n]}` : usual
  }

  let frame = 0
  let before = 0
  let awake = true
  let lost = false // 画布被系统收走了
  let dipped = 0
  /** Safari 只在边上换了一条新的时才重新取色，所以不改旧的，换一条新的。 */
  const rim = (els, rgb) => els.forEach((el, i) => {
    if (!rgb) return void (el.hidden = true)
    const color = `rgb(${rgb.map(Math.round).join(', ')})`
    if (el.style.backgroundColor === color && !el.hidden) return
    const next = el.cloneNode()
    next.hidden = false
    next.style.backgroundColor = color
    el.replaceWith(next)
    els[i] = next
  })
  /** 屏幕上边、下边各是什么颜色：照画布上那一行；手里那张纸盖着底边时，是纸的颜色；画面不在那条边上了，就不管，交还给系统。
      返回 true：停下来了却还没取到最后的颜色，再来一帧。 */
  function dip(time, moving, at) {
    if (!rims.length || (moving && time - dipped < 45)) return false
    const want = []
    rims.forEach((els, i) => {
      asked[i] = false
      const y = i ? innerHeight - 4 : 4
      const row = y - at.home.top
      const paper = i && home === view && eyes[0].side < 0 && y > at.hand.top && y < at.hand.bottom + innerHeight * 0.6
      if (row < 0 || row >= at.home.height) rim(els)
      else if (paper) rim(els, [246, 246, 244])
      // 墙上可能有窗穿过，取中间那一档；地上可能有光斑，取偏暗的一档。房间翻走之前化进下面那一页，结尾那间从页里化出来
      else asked[i] = want.push({ els, i, y: row * box.ratio, share: i ? 0.15 : 0.5, over: home === view ? ground : wall, veil: 1 - (home === view ? ramp(at.room.bottom - y, 0, innerHeight * 0.38) : ramp(row, 0, innerHeight * 0.26)) })
    })
    const got = (colors) => want.forEach(({ els, i, over, veil }, n) => asked[i] && rim(els, colors[n].map((v, c) => mix(v, over[c], veil))))
    if (want.length && !room.rows(want, got)) return !moving
    dipped = time
    return false
  }
  const wake = () => {
    if (frame || !awake || lost) return
    before = performance.now()
    frame = requestAnimationFrame(tick)
  }
  function tick(time) {
    frame = 0
    tune(time - before)
    const dt = clamp((time - before) / 1000, 0.001, 0.05)
    before = time
    // 快翻到结尾了，就把画布搬过去；往回翻再搬回来
    const next = last.getBoundingClientRect().top < innerHeight * 1.2 ? lastView : view
    if (next !== home) {
      home = next
      home.append(canvas)
      measure()
    }
    const rects = rims.length && { home: home.getBoundingClientRect(), room: root.getBoundingClientRect(), hand: hand.getBoundingClientRect() }
    const moving = home === view ? walk(dt) : end(dt)
    ;(home === view ? root : last).classList.add('live')
    if (dip(time, moving, rects) || moving) frame = requestAnimationFrame(tick)
  }

  function paint(eye, scene) {
    const k = box.ratio
    room.draw({ ...scene, view: { ...eye, unit: eye.unit * k, x: eye.x * k, floor: eye.floor * k } })
  }

  /** 手机和纸跟着人走动；出了画面就不画。纸一开始藏在手机背后。 */
  function place(eye) {
    if (!near) return []
    const [phone, paper] = things.map((t) => t.place)
    const shown = [phone, { ...paper, left: mix(phone.left + (phone.width - paper.width) / 2, paper.left, ease(now.out)) }]
    return shown.filter((t, i) => {
      const { el, rest } = things[i]
      const p = seen(t, eye, now.drift)
      const k = eye.unit / rest.unit
      const inside = now.eye > 3 && p.left < box.width && p.left + el.offsetWidth * k > 0 && (i === 0 || now.out > 0)
      el.style.visibility = inside ? 'visible' : 'hidden'
      if (inside) el.style.transform = `translate(${(p.left - rest.left).toFixed(2)}px, ${(p.base - rest.base).toFixed(2)}px) scale(${k.toFixed(5)})`
      return inside
    })
  }

  function walk(dt) {
    const y = -root.getBoundingClientRect().top
    if (!near && y > innerHeight * 0.3) {
      near = true
      root.classList.add('near')
      measure()
    }
    aim(y)
    let moving = false
    const still = calm.matches
    const follow = (from, to, speed, near) => {
      const v = from + (to - from) * (1 - Math.exp(-dt * speed))
      if (Math.abs(to - v) < near) return to
      moving = true
      return v
    }
    now.hour = follow(now.hour, goal.hour, still ? 5 : 9, 0.0008)
    for (const k of ['eye', 'out']) now[k] = still ? goal[k] : follow(now[k], goal[k], 9, 0.0006)
    now.wind = follow(now.wind, goal.wind, 5, 0.001)
    for (const k of [0, 1]) now.drift[k] = still ? 0 : follow(now.drift[k], goal.drift[k], 3.2, 0.0006)
    if (entrance < 1) {
      entrance = Math.min(1, entrance + dt / 2.6)
      moving = true
    }
    const ajar = [0, 0.2, 1][answered]
    if (opening !== ajar) {
      opening = still ? ajar : opening < ajar ? Math.min(ajar, opening + dt / 1.9) : Math.max(ajar, opening - dt / 0.8)
      moving = true
    }
    // 第一扇窗单独关着、等人来点：窗沿亮三次，就停
    const alone = ramp(now.hour, 0.55, 1) * (1 - ramp(now.hour, 1.05, 1.6))
    if (alone > 0.95 && !answered && !still && breath < 3) {
      breath += dt / 2.8
      moving = true
    } else if (alone < 0.1) breath = 0
    const q = new Float32Array(COUNT)
    for (let i = 0; i < COUNT; i++) {
      now.q[i] = still ? goal.q[i] : follow(now.q[i], goal.q[i], 11, 0.0008)
      const wave = ease(clamp(entrance * 2.2 - (i % 7) * 0.075 - Math.floor(i / 7) * 0.24))
      let v = now.q[i] * wave
      if (i === 0) v = Math.max(v, push(ramp(opening, 0.06, 0.9)))
      if (flips[i] !== flipped[i]) {
        flips[i] = still ? flipped[i] : clamp(flips[i] + Math.sign(flipped[i] - flips[i]) * (dt / 0.9))
        moving = true
      }
      q[i] = v + (1 - 2 * v) * ease(flips[i])
    }
    const hour = Math.min(entrance < 1 ? 1 - ease(clamp(entrance * 1.3 - 0.1)) : now.hour, DAY.length - 1.0001)
    const at = Math.floor(hour)
    let look = mixLook(looks[DAY[at]], looks[DAY[at + 1]], hour - at)
    // 第一扇窗开了：光先照到窗沿，再落到地上，最后整间屋子暖起来；后面的窗一开，这份暖就化进白天里
    const warm = Math.max(ease(ramp(opening, 0.3, 1)), ease(ramp(q[0], 0.1, 1)) * ramp(now.hour, 0.9, 1)) * alone
    look = mixLook(look, looks.first, warm)
    const dark = ramp(hour, 5.2, 6.4) * (1 - ramp(hour, 7.4, 8.4))
    root.classList.toggle('dark', hour > 5.4 && hour < 8.5)
    root.classList.toggle('opened', answered === 2 && on.first.shown > 0.5)
    const eye = camera(now.eye)
    const glow = 0.8 - 0.55 * Math.cos(breath * 2 * Math.PI)
    paint(eye, { q, look, drift: now.drift, wind: now.wind, leak: [0.34 * alone, alone * glow * (1 - ramp(q[0], 0, 0.3))], beam: 0.11 * alone, stars: dark * 0.9, things: place(eye) })
    caption.style.translate = `${eye.x - (3.36 - (now.eye > 1 ? 1 : now.eye)) * eye.unit}px ${eye.floor - 0.37 * eye.unit}px`
    now.view = eye
    return moving
  }

  /** 结尾：同一间房，只开着一扇窗。看见了，它才打开。 */
  function end(dt) {
    const rect = last.getBoundingClientRect()
    const show = rect.top < innerHeight * 0.4
    ending = calm.matches ? 1 : clamp(ending + (show ? dt / 1.7 : 0))
    const q = new Float32Array(COUNT)
    q[0] = push(ramp(ending, 0.08, 0.9))
    const warm = ease(ramp(ending, 0.2, 1))
    paint(eyes[0], { q, look: mixLook(looks.hush, looks.first, warm), leak: [0.2, 1 - ramp(q[0], 0, 0.15)], beam: 0.11 })
    return ending > 0 && ending < 1
  }

  measure()
  aim(-root.getBoundingClientRect().top)
  for (const k of ['hour', 'eye', 'wind', 'out']) now[k] = goal[k]
  now.q.set(goal.q)
  // 静止的图还没露面，才从关着的窗演起；已经看见窗开着了，就直接接上
  const picture = view.querySelector('img')
  if (!calm.matches && scrollY < innerHeight * 0.3 && (!picture.complete || getComputedStyle(picture).opacity < 0.05)) entrance = 0
  tick((before = performance.now()))
  const look = () => {
    // 房间整个翻过去以后，就不画了
    const covered = root.nextElementSibling.getBoundingClientRect().top <= 0
    awake = !covered || last.getBoundingClientRect().top < innerHeight * 1.2
    if (!awake) rims.forEach((els, i) => { asked[i] = false; rim(els) })
    wake()
  }
  addEventListener('scroll', look, { passive: true })
  const resized = new ResizeObserver(() => { measure(); wake() })
  for (const el of [root, view, lastView]) resized.observe(el)
  calm.addEventListener('change', wake)
  // 网页在后台待久了，手机会把画布收走。说一声还要，回来时它就还；还回来重建一遍，接着画。三秒还没还，先用静止的图
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    cancelAnimationFrame(frame)
    frame = 0
    setTimeout(settle, 3000)
  })
  canvas.addEventListener('webglcontextrestored', async () => {
    room = await createRoom(canvas)
    if (!room) return settle()
    lost = false
    told = ''
    for (const s of scenes) s.shown = -1
    root.classList.remove('still')
    measure()
    wake()
  })
  function settle() {
    if (!lost) return
    if (document.hidden) return void setTimeout(settle, 3000)
    root.classList.replace('live', 'still')
    last.classList.remove('live')
    for (const els of rims) rim(els)
    for (const el of [say, hand, ...things.map((t) => t.el), ...scenes.map((s) => s.words)]) el.removeAttribute('style')
    lightBar(1)
  }

  // 指着一扇窗，墙上的小字说那天做什么；点它，它就开合
  const hit = (e) => {
    if (home !== view || now.eye > 3.2 || e.target.closest('a, button, .hand, .words:not(.away) > *')) return -1
    const v = view.getBoundingClientRect()
    return windowAt(e.clientX - v.left, e.clientY - v.top, now.view)
  }
  const read = (i) => { if (i !== reading) { reading = i; wake() } }
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return
    const i = hit(e)
    read(i)
    root.classList.toggle('on-window', i >= 0)
    goal.drift = [(e.clientX / innerWidth - 0.5) * 0.9, (0.5 - e.clientY / innerHeight) * 0.35]
    wake()
  })
  root.addEventListener('pointerleave', () => { read(-1); goal.drift = [0, 0]; wake() })
  root.addEventListener('click', (e) => {
    const i = hit(e)
    if (e.pointerType !== 'mouse') read(i)
    if (i < 0) return
    flipped[i] ^= 1
    wake()
  })
  // 用键盘走到墙上的按钮：把那一段翻到眼前
  root.addEventListener('focusin', (e) => {
    const s = scenes.find((x) => x.words.contains(e.target))
    if (s && (s.shown < 1 || -root.getBoundingClientRect().top < s.from) && e.target.matches(':focus-visible')) scrollTo({ top: root.offsetTop + s.from + (s === on.hero ? 0 : innerHeight * 0.13), behavior: 'instant' })
  })
  return {
    /** 第一天答到哪一步了。返回人离站定还差多远：没走到、快走开了都不是 0。 */
    answer(value) {
      answered = value
      wake()
      if (root.classList.contains('still')) return 0 // 静止的图，字一直都在
      const y = -root.getBoundingClientRect().top
      const way = clamp(y, on.first.from + innerHeight * 0.13, on.first.to - innerHeight * 0.13) - y
      return Math.abs(way) < 2 ? 0 : way
    },
  }
}
