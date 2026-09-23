import { DEP_accentColors } from 'ui/src/theme/color/deprecatedAccentColors'
import { compositeRgbStringOnHex, mixHex, sampleStops } from 'ui/src/theme/color/mixHex'

/** Subset of formal `accentColors` + white/black used to derive web legacy steps. */
export type AccentPaletteForWeb = {
  white: string
  black: string
  pinkLight: string
  pinkPastel: string
  pinkBase: string
  pinkVibrant: string
  pinkDark: string
  redLight: string
  redPastel: string
  redBase: string
  redVibrant: string
  redDark: string
  yellowLight: string
  yellowPastel: string
  yellowBase: string
  yellowVibrant: string
  yellowDark: string
  greenLight: string
  greenPastel: string
  greenBase: string
  greenVibrant: string
  greenDark: string
  blueLight: string
  bluePastel: string
  blueBase: string
  blueVibrant: string
  blueDark: string
  purpleLight: string
  purplePastel: string
  purpleBase: string
  purpleVibrant: string
  purpleDark: string
  orangeVibrant: string
  brownVibrant: string
  limeVibrant: string
  cyanVibrant: string
  turquoiseVibrant: string
}

type ChainToken = { light: string; dark: string }

export type BuildInterfaceWebLegacyColorsParams = {
  accent: AccentPaletteForWeb
  networkColors: {
    ethereum: ChainToken
    optimism: ChainToken
    polygon: ChainToken
    arbitrum: ChainToken
    bnb: ChainToken
    base: ChainToken
    blast: ChainToken
    avalanche: ChainToken
    celo: ChainToken
    monad: ChainToken
    soneium: ChainToken
    worldchain: ChainToken
    unichain: ChainToken
    solana: ChainToken
    zora: ChainToken
    zksync: ChainToken
  }
  /** Spore light neutrals / surfaces (same literals as `sporeLight` in colors.ts). */
  spore: {
    surface1: string
    neutral1: string
    /** Text / icon tokens as `rgba` on `surface1` — composited for solid legacy grays. */
    neutral2: string
    neutral3: string
    surface2: string
    surface3Solid: string
    /** Secondary text / icon solid — `gray150` pulls toward this (#222 family on light). */
    accent3: string
  }
}

