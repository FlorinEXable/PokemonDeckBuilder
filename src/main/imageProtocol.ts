import { protocol } from 'electron'
import { IMAGE_SCHEME } from '../shared/api'
import type { CardImage } from './cards/images'

/** Must run before the app is ready. */
export function registerImageScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true } },
  ])
}

/** Lets the interface show card pictures without access to files or the internet. */
export function serveImages(getImage: (cardId: string) => Promise<CardImage | null>): void {
  protocol.handle(IMAGE_SCHEME, async (request) => {
    try {
      const id = decodeURIComponent(new URL(request.url).pathname.slice(1))
      const image = await getImage(id)
      if (!image) return new Response(null, { status: 404 })
      return new Response(new Uint8Array(image.data), { headers: { 'content-type': image.type } })
    } catch (error) {
      console.error('Card image failed:', error)
      return new Response(null, { status: 502 })
    }
  })
}
