import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import Attachments from '../components/Attachments'
import { Badge, Empty, Field, Loading, Modal, confirmar } from '../components/ui'
import { dateShort, dateTime, errMsg, money, ORDER_STATUS, orderNo, PAY_METHODS } from '../lib/format'
import { buildRepairReport } from '../services/report'
import type { Assignment, Part, Payment, Profile, WorkItem, WorkOrder } from '../types'

export default function OrderDetail() {
  const { id } = useParams()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const toast = useToast()
  const [order, setOrder] = useState<WorkOrder | null>(null)
  const [items, setItems] = useState<WorkItem[]>([])
  const [assigns, setAssigns] = useState<Assignment[]>([])
  const [parts, setParts] = useState<Part[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [recs, setRecs] = useState('')
  const [techs, setTechs] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [editOrder, setEditOrder] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    const base = await Promise.all([
      supabase.from('work_orders').select('*, clients(name, phone), trucks(plate, brand, model)').eq('id', id).maybeSingle(),
      supabase.from('work_items').select('*').eq('order_id', id).order('created_at'),
      supabase
        .from('work_assignments')
        .select('*, profiles!technician_id(full_name), work_items!inner(order_id)')
        .eq('work_items.order_id', id)
        .order('created_at'),
    ])
    if (base[0].error) toast.error(errMsg(base[0].error))
    setOrder((base[0].data as WorkOrder) ?? null)
    setItems((base[1].data as WorkItem[]) ?? [])
    setAssigns((base[2].data as Assignment[]) ?? [])
    if (isAdmin) {
      const adm = await Promise.all([
        supabase.from('parts_used').select('*, profiles!technician_id(full_name)').eq('order_id', id).order('created_at'),
        supabase.from('payments').select('*').eq('order_id', id).order('payment_date', { ascending: false }),
        supabase.from('repair_reports').select('recommendations').eq('order_id', id).maybeSingle(),
        supabase.from('profiles').select('*').eq('role', 'tecnico').eq('is_active', true).order('full_name'),
      ])
      setParts((adm[0].data as Part[]) ?? [])
      setPayments((adm[1].data as Payment[]) ?? [])
      setRecs(adm[2].data?.recommendations ?? '')
      setTechs((adm[3].data as Profile[]) ?? [])
    }
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isAdmin])

  useEffect(() => {
    void load()
  }, [load])

  if (loading) return <Loading />
  if (!order) return <Empty text="No se encontró la orden." />

  const partsTotal = parts.reduce((s, p) => s + Number(p.amount), 0)
  const total = order.total_amount != null ? Number(order.total_amount) : partsTotal
  const paid = payments.reduce((s, p) => s + Number(p.amount), 0)

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/ordenes">← Órdenes</Link>
          <h1>
            {orderNo(order.order_number)} <Badge value={order.status} />
          </h1>
        </div>
        <button className="ghost" onClick={() => setEditOrder(true)}>
          Editar orden
        </button>
      </div>

      <div className="card">
        <dl className="kv" style={{ margin: 0 }}>
          <dt>Cliente</dt>
          <dd>
            {order.clients?.name} {order.clients?.phone ? `· ${order.clients.phone}` : ''}
          </dd>
          <dt>Camión</dt>
          <dd>
            <b>{order.trucks?.plate}</b> {[order.trucks?.brand, order.trucks?.model].filter(Boolean).join(' ')}
          </dd>
          <dt>Fecha de ingreso</dt>
          <dd>{dateTime(order.entry_date)}</dd>
          {order.finished_at && (
            <>
              <dt>Finalizada</dt>
              <dd>{dateTime(order.finished_at)}</dd>
            </>
          )}
          <dt>Problema reportado</dt>
          <dd>{order.reported_problem}</dd>
          {order.notes && (
            <>
              <dt>Observaciones</dt>
              <dd>{order.notes}</dd>
            </>
          )}
        </dl>
      </div>

      <ItemsSection orderId={order.id} items={items} assigns={assigns} techs={techs} isAdmin={isAdmin} reload={load} />

      {isAdmin && (
        <>
          <PartsSection orderId={order.id} parts={parts} items={items} techs={techs} total={partsTotal} reload={load} />
          <PaymentsSection orderId={order.id} payments={payments} total={total} paid={paid} fixed={order.total_amount != null} reload={load} />
          <ReportSection orderId={order.id} initial={recs} />
        </>
      )}

      <div className="card">
        <h2>Documentos de la orden</h2>
        <Attachments orderId={order.id} canUpload canDelete={isAdmin} />
      </div>

      {editOrder && (
        <EditOrder
          order={order}
          isAdmin={isAdmin}
          onClose={() => setEditOrder(false)}
          onSaved={() => {
            setEditOrder(false)
            void load()
          }}
        />
      )}
    </>
  )
}

