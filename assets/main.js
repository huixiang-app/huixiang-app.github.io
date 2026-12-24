// 官网的脚本：第一天那件小事、页头、首页的房间（story.js）。
// 没有依赖，不用 Cookie，不往浏览器里存东西，不加载任何第三方脚本，也不提交任何东西。

const calm = matchMedia('(prefers-reduced-motion: reduce)')
let going // 正在走的那一段；停下来就没有了

const roomEl = document.querySelector('#room')
if (roomEl) {
  // 字先上屏，再开房间：显卡忙的时候，光是开画布就能卡住好几秒。房间画不出来也不要紧：底下有一张静止的图
  const room = Promise.all([import('./story.js?v=a239ce11af'), painted()]).then(([{ story }]) => story(roomEl, document.querySelector('.last'), write)).catch(() => void roomEl.classList.add('still'))
  firstDay(roomEl.querySelector('.app'), room)
  header(document.querySelector('.site-header'))
  for (const link of document.querySelectorAll('[data-walk]')) link.addEventListener('click', walk)
  film(document.querySelector('.peek'), document.querySelector('#film'))
}

/** 等第一眼的字真的画出来。 */
function painted() {
  return new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
}

/** 会换的字也按标点断行，和页面上别处一样。 */
function write(el, text) {
  const parts = text.split(/(?<=[，、。；：？！])/)
  el.replaceChildren(...(parts.length < 2 ? parts : parts.map((part) => Object.assign(document.createElement('span'), { className: 'part', textContent: part }))))
}

/** 第一天的那件小事可以真的做，照着应用来：「做了」或者「先放下」，两种都算走过，手机里的窗和墙上的窗一起开。
    放下的，还能让明天那件小一点。什么都不存，刷新就从头来。 */
