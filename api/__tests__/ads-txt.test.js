import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import handler, { adsTxtLine } from '../ads-txt.js'
import { mockReq, mockRes } from './helpers.js'

let saved
beforeEach(() => { saved = process.env.ADSENSE_PUB_ID; delete process.env.ADSENSE_PUB_ID })
afterEach(() => { if (saved === undefined) delete process.env.ADSENSE_PUB_ID; else process.env.ADSENSE_PUB_ID = saved })

const res = () => Object.assign(mockRes(), { send(b) { this.body = b; return this } })

describe('GET /ads.txt', () => {
  it('404s when ADSENSE_PUB_ID is unset', () => {
    const r = res()
    handler(mockReq(), r)
    expect(r.statusCode).toBe(404)
  })

  it('serves the google.com DIRECT line, with or without the ca- prefix', () => {
    for (const v of ['pub-1234567890123456', 'ca-pub-1234567890123456', ' ca-pub-1234567890123456 ']) {
      process.env.ADSENSE_PUB_ID = v
      const r = res()
      handler(mockReq(), r)
      expect(r.statusCode).toBe(200)
      expect(r.body).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n')
      expect(r.headers['content-type']).toMatch(/^text\/plain/)
    }
  })

  it('rejects a malformed id and other methods', () => {
    expect(adsTxtLine('ca-pub-abc')).toBeNull()
    expect(adsTxtLine('x, y')).toBeNull()
    process.env.ADSENSE_PUB_ID = 'pub-1234567890123456'
    const r = res()
    handler(mockReq({ method: 'POST' }), r)
    expect(r.statusCode).toBe(405)
  })
})
