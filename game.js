// My Game: starter game. Replace the gameplay in play()/drawPlay() and keep the screens:
// title (Play / Settings), pause (Resume / Restart / Settings / Quit to title), settings, results.
// Everything works with a controller, a keyboard, a mouse and touch through the runtime modules.
// The screens are the kit's standard look (ui.js); make them this game's with its theme (colours)
// and its key art on the title (drawKeyArt).
import { input } from './input.js'
import { createMenu } from './menu.js'
import { fitCanvas } from './fit.js'
import { createAudio } from './audio.js'
import { createSave, createSettings } from './save.js'
import { createSettingsScreen } from './settings.js'
import { drawPrompts } from './prompts.js'
import { createTheme, createUI, glow } from './ui.js'
import { createTouchControls } from './touch.js'

const { id: ID } = await fetch(new URL('./pushplay.json', import.meta.url)).then(response => response.json())
// The drawing space is at least 1280×800 (a Deck's screen), or a phone's 720×1280 / 1280×720 for a
// phone game. fill makes it grow to the screen's shape, so a TV, a tablet or a tall phone has no
// bars: W and H follow the screen (layout() runs on every resize), and what decides the game stays
// inside the MIN_W × MIN_H in the middle (field()), so a bigger screen never makes it easier.
const MIN_W = 1280
const MIN_H = 800
/** A phone game: thumbs on glass, a notch and a home bar (fit.safe), text that reads at arm's length. */
const PHONE = false
const canvas = document.getElementById('game')
const fit = fitCanvas(canvas, { w: MIN_W, h: MIN_H, letterbox: '#0d0f14', fill: true })
const ctx = fit.ctx
input.attach(canvas, MIN_W, MIN_H)
let W = fit.w
let H = fit.h
/** The MIN_W × MIN_H area in the middle of the screen, where orbs appear. */
const field = () => ({ x: (W - MIN_W) / 2, y: (H - MIN_H) / 2, w: MIN_W, h: MIN_H })

const settings = createSettings(ID) // <id>-settings-v1: volumes, reduced shake, text size, graphics (settings.data.quality: draw less on 'low')
const audio = createAudio({ settings })
const save = createSave(ID, 1, { best: 0 }) // <id>-save-v1
// On-screen stick and A button for touch play; they only show while the player uses touch.
const touch = createTouchControls(input, { buttons: ['a'], labels: { a: 'Boost' } })

/** Numbers worth tuning live here so they're easy to find (and to change from the ?debug console). */
const TUNING = { speed: 460, radius: 24, roundSeconds: 30, orbRadius: 18 }
/** Text sizes: phone text stays at 32px or more (the check's phone pass measures every fillText). */
const UI = PHONE ? 1.35 : 1
const PROMPT_SIZE = PHONE ? 44 : 24

// The game's look: the kit's theme with this game's colours over it (accent marks what is
// focused; info is a second colour for the art). ui draws the title, pause and results screens.
const theme = createTheme({ accent: '#ffb547', info: '#5cc8ff' })
// template: the layout of the title, pause and results (console, marquee, storybook, party, cinematic, zen).
const ui = createUI({ fit, input, settings, theme, template: 'console', name: 'My Game', tagline: 'Collect the orbs before the time runs out.', minText: PHONE ? 32 : 0 })

const state = {
  screen: 'title', // title | playing | paused | settings | gameover
  from: 'title', // where Settings returns to
  player: { x: W / 2, y: H / 2 },
  orb: { x: W / 3, y: H / 3 },
  score: 0,
  /** The best before this round, for the results. */
  best: 0,
  time: TUNING.roundSeconds,
  shake: 0
}
// The check presses Start and expects state.screen 'paused', taps titleMenu's first item, clicks
// and taps pauseButton, and taps pauseMenu's first item (Resume) on a phone.
window.__game = { state, TUNING, save, settings, get titleMenu() { return titleMenu }, get pauseMenu() { return pauseMenu }, get pauseButton() { return pauseButton() } }
const debug = new URLSearchParams(location.search).has('debug')

// The rows keep their size and place; the focused one's description and chips show under them. ui.js places the menus.
const titleMenu = createMenu(
  [
    {
      id: 'play',
      label: 'Play',
      verb: 'Play',
      // A getter, so the button reads right for whatever the player holds.
      get description() {
        return `Hold ${input.label('a')} to boost.`
      },
      get chips() {
        return [`${TUNING.roundSeconds} sec`, ...(save.data.best ? [{ text: `Best ${save.data.best}`, accent: true }] : [])]
      }
    },
    { id: 'settings', label: 'Settings', secondary: true }
  ],
  { style: 'console' }
)
const pauseMenu = createMenu(
  [
    { id: 'resume', label: 'Resume' },
    { id: 'restart', label: 'Restart' },
    { id: 'settings', label: 'Settings' },
    { id: 'title', label: 'Quit to title' }
  ],
  { style: 'console' }
)
const overMenu = createMenu(
  [
    { id: 'again', label: 'Play again' },
    { id: 'title', label: 'Title', button: 'b' }
  ],
  { style: 'console', direction: 'row' }
)
const settingsScreen = createSettingsScreen({ settings, audio, input, style: 'console', name: 'My Game' })