function firstDay(app, room) {
  const at = (name) => app.querySelector(name)
  const [title, why, promise, ask, done] = ['.app-title', '.app-why', '.app-promise', '.app-ask', '.app-done'].map(at)
  const [did, smaller, swap, later, undo, tomorrow] = ['done', 'smaller', 'swap', 'later', 'undo', 'tomorrow'].map((name) => at(`[data-${name}]`))
  const [before, after] = roomEl.querySelector('.say').children
  const week = JSON.parse(app.dataset.steps)
  let step = 0
  let small = false // 要过小一点的，换一件也还是小的，应用就是这样
  let answer // walked 做了，aside 先放下；还没答就没有
  let easier = false // 说好了明天改小一点
  /** 告诉房间答了没有。人还没走到位就动了手，替他把剩下几步走完：墙上的字要站定了才看得见。
      房间来得晚，人已经翻走了，就不拉他回来。 */
  const tell = () => {
    const here = scrollY
    room.then((r) => { const way = r?.answer(!!answer); if (way && !going && Math.abs(scrollY - here) < 2) stroll(way) })
  }
  function show() {
    const tall = app.offsetHeight
    const [text, reason, less] = week[step]
    app.classList.toggle('walked', !!answer)
    write(title, answer ? app.dataset[answer] : small ? less : text)
    write(why, answer ? text : reason)
    promise.hidden = !easier
    ask.hidden = before.hidden = !!answer
    done.hidden = after.hidden = !answer
    smaller.hidden = small
    tomorrow.hidden = answer !== 'aside' || easier
    tell()
    // 手机上它是一张从底下升上来的纸：字多了少了，纸就慢慢升、慢慢退
    const drop = tall - app.offsetHeight
    if (tall && drop && !calm.matches) app.parentElement.animate([{ transform: `translateY(${-drop}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
  }
  /** 按一下，换一页。按的那个收走了，键盘的焦点跟到接下来的那个上。 */
  const press = (button, change, next) => button.addEventListener('click', () => {
    const keyboard = button.matches(':focus-visible')
    change()
    show()
    if (keyboard) next.focus()
  })
  press(did, () => { answer = 'walked' }, undo)
  press(smaller, () => { small = true }, did)
  press(swap, () => { step = (step + 1) % week.length }, swap)
  press(later, () => { answer = 'aside' }, undo)
  press(undo, () => { answer = undefined; easier = false }, did)
  press(tomorrow, () => { easier = true }, undo)
  app.addEventListener('touchstart', () => {}, { passive: true }) // iPhone 的 Safari 要有人听着手指，按下去的样子才出来
  at('.app-day span').textContent = today()
  for (const b of app.querySelectorAll('button')) b.disabled = false
}

/** 今天是几月几日、星期几，照应用的写法（lib/day-said.ts）：哪个在前、中间有没有逗号看语言，英文照英国的。 */
function today() {
  const lang = document.documentElement.lang.replace(/^en$/, 'en-GB')
  const [date, week] = [{ month: 'long', day: 'numeric' }, { weekday: 'long' }].map((how) => new Date().toLocaleDateString(lang, how))
  const [first, next] = new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric', weekday: 'long' }).formatToParts()
  return first.type === 'weekday' ? `${first.value}${next.value.trimEnd()} ${date}` : `${date} ${week}`
}

/** 去下一幕是走过去，不是一下跳到。别的和普通链接一样：地址换掉，返回键回得来，走到了键盘和读屏从那儿接着走。 */
function walk(e) {
  const there = document.querySelector(this.hash)
  const way = there.getBoundingClientRect().top - parseFloat(getComputedStyle(there).scrollMarginTop)
  // 在新标签页里打开、开了「减少动态」、已经站在那儿了：交给浏览器
  if (e.metaKey || e.ctrlKey || e.shiftKey || Math.abs(way) < 2 || calm.matches) return
  e.preventDefault()
  history[location.hash === this.hash ? 'replaceState' : 'pushState'](null, '', this.hash) // 同一个地址再点一次，不多记一步
  stroll(way, () => there.focus({ preventScroll: true }))
}

/** 走一段路。手感和推窗一样：起手慢，松手后滑一段；手一碰就停，听手的。路短就走得快些。 */
function stroll(way, arrived) {
  const from = scrollY
  if (calm.matches) return scrollTo({ top: from + way, behavior: 'instant' })
  going?.abort()
  const hand = (going = new AbortController())
  hand.signal.addEventListener('abort', () => { if (going === hand) going = undefined })
  for (const kind of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate']) addEventListener(kind, () => hand.abort(), { passive: true, signal: hand.signal })
  const start = performance.now()
  const long = Math.min(1100, Math.max(360, 1060 * Math.sqrt(Math.abs(way) / innerHeight)))
  const step = (time) => {
    if (hand.signal.aborted) return
    const t = Math.min(1, Math.max(0, (time - start) / long))
    scrollTo({ top: from + way * (1 - (1 - t * t * (3 - 2 * t)) ** 1.7), behavior: 'instant' })
    if (t < 1) return void requestAnimationFrame(step)
    hand.abort()
    arrived?.()
  }
  requestAnimationFrame(step)
}

/** 短片：点一下，那扇小圆窗放大成整块屏幕；关上、看完，再缩回原处，人还在刚才那面墙跟前。没点开以前什么也不下载。
    横的竖的各一版，时间线一模一样：手机一转，从同一刻换成另一版接着放。 */
function film(link, box) {
  const video = box.querySelector('video')
  const close = box.querySelector('button')
  let place = 0 // 点开的时候，页面翻到哪儿
  let moving // 正在张开或者缩回的那段动画，停着就没有
  let shutting = false
  let fading // 关的时候，声音一点点轻下去
  let loud = 1 // 关之前多大声
  let over = false // 在系统的全屏里放完了，正要出来，出来就关上
  let told = false // 译文替人打开过没有
  /** 从小圆窗开到四角都露出来；减少动态时只淡入淡出。 */
  const iris = (direction) => {
    const { left, top, width } = link.firstElementChild.getBoundingClientRect()
    const [x, y] = [left + width / 2, top + width / 2]
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    const circle = (r) => ({ clipPath: `circle(${r}px at ${x}px ${y}px)` })
    return box.animate(calm.matches ? [{ opacity: 0 }, { opacity: 1 }] : [circle(width / 2), circle(far)], { duration: calm.matches ? 160 : 900, easing: 'cubic-bezier(0.6, 0, 0.2, 1)', direction, fill: 'both' })
  }
  /** iPhone 上状态栏和工具栏跟着片子暗下来。Safari 只认刚贴到屏幕边上的窄条（见 README），所以全张开了才贴，关之前撕掉。 */
  const dim = (on) => {
    for (const el of box.querySelectorAll('i')) el.remove()
    if (on && CSS.supports('-webkit-touch-callout', 'none')) box.append(...['', 'low'].map((name) => Object.assign(document.createElement('i'), { className: name })))
  }
  const whole = () => document.fullscreenElement || video.webkitDisplayingFullscreen // 系统的全屏，iPhone 上是后一个。它管着的时候别去动
  const upright = matchMedia('(max-aspect-ratio: 9/10)') // 和 <source> 上写的一样
  /** 正放着的不是该放的那一版（横的、竖的），就从同一刻换过去；上回断了网没取到的，也重新取。 */
  const fit = () => {
    const right = video.currentSrc.includes('-tall') === upright.matches
    const lost = video.error || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE
    if (!video.currentSrc || (right && !lost) || whole()) return
    const { currentTime, paused } = video
    video.load()
    video.currentTime = currentTime
    if (!paused) video.play().catch(() => {})
  }
  link.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !box.showModal) return // 在新标签页里打开，或者浏览器太老：直接看视频文件
    e.preventDefault()
    place = scrollY
    box.toggleAttribute('data-keys', !e.detail)
    video.controls = !e.detail
    fit()
    // 放的是别的语言的片子，译文一开始就该在。Safari 要系统里开了字幕才认 <track default>，所以替它打开；只管头一回，之后开还是关听人的。
    if (!told) for (const track of video.textTracks) if (track.kind === 'subtitles') track.mode = 'showing'
    told = true
    const { currentTime } = video
    if (currentTime) video.currentTime = currentTime // 不说清楚从哪儿接着放，Safari 会跳到最近的关键帧，差出两三秒
    box.showModal()
    video.focus({ preventScroll: true }) // 键盘直接管得到它
    video.play().catch(() => { video.controls = true }) // 不让自动放，就把按钮摆出来
    const opening = (moving = iris('normal'))
    opening.finished.then(() => {
      if (shutting) return // 半路又缩回去了
      opening.cancel() // 全张开就把圆撤掉，不然手机一转盖不住边
      moving = undefined
      dim(true)
    }, () => {})
  })
  const stay = () => { if (scrollY !== place) scrollTo({ top: place, behavior: 'instant' }) } // Safari 里翻页键会带着底下的页面走
  const shut = () => {
    if (shutting) return
    shutting = true
    stay()
    dim(false)
    if (moving) moving.reverse() // 还没全张开：从半路缩回去，不先跳到最大
    else moving = iris('reverse')
    moving.finished.then(() => box.close(), () => {})
    loud = video.volume
    let left = 8
    fading = setInterval(() => {
      if (--left) video.volume = (loud * left) / 8
      else { clearInterval(fading); video.pause() }
    }, 45)
  }
  // 不管怎么关上的（连按两次 Esc，浏览器会不等人直接关），都收拾回原样，不留到下一回。
  box.addEventListener('close', () => {
    clearInterval(fading)
    video.pause()
    if (video.currentTime > video.duration - 9) video.currentTime = 0 // 看完了，或者在最后那一镜里关的：下回从头放
    if (shutting) video.volume = loud
    moving?.cancel()
    moving = undefined
    shutting = over = false
    stay() // 翻页的惯性可能刚停
  })
  /** 手机转了方向，或者从系统的全屏里出来（在里头可能已经转过、放完了）。 */
  const turn = () => {
    if (!box.open || shutting) return
    if (over && !whole()) return shut()
    fit()
    dim(true)
  }
  upright.addEventListener('change', turn)
  for (const left of ['fullscreenchange', 'webkitendfullscreen']) video.addEventListener(left, turn)
  box.addEventListener('keydown', (e) => { if (e.key === 'Tab') box.toggleAttribute('data-keys', true) }) // 用键盘的人才看得到焦点框：手指点开，Safari 也会画
  // 手指、鼠标点开的，先不给播放按钮：iPhone 会把它们摆在正中、压上一层黑，正好糊住第一句话。碰一下画面、动一下鼠标、按一下键，就有了。
  const tools = () => { if (!moving) video.controls = true }
  box.addEventListener('click', tools)
  box.addEventListener('keydown', tools)
  box.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') tools() })
  box.addEventListener('cancel', (e) => { e.preventDefault(); shut() })
  close.addEventListener('click', (e) => { e.preventDefault(); shut() })
  // 空格停、放：Safari 的视频从来不认，还会去翻底下的页面；别的浏览器有按钮才认。
  video.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || (video.controls && !('webkitPresentationMode' in video))) return
    e.preventDefault()
    if (video.paused) video.play()
    else video.pause()
  })
  video.addEventListener('play', () => { over = false })
  // 放完了，停在最后那句话上往回缩，不闪回开头；在系统的全屏里，先从那里头出来。
  video.addEventListener('ended', () => {
    over = !!whole()
    if (!over) shut()
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else video.webkitExitFullscreen()
  })
}

/** 页头：在房间里一直是同一个，夜里字变白（天黑、天亮的路上怎么退，在 story.js）。房间翻走以前它先退净，不压着后面的正文；
    回到结尾那间房，一屏放得下，它才跟着回来。深浅跟着手走，翻多快都不叠。 */
function header(bar) {
  const yours = roomEl.querySelector('.scene.yours')
  const pin = yours.querySelector('.pin')
  const last = document.querySelector('.last')
  const menu = bar.querySelector('[popover]')
  const theme = document.querySelector('meta[name="theme-color"]')
  const tall = matchMedia('(max-aspect-ratio: 9/10)')
  const update = () => {
    const vh = innerHeight
    const { top, height } = last.getBoundingClientRect()
    const rest = yours.getBoundingClientRect().bottom - pin.offsetHeight // 最后一段还停多久；负的是已经在往上翻
    const back = height <= vh + 8 ? 1 - top / vh / 0.12 : 0
    const clear = roomEl.classList.contains('still') ? 1 : Math.min(1, Math.max(0, rest / vh / 0.12, back))
    const dark = roomEl.classList.contains('dark')
    bar.style.opacity = clear
    bar.classList.toggle('blank', !clear)
    if (!clear || bar.classList.contains('away')) menu.hidePopover?.() // 页头退了，开着的语言单子也收起来
    bar.classList.toggle('slim', scrollY > vh * (tall.matches ? 0.25 : 0.6))
    bar.classList.toggle('dark', dark)
    theme.content = dark ? '#1f2937' : '#ced5e7' // 手机浏览器的顶栏跟着天黑
    document.documentElement.classList.toggle('end', top < vh) // 翻过了头，回弹露出来的是地面的颜色
  }
  addEventListener('scroll', update, { passive: true })
  new MutationObserver(update).observe(roomEl, { attributes: true, attributeFilter: ['class'] })
  update()
}
