import Phaser from 'phaser'
import { Audio } from '../audio'
import { BALANCE } from '../core'
import { t } from '../i18n'
import { isGuest, isValidName, NAME_MAX, renameProfile, sanitizeName } from '../profile'
import * as net from '../net/server'
import { layoutOf, onResize } from './layout'
import { createAllTextures, drawBackground, frogCursorCss, TEX } from './textures'
import {
  appear,
  driftingMarbles,
  fadeInScene,
  FONT,
  makeButton,
  nebula,
  panelTexture,
  PALETTE,
  transitionTo,
  twinkles,
} from './ui'

const INPUT_ID = 'ms-name-input'

/**
 * Panel içeriğinin ölçeklenmemiş yükseklikleri. Panel bunların toplamından
 * kuruluyor: eskiden yükseklik ekran oranıydı ve KAYDET düğmesi panelin
 * alt kenarından TAŞIYORDU (bkz. ekran görüntüsü) — yarısı dışarıda,
 * çerçeveyle kesişen okunmaz bir düğme.
 */
const BLOCK = {
  pad: 26,
  title: 46,
  sub: 32,
  input: 58,
  hint: 24,
  save: 60,
  /** Öğeler arası boşluklar (sırayla başlık→alt yazı→giriş→ipucu→kaydet). */
  gaps: [12, 20, 8, 16],
}

/**
 * Ad belirleme ekranı. Profil ekranından açılır — oynamadan önce ad sormak
 * portalda sürtünme yarattığı için artık açılışta gösterilmiyor; oyuncu
 * doğrudan oynar, adını isterse sonradan koyar.
 *
 * Her zaman `renameProfile` kullanılıyor, `createProfile` değil: misafir
 * oyuncunun o ana kadar biriktirdiği istatistikler ad koyarken silinmemeli.
 *
 * Metin girişi için gerçek bir HTML `<input>` kullanılıyor (Phaser DOM
 * elemanı): mobilde sistem klavyesini açan, kopyala-yapıştır ve dil
 * desteği olan tek makul yol. Canvas içine klavye çizmek bunların
 * hiçbirini vermezdi.
 */
export class NameScene extends Phaser.Scene {
  constructor() {
    super('name')
  }

  create(): void {
    const l = layoutOf(this)

    createAllTextures(this)
    drawBackground(this, l.w, l.h)
    nebula(this, l.w, l.h, BALANCE.colors)
    twinkles(this, l.w, l.h, l.isPortrait ? 16 : 24)
    driftingMarbles(
      this,
      (i) => TEX.marble(BALANCE.colors[i % BALANCE.colors.length]),
      l.isPortrait ? 8 : 12,
      l.w,
      l.h,
    )
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const cx = l.w / 2

    const backBtn = makeButton(
      this,
      cx,
      l.h - 54 * l.ui,
      Math.min(l.w * 0.5, 220 * l.ui),
      52 * l.ui,
      t('back'),
      () => transitionTo(this, 'profile'),
      { fontSize: Math.round(20 * l.ui), accent: PALETTE.borderInt },
    )
    backBtn.container.setDepth(10)

    // --- Kurbağa + panel tek blok, dikeyde ortalanmış ---
    const frogH = 92 * l.ui
    const areaTop = l.h * 0.06
    const areaBottom = backBtn.container.y - 46 * l.ui
    const content =
      BLOCK.pad * 2 + BLOCK.title + BLOCK.sub + BLOCK.input + BLOCK.hint + BLOCK.save +
      BLOCK.gaps.reduce((a, b) => a + b, 0)
    const u = Math.min(Math.max(l.ui, 0.86), (areaBottom - areaTop - frogH) / content)

    const panelW = Math.min(l.w * 0.92, 560 * l.ui)
    const panelH = content * u
    const blockTop = areaTop + Math.max(0, (areaBottom - areaTop - frogH - panelH) / 2)
    const panelCy = blockTop + frogH + panelH / 2

    const key = `panel_name_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(this, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })
    const panel = this.add.image(cx, panelCy, key).setDepth(5)

    // Karşılama kurbağası; panelin üstüne oturuyor.
    const frog = this.add
      .image(cx, blockTop + frogH / 2, TEX.frog)
      .setDisplaySize(84 * l.ui, 84 * l.ui)
      .setDepth(10)

    // İçerik yukarıdan aşağı bir imleçle diziliyor — hiçbir öğe panelden taşmaz.
    let y = panelCy - panelH / 2 + BLOCK.pad * u

    const title = this.add
      .text(cx, y + (BLOCK.title * u) / 2, isGuest() ? t('welcome') : t('changeName'), {
        fontFamily: FONT,
        fontSize: `${Math.round(34 * u)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 7 * u,
        align: 'center',
        wordWrap: { width: panelW - 50 * u },
      })
      .setOrigin(0.5)
      .setDepth(10)
    y += (BLOCK.title + BLOCK.gaps[0]) * u

