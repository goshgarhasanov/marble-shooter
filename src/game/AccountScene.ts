/**
 * Account screen (scene key `account`, online builds only): shows the
 * player id, issues a login code (shown once), logs in on another device
 * with id + code, and handles a lost session (log in again or start fresh).
 * Talks to the server through src/net/server.ts; form fields are real DOM
 * inputs (domOverlay.ts).
 */
import Phaser from 'phaser'
import { Audio } from '../audio'
import { t } from '../i18n'
import { getProfile } from '../profile'
import * as net from '../net/server'
import { layoutOf, onResize } from './layout'
import { createAllTextures, frogCursorCss } from './textures'
import { copyText } from './ProfileScene'
import { appear, fadeInScene, FONT, makeButton, panelTexture, PALETTE, transitionTo } from './ui'
import { gildTitle, tombBackdrop } from './tombUi'
import { overlayDom } from './domOverlay'

const FORM_ID = 'ms-login-form'

/** Unscaled heights of the panel rows, top to bottom (the panel is built from their sum). */
const ROW = {
  pad: 22,
  title: 40,
  id: 26,
  codeTitle: 30,
  code: 54,
  hint: 44,
  divider: 28,
  loginTitle: 30,
  inputs: 104,
  status: 46,
  login: 56,
  guest: 52,
}

/**
 * Online mode only: the account's login code, and logging in to another
 * account (a second device, or back to a saved one).
 *
 * Rule for a guest's progress: logging in does NOT merge the device's
 * current account into the opened one. The current account stays on the
 * server unchanged and can be reopened with its own code, so the screen
 * warns when leaving an account that has progress but no code yet.
 *
 * "Switch to a new guest" signs this device out (the server session is
 * deleted) and opens a fresh guest account: the way to leave a shared or
 * borrowed device. It asks for a second tap, with a stronger warning when
 * the account left behind has no login code.
 */
export class AccountScene extends Phaser.Scene {
  private busy = false

  constructor() {
    super('account')
  }

  create(): void {
    const l = layoutOf(this)
    this.busy = false

    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const cx = l.w / 2
    const back = makeButton(
      this,
      cx,
      l.h - 50 * l.ui,
      Math.min(l.w * 0.5, 220 * l.ui),
      50 * l.ui,
      t('back'),
      () => transitionTo(this, 'profile'),
      { fontSize: Math.round(20 * l.ui), accent: PALETTE.borderInt },
    )
    back.container.setDepth(10)

    const content = Object.values(ROW).reduce((a, b) => a + b, 0) + ROW.pad
    const areaTop = l.h * 0.03
    const areaBottom = back.container.y - 40 * l.ui
    const u = Math.min(Math.max(l.ui, 0.8), (areaBottom - areaTop) / content)
    const panelW = Math.min(l.w * 0.94, 600 * u)
    const panelH = content * u
    const panelCy = areaTop + Math.max(0, (areaBottom - areaTop - panelH) / 2) + panelH / 2

    const key = `panel_account_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(this, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })
    const panel = this.add.image(cx, panelCy, key).setDepth(5)

    const profile = getProfile()
    const text = (y: number, value: string, size: number, color: string, bold = false): Phaser.GameObjects.Text =>
      this.add
        .text(cx, y, value, {
          fontFamily: FONT,
          fontSize: `${Math.round(size * u)}px`,
          fontStyle: bold ? 'bold' : 'normal',
          color,
          align: 'center',
          wordWrap: { width: panelW - 56 * u },
        })
        .setOrigin(0.5)
        .setDepth(10)

    let y = panelCy - panelH / 2 + ROW.pad * u
    const row = (h: number): number => {
      const mid = y + (h * u) / 2
      y += h * u
      return mid
    }

    const items: Phaser.GameObjects.GameObject[] = []
    items.push(
      gildTitle(text(row(ROW.title), t('account'), 32, PALETTE.gold, true)),
      text(row(ROW.id), profile.id ? `${t('playerId')}: ${profile.id}` : '—', 17, '#bfe9ff', true),
      text(row(ROW.codeTitle), t('loginCodeTitle'), 19, PALETTE.text, true),
    )

    // --- This account's login code ---
    const codeY = row(ROW.code)
    const codeText = this.add
      .text(cx - panelW * 0.17, codeY, net.loginCodeIssued() ? '••••-••••-••••' : '—', {
        fontFamily: 'monospace',
        fontSize: `${Math.round(24 * u)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
      })
      .setOrigin(0.5)
      .setDepth(10)
    const codeBtn = makeButton(
      this,
      cx + panelW * 0.27,
      codeY,
      Math.min(panelW * 0.36, 190 * u),
      44 * u,
      net.loginCodeIssued() ? t('newLoginCode') : t('showLoginCode'),
      () => void this.issueCode(codeText, codeBtn, copyChip),
      { fontSize: Math.round(15 * u), accent: 0x5ac8fa },
    )
    codeBtn.container.setDepth(10)
    const copyChip = this.add
      .text(cx - panelW * 0.17, codeY + 22 * u, `⧉ ${t('copy')}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(12 * u)}px`,
        fontStyle: 'bold',
        color: '#0b1020',
        backgroundColor: '#bfe9ff',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5, 0)
      .setDepth(10)
      .setVisible(false)
      .setInteractive({ useHandCursor: true })
    copyChip.on('pointerdown', () => {
      void copyText(`${profile.id ?? ''} ${codeText.text}`.trim()).then((ok) => {
        if (ok) copyChip.setText(`✓ ${t('copied')}`).setBackgroundColor('#8dffb0')
      })
    })
    items.push(codeText, codeBtn.container, text(row(ROW.hint), t('loginCodeHint'), 14, PALETTE.muted))