/* ------------------------------------------------------------------ */
function EditOrder({ order, isAdmin, onClose, onSaved }: { order: WorkOrder; isAdmin: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [problem, setProblem] = useState(order.reported_problem)
  const [notes, setNotes] = useState(order.notes ?? '')
  const [status, setStatus] = useState(order.status)
  const [totalAmt, setTotalAmt] = useState(order.total_amount != null ? String(order.total_amount) : '')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (isAdmin && status === 'cancelada' && order.status !== 'cancelada' && !confirmar('¿Cancelar esta orden?')) return
    setBusy(true)
    const payload: Record<string, unknown> = { reported_problem: problem.trim(), notes: notes.trim() || null }
    if (isAdmin) {
      payload.status = status
      payload.total_amount = totalAmt.trim() === '' ? null : Number(totalAmt)
    }
    const { error } = await supabase.from('work_orders').update(payload).eq('id', order.id)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('Orden actualizada.')
    onSaved()
  }

  return (
    <Modal title="Editar orden" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Problema reportado">
          <textarea required value={problem} onChange={(e) => setProblem(e.target.value)} />
        </Field>
        <Field label="Observaciones">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {isAdmin && (
          <div className="row">
            <Field label="Estado de la orden" hint="Para finalizar, todos los trabajos deben estar finalizados.">
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {Object.entries(ORDER_STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Importe total a cobrar" hint="Si lo dejas vacío, se usa la suma de repuestos.">
              <input type="number" min="0" step="0.01" value={totalAmt} onChange={(e) => setTotalAmt(e.target.value)} />
            </Field>
          </div>
        )}
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
function ItemsSection({
  orderId,
  items,
  assigns,
  techs,
  isAdmin,
  reload,
}: {
  orderId: string
  items: WorkItem[]
  assigns: Assignment[]
  techs: Profile[]
  isAdmin: boolean
  reload: () => Promise<void>
}) {
  const toast = useToast()
  const [form, setForm] = useState<{ item: WorkItem | null } | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})

  const assign = async (itemId: string) => {
    const tech = pick[itemId]
    if (!tech) return toast.error('Selecciona un técnico.')
    const { error } = await supabase.from('work_assignments').insert({ item_id: itemId, technician_id: tech })
    if (error) return toast.error(errMsg(error))
    setPick((p) => ({ ...p, [itemId]: '' }))
    toast.ok('Técnico asignado.')
    await reload()
  }

  const unassign = async (a: Assignment) => {
    if (!confirmar(`¿Quitar a ${a.profiles?.full_name ?? 'este técnico'} de este trabajo? Conservará el historial pero perderá el acceso.`)) return
    const { error } = await supabase.from('work_assignments').update({ unassigned_at: new Date().toISOString() }).eq('id', a.id)
    if (error) return toast.error(errMsg(error))
    toast.ok('Técnico retirado del trabajo.')
    await reload()
  }

  return (
    <div className="card">
      <div className="page-head" style={{ marginBottom: 10 }}>
        <h2>Trabajos</h2>
        {isAdmin && <button onClick={() => setForm({ item: null })}>Agregar trabajo</button>}
      </div>
      {items.length === 0 ? (
        <Empty text={isAdmin ? 'Aún no hay trabajos. Agrega el primero para poder asignar técnicos.' : 'Aún no hay trabajos en esta orden.'} />
      ) : (
        items.map((it) => {
          const mine = assigns.filter((a) => a.item_id === it.id)
          const active = mine.filter((a) => !a.unassigned_at)
          const past = mine.filter((a) => a.unassigned_at)
          const free = techs.filter((t) => !active.some((a) => a.technician_id === t.id))
          return (
            <div className="item-block" key={it.id}>
              <div className="item-head">
                <div>
                  <b>{it.description}</b>
                  {it.notes && <div className="muted">{it.notes}</div>}
                </div>
                <div className="actions">
                  <Badge value={it.status} />
                  {isAdmin && (
                    <button className="small ghost" onClick={() => setForm({ item: it })}>
                      Editar
                    </button>
                  )}
                </div>
              </div>
              {it.final_result && (
                <div style={{ marginTop: 6 }}>
                  <b>Resultado final:</b> {it.final_result}
                </div>
              )}
              {active.length === 0 && <div className="assign-row muted">Sin técnicos asignados.</div>}
              {active.map((a) => (
                <div className="assign-row" key={a.id}>
                  <div className="grow">
                    <b>{a.profiles?.full_name ?? 'Técnico'}</b>
                    {a.notes && <div className="muted">Obs.: {a.notes}</div>}
                    {a.result && <div>Resultado: {a.result}</div>}
                    <div className="muted" style={{ fontSize: '.85rem' }}>
                      Asignado {dateShort(a.created_at)}
                      {a.finished_at ? ` · Finalizó ${dateShort(a.finished_at)}` : ''}
                    </div>
                  </div>
                  <Badge value={a.status} />
                  {isAdmin && (
                    <button className="small ghost" onClick={() => void unassign(a)}>
                      Quitar
                    </button>
                  )}
                </div>
              ))}
              {past.length > 0 && (
                <details style={{ marginTop: 8 }}>
                  <summary className="muted">Historial de asignaciones anteriores ({past.length})</summary>
                  {past.map((a) => (
                    <div key={a.id} className="muted" style={{ padding: '4px 0' }}>
                      {a.profiles?.full_name} — {dateShort(a.created_at)} a {dateShort(a.unassigned_at)} · {a.status}
                      {a.result ? ` · ${a.result}` : ''}
                    </div>
                  ))}
                </details>
              )}
              {isAdmin && (
                <div className="assign-row">
                  <select
                    className="grow"
                    style={{ maxWidth: 320 }}
                    value={pick[it.id] ?? ''}
                    onChange={(e) => setPick((p) => ({ ...p, [it.id]: e.target.value }))}
                    aria-label="Técnico a asignar"
                  >
                    <option value="">Asignar técnico…</option>
                    {free.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name || t.email}
                        {t.specialty ? ` (${t.specialty})` : ''}
                      </option>
                    ))}
                  </select>
                  <button className="small" onClick={() => void assign(it.id)}>
                    Asignar
                  </button>
                </div>
              )}
            </div>
          )
        })
      )}
      {form && (
        <ItemForm
          orderId={orderId}
          item={form.item}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null)
            void reload()
          }}
        />
      )}
    </div>
  )
}

