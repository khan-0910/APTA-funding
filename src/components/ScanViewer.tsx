import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react'

/** Turn a PDF into one image per page (pdf.js is loaded only when a PDF is opened). */
async function pdfToImages(file: File): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise
  const urls: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(3, 1600 / base.width) })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9))
    if (blob) urls.push(URL.createObjectURL(blob))
  }
  await doc.destroy()
  return urls
}

/** Paper-form scan shown beside the form: page through, zoom and rotate to read handwriting. */
export function ScanViewer({ files, onClose }: { files: File[]; onClose: () => void }) {
  const [pages, setPages] = useState<string[]>([])
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)

  useEffect(() => {
    let cancelled = false
    const made: string[] = []
    void (async () => {
      try {
        for (const f of files) {
          const urls = f.type === 'application/pdf' ? await pdfToImages(f) : [URL.createObjectURL(f)]
          made.push(...urls)
        }
        if (!cancelled) setPages([...made])
      } catch {
        if (!cancelled) setError('This file could not be opened. Try a PDF, JPG or PNG.')
      }
    })()
    return () => {
      cancelled = true
      made.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [files])

  const go = (d: number) => {
    setIndex((i) => Math.min(pages.length - 1, Math.max(0, i + d)))
    setRotation(0)
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-surface-200 bg-surface-50">
      <div className="flex items-center gap-1 border-b border-surface-200 bg-white px-2 py-1.5 text-xs text-surface-600">
        <button type="button" className="btn-ghost !p-1.5" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="tabular min-w-[64px] text-center">{pages.length ? `Page ${index + 1} / ${pages.length}` : '—'}</span>
        <button type="button" className="btn-ghost !p-1.5" onClick={() => go(1)} disabled={index >= pages.length - 1} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </button>
        <span className="mx-1 h-4 w-px bg-surface-200" />
        <button type="button" className="btn-ghost !p-1.5" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom out">
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="tabular w-10 text-center">{Math.round(zoom * 100)}%</span>
        <button type="button" className="btn-ghost !p-1.5" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom in">
          <ZoomIn className="h-4 w-4" />
        </button>
        <button type="button" className="btn-ghost !p-1.5" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="Rotate page">
          <RotateCw className="h-4 w-4" />
        </button>
        <button type="button" className="btn-ghost ml-auto !p-1.5" onClick={onClose} aria-label="Close scan">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 overflow-auto p-2">
        {error ? (
          <p className="p-6 text-center text-sm text-red-700">{error}</p>
        ) : pages.length === 0 ? (
          <p className="flex items-center justify-center gap-2 p-6 text-sm text-surface-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Opening scan…
          </p>
        ) : (
          <img
            src={pages[index]}
            alt={`Scanned page ${index + 1}`}
            className="mx-auto max-w-none origin-center transition-transform"
            style={{ width: `${zoom * 100}%`, transform: `rotate(${rotation}deg)` }}
          />
        )}
      </div>
    </div>
  )
}
