/** Browser counterpart of `server/images.ts`. */
import type { Crop } from '../domain/types.ts'
import { cropRect } from '../game/crop.ts'

const draw = async (source: string, crop: Crop | null): Promise<string> => {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = /^(data|https?):/.test(source) ? source : `content/media/${encodeURIComponent(source.split(/[\\/]/).pop()!)}`
  await image.decode()
  const { naturalWidth: width, naturalHeight: height } = image
  const area = crop ? cropRect(width, height, crop) : { left: 0, top: 0, width, height }
  const scale = Math.min(1, 1600 / width, 1200 / height)
  const canvas = document.createElement('canvas')
  canvas.width = crop ? 1280 : Math.round(width * scale)
  canvas.height = crop ? 720 : Math.round(height * scale)
  canvas.getContext('2d')!.drawImage(image, area.left, area.top, area.width, area.height, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.84)
}

const cache = new Map<string, Promise<string>>()

export const render = (source: string, crop: Crop | null): Promise<string> => {
  const key = `${source}|${crop ? `${crop.x},${crop.y},${crop.zoom}` : 'full'}`
  let result = cache.get(key)
  if (!result) {
    result = draw(source, crop)
    cache.set(key, result)
    result.catch(() => cache.delete(key))
  }
  return result
}
