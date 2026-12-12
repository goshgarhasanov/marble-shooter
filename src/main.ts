/**
 * Browser entry point (index.html loads this).
 *
 * Boot order matters: fonts start loading -> the platform SDK is built for
 * the build target (src/platform, VITE_TARGET) -> the cloud save is pulled
 * BEFORE anything reads the profile -> settings, ads, locale, server clock,
 * single-currency mode -> `net.boot()` (online builds only) -> fonts
 * (bounded at 2.5 s) -> the Phaser game with every scene registered here.
 *
 * Architecture: src/core (pure rules + deterministic sim) -> src/game
 * (Phaser scenes that draw it) -> src/net (online API client) -> server/
 * (replays runs and pays rewards). To add a scene, import it here and add
 * it to the `scene` list (and to SYNCED_SCENES if it shows server data).
 */
import Phaser from 'phaser'
import '@fontsource/cinzel-decorative/latin-700.css'
import '@fontsource/cinzel-decorative/latin-900.css'
import './fonts/hieroglyphs.css'
import { setAdProvider } from './ads'
import { buildPlatform, setPlatform } from './platform'
import { startCloudSync } from './platform/cloudSync'
import { setServerTime } from './liveEvents'
import { GEM_IN_COINS, useSingleCurrency } from './core/shop'
import { setGemsAsCoins } from './profile'
import * as net from './net/server'
import { AboutScene } from './game/AboutScene'
import { AccountScene } from './game/AccountScene'
import { GameScene } from './game/GameScene'
import { LevelSelectScene } from './game/LevelSelectScene'
import { MenuScene } from './game/MenuScene'
import { MissionsScene } from './game/MissionsScene'
import { AchievementsScene } from './game/AchievementsScene'
import { NameScene } from './game/NameScene'
import { MomentsScene } from './game/MomentsScene'
import { ProfileScene } from './game/ProfileScene'
import { SettingsScene } from './game/SettingsScene'
import { ShopScene } from './game/ShopScene'
import { DuelScene, TombScene } from './game/TombScene'
import { EventScene } from './game/EventScene'
import { RS } from './game/dpr'
import { initLocale } from './i18n'
import { loadSettings } from './settings'
import { afterLoad } from './afterLoad'

async function boot(): Promise<void> {
  // Canvas text does not wait for web fonts: the menu's ancient fonts start
  // loading now, alongside the platform SDK, and boot waits for them below
  // (bounded, so a slow network never blocks the game).
  const fonts = Promise.all([
    document.fonts.load('900 64px "Cinzel Decorative"'),
    document.fonts.load('700 32px "Cinzel Decorative"'),
    document.fonts.load('32px "Noto Sans Egyptian Hieroglyphs"', '𓂀𓋹𓆣'),
  ]).catch(() => undefined)

  // The platform first: its SDK knows the player's language and the clock.
  const plat = await buildPlatform()
  await plat.init()
  setPlatform(plat)
  // A fresh device takes the cloud save before anything reads the profile.
  await startCloudSync(plat)
  loadSettings()
  setAdProvider(plat.ads)
  initLocale(plat.language())
  const clock = plat.serverTime()
  if (clock) setServerTime(clock)
  if (plat.caps.singleCurrency) {
    useSingleCurrency()
    setGemsAsCoins(GEM_IN_COINS)
  }
  net.boot()

  await Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 2500))])

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#070a12',
    scale: {
      // RESIZE: the canvas always fills the window. The FIT mode, which centres
      // a fixed design, left the game tiny and letterboxed on phones.
      // Scenes derive their layout from the real screen size (game/layout.ts).
      //
      // The canvas is sized in device pixels and shown at CSS size via
      // `zoom`, so it stays sharp on HiDPI/4K screens (see game/dpr.ts).
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.NO_CENTER,
      width: Math.round(window.innerWidth * RS),
      height: Math.round(window.innerHeight * RS),
      zoom: 1 / RS,
    },
    // pixelArt defaults to (zoom !== 1) in Phaser 3.90, which forced nearest-neighbour
    // sampling and pixel snapping on every HiDPI screen. Keep it smooth.
    // Mipmaps only apply to power-of-two textures (marble atlases, glow), so
    // scaled-down marbles stay smooth instead of shimmering.
    render: { antialias: true, pixelArt: false, roundPixels: false, mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
    // The name screen uses a real <input>: only then do the mobile system
    // keyboard, copy-paste and IME input work.
    dom: { createContainer: true },
    // All audio is synthesised by us with WebAudio (src/audio/).
    // Keep Phaser's own sound system from opening a second AudioContext.
    audio: { noAudio: true },
    input: { activePointers: 2 },
    scene: [
      MenuScene,
      NameScene,
      ProfileScene,
      GameScene,
      LevelSelectScene,
      MissionsScene,
      AchievementsScene,
      ShopScene,
      SettingsScene,
      AboutScene,
      AccountScene,
      TombScene,
      DuelScene,
      MomentsScene,
      EventScene,
    ],
  })

  // Online mode: a server sync (login, account switch, a refused action, a
  // session restored at boot) replaces the local profile. Screens draw
  // coins, gems, stars and skins once in create(), so redraw the open one.
  net.onSync(({ accountChanged, changed }) => {
    if (!changed) return
    for (const key of SYNCED_SCENES) {
      if (!game.scene.isActive(key)) continue
      // The shop redraws itself on every balance change; only a different
      // account needs it rebuilt (tab contents, owned/equipped badges).
      if (key === 'shop' && !accountChanged) continue
      const scene = game.scene.getScene(key) as Phaser.Scene & { __leaving?: boolean }
      if (!scene.__leaving) scene.scene.restart()
    }
  })

  // Online mode: the session ended while this device holds the account's
  // progress. Never replaced silently: the Account screen asks (log in again
  // with id + code, or keep this device's progress in a new account). Not
  // in the middle of a level: it waits for the player to leave it.
  const askLostAccount = (): void => {
    if (!net.sessionLost() || game.scene.isActive('account')) return
    const active = game.scene.getScenes(true)
    if (!active.length || game.scene.isActive('game')) {
      setTimeout(askLostAccount, 2000)
      return
    }
    for (const scene of active) scene.scene.stop()
    game.scene.start('account')
  }
  net.onSessionLost(askLostAccount)
  askLostAccount()

  // Manual RESIZE: follow the window in device pixels.
  const fit = (): void => {
    const w = Math.round(window.innerWidth * RS)
    const h = Math.round(window.innerHeight * RS)
    if (w !== game.scale.width || h !== game.scale.height) game.scale.resize(w, h)
    game.scale.setZoom(1 / RS)
  }
  window.addEventListener('resize', fit)
  window.addEventListener('orientationchange', fit)

  // For portal SDKs: loading is done, but gameplay has NOT started yet.
  // The gameplay event is sent from GameScene on the player's first shot;
  // sending it at boot violated Poki's event contract.
  plat.loadingFinished()

  // The boot indicator may only go once the engine has drawn its first
  // frame; removing it right away flashed a black screen.
  game.events.once(Phaser.Core.Events.READY, () => {
    requestAnimationFrame(() => requestAnimationFrame(hideBootScreen))
  })

  registerServiceWorker(game)

  // Development only: scene access from the console and automated tests
  // (scripts/smoke.ts). This block is removed entirely from production builds.
  if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE_GAME === '1') {
    ;(window as unknown as { __game: Phaser.Game }).__game = game
  }
}

