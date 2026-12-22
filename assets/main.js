// 官网的脚本：第一天那件小事、页头、首页的房间（story.js）。
// 没有依赖，不用 Cookie，不往浏览器里存东西，不加载任何第三方脚本，也不提交任何东西。

const calm = matchMedia('(prefers-reduced-motion: reduce)')
let going // 正在走的那一段；停下来就没有了

const roomEl = document.querySelector('#room')
if (roomEl) {
  // 字先上屏，再开房间：显卡忙的时候，光是开画布就能卡住好几秒。房间画不出来也不要紧：底下有一张静止的图
  const room = Promise.all([import('./story.js?v=57ce2ddbbe'), painted()]).then(([{ story }]) => story(roomEl, document.querySelector('.last'), write)).catch(() => void roomEl.classList.add('still'))
  firstDay(roomEl.querySelector('.app'), room)
  header(document.querySelector('.site-header'))
  for (const link of document.querySelectorAll('[data-walk]')) link.addEventListener('click', walk)
}

/** 等第一眼的字真的画出来。 */
function painted() {
  return new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
}

/** 会换的字也按标点断行，和页面上别处一样。 */
function write(el, text) {
  const parts = text.split(/(?<=[，。；：？！])/)
  el.replaceChildren(...(parts.length < 2 ? parts : parts.map((part) => Object.assign(document.createElement('span'), { className: 'part', textContent: part }))))
}

/** 第一天的那件小事可以真的做，照着应用来：按「开始」，窗透出一道缝；再答一个，三种都算走过，窗打开。什么都不存，刷新就从头来。 */
function firstDay(app, room) {
  const at = (name) => app.querySelector(name)
  const [title, why, start, answers, undo] = ['.app-title', '.app-why', '.app-start', '.app-answers', '[data-undo]'].map(at)
  const [ask, after] = roomEl.querySelector('.say').children
  const week = JSON.parse(app.dataset.steps)
  let step = 0
  let small = false
  /** 告诉房间答到哪一步了。人还没走到位就动了手，替他把剩下几步走完：墙上的字要站定了才看得见。
      房间来得晚，人已经翻走了，就不拉他回来。 */
  const tell = (stage) => {
    const here = scrollY
    room.then((r) => { const way = r?.answer(stage); if (way && !going && Math.abs(scrollY - here) < 2) stroll(way) })
  }
  /** 0 还没开始，1 开始了，2 答完了。 */
  function show(stage, answer) {
    const tall = app.offsetHeight
    const [text, reason, smaller] = week[step]
    const today = small ? smaller : text
    app.classList.toggle('walked', stage === 2)
    write(title, stage === 2 ? app.dataset[answer === 'later' ? 'aside' : 'walked'] : today)
    write(why, stage === 2 ? today : reason)
    start.hidden = stage !== 0
    at('[data-smaller]').hidden = small
    answers.hidden = stage !== 1
    undo.hidden = stage !== 2
    ask.hidden = stage === 2
    after.hidden = stage !== 2
    for (const b of answers.querySelectorAll('button')) b.setAttribute('aria-pressed', stage === 2 && b.dataset.answer === answer)
    tell(stage)
    // 手机上它是一张从底下升上来的纸：字多了少了，纸就慢慢升、慢慢退
    const less = tall - app.offsetHeight
    if (tall && less && !calm.matches) app.parentElement.animate([{ transform: `translateY(${-less}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
  }
  /** 换一页以后，键盘的焦点跟到新的那个按钮上。 */
  const go = (from, to, ...how) => { const keyboard = from.matches(':focus-visible'); show(...how); if (keyboard) to().focus() }
  const main = at('[data-start]')
  main.addEventListener('click', () => go(main, () => answers.querySelector('button'), 1))
  at('[data-smaller]').addEventListener('click', () => { small = true; go(at('[data-smaller]'), () => main, 0) })
  at('[data-swap]').addEventListener('click', () => { step = (step + 1) % week.length; small = false; show(0) })
  for (const b of answers.querySelectorAll('button')) {
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', 'true')
      tell(2)
      setTimeout(() => go(b, () => undo, 2, b.dataset.answer), 420) // 蓝点亮一下，再翻页
    })
  }
  undo.addEventListener('click', () => go(undo, () => main, 0))
  at('.app-day').textContent = new Date().toLocaleDateString(document.documentElement.lang, { weekday: 'long' })
  for (const b of start.querySelectorAll('button')) b.disabled = false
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

/** 页头：在房间里一直是同一个，夜里字变白（天黑、天亮的路上怎么退，在 story.js）。房间翻走以前它先退净，不压着后面的正文；
    回到结尾那间房，一屏放得下，它才跟着回来。深浅跟着手走，翻多快都不叠。 */
function header(bar) {
  const yours = roomEl.querySelector('.scene.yours')
  const pin = yours.querySelector('.pin')
  const last = document.querySelector('.last')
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
    bar.classList.toggle('slim', scrollY > vh * (tall.matches ? 0.25 : 0.6))
    bar.classList.toggle('dark', dark)
    theme.content = dark ? '#1f2937' : '#ced5e7' // 手机浏览器的顶栏跟着天黑
    document.documentElement.classList.toggle('end', top < vh) // 翻过了头，回弹露出来的是地面的颜色
  }
  addEventListener('scroll', update, { passive: true })
  new MutationObserver(update).observe(roomEl, { attributes: true, attributeFilter: ['class'] })
  update()
}