    const sub = this.add
      .text(cx, y + (BLOCK.sub * u) / 2, t('enterName'), {
        fontFamily: FONT,
        fontSize: `${Math.round(18 * u)}px`,
        // Eski `dim` gri koyu panelde zar zor seçiliyordu.
        color: PALETTE.muted,
        align: 'center',
        wordWrap: { width: panelW - 60 * u },
      })
      .setOrigin(0.5)
      .setDepth(10)
    y += (BLOCK.sub + BLOCK.gaps[1]) * u

    const input = this.buildInput(cx, y + (BLOCK.input * u) / 2, panelW, u)
    y += (BLOCK.input + BLOCK.gaps[2]) * u

    const hint = this.add
      .text(cx, y + (BLOCK.hint * u) / 2, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * u)}px`,
        color: PALETTE.red,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(10)
    y += (BLOCK.hint + BLOCK.gaps[3]) * u

    const submit = (): void => {
      const value = input.value
      if (!isValidName(value)) {
        hint.setText(t('nameTooShort'))
        this.cameras.main.shake(200, 0.006)
        return
      }
      Audio.get().unlock()
      renameProfile(sanitizeName(value))
      net.rename(sanitizeName(value))
      transitionTo(this, 'profile')
    }

    const saveBtn = makeButton(
      this,
      cx,
      y + (BLOCK.save * u) / 2,
      Math.min(panelW * 0.62, 260 * u),
      BLOCK.save * u,
      t('save'),
      submit,
      { fontSize: Math.round(22 * u) },
    )
    saveBtn.container.setDepth(10)

    // Yazmaya başlayınca uyarı kalksın; hata mesajı ekranda takılı kalmasın.
    input.addEventListener('input', () => hint.setText(''))
    // Enter ile de gönderilsin.
    input.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') submit()
    })

    appear(this, [frog, panel], { delay: 0, step: 60, dy: -18 })
    appear(this, [title, sub], { delay: 150, step: 70, dy: 16 })
    appear(this, [hint, saveBtn.container], { delay: 300, step: 70, dy: 16 })
    appear(this, [backBtn.container], { delay: 440, dy: 18 })

    onResize(this, () => this.scene.restart())
  }

  /** Panele oturan, oyunun paletiyle uyumlu HTML input. */
  private buildInput(x: number, y: number, panelW: number, ui: number): HTMLInputElement {
    const width = Math.round(Math.min(panelW * 0.7, 340 * ui))
    const height = Math.round(50 * ui)
    const fontSize = Math.round(22 * ui)

    const html = `
      <input id="${INPUT_ID}" type="text" maxlength="${NAME_MAX}"
        autocomplete="off" autocapitalize="words" spellcheck="false"
        placeholder="${t('namePlaceholder')}"
        style="
          width:${width}px; height:${height}px;
          box-sizing:border-box; padding:0 ${Math.round(14 * ui)}px;
          font-family:${FONT}; font-size:${fontSize}px; font-weight:bold;
          color:#eef2f8; text-align:center;
          background:rgba(8,13,26,0.96);
          border:2px solid ${PALETTE.gold}; border-radius:${Math.round(12 * ui)}px;
          outline:none; caret-color:${PALETTE.gold};
          box-shadow:0 0 0 3px rgba(245,217,10,0.18), inset 0 2px 8px rgba(0,0,0,0.6);
        " />`

    const dom = this.add.dom(x, y).createFromHTML(html).setDepth(20)
    const input = dom.getChildByID(INPUT_ID) as HTMLInputElement

    // Masaüstünde imleç hazır olsun; mobilde otomatik odak klavyeyi
    // beklenmedik anda açabildiği için zorlamıyoruz.
    if (!this.sys.game.device.os.android && !this.sys.game.device.os.iOS) {
      this.time.delayedCall(120, () => input.focus())
    }

    this.events.once('shutdown', () => dom.destroy())
    return input
  }
}
