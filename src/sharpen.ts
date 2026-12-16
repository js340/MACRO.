/** Greyscale unsharp mask: 2.5 x the picture minus 1.5 x a blurred copy. */
export function sharpen(img: ImageData): ImageData {
  const { width: w, height: h, data } = img
  const n = w * h
  const grey = new Float32Array(n), tmp = new Float32Array(n), blur = new Float32Array(n)
  for (let i = 0, j = 0; i < n; i++, j += 4) grey[i] = data[j] * 0.299 + data[j + 1] * 0.587 + data[j + 2] * 0.114
  boxBlur(grey, tmp, blur, w, h, 2)
  boxBlur(blur, tmp, blur, w, h, 1)
  for (let i = 0, j = 0; i < n; i++, j += 4) data[j] = data[j + 1] = data[j + 2] = grey[i] * 2.5 - blur[i] * 1.5
  return img
}

function boxBlur(src: Float32Array, tmp: Float32Array, out: Float32Array, w: number, h: number, r: number) {
  const k = 1 / (2 * r + 1)
  for (let y = 0; y < h; y++) {
    const o = y * w
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let d = -r; d <= r; d++) s += src[o + Math.min(w - 1, Math.max(0, x + d))]
      tmp[o + x] = s * k
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0
    for (let d = -r; d <= r; d++) s += tmp[Math.min(h - 1, Math.max(0, y + d)) * w + x]
    out[y * w + x] = s * k
  }
}
