import { parseToRgb } from 'polished'
import { getRGBColor } from './getRGBColor'

const WETH_PNG =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png'

const UNI_SPECIAL_URL =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984/logo.png'

describe('getRGBColor', () => {
  it('returns default rgb when url is missing', async () => {
    await expect(getRGBColor(undefined)).resolves.toEqual({ red: 35, green: 43, blue: 43 })
    await expect(getRGBColor('')).resolves.toEqual({ red: 35, green: 43, blue: 43 })
  })

  it('returns SPECIAL_CASE UNI palette without fetching (aligned with ui/src/utils/colors)', async () => {
    await expect(getRGBColor(UNI_SPECIAL_URL)).resolves.toEqual(parseToRgb('#E6358C'))
  })

  it('fetches a public PNG and returns averaged rgb (real network)', async () => {
    const rgb = await getRGBColor(WETH_PNG)
    expect(rgb).toMatchObject({
      red: expect.any(Number),
      green: expect.any(Number),
      blue: expect.any(Number),
    })
    expect(rgb.red).toBeGreaterThanOrEqual(0)
    expect(rgb.red).toBeLessThanOrEqual(255)
    expect(rgb.green).toBeGreaterThanOrEqual(0)
    expect(rgb.green).toBeLessThanOrEqual(255)
    expect(rgb.blue).toBeGreaterThanOrEqual(0)
    expect(rgb.blue).toBeLessThanOrEqual(255)
  }, 25_000)

  it('returns default when fetch fails (real invalid host)', async () => {
    await expect(getRGBColor('http://127.0.0.1:1/__no_such_image__.png')).resolves.toEqual({
      red: 35,
      green: 43,
      blue: 43,
    })
  }, 15_000)

  it('accepts checkDistance without throwing (same remote PNG)', async () => {
    const loose = await getRGBColor(WETH_PNG, false)
    const strict = await getRGBColor(WETH_PNG, true)
    expect(loose).toMatchObject({ red: expect.any(Number), green: expect.any(Number), blue: expect.any(Number) })
    expect(strict).toMatchObject({ red: expect.any(Number), green: expect.any(Number), blue: expect.any(Number) })
  }, 25_000)
})
