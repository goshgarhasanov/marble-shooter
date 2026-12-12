/**
 * Texture of the shooter the player has EQUIPPED (frog skin, premium frog or
 * character), for avatars outside the level: HUD lives, profile, world map.
 * Falls back to the default frog when nothing is equipped.
 */
import type Phaser from 'phaser'
import { itemById } from '../../core/shop'
import { getEquippedSkin } from '../../profile'
import { TEX } from '../textures'
import { shooterLook } from './shooterTextures'

/** Default frog green (theme-independent, matches TEX.frog). */
const FALLBACK = 0x53c14f

export function equippedShooterKey(scene: Phaser.Scene): string {
  const id = getEquippedSkin()
  const item = id ? itemById(id) : undefined
  if (!item) return TEX.frog
  try {
    return shooterLook(scene, item, FALLBACK).key
  } catch {
    return TEX.frog
  }
}
