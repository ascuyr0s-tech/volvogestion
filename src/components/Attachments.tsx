import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { deleteAttachment, openAttachment, uploadAttachment } from '../services/files'
import { dateShort, errMsg } from '../lib/format'
import { useToast } from '../hooks/useToast'
import { Empty, confirmar } from './ui'
import type { Attachment } from '../types'

interface Props {
  orderId: string | null
  canUpload: boolean
  canDelete: boolean
  category?: string
}

export default function Attachments({ orderId, canUpload, canDelete, category = 'documento' }: Props) {
  const toast = useToast()
  const [list, setList] = useState<Attachment[] | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    let q = supabase.from('attachments').select('*').order('created_at', { ascending: false })
    q = orderId ? q.eq('order_id', orderId) : q.is('order_id', null)
    const { data, error } = await q
    if (error) toast.error(errMsg(error))
    setList((data as Attachment[]) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId])

  useEffect(() => {
    void load()
  }, [load])

  const onFile = async (f: File | undefined) => {
    if (!f) return
    if (f.size > 20 * 1024 * 1024) return toast.error('El archivo supera los 20 MB.')
    setBusy(true)
    try {
      await uploadAttachment(f, orderId, category)
      toast.ok('Archivo subido.')
      await load()
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div>
      {canUpload && (
        <div className="actions" style={{ marginBottom: 12 }}>
          <input ref={input} type="file" disabled={busy} onChange={(e) => void onFile(e.target.files?.[0])} />
          {busy && <span className="muted">Subiendo…</span>}
        </div>
      )}
      {list === null ? (
        <Empty text="Cargando…" />
      ) : list.length === 0 ? (
        <Empty text="No hay documentos." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Archivo</th>
                <th>Fecha</th>
                <th className="num">Tamaño</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td>{a.file_name}</td>
                  <td>{dateShort(a.created_at)}</td>
                  <td className="num">{a.size_bytes ? `${(a.size_bytes / 1024).toFixed(0)} KB` : '—'}</td>
                  <td className="num">
                    <div className="actions" style={{ justifyContent: 'flex-end' }}>
                      <button
                        className="small ghost"
                        onClick={() => openAttachment(a.storage_path, a.file_name).catch((e) => toast.error(errMsg(e)))}
                      >
                        Abrir
                      </button>
                      {canDelete && (
                        <button
                          className="small danger"
                          onClick={async () => {
                            if (!confirmar(`¿Eliminar "${a.file_name}"?`)) return
                            try {
                              await deleteAttachment(a.id, a.storage_path)
                              toast.ok('Archivo eliminado.')
                              await load()
                            } catch (e) {
                              toast.error(errMsg(e))
                            }
                          }}
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