/** Spore dark — legacy gray ladder for `gray*_dark` on `apps/web` (NFT / toggled UI). */
export type SporeDarkLegacyGrayParams = {
  surface1: string
  neutral1: string
  neutral2: string
  neutral3: string
  surface2: string
  surface3Solid: string
  /** Dark `accent3` (typically white) — `gray150` pulls toward this on dark surfaces. */
  accent3: string
  white: string
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) {
    return hex
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function hueRow(
  accent: AccentPaletteForWeb,
  keys: {
    light: keyof AccentPaletteForWeb
    pastel: keyof AccentPaletteForWeb
    base: keyof AccentPaletteForWeb
    vibrant: keyof AccentPaletteForWeb
    dark: keyof AccentPaletteForWeb
  },
  prefix: string,
  steps: readonly number[],
): Record<string, string> {
  const L = accent[keys.light] as string
  const P = accent[keys.pastel] as string
  const B = accent[keys.base] as string
  const V = accent[keys.vibrant] as string
  const D = accent[keys.dark] as string
  const { white, black } = accent
  const anchors = [mixHex(0.42, white, L), L, P, B, V, D, mixHex(0.45, black, D)]
  const out: Record<string, string> = {}
  const last = steps.length - 1
  for (let i = 0; i < steps.length; i++) {
    const t = last === 0 ? 0 : i / last
    out[`${prefix}${steps[i]}`] = sampleStops(anchors, t)
  }
  return out
}

const GRAY_STEPS = [
  50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950,
] as const

const HUE_STEPS_11 = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const

/** Linear interpolation in “step number” space between pinned Spore-aligned grays. */
function grayAtStep(step: number, pins: readonly { step: number; color: string }[]): string {
  const sorted = [...pins].sort((a, b) => a.step - b.step)
  const first = sorted[0]
  const lastPin = sorted[sorted.length - 1]
  if (!first || !lastPin) {
    throw new Error('grayAtStep: pins required')
  }
  if (step <= first.step) {
    return first.color
  }
  if (step >= lastPin.step) {
    return lastPin.color
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const lo = sorted[i] as { step: number; color: string }
    const hi = sorted[i + 1] as { step: number; color: string }
    if (step >= lo.step && step <= hi.step) {
      if (hi.step === lo.step) {
        return lo.color
      }
      const t = (step - lo.step) / (hi.step - lo.step)
      return mixHex(t, lo.color, hi.color)
    }
  }
  return lastPin.color
}

/**
 * Legacy gray ladder pinned to Spore light: `surface1` / `surface2` / `surface3Solid`,
 * `neutral3` & `neutral2` composited on `surface1` at 300 & 500, `neutral1` at 900.
 */
function buildGrayScale(p: BuildInterfaceWebLegacyColorsParams): Record<string, string> {
  const { black } = p.accent
  const { surface1, neutral1, neutral2, neutral3, surface2, surface3Solid, accent3 } = p.spore
  const neutral3OnSurface = compositeRgbStringOnHex(neutral3, surface1)
  const neutral2OnSurface = compositeRgbStringOnHex(neutral2, surface1)
  const midS2S3 = mixHex(0.5, surface2, surface3Solid)
  /** Accent3-tinted mid-gray (stays light; aligns legacy `gray150` with Spore `accent3` family). */
  const gray150 = mixHex(0.14, midS2S3, accent3)
  const gray950 = mixHex(0.88, neutral1, black)
  const pins = [
    { step: 50, color: surface1 },
    { step: 100, color: surface2 },
    { step: 150, color: gray150 },
    { step: 200, color: surface3Solid },
    { step: 300, color: neutral3OnSurface },
    { step: 500, color: neutral2OnSurface },
    { step: 900, color: neutral1 },
    { step: 950, color: gray950 },
  ] as const
  const out: Record<string, string> = {}
  for (const s of GRAY_STEPS) {
    out[`gray${s}`] = grayAtStep(s, pins)
  }
  return out
}

/** Min + max terminal steps in `GRAY_STEPS` — used to mirror dark grays to match light luminance order. */
const GRAY_STEP_SUM = 50 + 950

/**
 * Dark-theme legacy gray steps (`gray50`…`gray950`) for web consumers that branch on `darkMode`.
 * Physical pins follow the same Spore recipe as light (composites on `surface1`, `gray150` toward `accent3`),
 * but **step numbers match light semantics**: low steps are brightest (`gray50` ≈ primary text on dark),
 * high steps darkest (`gray950` ≈ canvas). We sample that physical ladder at `GRAY_STEP_SUM - step`
 * because the raw dark pin order runs dark→light on the number line.
 */
export function buildInterfaceWebLegacyGraysDark(
  p: SporeDarkLegacyGrayParams,
): Record<string, string> {
  const { surface1, neutral1, neutral2, neutral3, surface2, surface3Solid, accent3, white } = p
  const neutral3OnSurface = compositeRgbStringOnHex(neutral3, surface1)
  const neutral2OnSurface = compositeRgbStringOnHex(neutral2, surface1)
  const midS2S3 = mixHex(0.5, surface2, surface3Solid)
  const gray150 = mixHex(0.14, midS2S3, accent3)
  const gray950 = mixHex(0.92, neutral1, white)
  const pins = [
    { step: 50, color: surface1 },
    { step: 100, color: surface2 },
    { step: 150, color: gray150 },
    { step: 200, color: surface3Solid },
    { step: 300, color: neutral3OnSurface },
    { step: 500, color: neutral2OnSurface },
    { step: 900, color: neutral1 },
    { step: 950, color: gray950 },
  ] as const
  const out: Record<string, string> = {}
  for (const s of GRAY_STEPS) {
    out[`gray${s}`] = grayAtStep(GRAY_STEP_SUM - s, pins)
  }
  return out
}

function buildGoldScale(accent: AccentPaletteForWeb): Record<string, string> {
  const { white, black, yellowLight, yellowBase, yellowDark } = accent
  const G2 = DEP_accentColors.gold200
  const anchors = [
    mixHex(0.35, white, yellowLight),
    yellowLight,
    DEP_accentColors.yellow100,
    G2,
    yellowBase,
    mixHex(0.35, yellowDark, yellowBase),
    yellowDark,
    mixHex(0.4, black, yellowDark),
  ]
  const out: Record<string, string> = {}
  const last = HUE_STEPS_11.length - 1
  for (let i = 0; i < HUE_STEPS_11.length; i++) {
    const t = i / last
    out[`gold${HUE_STEPS_11[i]}`] = sampleStops(anchors, t)
  }
  out.goldVibrant = DEP_accentColors.goldVibrant
  return out
}

function buildBlueScale(accent: AccentPaletteForWeb): Record<string, string> {
  const { white, black, blueLight, bluePastel, blueBase, blueVibrant, blueDark } = accent
  const anchors = [
    mixHex(0.4, white, blueLight),
    blueLight,
    bluePastel,
    DEP_accentColors.blue300,
    DEP_accentColors.blue400,
    blueBase,
    blueVibrant,
    blueDark,
    mixHex(0.45, black, blueDark),
  ]
  const out: Record<string, string> = {}
  const last = HUE_STEPS_11.length - 1
  for (let i = 0; i < HUE_STEPS_11.length; i++) {
    const t = i / last
    out[`blue${HUE_STEPS_11[i]}`] = sampleStops(anchors, t)
  }
  out.blueVibrant = accent.blueVibrant
  return out
}

function buildMagentaScale(accent: AccentPaletteForWeb): Record<string, string> {
  const { white, black, purpleDark } = accent
  const M50 = DEP_accentColors.magenta50
  const M100 = DEP_accentColors.magenta100
  const MV = DEP_accentColors.magentaVibrant
  const deep = mixHex(0.55, purpleDark, MV)
  const anchors = [
    mixHex(0.38, white, M50),
    M50,
    M100,
    mixHex(0.48, M100, MV),
    MV,
    deep,
    mixHex(0.48, black, deep),
  ]
  const out: Record<string, string> = {}
  const last = HUE_STEPS_11.length - 1
  for (let i = 0; i < HUE_STEPS_11.length; i++) {
    const t = i / last
    out[`magenta${HUE_STEPS_11[i]}`] = sampleStops(anchors, t)
  }
  out.magentaVibrant = MV
  return out
}

/**
 * Web `theme/colors` legacy flat palette: grays + stepped hues derived from Spore solids
 * and formal accent / DEP tokens; network colors from `networkColors`.
 */
export function buildInterfaceWebLegacyColors(
  p: BuildInterfaceWebLegacyColorsParams,
): Record<string, string> {
  const { accent, networkColors: nc } = p

  const pink = {
    ...hueRow(
      accent,
      {
        light: 'pinkLight',
        pastel: 'pinkPastel',
        base: 'pinkBase',
        vibrant: 'pinkVibrant',
        dark: 'pinkDark',
      },
      'pink',
      HUE_STEPS_11,
    ),
    pinkBase: accent.pinkBase,
    pinkVibrant: accent.pinkVibrant,
  }

  const red = {
    ...hueRow(
      accent,
      {
        light: 'redLight',
        pastel: 'redPastel',
        base: 'redBase',
        vibrant: 'redVibrant',
        dark: 'redDark',
      },
      'red',
      HUE_STEPS_11,
    ),
    redVibrant: accent.redVibrant,
  }

  const yellowRow = hueRow(
    accent,
    {
      light: 'yellowLight',
      pastel: 'yellowPastel',
      base: 'yellowBase',
      vibrant: 'yellowVibrant',
      dark: 'yellowDark',
    },
    'yellow',
    HUE_STEPS_11,
  )
  const y100 = yellowRow.yellow100 as string
  const yellow = {
    ...yellowRow,
    yellow100: y100,
    yellow200: y100,
    yellowVibrant: accent.yellowVibrant,
  }

  const green = {
    ...hueRow(
      accent,
      {
        light: 'greenLight',
        pastel: 'greenPastel',
        base: 'greenBase',
        vibrant: 'greenVibrant',
        dark: 'greenDark',
      },
      'green',
      HUE_STEPS_11,
    ),
    greenVibrant: accent.greenVibrant,
  }

  const purple = {
    purple300: mixHex(0.5, accent.purplePastel, accent.purpleBase),
    purple900: mixHex(0.55, accent.purpleDark, accent.black),
    purpleVibrant: accent.purpleVibrant,
  }

  return {
    ...buildGrayScale(p),
    ...pink,
    ...red,
    ...yellow,
    ...buildGoldScale(accent),
    ...green,
    ...buildBlueScale(accent),
    ...buildMagentaScale(accent),
    ...purple,
    orangeVibrant: accent.orangeVibrant,
    brownVibrant: accent.brownVibrant,
    limeVibrant: accent.limeVibrant,
    cyanVibrant: accent.cyanVibrant,
    turquoiseVibrant: accent.turquoiseVibrant,

    networkEthereum: nc.ethereum.light,
    networkOptimism: nc.optimism.light,
    networkOptimismSoft: hexToRgba(nc.optimism.light, 0.16),
    networkPolygon: nc.polygon.light,
    networkPolygonSoft: hexToRgba(nc.polygon.light, 0.16),
    networkArbitrum: nc.arbitrum.light,
    networkArbitrumSoft: hexToRgba(nc.arbitrum.light, 0.16),
    networkBsc: nc.bnb.light,
    networkBscSoft: hexToRgba(nc.bnb.light, 0.16),
    networkBase: nc.base.light,
    networkBaseSoft: hexToRgba(nc.base.light, 0.16),
    networkBlast: nc.blast.light,
    networkBlastSoft: hexToRgba(nc.blast.light, 0.16),
    networkBlastSoftDark: hexToRgba(nc.blast.dark, 0.12),
    networkSolana: nc.solana.light,
    networkSolanaSoft: hexToRgba(nc.solana.light, 0.16),
    networkWorldChain: nc.worldchain.light,
    networkWorldChainSoft: 'rgba(0, 0, 0, 0.12)',
    networkWorldChainSoftDark: 'rgba(255, 255, 255, 0.12)',
    networkZksync: nc.zksync.light,
    networkZksyncSoft: hexToRgba(nc.zksync.light, 0.12),
    networkZksyncSoftDark: hexToRgba(nc.zksync.light, 0.12),
    networkZora: nc.zora.light,
    networkZoraSoft: 'rgba(0, 0, 0, 0.12)',
    networkZoraSoftDark: 'rgba(255, 255, 255, 0.12)',
    networkEthereumSoft: hexToRgba(nc.ethereum.light, 0.16),
    networkAvalanche: nc.avalanche.light,
    networkAvalancheSoft: hexToRgba(nc.avalanche.light, 0.16),
  }
}
