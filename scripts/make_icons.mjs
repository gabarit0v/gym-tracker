// Draws the app icons into public/. Run on Windows: node scripts/make_icons.mjs
// The picture is drawn on a canvas inside headless Edge, so no extra packages are needed.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// change the look here
const STYLE = { top: 'Hevy', bottom: 'PRO', bg: ['#1c2027', '#0b0d10'], text: '#ffffff', plate: ['#ff8a3d', '#f97316'], plateText: '#1a0a00' }

const ICONS = [
  { file: 'pwa-192.png', size: 192, scale: 1, round: true },
  { file: 'pwa-512.png', size: 512, scale: 1, round: true },
  // Android may cut this one to a circle: the picture is smaller, the background fills the square
  { file: 'pwa-512-maskable.png', size: 512, scale: 0.8, round: false },
  // iPhone rounds the corners itself
  { file: 'apple-touch-icon.png', size: 180, scale: 1, round: false },
]

function draw({ size, scale, round }, s) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  g.scale(size / 512, size / 512)
  const fill = ([a, b], y0, y1) => {
    const l = g.createLinearGradient(0, y0, 0, y1)
    l.addColorStop(0, a)
    l.addColorStop(1, b)
    return l
  }
  g.beginPath()
  g.roundRect(0, 0, 512, 512, round ? 112 : 0)
  g.fillStyle = fill(s.bg, 0, 512)
  g.fill()
  g.translate(256, 256)
  g.scale(scale, scale)
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  const font = (px) => `900 ${px}px "Segoe UI Black", "Arial Black", sans-serif`
  g.font = font(100)
  g.font = font((100 * 400) / g.measureText(s.top).width) // always 400 of 512 wide
  g.fillStyle = s.text
  g.fillText(s.top, 0, 22)
  g.beginPath()
  g.roundRect(-128, 72, 256, 112, 34)
  g.fillStyle = fill(s.plate, 72, 184)
  g.fill()
  g.font = font(88)
  g.letterSpacing = '6px'
  g.fillStyle = s.plateText
  g.fillText(s.bottom, 3, 159)
  return c.toDataURL('image/png')
}

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync)
if (!edge) throw new Error('Microsoft Edge or Google Chrome is needed to draw the icons')
const dir = mkdtempSync(join(tmpdir(), 'icons-'))
try {
  const page = join(dir, 'i.html')
  writeFileSync(page, `<body><script>${draw};document.body.textContent=${JSON.stringify(ICONS)}.map((i)=>draw(i,${JSON.stringify(STYLE)})).join('|')</script>`)
  const html = execFileSync(edge, ['--headless=new', '--no-first-run', `--user-data-dir=${join(dir, 'p')}`, '--dump-dom', pathToFileURL(page).href], { encoding: 'utf8', maxBuffer: 1e8, timeout: 40000, stdio: ['ignore', 'pipe', 'ignore'] })
  const found = html.slice(html.lastIndexOf('</script>')).match(/data:image\/png;base64,[A-Za-z0-9+/=]+/g) ?? html.match(/data:image\/png;base64,[A-Za-z0-9+/=]{99,}/g)
  if (found?.length !== ICONS.length) throw new Error('The browser did not draw the icons')
  ICONS.forEach((i, n) => writeFileSync(new URL(`../public/${i.file}`, import.meta.url), Buffer.from(found[n].split(',')[1], 'base64')))
  console.log('Icons saved to public/')
} finally {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} // a temp folder, Windows may still hold it
}
