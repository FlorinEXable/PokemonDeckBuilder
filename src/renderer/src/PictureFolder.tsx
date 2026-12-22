import { useCallback, useEffect, useState } from 'react'
import type { PictureDownloadResult, PictureProgress } from '../../shared/api'

/** Shows where card pictures are saved, lets the user pick another place and downloads them all. */
export function PictureFolder({ hasCards }: { hasCards: boolean }) {
  const [folder, setFolder] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<PictureProgress>()
  const [result, setResult] = useState<PictureDownloadResult>()

  const download = useCallback(async () => {
    setDownloading(true)
    setProgress(undefined)
    setResult(undefined)
    try {
      setResult(await window.api.downloadPictures())
    } catch (error) {
      setResult({ status: 'failed', message: String(error) })
    } finally {
      setDownloading(false)
    }
  }, [])

  useEffect(() => window.api.onPictureProgress(setProgress), [])

  useEffect(() => {
    window.api.getPictureStatus().then(
      (status) => {
        setFolder(status.folder)
        // The window may have been reloaded during a download.
        if (status.downloading) void download()
      },
      (error: unknown) => setNotice(String(error)),
    )
  }, [download])

  async function browse() {
    setBusy(true)
    setNotice(undefined)
    try {
      const chosen = await window.api.chooseImageFolder()
      setFolder(chosen.folder)
      setNotice(chosen.problem ?? undefined)
    } catch (error) {
      setNotice(String(error))
    } finally {
      setBusy(false)
    }
  }

  const count = (value: number) => value.toLocaleString('en')

  return (
    <section>
      <h2>Card pictures</h2>
      <p>
        Pictures are saved here as you view them, up to about 500 MB for every card. Pictures you
        already have move along when you choose another folder.
      </p>
      <div className="row">
        <span className="folder" data-testid="picture-folder">
          {folder}
        </span>
        <button type="button" onClick={() => void browse()} disabled={!folder || busy}>
          Browse…
        </button>
      </div>
      {notice && <p role="alert">{notice}</p>}
      <p>Download them all to see every card without the internet.</p>
      <div className="row">
        <button
          type="button"
          onClick={() => void download()}
          disabled={!folder || !hasCards || downloading}
        >
          Download all pictures
        </button>
        {downloading && (
          <>
            <button type="button" onClick={() => void window.api.cancelPictures()}>
              Stop
            </button>
            <progress
              aria-label="Picture progress"
              value={progress?.done ?? 0}
              max={progress?.total || 1}
            />
            {progress && (
              <span>
                {count(progress.done)} of {count(progress.total)} cards
              </span>
            )}
          </>
        )}
      </div>
      {result && (
        <p role={result.status === 'failed' ? 'alert' : 'status'} data-testid="picture-result">
          {describe(result)}
        </p>
      )}
    </section>
  )
}

function describe(result: PictureDownloadResult): string {
  const kept = 'Pictures saved so far are kept, and the next download continues from there.'
  if (result.status === 'cancelled') return `The download was stopped. ${kept}`
  if (result.status === 'failed') return `The download stopped. ${result.message} ${kept}`
  const { saved, missing, failed } = result
  const count = (value: number) =>
    `${value.toLocaleString('en')} ${value === 1 ? 'picture' : 'pictures'}`
  const cards = `${missing.toLocaleString('en')} ${missing === 1 ? 'card has' : 'cards have'}`
  return [
    saved ? `Saved ${count(saved)}.` : 'There were no new pictures to save.',
    missing > 0 && `${cards} no picture in any source.`,
    failed > 0 && `${count(failed)} could not be downloaded. Try again later.`,
  ]
    .filter(Boolean)
    .join(' ')
}
