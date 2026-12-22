import { useEffect, useState } from 'react'

/** Shows where card pictures are saved and lets the user pick another place. */
export function PictureFolder() {
  const [folder, setFolder] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string>()

  useEffect(() => {
    window.api.getImageFolder().then(setFolder, (error: unknown) => setNotice(String(error)))
  }, [])

  async function browse() {
    setBusy(true)
    setNotice(undefined)
    try {
      const result = await window.api.chooseImageFolder()
      setFolder(result.folder)
      setNotice(result.problem ?? undefined)
    } catch (error) {
      setNotice(String(error))
    } finally {
      setBusy(false)
    }
  }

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
    </section>
  )
}
