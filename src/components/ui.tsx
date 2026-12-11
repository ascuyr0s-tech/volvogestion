import { useEffect, type ReactNode } from 'react'
import { ASSIGN_STATUS, ITEM_STATUS, ORDER_STATUS, ROLE_LABEL } from '../lib/format'

const LABELS: Record<string, string> = { ...ORDER_STATUS, ...ITEM_STATUS, ...ASSIGN_STATUS, ...ROLE_LABEL, inactivo: 'Desactivado' }

export function Badge({ value }: { value: string }) {
  return <span className={`badge b-${value}`}>{LABELS[value] ?? value}</span>
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="ghost small" onClick={onClose} aria-label="Cerrar">
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}

export function Loading({ text = 'Cargando…' }: { text?: string }) {
  return <div className="empty">{text}</div>
}

export function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>
}

export const confirmar = (msg: string) => window.confirm(msg)
