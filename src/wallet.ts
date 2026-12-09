/**
 * Cüzdan — coin'in tek genel API'si.
 *
 * Coin'i kim kazandırıyorsa (bölüm sonu, ödüllü reklam) ve kim harcıyorsa
 * (mağaza) buradan geçer. Kalıcılık `src/profile.ts` içinde: bakiye profilin
 * parçası, çünkü portal bulut kaydı tek JSON kabul ediyor ve cüzdanı ayrı
 * anahtara koymak "profili taşıdım ama param kayboldu" hatasını doğururdu.
 *
 * Bu dosya Phaser'a dokunmaz; HUD ve mağaza `onCoinsChanged` ile dinler.
 */

import { creditCoins, debitCoins, getCoins, subscribeCoins } from './profile'

export function coins(): number {
  return getCoins()
}

/** Bakiyeye ekler, yeni bakiyeyi döner. Negatif/NaN girdi görmezden gelinir. */
export function addCoins(n: number): number {
  return creditCoins(n)
}

/**
 * Harcama. Bakiye yetmezse HİÇBİR ŞEY değişmez ve false döner — çağıran
 * tarafın "önce kontrol et, sonra harca" yazması gerekmesin diye tek adımda
 * yapılıyor; iki adımlı hâli arada araya giren bir ödül yazımıyla bozulurdu.
 */
export function spendCoins(n: number): boolean {
  return debitCoins(n)
}

/** Bakiye değişimini dinler. Dönen fonksiyon aboneliği iptal eder. */
export function onCoinsChanged(fn: (balance: number) => void): () => void {
  return subscribeCoins(fn)
}
