import { describe, it, expect } from 'vitest'
import { mockRes } from './helpers.js'
import handler from '../share.js'
import { createRunShareToken } from '../../src/shareToken.js'

const PROD = 'https://cabin.puodzius.dev/'
const summary = { wave: 4, kills: 12, money: 100, weapon: 'AK', perks: ['Juggernog'] }

function run(url, headers = { host: 'cabin.puodzius.dev' }) {
  const res = mockRes()
  handler({ url, headers }, res)
  const html = String(res.body)
  const refresh = /http-equiv="refresh" content="0; url=([^"]*)"/.exec(html)?.[1]
  const href = /<a [^>]*href="([^"]*)"/.exec(html)?.[1]
  return { html, refresh, href }
}
const viaGame = (game, headers) => run(`/api/share?game=${encodeURIComponent(game)}`, headers)
const viaToken = (game, headers) =>
  run(`/api/share?r=${createRunShareToken({ ...summary, gameUrl: game })}`, headers)

describe('api/share redirect target', () => {
  const FOREIGN = [
    'https://evil.example/login',
    'https://cabin.puodzius.dev.evil.com',
    'https://cabin.puodzius.dev.evil.com/play',
    'https://evil.com/?x=cabin.puodzius.dev',
    'https://evil.com/#cabin.puodzius.dev',
    'https://evil.com\\@cabin.puodzius.dev',
    'https://evil.com@cabin.puodzius.dev',
    'https://cabin.puodzius.dev@evil.com',
    'https://cabin.puodzius.dev:8443/',
    'https://evilcabin.puodzius.dev/',
    'https://evil-juspus-projects.vercel.app.evil.com/',
    'javascript:alert(1)',
    'data:text/html,<script>1</script>',
    'http://cabin.puodzius.dev/',
    'http://testzombieshooter.vercel.app/',
    'http://x-juspus-projects.vercel.app/',
    'https://localhost:3000.evil.com/',
    'https://localhost/',
    '//evil.com',
  ]

  for (const bad of FOREIGN) {
    it(`?game= falls back for ${bad}`, () => {
      const { refresh, href } = viaGame(bad)
      expect(refresh).toBe(PROD)
      expect(href).toBe(PROD)
    })
    it(`forged token falls back for ${bad}`, () => {
      const { refresh, href } = viaToken(bad)
      // A token whose game URL does not survive its own cleanUrl is dropped to '' anyway; both end at PROD.
      expect(refresh).toBe(PROD)
      expect(href).toBe(PROD)
    })
  }

  const OURS = [
    ['https://cabin.puodzius.dev/', 'https://cabin.puodzius.dev/'],
    ['https://cabin.puodzius.dev/?map=diner', 'https://cabin.puodzius.dev/?map=diner'],
    ['https://testzombieshooter.vercel.app/', 'https://testzombieshooter.vercel.app/'],
    ['https://feature-x-juspus-projects.vercel.app/', 'https://feature-x-juspus-projects.vercel.app/'],
    ['https://CABIN.PUODZIUS.DEV/play', 'https://cabin.puodzius.dev/play'],
    ['http://localhost:5173/', 'http://localhost:5173/'],
    ['https://localhost:3000/', 'https://localhost:3000/'],
  ]
  for (const [input, expected] of OURS) {
    it(`?game= keeps ${input}`, () => {
      const { refresh, href } = viaGame(input)
      expect(refresh).toBe(expected)
      expect(href).toBe(expected)
    })
    it(`token keeps ${input}`, () => {
      expect(viaToken(input).refresh).toBe(expected)
    })
  }

  it('what Death.jsx sends (origin + pathname) passes on prod, preview and localhost', () => {
    for (const origin of ['https://cabin.puodzius.dev', 'https://foo-juspus-projects.vercel.app', 'http://localhost:5173']) {
      expect(viaToken(`${origin}/`).refresh).toBe(`${origin}/`)
    }
  })

  it('no game param falls back to the default game URL', () => {
    expect(run('/api/share').refresh).toBe(PROD)
  })
})

describe('api/share uses a safe origin, not the raw forwarded host', () => {
  it('a hostile x-forwarded-host cannot steer the default link, og:url or og:image', () => {
    const { refresh, html } = run('/api/share?wave=3', {
      host: 'cabin.puodzius.dev',
      'x-forwarded-host': 'evil.example',
      'x-forwarded-proto': 'https',
    })
    expect(refresh).toBe(PROD)
    expect(html).not.toContain('evil.example')
    expect(html).toContain('property="og:url" content="https://cabin.puodzius.dev/api/share?wave=3"')
    expect(html).toContain('content="https://cabin.puodzius.dev/api/og?')
  })

  it('og:image and default link keep working on a preview deploy', () => {
    const { refresh, html } = run('/api/share?wave=3', { host: 'foo-juspus-projects.vercel.app' })
    expect(refresh).toBe('https://foo-juspus-projects.vercel.app/')
    expect(html).toContain('content="https://foo-juspus-projects.vercel.app/api/og?')
  })

  it('og:image and default link keep working on localhost over http', () => {
    const { refresh, html } = run('/api/share?wave=3', { host: 'localhost:3000' })
    expect(refresh).toBe('http://localhost:3000/')
    expect(html).toContain('content="http://localhost:3000/api/og?')
  })
})
