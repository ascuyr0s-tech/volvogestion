import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import Attachments from '../components/Attachments'
import { Badge, Empty, Field, Loading, confirmar } from '../components/ui'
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
        shown.map((j) => <JobCard key={j.assignment_id} job={j} reload={load} />)
      )}
    </>
  )
}

function JobCard({ job, reload }: { job: MyJob; reload: () => Promise<void> }) {
  const { profile } = useAuth()
  const toast = useToast()
  const [notes, setNotes] = useState(job.assignment_notes ?? '')
  const [result, setResult] = useState(job.result ?? '')
  const [parts, setParts] = useState<Part[]>([])
  const [showParts, setShowParts] = useState(false)
  const [showDocs, setShowDocs] = useState(false)
  const [busy, setBusy] = useState(false)

  const loadParts = useCallback(async () => {
    const { data } = await supabase.from('parts_used').select('*').eq('item_id', job.item_id).order('created_at')
    setParts((data as Part[]) ?? [])
  }, [job.item_id])
  useEffect(() => {
    void loadParts()
  }, [loadParts])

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

  const done = job.status === 'finalizado'

  return (
    <div className={`job-card ${done ? 'done' : ''}`}>
      <div className="item-head">
        <div>
          <span className="plate">{job.plate}</span> <span className="muted">{[job.brand, job.model].filter(Boolean).join(' ')}</span>
          <div className="muted" style={{ marginTop: 4 }}>
            Orden {orderNo(job.order_number)} · Asignado {dateShort(job.assigned_at)}
          </div>
        </div>
        <Badge value={job.status} />
      </div>
      <h3 style={{ marginTop: 12 }}>{job.item_description}</h3>
      {job.item_notes && (
        <div className="info-box" style={{ marginTop: 8 }}>
          <b>Instrucciones:</b> {job.item_notes}
        </div>
      )}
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
          {parts.length > 0 && (
            <div className="table-wrap" style={{ marginBottom: 10 }}>
              <table>
                <thead>
                  <tr>
                    <th>Descripción</th>
                    <th className="num">Cant.</th>
                    <th className="num">P. unitario</th>
                    <th className="num">Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {parts.map((p) => (
                    <tr key={p.id}>
                      <td>{p.description}</td>
                      <td className="num">{p.quantity}</td>
                      <td className="num">{p.unit_price != null ? money(p.unit_price) : '—'}</td>
                      <td className="num">{money(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <PartForm itemId={job.item_id} orderId={job.order_id} techId={profile!.id} onSaved={loadParts} />
        </div>
      )}
      {showDocs && (
        <div style={{ marginTop: 14 }}>
          <h3>Documentos de la orden</h3>
          <Attachments orderId={job.order_id} canUpload canDelete={false} />
        </div>
      )}
    </div>
  )
}

function PartForm({ itemId, orderId, techId, onSaved }: { itemId: string; orderId: string; techId: string; onSaved: () => Promise<void> }) {
  const toast = useToast()
  const [description, setDescription] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await supabase.from('parts_used').insert({
      order_id: orderId,
      item_id: itemId,
      technician_id: techId,
      description: description.trim(),
      quantity: Number(quantity),
      unit_price: price.trim() === '' ? null : Number(price),
    })
    if (error) return toast.error(errMsg(error))
    toast.ok('Repuesto registrado.')
    setDescription('')
    setQuantity('1')
    setPrice('')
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
      <button>Agregar repuesto</button>
    </form>
  )
}