function ItemForm({ orderId, item, onClose, onSaved }: { orderId: string; item: WorkItem | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [description, setDescription] = useState(item?.description ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [result, setResult] = useState(item?.final_result ?? '')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const payload = { description: description.trim(), notes: notes.trim() || null, final_result: result.trim() || null }
    const { error } = item
      ? await supabase.from('work_items').update(payload).eq('id', item.id)
      : await supabase.from('work_items').insert({ ...payload, order_id: orderId })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok(item ? 'Trabajo actualizado.' : 'Trabajo agregado.')
    onSaved()
  }

  return (
    <Modal title={item ? 'Editar trabajo' : 'Nuevo trabajo'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Descripción del trabajo">
          <textarea required value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Instrucciones u observaciones" hint="Lo verán los técnicos asignados.">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {item && (
          <Field label="Resultado final">
            <textarea value={result} onChange={(e) => setResult(e.target.value)} />
          </Field>
        )}
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar trabajo'}</button>
        </div>
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
function PartsSection({
  orderId,
  parts,
  items,
  techs,
  total,
  reload,
}: {
  orderId: string
  parts: Part[]
  items: WorkItem[]
  techs: Profile[]
  total: number
  reload: () => Promise<void>
}) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [description, setDescription] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState('')
  const [itemId, setItemId] = useState('')
  const [techId, setTechId] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await supabase.from('parts_used').insert({
      order_id: orderId,
      item_id: itemId || null,
      description: description.trim(),
      quantity: Number(quantity),
      unit_price: price.trim() === '' ? null : Number(price),
      technician_id: techId || null,
    })
    if (error) return toast.error(errMsg(error))
    toast.ok('Repuesto registrado.')
    setOpen(false)
    setDescription('')
    setQuantity('1')
    setPrice('')
    setItemId('')
    setTechId('')
    await reload()
  }

  const remove = async (p: Part) => {
    if (!confirmar(`¿Eliminar el repuesto "${p.description}"?`)) return
    const { error } = await supabase.from('parts_used').delete().eq('id', p.id)
    if (error) return toast.error(errMsg(error))
    toast.ok('Repuesto eliminado.')
    await reload()
  }

  return (
    <div className="card">
      <div className="page-head" style={{ marginBottom: 10 }}>
        <h2>Repuestos utilizados</h2>
        <button onClick={() => setOpen(true)}>Registrar repuesto</button>
      </div>
      {parts.length === 0 ? (
        <Empty text="No hay repuestos registrados." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Descripción</th>
                <th className="num">Cant.</th>
                <th className="num">P. unitario</th>
                <th className="num">Importe</th>
                <th>Técnico</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => (
                <tr key={p.id}>
                  <td>{p.description}</td>
                  <td className="num">{p.quantity}</td>
                  <td className="num">{p.unit_price != null ? money(p.unit_price) : '—'}</td>
                  <td className="num">{money(p.amount)}</td>
                  <td>{p.profiles?.full_name ?? '—'}</td>
                  <td className="num">
                    <button className="small ghost" onClick={() => void remove(p)}>
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={3} className="num">
                  <b>Total repuestos</b>
                </td>
                <td className="num">
                  <b>{money(total)}</b>
                </td>
                <td colSpan={2}></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <Modal title="Registrar repuesto" onClose={() => setOpen(false)}>
          <form onSubmit={submit}>
            <Field label="Descripción">
              <input required value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <div className="row">
              <Field label="Cantidad">
                <input required type="number" min="0.01" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </Field>
              <Field label="Precio unitario (opcional)">
                <input type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
              </Field>
            </div>
            <Field label="Trabajo (opcional)">
              <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
                <option value="">Toda la orden</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.description.slice(0, 60)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Técnico responsable (opcional)">
              <select value={techId} onChange={(e) => setTechId(e.target.value)}>
                <option value="">—</option>
                {techs.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.email}
                  </option>
                ))}
              </select>
            </Field>
            <div className="modal-foot">
              <button type="button" className="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </button>
              <button>Guardar repuesto</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
function PaymentsSection({
  orderId,
  payments,
  total,
  paid,
  fixed,
  reload,
}: {
  orderId: string
  payments: Payment[]
  total: number
  paid: number
  fixed: boolean
  reload: () => Promise<void>
}) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const today = new Date().toISOString().slice(0, 10)
  const [date, setDate] = useState(today)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('efectivo')
  const [notes, setNotes] = useState('')
  const balance = Math.max(total - paid, 0)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await supabase
      .from('payments')
      .insert({ order_id: orderId, payment_date: date, amount: Number(amount), method, notes: notes.trim() || null })
    if (error) return toast.error(errMsg(error))
    toast.ok('Pago registrado.')
    setOpen(false)
    setAmount('')
    setNotes('')
    await reload()
  }

  return (
    <div className="card">
      <div className="page-head" style={{ marginBottom: 10 }}>
        <h2>Cobros y pagos</h2>
        <button onClick={() => setOpen(true)}>Registrar pago</button>
      </div>
      <div className="grid stats" style={{ marginBottom: 14 }}>
        <div className="stat">
          <div className="n">{money(total)}</div>
          <div className="l">{fixed ? 'Importe total' : 'Total (suma de repuestos)'}</div>
        </div>
        <div className="stat good">
          <div className="n">{money(paid)}</div>
          <div className="l">Pagado</div>
        </div>
        <div className={`stat ${balance > 0 ? 'warn' : 'good'}`}>
          <div className="n">{money(balance)}</div>
          <div className="l">Saldo pendiente</div>
        </div>
      </div>
      {payments.length === 0 ? (
        <Empty text="No hay pagos registrados." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Método</th>
                <th>Notas</th>
                <th className="num">Importe</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{dateShort(p.payment_date)}</td>
                  <td>{PAY_METHODS[p.method] ?? p.method}</td>
                  <td className="muted">{p.notes ?? ''}</td>
                  <td className="num">{money(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <Modal title="Registrar pago" onClose={() => setOpen(false)}>
          <form onSubmit={submit}>
            <div className="row">
              <Field label="Fecha">
                <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Importe">
                <input type="number" required min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            </div>
            <Field label="Método de pago">
              <select value={method} onChange={(e) => setMethod(e.target.value)}>
                {Object.entries(PAY_METHODS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notas">
              <input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <div className="modal-foot">
              <button type="button" className="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </button>
              <button>Guardar pago</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
function ReportSection({ orderId, initial }: { orderId: string; initial: string }) {
  const toast = useToast()
  const [recs, setRecs] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  const generate = async () => {
    setBusy(true)
    try {
      const saved = await supabase.from('repair_reports').upsert({ order_id: orderId, recommendations: recs.trim() || null }, { onConflict: 'order_id' })
      if (saved.error) throw saved.error
      const blob = await buildRepairReport(orderId)
      setUrl(URL.createObjectURL(blob))
      toast.ok('Informe generado.')
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <h2>Informe de reparación</h2>
      <Field label="Recomendaciones" hint="Aparecen al final del informe PDF.">
        <textarea value={recs} onChange={(e) => setRecs(e.target.value)} />
      </Field>
      <div className="actions">
        <button onClick={() => void generate()} disabled={busy}>
          {busy ? 'Generando…' : 'Guardar y generar PDF'}
        </button>
        {url && (
          <>
            <a className="btn ghost" href={url} target="_blank" rel="noreferrer">
              Ver / imprimir
            </a>
            <a className="btn ghost" href={url} download={`informe-${orderId.slice(0, 8)}.pdf`}>
              Guardar PDF
            </a>
          </>
        )}
      </div>
    </div>
  )
}
