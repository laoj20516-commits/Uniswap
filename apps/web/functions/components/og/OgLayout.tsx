/**
 * Shared layout primitives for `@vercel/og` `ImageResponse`.
 *
 * Satori (used by `@vercel/og`) only supports a subset of HTML — `div`, `img`, etc. — not Tamagui
 * `Flex`. Keep intrinsics here; app UI should use Tamagui separately.
 */
/* eslint-disable react/forbid-elements */
import type { CSSProperties, ReactNode } from 'react'

export const OG_CANVAS_WIDTH = 1200
export const OG_CANVAS_HEIGHT = 630

const interFont = { fontFamily: 'Inter' } as const

export function OgCanvas({
  backgroundColor,
  children,
}: {
  backgroundColor: string
  children: ReactNode
}) {
  return (
    <div
      style={{
        backgroundColor,
        display: 'flex',
        width: OG_CANVAS_WIDTH,
        height: OG_CANVAS_HEIGHT,
      }}
    >
      {children}
    </div>
  )
}

export function OgPanel({
  backgroundColor,
  padding,
  children,
}: {
  backgroundColor: string
  padding: number | string
  children: ReactNode
}) {
  return (
    <div
      style={{
        display: 'flex',
        backgroundColor,
        alignItems: 'center',
        height: '100%',
        padding,
      }}
    >
      {children}
    </div>
  )
}

export function OgColumn({
  children,
  gap,
}: {
  children: ReactNode
  gap?: number | string
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        width: '100%',
        height: '100%',
        color: 'white',
        ...(gap !== undefined ? { gap } : {}),
      }}
    >
      {children}
    </div>
  )
}

/** Column that fills remaining OG panel space (pool title + footer block). */
export function OgFillColumn({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
      }}
    >
      {children}
    </div>
  )
}

export function OgRow({
  children,
  style,
}: {
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'row',
        ...style,
      }}
    >
      {children}
    </div>
  )
}

export function OgFooterRow({ children }: { children: ReactNode }) {
  return (
    <OgRow
      style={{
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        width: '100%',
      }}
    >
      {children}
    </OgRow>
  )
}

export function OgText({
  children,
  style,
}: {
  children: ReactNode
  style: CSSProperties
}) {
  return <div style={{ ...interFont, ...style }}>{children}</div>
}

export function OgWatermark({ src }: { src: string }) {
  return <img src={src} alt="Uniswap" height="72px" width="324px" />
}

export function OgNetworkBadge({ src }: { src: string }) {
  return (
    <img
      src={src}
      width="48px"
      style={{
        position: 'absolute',
        right: '2px',
        bottom: '0px',
      }}
    />
  )
}

export function OgRelativeBox({
  children,
  style,
}: {
  children: ReactNode
  style: CSSProperties
}) {
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        ...style,
      }}
    >
      {children}
    </div>
  )
}
