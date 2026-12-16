import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill'
import wasmData from '../reader-wasm'
import { sharpen } from '../sharpen'
import { normalise } from './off'

prepareZXingModule({ overrides: { wasmBinary: Uint8Array.from(atob(wasmData), c => c.charCodeAt(0)).buffer }, fireImmediately: true })
const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })

interface Events { onCode: (code: string) => void; onStatus: (text: string, failed?: boolean) => void; onZoom: (can: boolean) => void }

/** Runs the camera in a video element and reports the first barcode it reads twice in a row. */
export class Scanner {
  private stream: MediaStream | null = null
  private canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!
  private run = 0
  private dead = false
  constructor(private video: HTMLVideoElement, private on: Events) {
    document.addEventListener('visibilitychange', this.seen)
  }

  // iPhones suspend the camera in the background, so reopen it on return.
  private seen = () => { if (document.hidden) this.close(); else if (!this.stream && !this.dead) void this.open() }

  async open() {
    const mine = ++this.run
    if (!navigator.mediaDevices?.getUserMedia) { this.on.onStatus('This browser can’t open the camera. Use a photo or type the number.', true); return }
    this.on.onStatus('Opening the camera…')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      if (mine !== this.run) { stream.getTracks().forEach(t => t.stop()); return }
      this.stream = stream
      this.video.srcObject = stream
      await this.video.play()
      const zoom = (stream.getVideoTracks()[0].getCapabilities?.() as any)?.zoom
      this.on.onZoom(!!zoom && zoom.max >= 2 && zoom.min <= 1)
      this.on.onStatus('Point the camera at a barcode.')
      setTimeout(() => { if (mine === this.run && this.black()) this.on.onStatus('The camera picture is black. Reopen the app, or use a photo.', true) }, 3000)
      void this.loop(mine)
    } catch (e) {
      if (mine !== this.run) return
      this.close()
      const name = (e as DOMException)?.name
      this.on.onStatus(name === 'NotAllowedError' ? 'Camera access is blocked. Allow it in iPhone Settings, or use a photo.'
        : name === 'NotFoundError' ? 'No camera found. Use a photo or type the number.'
        : 'The camera didn’t open. Use a photo or type the number.', true)
    }
  }

  async zoom(level: number) {
    try { await this.stream?.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: level } as any] }) } catch { /* not supported */ }
  }

  close() {
    this.run++
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = null
    this.video.srcObject = null
  }
  destroy() { this.dead = true; this.close(); document.removeEventListener('visibilitychange', this.seen) }

  /** Copy only the part of the picture that is visible on screen. */
  private grab() {
    const { videoWidth: vw, videoHeight: vh, clientWidth: cw, clientHeight: ch } = this.video
    if (!vw || !vh || !cw) return false
    const k = Math.max(cw / vw, ch / vh), w = Math.min(vw, cw / k), h = Math.min(vh, ch / k)
    this.canvas.width = Math.round(w); this.canvas.height = Math.round(h)
    this.ctx.drawImage(this.video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, this.canvas.width, this.canvas.height)
    return true
  }
  private black() {
    if (!this.grab()) return true
    const d = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data
    for (let i = 0; i < d.length; i += 4 * 997) if (d[i] + d[i + 1] + d[i + 2] > 24) return false
    return true
  }
  private middle() {
    const { width, height } = this.canvas, w = Math.round(width * 0.8), h = Math.round(height * 0.6)
    return sharpen(this.ctx.getImageData((width - w) >> 1, (height - h) >> 1, w, h))
  }

  private async loop(mine: number) {
    let last = '', pass = 0
    while (mine === this.run) {
      if (this.grab()) {
        try {
          // Alternate plain and sharpened frames: sharpening rescues blurry, tilted barcodes.
          const [hit] = await detector.detect(pass++ % 2 ? this.middle() : this.canvas)
          if (mine !== this.run) return
          if (hit) {
            const code = normalise(hit.rawValue, hit.format)
            if (code === last) { this.close(); this.on.onCode(code); return }
            last = code
          }
        } catch { /* skip this frame */ }
      }
      await new Promise(r => setTimeout(r, 80))
    }
  }

  async photo(file: File): Promise<string | null> {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    const ctx = c.getContext('2d')!
    ctx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
    const hit = (await detector.detect(c))[0] ?? (await detector.detect(sharpen(ctx.getImageData(0, 0, c.width, c.height))))[0]
    return hit ? normalise(hit.rawValue, hit.format) : null
  }
}
