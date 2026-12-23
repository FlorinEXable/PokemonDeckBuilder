import { useCallback, useEffect, useState } from 'react'
import {
  PRICE_HOURS,
  type PriceDownloadResult,
  type PriceProgress,
  type PriceStatus,
} from '../../shared/prices'
import { countLabel } from './labels'
import { formatDates } from './priceLabels'

interface Props {
  hasCards: boolean
  /** Changes when the stored cards do. */
  dataVersion: string
  /** Called when the stored prices may have changed. */
  onChange: () => void
}

/** Shows how many cards have a price, and downloads new prices. */
export function PriceDownload({ hasCards, dataVersion, onChange }: Props) {
  const [status, setStatus] = useState<PriceStatus>()
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<PriceProgress>()
  const [result, setResult] = useState<PriceDownloadResult>()

  const download = useCallback(async () => {
    setDownloading(true)
    setProgress(undefined)
    setResult(undefined)
    try {
      setResult(await window.api.downloadPrices())
      setStatus(await window.api.getPriceStatus())
    } catch (error) {
      setResult({ status: 'failed', message: String(error) })
    } finally {
      setDownloading(false)
      onChange()
    }
  }, [onChange])

  useEffect(() => window.api.onPriceProgress(setProgress), [])

  useEffect(() => {
    window.api.getPriceStatus().then(
      (next) => {
        setStatus(next)
        // The window may have been reloaded during a download.
        if (next.downloading) void download()
      },
      (error: unknown) => setResult({ status: 'failed', message: String(error) }),
    )
  }, [download, dataVersion])

  const count = (value: number) => value.toLocaleString('en')
  return (
    <section>
      <h2>Card prices</h2>
      <p data-testid="price-status">
        {status?.priced
          ? `${count(status.priced)} of ${count(status.cards)} cards have a price. ${formatDates(status.dates)}.`
          : 'There are no prices on this PC yet.'}
      </p>
      <p>
        Prices are in euros, from Cardmarket through TCGdex. All cards take a minute or two, and you
        can use the app meanwhile.
      </p>
      <div className="row">
        <button
          type="button"
          onClick={() => void download()}
          disabled={!status || !hasCards || downloading}
        >
          {status?.priced ? 'Update prices' : 'Download prices'}
        </button>
        {downloading && (
          <>
            <button type="button" onClick={() => void window.api.cancelPrices()}>
              Stop
            </button>
            <progress
              aria-label="Price progress"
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
        <p role={result.status === 'failed' ? 'alert' : 'status'} data-testid="price-result">
          {describe(result)}
        </p>
      )}
    </section>
  )
}

function describe(result: PriceDownloadResult): string {
  const kept = 'Prices saved so far are kept, and the next download continues with the rest.'
  if (result.status === 'cancelled') return `The download was stopped. ${kept}`
  if (result.status === 'failed') return `The download stopped. ${result.message} ${kept}`
  const { checked, failed } = result
  if (!checked && !failed) return `All prices were downloaded in the last ${PRICE_HOURS} hours.`
  const failures = failed
    ? ` ${countLabel(failed, 'card')} could not be checked and will be tried again next time.`
    : ''
  return `Checked the prices of ${countLabel(checked, 'card')}.${failures}`
}
