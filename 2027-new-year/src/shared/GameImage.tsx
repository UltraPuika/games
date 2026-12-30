import { useEffect, useState, type ImgHTMLAttributes } from 'react'
import { isWeb, request } from './net.ts'

/** A picture served by the game. On the website it arrives as a data URL. */
export const GameImage = ({ src, ...props }: ImgHTMLAttributes<HTMLImageElement>) => {
  const [loaded, setLoaded] = useState('')

  useEffect(() => {
    if (!isWeb || typeof src !== 'string') return
    let live = true
    let retry: ReturnType<typeof setTimeout>
    const load = () =>
      void request(src)
        .then(async (response) => {
          if (!response.ok) return
          const url = await response.text()
          if (live) setLoaded(url)
        })
        .catch(() => {
          if (live) retry = setTimeout(load, 2000)
        })
    load()
    return () => {
      live = false
      clearTimeout(retry)
    }
  }, [src])

  return <img {...props} src={isWeb ? loaded || undefined : src} />
}
