/** Renders Mystery Picture stages, so that screens only ever receive the visible part. */
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import sharp from 'sharp'
import type { Crop } from '../src/domain/types.ts'
import { cropRect } from '../src/game/crop.ts'

const load = async (contentDir: string, source: string): Promise<Buffer> => {
  if (source.startsWith('data:')) return Buffer.from(source.slice(source.indexOf(',') + 1), 'base64')
  if (/^https?:/.test(source)) {
    const response = await fetch(source)
    if (!response.ok) throw new Error(`${response.status} ${source}`)
    return Buffer.from(await response.arrayBuffer())
  }
  return readFile(join(contentDir, 'media', basename(source)))
}

export const createRenderer = (contentDir: string) => {
  const cache = new Map<string, Promise<Buffer>>()

  const render = async (source: string, crop: Crop | null): Promise<Buffer> => {
    // Apply camera orientation first so that crop coordinates match what is seen.
    const { data, info } = await sharp(await load(contentDir, source)).rotate().toBuffer({ resolveWithObject: true })
    const image = sharp(data)
    const sized = crop
      ? image.extract(cropRect(info.width, info.height, crop)).resize(1280, 720, { fit: 'fill' })
      : image.resize(1600, 1200, { fit: 'inside', withoutEnlargement: true })
    return sized.jpeg({ quality: 84 }).toBuffer()
  }

  return (source: string, crop: Crop | null): Promise<Buffer> => {
    const key = `${source}|${crop ? `${crop.x},${crop.y},${crop.zoom}` : 'full'}`
    let result = cache.get(key)
    if (!result) {
      result = render(source, crop)
      cache.set(key, result)
      result.catch(() => cache.delete(key))
    }
    return result
  }
}
