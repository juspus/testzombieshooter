// GET /ads.txt (vercel.json rewrites it here) -> the IAB ads.txt line AdSense needs:
//   google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0
// The publisher id comes from the server env var ADSENSE_PUB_ID ("pub-123..." or "ca-pub-123..."). Unset or
// malformed -> 404, so a site without ads publishes nothing.

export function adsTxtLine(raw) {
  const m = /^(?:ca-)?(pub-\d{6,32})$/.exec(String(raw ?? '').trim())
  return m ? `google.com, ${m[1]}, DIRECT, f08c47fec0942fa0\n` : null
}

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).send('method_not_allowed')
  }
  const line = adsTxtLine(process.env.ADSENSE_PUB_ID)
  if (!line) return res.status(404).send('Not found')
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.status(200).send(line)
}