/** Screens that show account data and are safe to rebuild on a sync. */
const SYNCED_SCENES = ['menu', 'levels', 'profile', 'missions', 'achievements', 'shop'] as const

function hideBootScreen(): void {
  const boot = document.getElementById('boot')
  if (!boot) return
  boot.classList.add('gone')
  window.setTimeout(() => boot.remove(), 400)
}

/**
 * Service worker for offline play and "add to home screen" (public/sw.js).
 *
 * Registered ONLY in the production build we host ourselves: a portal
 * iframe does not want a service worker, and in development the cache misleads.
 */
function registerServiceWorker(game: Phaser.Game): void {
  const target = import.meta.env.VITE_TARGET ?? 'none'
  if (import.meta.env.DEV || target !== 'none') return

  afterLoad(() => {
    try {
      // In a sandboxed iframe (that is how itch.io runs games) even
      // ACCESSING this property throws SecurityError. An `in` check is not
      // enough; the read itself has to sit inside the try.
      const sw = navigator.serviceWorker
      if (!sw) return

      sw.addEventListener('controllerchange', () => reloadWhenSafe(game))

      void sw
        .register(new URL('sw.js', window.location.href))
        .then((reg) => watchForUpdate(reg))
        .catch(() => {
          // If registration fails the game works as before, just without offline support.
        })
    } catch {
      // Service workers are forbidden in this context. Nothing lost for the game.
    }
  })
}

/**
 * Tells a new version to take over once it is ready.
 *
 * The `controller` check is REQUIRED: 'installed' also fires on the first
 * install, where there is no old version to replace. Without the check the
 * game reloaded itself on its first launch.
 */
function watchForUpdate(reg: ServiceWorkerRegistration): void {
  reg.addEventListener('updatefound', () => {
    const next = reg.installing
    if (!next) return

    next.addEventListener('statechange', () => {
      if (next.state === 'installed' && navigator.serviceWorker.controller) {
        next.postMessage('SKIP_WAITING')
      }
    })
  })
}

/**
 * Does not apply an update in the MIDDLE of a game.
 *
 * Calling `location.reload()` on `controllerchange` steals the player's
 * current run, and the update is usually a small change they do not care
 * about. We wait until the game scene closes; for a player going back to
 * the menu the reload is invisible.
 */
function reloadWhenSafe(game: Phaser.Game): void {
  const inGame = (): boolean => game.scene.isActive('game') || game.scene.isPaused('game')
  if (!inGame()) {
    window.location.reload()
    return
  }

  const timer = window.setInterval(() => {
    if (inGame()) return
    window.clearInterval(timer)
    window.location.reload()
  }, 4000)
}

void boot()