    const dividerY = row(ROW.divider)
    items.push(this.add.rectangle(cx, dividerY, panelW - 60 * u, 2, 0xffffff, 0.16).setDepth(10))

    // --- Log in to another account ---
    items.push(text(row(ROW.loginTitle), t('loginTitle'), 19, PALETTE.text, true))
    const [idInput, codeInput] = this.buildForm(cx, row(ROW.inputs), panelW, u)

    const hasProgress =
      profile.levelReached > 1 || profile.coins > 0 || profile.gems > 0 || profile.owned.length > 0
    // Signed out (session ended) with this device holding the account's
    // progress: log in again, or keep the progress in a new account.
    const lostId = net.sessionLost()
    if (lostId) idInput.value = lostId
    const warning = lostId
      ? t('sessionLost').replace('{id}', lostId)
      : hasProgress && profile.id && !net.loginCodeIssued()
        ? t('loginLeaveWarning').replace('{id}', profile.id)
        : ''
    const status = text(row(ROW.status), warning, lostId ? 12 : 14, warning ? '#ffb86b' : PALETTE.muted, true)
    items.push(status)

    const submit = (): void => {
      if (this.busy) return
      Audio.get().unlock()
      this.busy = true
      status.setText('…').setColor(PALETTE.muted)
      void net.login(idInput.value, codeInput.value).then((result) => {
        this.busy = false
        if (!this.scene.isActive()) return
        if (result === 'ok') {
          // The whole local state is now the opened account's.
          transitionTo(this, 'profile')
          return
        }
        const msg = result === 'bad' ? t('loginFailed') : result === 'busy' ? t('loginBusy') : t('netError')
        status.setText(msg).setColor(PALETTE.red)
        this.cameras.main.shake(200, 0.006)
      })
    }
    const loginBtn = makeButton(this, cx, row(ROW.login), Math.min(panelW * 0.6, 260 * u), 50 * u, t('logIn'), submit, {
      fontSize: Math.round(20 * u),
    })
    loginBtn.container.setDepth(10)

