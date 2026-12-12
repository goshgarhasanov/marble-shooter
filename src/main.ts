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
      // RESIZE: tuval her zaman pencereyi doldurur. Sabit tasarımı ortalayan
      // FIT modu telefonda oyunu kenarları siyah bantlı, küçücük bırakıyordu.
      // Sahneler yerleşimi gerçek ekran boyutundan türetiyor (game/layout.ts).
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
    // Kullanıcı adı ekranı gerçek bir <input> kullanıyor: mobilde sistem
    // klavyesi, kopyala-yapıştır ve dil desteği ancak böyle çalışır.
    dom: { createContainer: true },
    // Tüm ses WebAudio ile kendimiz sentezleniyor (src/audio/).
    // Phaser'ın kendi ses sistemi ikinci bir AudioContext açmasın.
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

  // Portal SDK'ları için: yükleme bitti, ama oynanış HENÜZ başlamadı.
  // Oynanış olayı oyuncunun ilk atışında GameScene'den gidiyor — açılışta
  // göndermek Poki'nin olay sözleşmesini ihlal ediyordu.
  plat.loadingFinished()

  // Açılış göstergesi ancak motor ilk kareyi çizdikten sonra kalkmalı; hemen
  // kaldırmak bir anlık siyah ekran gösteriyordu.
  game.events.once(Phaser.Core.Events.READY, () => {
    requestAnimationFrame(() => requestAnimationFrame(hideBootScreen))
  })

  registerServiceWorker(game)

  // Sadece geliştirmede: konsoldan ve otomatik testlerden sahneye erişim.
  // Üretim derlemesinde bu blok tamamen silinir.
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
 * Çevrimdışı oynanabilirlik ve "ana ekrana ekle" için service worker.
 *
 * Sadece KENDİ barındırdığımız üretim sürümünde kaydediliyor: portal
 * iframe'inde service worker istenmez, geliştirmede de önbellek yanıltır.
 */
function registerServiceWorker(game: Phaser.Game): void {
  const target = import.meta.env.VITE_TARGET ?? 'none'
  if (import.meta.env.DEV || target !== 'none') return

  afterLoad(() => {
    try {
      // Sandbox'lı iframe'de (itch.io oyunları böyle çalışır) bu özelliğe
      // ERİŞMEK bile SecurityError fırlatıyor — `in` kontrolü yetmiyor,
      // okuma denemesinin kendisi try içinde olmalı.
      const sw = navigator.serviceWorker
      if (!sw) return

      sw.addEventListener('controllerchange', () => reloadWhenSafe(game))

      void sw
        .register(new URL('sw.js', window.location.href))
        .then((reg) => watchForUpdate(reg))
        .catch(() => {
          // Kayıt başarısızsa oyun aynen çalışır, sadece çevrimdışı desteği olmaz.
        })
    } catch {
      // Service worker bu bağlamda yasak. Oyun için bir kaybı yok.
    }
  })
}

/**
 * Yeni sürüm hazır olduğunda devralmasını söyler.
 *
 * `controller` kontrolü ŞART: ilk kurulumda da 'installed' durumu geliyor ama
 * orada devralacak eski bir sürüm yok — kontrol olmadan oyun ilk açılışta
 * kendini yeniliyordu.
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
 * Güncellemeyi oyunun ORTASINDA uygulamaz.
 *
 * `controllerchange` anında `location.reload()` çağırmak, oyuncunun o anki
 * turunu çalar — üstelik güncelleme çoğu zaman oyuncunun umursamadığı küçük
 * bir değişikliktir. Oyun sahnesi kapanana kadar bekliyoruz; menüye dönen
 * oyuncu için yenileme görünmez.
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