/** Keep the player and orb where they were in the middle when the screen changes shape. */
function layout() {
  const before = field()
  W = fit.w
  H = fit.h
  const after = field()
  for (const p of [state.player, state.orb]) {
    p.x += after.x - before.x
    p.y += after.y - before.y
  }
}
layout()
fit.onResize(layout)

// On-screen pause button for mouse and touch players (a controller uses Start, a keyboard Esc).
// Top-right, inside the safe area (a phone's notch and corners), ≥ 56×56.
const pauseButton = () => ({ x: W - fit.safe.right - 88, y: fit.safe.top + 32, w: 56, h: 56 })
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h

// The launcher opened its overlay, the window lost focus or was hidden (a phone's screen locked),
// or every controller disconnected.
input.onPause(() => {
  if (state.screen === 'playing') pause()
})

function startRound() {
  Object.assign(state, { score: 0, time: TUNING.roundSeconds, shake: 0, screen: 'playing' })
  state.player = { x: W / 2, y: H / 2 }
  placeOrb()
}
function pause() {
  pauseMenu.select('resume')
  state.screen = 'paused'
  save.save()
}
function openSettings(from) {
  state.from = from
  state.screen = 'settings'
}
/** A new orb inside the middle area (and the phone's safe area), whatever the screen's shape. */
function placeOrb() {
  const s = fit.safe
  const f = field()
  const x0 = Math.max(f.x, s.left) + 80
  const x1 = Math.min(f.x + f.w, W - s.right) - 80
  const y0 = Math.max(f.y, s.top) + 120
  const y1 = Math.min(f.y + f.h, H - s.bottom) - 120
  state.orb = { x: x0 + Math.random() * (x1 - x0), y: y0 + Math.random() * (y1 - y0) }
}
function endRound() {
  state.screen = 'gameover'
  overMenu.select('again')
  state.best = save.data.best
  if (state.score > save.data.best) {
    save.data.best = state.score
    save.save()
  }
}

function update(dt) {
  touch.enabled = state.screen === 'playing'
  touch.update()
  switch (state.screen) {
    case 'title': {
      const choice = titleMenu.update(input, dt)
      if (choice === 'play') startRound()
      if (choice === 'settings') openSettings('title')
      return
    }
    case 'settings':
      if (settingsScreen.update(input, dt) === 'back') state.screen = state.from
      return
    case 'paused': {
      const choice = pauseMenu.update(input, dt)
      if (choice === 'resume' || choice === 'back') state.screen = 'playing'
      if (choice === 'restart') startRound()
      if (choice === 'settings') openSettings('paused')
      if (choice === 'title') state.screen = 'title'
      return
    }
    case 'gameover': {
      const choice = overMenu.update(input, dt)
      if (choice === 'again') startRound()
      if (choice === 'title' || choice === 'back') state.screen = 'title'
      return
    }
  }
  play(dt)
}

/** One frame of gameplay. */
function play(dt) {
  if (input.pointer.pressed && inside(input.pointer, pauseButton())) input.requestMenu()
  if (input.pressed('menu')) return pause()

  const p = state.player
  const speed = TUNING.speed * (input.held('a') ? 1.6 : 1)
  // Stick / keys / the on-screen stick move; a pointer (mouse, or a finger off the controls) drags the player towards it.
  let dx = input.x
  let dy = input.y
  if (input.pointer.down && !touch.active && (input.mode === 'mouse' || input.mode === 'touch')) {
    const ax = input.pointer.x - p.x
    const ay = input.pointer.y - p.y
    const d = Math.hypot(ax, ay)
    if (d > 8) (dx = ax / d), (dy = ay / d)
  }
  p.x = Math.max(TUNING.radius, Math.min(W - TUNING.radius, p.x + dx * speed * dt))
  p.y = Math.max(TUNING.radius, Math.min(H - TUNING.radius, p.y + dy * speed * dt))

  if (Math.hypot(state.orb.x - p.x, state.orb.y - p.y) < TUNING.radius + TUNING.orbRadius) {
    state.score++
    state.shake = settings.data.reducedShake ? 0 : 0.25
    audio.tone({ freq: 520 + state.score * 20, dur: 0.1, slide: 300 })
    placeOrb()
  }
  state.shake = Math.max(0, state.shake - dt)
  state.time -= dt
  if (state.time <= 0) {
    state.time = 0
    audio.tone({ freq: 220, dur: 0.4, type: 'triangle', slide: -120 })
    endRound()
  }
}

const font = (weight, px) => ui.font('display', weight, px * UI)
const promptSize = () => PROMPT_SIZE * settings.data.textScale

