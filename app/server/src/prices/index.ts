import type { Config } from '../config.js'
import type { PriceSource } from './PriceSource.js'
import { DsePortalPriceSource } from './DsePortalPriceSource.js'
import { SeededPriceSource } from './SeededPriceSource.js'

/**
 * Selects the price adapter from configuration.
 *
 * Fails loudly rather than falling back to fixtures when dse_portal is asked
 * for but not configured — a NAV silently struck on seeded prices would be
 * worse than a boot failure.
 */
export function createPriceSource(config: Config): PriceSource {
  if (config.PRICE_SOURCE === 'dse_portal') {
    if (!config.DSE_PORTAL_URL || !config.DSE_PORTAL_KEY) {
      throw new Error('PRICE_SOURCE=dse_portal requires DSE_PORTAL_URL and DSE_PORTAL_KEY')
    }
    return new DsePortalPriceSource(config.DSE_PORTAL_URL, config.DSE_PORTAL_KEY)
  }
  return new SeededPriceSource()
}

export type { PriceSource, Quote } from './PriceSource.js'
export { SeededPriceSource } from './SeededPriceSource.js'
export { DsePortalPriceSource } from './DsePortalPriceSource.js'