    // --- Sign this device out: a new guest account ---
    let armed = false
    let disarm: Phaser.Time.TimerEvent | null = null
    const switchGuest = (): void => {
      if (this.busy) return
      Audio.get().unlock()
      if (lostId) {
        // Nothing is left behind here (the old account stays on the server): one tap.
        this.busy = true
        status.setText('…').setColor(PALETTE.muted)
        void net.startFresh(true).then((ok) => {
          this.busy = false
          if (!this.scene.isActive()) return
          if (ok) transitionTo(this, 'profile')
          else status.setText(t('netError')).setColor(PALETTE.red)
        })
        return
      }
      if (!armed) {
        armed = true
        const id = profile.id ?? ''
        const lose = hasProgress && !net.loginCodeIssued()
        status.setText((lose ? t('newGuestLoseWarning') : t('newGuestConfirm')).replace('{id}', id)).setColor(lose ? PALETTE.red : '#ffb86b')
        disarm?.remove()
        disarm = this.time.delayedCall(6000, () => {
          armed = false
          if (this.scene.isActive()) status.setText(warning).setColor(warning ? '#ffb86b' : PALETTE.muted)
        })
        return
      }
      disarm?.remove()
      this.busy = true
      status.setText('…').setColor(PALETTE.muted)
      void net.newGuest().then((ok) => {
        this.busy = false
        armed = false
        if (!this.scene.isActive()) return
        if (ok) {
          transitionTo(this, 'profile')
          return
        }
        status.setText(t('netError')).setColor(PALETTE.red)
      })
    }
    const guestBtn = makeButton(this, cx, row(ROW.guest), Math.min(panelW * 0.6, 260 * u), 40 * u, lostId ? t('keepLocal') : t('newGuest'), switchGuest, {
      fontSize: Math.round(15 * u),
      accent: 0xff8a5b,
    })
    guestBtn.container.setDepth(10)
    for (const input of [idInput, codeInput]) {
      input.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Enter') submit()
      })
    }

    appear(this, [panel], { delay: 0, dy: 20 })
    appear(this, items as unknown as Array<{ x: number; y: number; setAlpha(v: number): unknown }>, {
      delay: 100,
      step: 30,
      dy: 12,
    })
    appear(this, [loginBtn.container, guestBtn.container, back.container], { delay: 380, step: 60, dy: 16 })

    onResize(this, () => this.scene.restart())
  }

  private async issueCode(
    codeText: Phaser.GameObjects.Text,
    btn: ReturnType<typeof makeButton>,
    copyChip: Phaser.GameObjects.Text,
  ): Promise<void> {
    if (this.busy) return
    this.busy = true
    codeText.setText('…')
    const code = await net.newLoginCode()
    this.busy = false
    if (!this.scene.isActive()) return
    if (!code) {
      codeText.setText(t('netError')).setFontSize(Math.round(codeText.height * 0.45))
      return
    }
    codeText.setText(code)
    btn.setLabel(t('newLoginCode'))
    copyChip.setVisible(true).setText(`⧉ ${t('copy')}`).setBackgroundColor('#bfe9ff')
  }

  /** Two real <input>s (player id, login code): mobile keyboards, paste. */
  private buildForm(x: number, y: number, panelW: number, u: number): [HTMLInputElement, HTMLInputElement] {
    const width = Math.round(Math.min(panelW * 0.72, 360 * u))
    const height = Math.round(44 * u)
    const style = `
      display:block; width:${width}px; height:${height}px; box-sizing:border-box;
      margin:0 0 ${Math.round(10 * u)}px 0; padding:0 ${Math.round(12 * u)}px;
      font-family:monospace; font-size:${Math.round(20 * u)}px; font-weight:bold;
      color:#eef2f8; text-align:center; text-transform:uppercase; letter-spacing:1px;
      background:rgba(8,13,26,0.96); border:2px solid ${PALETTE.gold};
      border-radius:${Math.round(10 * u)}px; outline:none; caret-color:${PALETTE.gold};`
    const html = `
      <div id="${FORM_ID}">
        <input id="${FORM_ID}-id" type="text" maxlength="12" autocomplete="username"
          autocapitalize="characters" spellcheck="false" placeholder="MS-XXXXXXXX" style="${style}" />
        <input id="${FORM_ID}-code" type="text" maxlength="16" autocomplete="off"
          autocapitalize="characters" spellcheck="false" placeholder="${t('loginCodePlaceholder')}" style="${style}" />
      </div>`
    const dom = overlayDom(this, html, x, y)
    const id = dom.getChildByID(`${FORM_ID}-id`) as HTMLInputElement
    const code = dom.getChildByID(`${FORM_ID}-code`) as HTMLInputElement
    this.events.once('shutdown', () => dom.destroy())
    return [id, code]
  }
}
