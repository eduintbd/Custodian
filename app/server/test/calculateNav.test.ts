import { describe, expect, it } from 'vitest'
import { calculateNav, UnpricedAssetError } from '../src/nav/calculateNav.js'

const holdings = [
  { assetId: 1, ticker: 'GP', quantity: 100000, closePrice: 331.5 },
  { assetId: 2, ticker: 'BRACBANK', quantity: 250000, closePrice: 58.4 },
]

describe('calculateNav', () => {
  it('values holdings at quantity times close price', () => {
    const result = calculateNav({ holdings, liabilities: [], unitsOutstanding: 1000000 })
    // 100000 * 331.5 = 33,150,000 ; 250000 * 58.4 = 14,600,000
    expect(result.totalAssets).toBe(47750000)
  })

  it('subtracts liabilities to reach net assets', () => {
    const result = calculateNav({
      holdings,
      liabilities: [{ lineType: 'management_fee', description: 'Management fee', amount: 750000 }],
      unitsOutstanding: 1000000,
    })
    expect(result.totalLiabilities).toBe(750000)
    expect(result.netAssets).toBe(47000000)
  })

  it('divides net assets by units outstanding for NAV per unit', () => {
    const result = calculateNav({
      holdings,
      liabilities: [{ lineType: 'management_fee', description: 'Management fee', amount: 750000 }],
      unitsOutstanding: 1000000,
    })
    expect(result.navPerUnit).toBe(47)
  })

  it('emits one holding_valuation line item per holding', () => {
    const result = calculateNav({ holdings, liabilities: [], unitsOutstanding: 1000000 })
    const valuations = result.lineItems.filter((l) => l.lineType === 'holding_valuation')
    expect(valuations).toHaveLength(2)
    expect(valuations[0].amount).toBe(33150000)
  })

  it('refuses to value when units outstanding is zero', () => {
    expect(() => calculateNav({ holdings, liabilities: [], unitsOutstanding: 0 }))
      .toThrow(/units outstanding is zero/)
  })

  it('refuses to value when units outstanding is negative', () => {
    expect(() => calculateNav({ holdings, liabilities: [], unitsOutstanding: -5 }))
      .toThrow(/units outstanding/)
  })

  it('throws UnpricedAssetError naming every unpriced holding', () => {
    const withUnpriced = [
      ...holdings,
      { assetId: 3, ticker: 'BATBC', quantity: 1000, closePrice: null },
      { assetId: 4, ticker: 'TB10Y', quantity: 500, closePrice: null },
    ]

    try {
      calculateNav({ holdings: withUnpriced, liabilities: [], unitsOutstanding: 1000000 })
      expect.unreachable('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(UnpricedAssetError)
      expect((error as UnpricedAssetError).tickers).toEqual(['BATBC', 'TB10Y'])
    }
  })

  it('allows negative net assets rather than clamping to zero', () => {
    const result = calculateNav({
      holdings: [{ assetId: 1, ticker: 'GP', quantity: 100, closePrice: 10 }],
      liabilities: [{ lineType: 'payable', description: 'Redemption payable', amount: 5000 }],
      unitsOutstanding: 100,
    })
    expect(result.netAssets).toBe(-4000)
    expect(result.navPerUnit).toBe(-40)
  })

  it('rounds NAV per unit to six decimal places', () => {
    const result = calculateNav({
      holdings: [{ assetId: 1, ticker: 'GP', quantity: 1, closePrice: 10 }],
      liabilities: [],
      unitsOutstanding: 3,
    })
    expect(result.navPerUnit).toBe(3.333333)
  })
})
