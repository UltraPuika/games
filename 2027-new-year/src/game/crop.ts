import type { Crop } from '../domain/types.ts'

const ASPECT = 16 / 9

/** The 16:9 area that stays visible when the image covers the frame at the crop's zoom. */
export const cropRect = (width: number, height: number, crop: Crop) => {
  const scale = Math.max(ASPECT / width, 1 / height) * crop.zoom
  const w = Math.max(1, Math.min(width, Math.round(ASPECT / scale)))
  const h = Math.max(1, Math.min(height, Math.round(1 / scale)))
  const clamp = (value: number, max: number) => Math.round(Math.min(max, Math.max(0, value)))
  return { left: clamp(crop.x * width - w / 2, width - w), top: clamp(crop.y * height - h / 2, height - h), width: w, height: h }
}
