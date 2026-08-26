import { describe, expect, it } from 'vitest'
import { SeededPriceSource } from '../src/prices/SeededPriceSource.js'

describe('SeededPriceSource', () => {
  it('returns a price for every seeded ticker', async () => {
    const source = new SeededPriceSource()
    const prices = await source.latestCloses(['GP', 'SQURPHARMA', 'BRACBANK'])
    expect(prices).toHaveLength(3)
    expect(prices.every((p) => p.closePrice > 0)).toBe(true)
  })

  it('omits unknown tickers rather than inventing a price', async () => {
    const source = new SeededPriceSource()
    const prices = await source.latestCloses(['GP', 'NOTREAL'])
    expect(prices.map((p) => p.ticker)).toEqual(['GP'])
  })

  it('reports its source name as seed', async () => {
    expect(new SeededPriceSource().sourceName).toBe('seed')
  })
})
