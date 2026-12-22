import type { PictureDownloadResult, PictureProgress } from '../../shared/api'
import { createJob, type Job } from '../job'
import type { ImageStore } from './images'

/** Saves the pictures of every card. The job never rejects. */
export function createPictureDownloader(
  images: Pick<ImageStore, 'downloadAll'>,
  getCardIds: () => string[],
  onProgress: (progress: PictureProgress) => void = () => {},
): Job<PictureDownloadResult> {
  return createJob(async (signal) => {
    try {
      return { status: 'done', ...(await images.downloadAll(getCardIds(), signal, onProgress)) }
    } catch (error) {
      if (signal.aborted) return { status: 'cancelled' }
      return { status: 'failed', message: error instanceof Error ? error.message : String(error) }
    }
  })
}
