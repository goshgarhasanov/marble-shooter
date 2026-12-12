/**
 * Every tunable number lives here. Do not bury constants in code.
 *
 * Reference scale: distances are px on the canonical board (scale 1);
 * `config.ts` scales the distance values, times are seconds. The economy
 * numbers (coins, gems, prices) come from docs/research/economy-and-heroes.md
 * (§2 earn rates and prices) and the server pays from this same object, so
 * a change here changes both client display and server rewards.
 *
 * GOTCHA: most of these feed the deterministic simulation. Changing a
 * gameplay number changes replays: bump `SIM_VERSION`, regenerate the
 * goldens and re-run the validate calibration (docs/DEVELOPING.md).
 *
 * Future: load this object from JSON and update it from the server (remote
 * config), so balance can change without waiting for a store update.
 */
export const BALANCE = {
  /** Marble radius (px). */
  ballRadius: 17,
  /** Distance between two marble centres in the chain. Must be ballRadius * 2 to touch. */
  spacing: 34,
  /** Minimum number of same-coloured marbles needed to pop. */
  minMatch: 3,

  /** Constant march speed of the front segment towards the end (px/s). */
  marchSpeed: 46,
  /**
   * Pullback speed of the FRONT segment after an explosion (px/s).
   *
   * This is the genre's lifeblood: when a match pops, the segment nearer the
   * hole slides back to close the gap. The chain moves away from the hole on
   * every pop; both the reward for combos and the game's breathing moments
   * come from here. Must be clearly larger than marchSpeed.
   */
  pullbackSpeed: 440,
  /** Consecutive pops within this window count as a combo (s). */
  comboWindow: 0.9,

  /** Marbles already on the track when the level starts. */
  preFillBalls: 26,

  /** Projectile speed (px/s). */
  projectileSpeed: 950,

  /** Palette. The value itself, not the index, is used as the colour id. */
  colors: [0xe5484d, 0x3e63dd, 0x30a46c, 0xf5d90a, 0x8e4ec6, 0xf76b15],

  /** Base score per popped marble; multiplied by the combo. */
  scorePerBall: 10,
  /** Fixed reward of a chain-reaction combo (+100 in the genre original). */
  comboBonus: 100,
  /** Gap-shot bonus: base score, multiplied by the number of gaps crossed. */
  gapBonus: 250,
  /** Score value of a coin. */
  coinValue: 500,
  /** The streak bonus starts after this many consecutive hitting shots. */
  chainBonusFrom: 5,
  /** Streak bonus = chainScorePerShot * streak length. */
  chainScorePerShot: 10,

  /**
   * Knockback after an explosion. In the genre original this momentum grows
   * with every combo: after a triple or quadruple combo the chain visibly
   * recoils and pauses a few seconds before marching again.
   */
  knockbackPerCombo: 26,
  knockbackSpeed: 620,
  /** Pause per combo level (s): lets the player breathe. */
  pausePerCombo: 0.32,

  /** Starting lives. */
  startingLives: 3,
  /** One life is gained at every multiple of this score. */
  extraLifeEvery: 12000,

  /**
   * Wallet economy.
   *
   * There are two different "moneys" and they must not be mixed: `coinValue`
   * is the SCORE value of a coin on the track (score only, as in the genre
   * original), `coinPerPickup` is what the same coin puts in the WALLET.
   * Score measures one run's performance, coins are lasting earnings across
   * runs; if one inflates the other loses its meaning.
   *
   * Prices were set from a competitor survey (docs/research/economy-and-heroes.md):
   * boosters are consumed again and again, so they are the main sink (about
   * half of a session's earnings); skins are goals: the first one after two
   * sessions, the prestige ones after weeks of play.
   *
   * The server computes every payout from these numbers (server/app.ts);
   * test/wallet.test.ts and test/server.test.ts pin them.
   */
  economy: {
    /** Each coin collected on the track adds this many coins to the wallet. */
    coinPerPickup: 1,
    /** Level clear reward: clearBase + clearPerLevel * level. */
    clearBase: 10,
    clearPerLevel: 2,
    /** Rewarded ad "double the coins": the earnings are multiplied by this. */
    rewardedMultiplier: 2,
    /** Coins for popping the golden marble (on top of its score bonus). */
    goldenCoins: 20,

    /**
     * Gems 💎 — the rare currency. Earned only by achieving things, never by
     * grinding: first 3-star clear of a level, the all-missions bonus, the
     * 7th login day and every achievement. ~300+ reachable over 100 levels,
     * so the whole premium shelf is a long-term collection goal.
     */
    gems: {
      firstThreeStars: 1,
      allMissionsBonus: 1,
      dailyDay7: 5,
      perAchievement: 1,
    },
    /** Premium prices in gems. */
    gemPrices: {
      frogCrystal: 15,
      frogMagma: 20,
      frogCyber: 25,
      frogGalaxy: 30,
      frogPrism: 40,
      frogKing: 60,
      marblesSwirl: 10,
      marblesPearl: 12,
      marblesChrome: 15,
      marblesNeon: 20,
      marblesGem: 25,
      marblesGalaxy: 30,
    },

    /** Shop prices; keys are product ids from `src/core/shop.ts`. */
    prices: {
      aimLine: 40,
      startBomb: 60,
      extraLife: 80,
      skinCoral: 200,
      skinAzure: 500,
      skinViolet: 800,
      skinGold: 2000,
      skinFrost: 3000,
    },
  },

  /**
   * Star criterion: SHOT EFFICIENCY, NOT TIME.
   *
   * Tying stars to time rushes the player and punishes the aiming moment;
   * that is why every competitor counts shots. Par is derived from the
   * level's marble count: a shot removes `ballsPerShot` marbles from the
   * chain on average (a triple adds one marble and takes three), and
   * `parSlack` is the mastery margin. Par must never fall below the
   * theoretical minimum, or 3 stars would be mathematically impossible.
   */
  stars: {
    /** Average net marbles one shot removes from the chain. */
    ballsPerShot: 2,
    /** Par = theoretical minimum * this factor. NEVER below 1. */
    parSlack: 1.15,
    /** Each extra colour raises par by this ratio: more colours, harder matches. */
    parPerColor: 0.06,
    /**
     * 2-star threshold: par * this factor. Any clear beyond it is 1 star;
     * there is no separate 1-star threshold because a cleared level cannot get 0.
     */
    twoStar: 1.3,
  },

  /**
   * Ad cadence and rewards.
   *
   * Rule: ads appear only when the game is ALREADY stopped and never cover
   * the play screen: no banners, nothing in front of the HUD. Interstitials
   * only after a level is WON, never after a loss, because a forced ad on
   * top of losing is what makes players close the game. Enforced by
   * `AdPolicy` (src/platform/adPolicy.ts, test/ads.test.ts).
   */
  ads: {
    /** No interstitial during the first this-many levels. */
    interstitialSkipLevels: 2,
    /** Minimum time between two interstitials (s). */
    interstitialMinGap: 180,
    /** Maximum interstitials per session. */
    interstitialMaxPerSession: 4,
    /** Rewarded "continue": how many marble lengths the chain is pushed back. */
    continuePullbackBalls: 9,
    /** Pause after a continue (s), so the player can recover. */
    continuePauseSeconds: 1.6,
  },
} as const
