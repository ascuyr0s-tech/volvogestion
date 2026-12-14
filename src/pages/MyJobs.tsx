import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import Attachments from '../components/Attachments'
import { Badge, Empty, Field, Loading, Modal, confirmar } from '../components/ui'
import { dateShort, errMsg, money, orderNo } from '../lib/format'
import type { MyJob, Part } from '../types'

export default function MyJobs() {
  const toast = useToast()
  const [jobs, setJobs] = useState<MyJob[] | null>(null)
  const [filter, setFilter] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_jobs')
    if (error) toast.error(errMsg(error))
    setJobs((data as MyJob[]) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  if (jobs === null) return <Loading />
  const count = (s: string) => jobs.filter((j) => j.status === s).length
  const shown = jobs.filter((j) => !filter || j.status === filter)

  return (
    <>
      <div className="page-head">
        <h1>Mis trabajos</h1>
      </div>
      <div className="grid stats" style={{ marginBottom: 16 }}>
        <div className="stat warn">
          <div className="n">{count('asignado')}</div>
          <div className="l">Por iniciar</div>
        </div>
        <div className="stat">
          <div className="n">{count('en_proceso')}</div>
          <div className="l">En proceso</div>
        </div>
        <div className="stat good">
          <div className="n">{count('finalizado')}</div>
          <div className="l">Finalizados</div>
        </div>
      </div>
      <div className="toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrar por estado">
          <option value="">Todos mis trabajos</option>
          <option value="asignado">Por iniciar</option>
          <option value="en_proceso">En proceso</option>
          <option value="finalizado">Finalizados</option>
        </select>
      </div>
      {shown.length === 0 ? (
        <Empty text="No tienes trabajos asignados. Cuando el administrador te asigne uno, aparecerá aquí." />
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Toca un trabajo para ver sus opciones.
          </p>
          {shown.map((j) => (
            <JobCard key={j.assignment_id} job={j} reload={load} />
          ))}
        </>
      )}
    </>
  )
}

function JobCard({ job, reload }: { job: MyJob; reload: () => Promise<void> }) {
  const { profile } = useAuth()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState(job.assignment_notes ?? '')
  const [result, setResult] = useState(job.result ?? '')
  const [parts, setParts] = useState<Part[]>([])
  const [showParts, setShowParts] = useState(false)
  const [showDocs, setShowDocs] = useState(false)
  const [editPart, setEditPart] = useState<Part | null>(null)
  const [qtyPart, setQtyPart] = useState<Part | null>(null)
  const [busy, setBusy] = useState(false)

  const locked = job.order_status === 'finalizada'
  const done = job.status === 'finalizado'

  const loadParts = useCallback(async () => {
    const { data } = await supabase.from('parts_used').select('*').eq('item_id', job.item_id).order('created_at')
    setParts((data as Part[]) ?? [])
  }, [job.item_id])
  useEffect(() => {
    if (open) void loadParts()
  }, [open, loadParts])

  const save = async (status?: string) => {
    if (status === 'finalizado' && !confirmar('¿Marcar este trabajo como finalizado?')) return
    setBusy(true)
    const payload: Record<string, unknown> = { notes: notes.trim() || null, result: result.trim() || null }
    if (status) payload.status = status
    const { error } = await supabase.from('work_assignments').update(payload).eq('id', job.assignment_id)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('Cambios guardados.')
    await reload()
  }

  const removePart = async (p: Part) => {
    if (!confirmar(`¿Eliminar el repuesto "${p.description}"?`)) return
    const { error } = await supabase.from('parts_used').delete().eq('id', p.id)
    if (error) return toast.error(errMsg(error))
    toast.ok('Repuesto eliminado.')
    await loadParts()
  }

  const partsTable = (editable: boolean) =>
    parts.length > 0 && (
      <div className="table-wrap" style={{ marginBottom: 10 }}>
        <table>
          <thead>
            <tr>
              <th>Descripción</th>
              <th className="num">Cant.</th>
              {!editable && <th className="num">Importe</th>}
              {editable && <th></th>}
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.id}>
                <td>{p.description}</td>
                <td className="num">{p.quantity}</td>
                {!editable && <td className="num">{p.unit_price != null ? money(p.amount) : '—'}</td>}
                {editable && (
                  <td className="num">
                    {p.technician_id === profile?.id && (
                      <div className="actions" style={{ justifyContent: 'flex-end' }}>
                        <button className="small" onClick={() => setQtyPart(p)}>
                          + Cantidad
                        </button>
                        <button className="small ghost" onClick={() => setEditPart(p)}>
                          Editar
                        </button>
                        <button className="small danger" onClick={() => void removePart(p)}>
                          Eliminar
                        </button>
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )

  return (
    <div className={`job-card ${done ? 'done' : ''} ${open ? 'open' : ''}`}>
      <button className="job-summary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="plate">{job.plate}</span>
        <span className="desc">
          <b>{job.item_description}</b>
          <span className="muted">
            {orderNo(job.order_number)} · {[job.brand, job.model].filter(Boolean).join(' ') || 'Camión'}
          </span>
        </span>
        <Badge value={job.status} />
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>

      {open && (
        <div className="job-body">
          <div className="muted" style={{ margin: '10px 0' }}>
            Asignado {dateShort(job.assigned_at)}
            {job.started_at ? ` · Iniciado ${dateShort(job.started_at)}` : ''}
            {job.finished_at ? ` · Finalizado ${dateShort(job.finished_at)}` : ''}
          </div>
          {job.item_notes && (
            <div className="info-box">
              <b>Instrucciones:</b> {job.item_notes}
            </div>
          )}

          {locked ? (
            <>
              <div className="locked-note">El administrador ya finalizó este trabajo. Ya no se puede modificar; solo puedes consultar el resumen.</div>
              <h3>Observaciones</h3>
              <p className="summary-text">{job.assignment_notes || '—'}</p>
              <h3>Resultado de la reparación</h3>
              <p className="summary-text">{job.result || '—'}</p>
              <h3>Repuestos utilizados</h3>
              {parts.length === 0 ? <p className="muted">Sin repuestos registrados.</p> : partsTable(false)}
              <div className="actions">
                <button className="ghost" onClick={() => setShowDocs((v) => !v)}>
                  Documentos
                </button>
              </div>
              {showDocs && (
                <div style={{ marginTop: 12 }}>
                  <Attachments orderId={job.order_id} canUpload={false} canDelete={false} />
                </div>
              )}
            </>
          ) : (
            <>
              <Field label="Observaciones">
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              <Field label="Resultado de la reparación">
                <textarea value={result} onChange={(e) => setResult(e.target.value)} />
              </Field>
              <div className="actions">
                <button className="ghost" disabled={busy} onClick={() => void save()}>
                  Guardar notas
                </button>
                {job.status === 'asignado' && (
                  <button disabled={busy} onClick={() => void save('en_proceso')}>
                    Iniciar trabajo
                  </button>
                )}
                {job.status === 'en_proceso' && (
                  <button disabled={busy} onClick={() => void save('finalizado')}>
                    Marcar como finalizado
                  </button>
                )}
                {done && (
                  <button className="ghost" disabled={busy} onClick={() => void save('en_proceso')}>
                    Reabrir
                  </button>
                )}
                <button className="ghost" onClick={() => setShowParts((v) => !v)}>
                  Repuestos ({parts.length})
                </button>
                <button className="ghost" onClick={() => setShowDocs((v) => !v)}>
                  Documentos
                </button>
              </div>

              {showParts && (
                <div style={{ marginTop: 14 }}>
                  <h3>Repuestos utilizados</h3>
                  {partsTable(true)}
                  <PartEditor itemId={job.item_id} orderId={job.order_id} techId={profile!.id} onSaved={loadParts} />
                </div>
              )}
              {showDocs && (
                <div style={{ marginTop: 14 }}>
                  <h3>Documentos de la orden</h3>
                  <Attachments orderId={job.order_id} canUpload canDelete={false} />
                </div>
              )}
            </>
          )}
        </div>
      )}

      {qtyPart && (
        <Modal title="Añadir cantidad" onClose={() => setQtyPart(null)}>
          <QtyForm
            part={qtyPart}
            onCancel={() => setQtyPart(null)}
            onSaved={async () => {
              setQtyPart(null)
              await loadParts()
            }}
          />
        </Modal>
      )}
      {editPart && (
        <Modal title="Editar repuesto" onClose={() => setEditPart(null)}>
          <PartEditor
            itemId={job.item_id}
            orderId={job.order_id}
            techId={profile!.id}
            part={editPart}
            onCancel={() => setEditPart(null)}
            onSaved={async () => {
              setEditPart(null)
              await loadParts()
            }}
          />
        </Modal>
      )}
    </div>
  )
}

function PartEditor({
  itemId,
  orderId,
  techId,
  part,
  onSaved,
  onCancel,
}: {
  itemId: string
  orderId: string
  techId: string
  part?: Part
  onSaved: () => Promise<void>
  onCancel?: () => void
}) {
  const toast = useToast()
  const [description, setDescription] = useState(part?.description ?? '')
  const [quantity, setQuantity] = useState(part ? String(part.quantity) : '1')
  const [price, setPrice] = useState(part?.unit_price != null ? String(part.unit_price) : '')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const payload = {
      description: description.trim(),
      quantity: Number(quantity),
      unit_price: price.trim() === '' ? null : Number(price),
    }
    const { error } = part
      ? await supabase.from('parts_used').update(payload).eq('id', part.id)
      : await supabase.from('parts_used').insert({ ...payload, order_id: orderId, item_id: itemId, technician_id: techId })
    if (error) return toast.error(errMsg(error))
    toast.ok(part ? 'Repuesto actualizado.' : 'Repuesto registrado.')
    if (!part) {
      setDescription('')
      setQuantity('1')
      setPrice('')
    }
    await onSaved()
  }

  return (
    <form onSubmit={submit}>
      <div className="row">
        <Field label="Repuesto">
          <input required value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Cantidad">
          <input required type="number" min="0.01" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
        <Field label="Precio unitario (opcional)">
          <input type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      <div className="actions">
        <button>{part ? 'Guardar cambios' : 'Agregar repuesto'}</button>
        {onCancel && (
          <button type="button" className="ghost" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  )
}

function QtyForm({ part, onSaved, onCancel }: { part: Part; onSaved: () => Promise<void>; onCancel: () => void }) {
  const toast = useToast()
  const [add, setAdd] = useState('1')
  const n = Number(add)
  const next = Math.round((Number(part.quantity) + (Number.isFinite(n) ? n : 0)) * 100) / 100

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await supabase.from('parts_used').update({ quantity: next }).eq('id', part.id)
    if (error) return toast.error(errMsg(error))
    toast.ok(`Cantidad actualizada: ${next}.`)
    await onSaved()
  }

  return (
    <form onSubmit={submit}>
      <p style={{ marginTop: 0 }}>
        <b>{part.description}</b>
        <br />
        <span className="muted">Cantidad actual: {part.quantity}</span>
      </p>
      <Field label="Cantidad a añadir">
        <input required type="number" min="0.01" step="0.01" autoFocus value={add} onChange={(e) => setAdd(e.target.value)} />
      </Field>
      <div className="info-box">
        Nueva cantidad: <b>{next}</b>
      </div>
      <div className="modal-foot">
        <button type="button" className="ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button disabled={!(n > 0)}>Añadir</button>
      </div>
    </form>
  )
}
