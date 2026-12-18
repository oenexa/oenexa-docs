import React, { useEffect } from 'react'
import { CloseIcon } from './Icons'

export interface DiagramLightboxProps {
  diagram: { title: string; svgHtml: string } | null
  zoom: number
  onZoomChange: (next: number) => void
  onClose: () => void
}

export const DiagramLightbox: React.FC<DiagramLightboxProps> = ({
  diagram,
  zoom,
  onZoomChange,
  onClose,
}) => {
  useEffect(() => {
    if (!diagram) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [diagram, onClose])

  if (!diagram) return null

  return (
    <div
      className="ac-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={diagram.title}
      onClick={onClose}
    >
      <div className="ac-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="ac-modal-head">
          <div>
            <span className="ac-diagram-badge">FULLSCREEN INSPECTOR</span>
            <h2 className="ac-modal-title">{diagram.title}</h2>
          </div>
          <div className="ac-diagram-tools">
            <button
              type="button"
              className="ac-tool-btn"
              onClick={() => onZoomChange(Math.max(60, zoom - 25))}
              aria-label="Zoom out diagram"
            >
              −
            </button>
            <span className="ac-diagram-zoom">{zoom}%</span>
            <button
              type="button"
              className="ac-tool-btn"
              onClick={() => onZoomChange(Math.min(240, zoom + 25))}
              aria-label="Zoom in diagram"
            >
              +
            </button>
            <button
              type="button"
              className="ac-tool-btn"
              onClick={() => onZoomChange(100)}
            >
              1:1
            </button>
            <button
              type="button"
              className="ac-tool-btn ac-tool-close"
              onClick={onClose}
              aria-label="Close diagram inspector"
            >
              <CloseIcon size={15} />
              <span>Close</span>
            </button>
          </div>
        </div>
        <div className="ac-modal-stage">
          <div
            className="ac-modal-canvas"
            style={{ width: `${zoom}%` }}
            dangerouslySetInnerHTML={{ __html: diagram.svgHtml }}
          />
        </div>
      </div>
    </div>
  )
}