/**
 * The title's key art, in the right side of the screen (the top on a tall one): draw what the game
 * is about, large, in its colours. This one shows the starter's orbs and player.
 */
function drawKeyArt(ctx, r) {
  ctx.fillStyle = '#121726'
  ctx.fillRect(r.x, r.y, r.w, r.h)
  glow(ctx, r.x + r.w * 0.7, r.y + r.h * 0.3, r.w * 0.55, theme.accent, 0.28)
  glow(ctx, r.x + r.w * 0.4, r.y + r.h * 0.85, r.w * 0.6, theme.info, 0.2)
  const orb = (x, y, rad, color) => {
    const g = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.35, rad * 0.1, x, y, rad)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.35, color)
    g.addColorStop(1, '#0d0f14')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  orb(r.x + r.w * 0.78, r.y + r.h * 0.28, r.h * 0.06, theme.info)
  orb(r.x + r.w * 0.55, r.y + r.h * 0.62, r.h * 0.045, theme.info)
  orb(r.x + r.w * 0.88, r.y + r.h * 0.7, r.h * 0.035, theme.info)
  orb(r.x + r.w * 0.66, r.y + r.h * 0.42, r.h * 0.11, theme.accent)
}

function draw() {
  const safe = fit.safe
  ctx.save()
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * 12 * state.shake, (Math.random() - 0.5) * 12 * state.shake)
  ctx.fillStyle = '#141a2a'
  ctx.fillRect(-20, -20, W + 40, H + 40)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  if (state.screen === 'title') {
    ui.title(ctx, { menu: titleMenu, art: drawKeyArt })
  } else if (state.screen === 'settings') {
    settingsScreen.draw(ctx, { ui })
  } else if (state.screen === 'gameover') {
    const best = state.score > state.best
    ui.results(ctx, {
      menu: overMenu,
      score: state.score,
      badge: best && state.score > 0 ? 'New best' : '',
      line: best ? (state.best ? `${state.score - state.best} more than your last best.` : 'Your first score.') : `Best ${state.best}${state.best - state.score <= 2 ? `: ${state.best - state.score} away.` : '.'}`,
      stats: [
        { label: 'Orbs', value: state.score },
        { label: 'Seconds', value: TUNING.roundSeconds },
        { label: 'Best', value: save.data.best, accent: true }
      ]
    })
  } else {
    drawPlay()
    if (state.screen === 'paused') {
      ui.pause(ctx, {
        menu: pauseMenu,
        stats: [
          { label: 'Orbs', value: state.score },
          { label: 'Time left', value: `${Math.ceil(state.time)}s` },
          { label: 'Best', value: save.data.best, accent: true }
        ]
      })
    }
  }
  ctx.restore()
  if (debug) drawDebug()
}

function drawPlay() {
  const safe = fit.safe
  ctx.fillStyle = '#5cc8ff'
  ctx.beginPath()
  ctx.arc(state.orb.x, state.orb.y, TUNING.orbRadius, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffb547'
  ctx.beginPath()
  ctx.arc(state.player.x, state.player.y, TUNING.radius, 0, Math.PI * 2)
  ctx.fill()

  // HUD inside the safe area: a phone's notch or rounded corners never cover it.
  ctx.fillStyle = theme.text
  ctx.font = font(700, 32)
  ctx.textAlign = 'left'
  ctx.fillText(`Orbs ${state.score}`, safe.left + 32, safe.top + 56)
  ctx.textAlign = 'right'
  ctx.fillStyle = state.time < 5 ? theme.bad : theme.text
  ctx.fillText(`${Math.ceil(state.time)}s`, W - safe.right - 120, safe.top + 56)
  if (state.screen === 'playing') {
    touch.draw(ctx)
    // Pause button: top-right, clear of the outermost 32px.
    ui.pauseButton(ctx, pauseButton())
  }
}

/** ?debug: live state in the corner. Add whatever helps while tuning. */
function drawDebug() {
  ctx.save()
  ctx.font = '500 16px monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(8, 8, 320, 76)
  ctx.fillStyle = '#9fe'
  ctx.fillText(`screen ${state.screen}  mode ${input.mode}${input.gamingMode ? ' (gaming mode)' : ''}`, 16, 16)
  ctx.fillText(`fps ${fps.toFixed(0)}  scale ${fit.scale.toFixed(2)}  dpr ${fit.dpr}  ${fit.orientation}`, 16, 36)
  ctx.fillText(`pointer ${input.pointer.x.toFixed(0)},${input.pointer.y.toFixed(0)}  pads ${input.pads.filter((p) => p.connected).length}`, 16, 56)
  ctx.restore()
}

let last = performance.now()
let fps = 60
function frame(now) {
  const dt = Math.min(1 / 20, (now - last) / 1000)
  last = now
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05
  input.update(dt)
  update(dt)
  draw()
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
