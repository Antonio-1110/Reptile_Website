import { describe, expect, it } from 'vitest'
import { stripQuery } from './analytics.js'

describe('stripQuery', () => {
  it('drops tokens and search words from the reported address', () => {
    const event = { type: 'pageview', url: 'https://www.reptilian.app/reset-password?token=abc#top' }
    expect(stripQuery(event)).toEqual({ type: 'pageview', url: 'https://www.reptilian.app/reset-password' })
  })

  it('keeps the path of an ordinary page', () => {
    const event = { type: 'pageview', url: 'https://www.reptilian.app/marketplace' }
    expect(stripQuery(event).url).toBe('https://www.reptilian.app/marketplace')
  })

  it('sends nothing for an address it cannot read', () => {
    expect(stripQuery({ type: 'pageview', url: 'not a url' })).toBeNull()
  })
})
