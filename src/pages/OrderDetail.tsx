import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import Attachments from '../components/Attachments'
import { Badge, Empty, Field, Loading, Modal, confirmar } from '../components/ui'
import { cents, dateShort, dateTime, errMsg, loginName, money, ORDER_STATUS, orderNo, PAY_METHODS } from '../lib/format'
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
  const [costs, setCosts] = useState<Record<string, number>>({})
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
    const its = (base[1].data as WorkItem[]) ?? []
    setOrder((base[0].data as WorkOrder) ?? null)
    setItems(its)
    setAssigns((base[2].data as Assignment[]) ?? [])
    if (isAdmin) {
      const adm = await Promise.all([
        supabase.from('parts_used').select('*, profiles!technician_id(full_name)').eq('order_id', id).order('created_at'),
        supabase.from('payments').select('*').eq('order_id', id).order('payment_date', { ascending: false }),
        supabase.from('repair_reports').select('recommendations').eq('order_id', id).maybeSingle(),
        supabase.from('profiles').select('*').eq('role', 'tecnico').eq('is_active', true).order('full_name'),
        its.length ? supabase.from('item_costs').select('item_id, amount').in('item_id', its.map((i) => i.id)) : Promise.resolve({ data: [] as any[] }),
      ])
      setParts((adm[0].data as Part[]) ?? [])
      setPayments((adm[1].data as Payment[]) ?? [])
      setRecs((adm[2].data as any)?.recommendations ?? '')
      setTechs((adm[3].data as Profile[]) ?? [])
      const m: Record<string, number> = {}
      for (const c of (adm[4].data ?? []) as any[]) m[c.item_id] = Number(c.amount)
      setCosts(m)
    }
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isAdmin])

  useEffect(() => {
    void load()
  }, [load])

  if (loading) return <Loading />
  if (!order) return <Empty text="No se encontró la orden." />

  const partsC = parts.reduce((s, p) => s + cents(p.amount), 0)
  const costsC = items.reduce((s, i) => s + cents(costs[i.id] ?? 0), 0)
  const totalC = partsC + costsC
  const paidC = payments.reduce((s, p) => s + cents(p.amount), 0)
  const finalState = order.status === 'finalizada' || order.status === 'cancelada'
  const closed = isAdmin && order.status === 'finalizada' && paidC > 0 && totalC <= paidC

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/ordenes">← Órdenes</Link>
          <h1>
            {orderNo(order.order_number)} <Badge value={order.status} />
          </h1>
        </div>
        {!closed && (
          <button className="ghost" onClick={() => setEditOrder(true)}>
            Editar orden
          </button>
        )}
      </div>

      {closed && (
        <div className="closed-banner">
          <b>Orden cerrada:</b> está finalizada y cobrada por completo. Solo se puede consultar el resumen de trabajos, repuestos y cobros.
        </div>
      )}
      {isAdmin && order.status === 'finalizada' && !closed && (
        <div className="info-box">Orden finalizada. Se cerrará automáticamente cuando el cobro esté completo.</div>
      )}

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

      <ItemsSection orderId={order.id} items={items} assigns={assigns} techs={techs} isAdmin={isAdmin} finalState={finalState} closed={closed} reload={load} />

      {isAdmin && (
        <>
          <PartsSection orderId={order.id} parts={parts} items={items} techs={techs} totalC={partsC} locked={closed} reload={load} />
          <CostsSection items={items} assigns={assigns} costs={costs} locked={closed} reload={load} />
          <PaymentsSection orderId={order.id} payments={payments} partsC={partsC} costsC={costsC} paidC={paidC} locked={closed} reload={load} />
          <ReportSection orderId={order.id} initial={recs} />
        </>
      )}

      <div className="card">
        <h2>Documentos de la orden</h2>
        <Attachments orderId={order.id} canUpload canDelete={isAdmin && !closed} />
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
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (isAdmin && status === 'cancelada' && order.status !== 'cancelada' && !confirmar('¿Cancelar esta orden?')) return
    if (isAdmin && status === 'finalizada' && order.status !== 'finalizada' && !confirmar('¿Finalizar la orden? Los técnicos ya no podrán modificar sus trabajos.')) return
    setBusy(true)
    const payload: Record<string, unknown> = { reported_problem: problem.trim(), notes: notes.trim() || null }
    if (isAdmin) payload.status = status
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
          <Field label="Estado de la orden" hint="Para finalizar, todos los trabajos deben estar finalizados. Al finalizar, los técnicos ya no pueden modificar sus trabajos.">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(ORDER_STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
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
  finalState,
  closed,
  reload,
}: {
  orderId: string
  items: WorkItem[]
  assigns: Assignment[]
  techs: Profile[]
  isAdmin: boolean
  finalState: boolean
  closed: boolean
  reload: () => Promise<void>
}) {
  const toast = useToast()
  const [form, setForm] = useState<{ item: WorkItem | null } | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})
  const canAdd = isAdmin && !finalState
  const canAssign = isAdmin && !finalState
  const canEdit = isAdmin && !closed

  const assign = async (itemId: string) => {
    const tech = pick[itemId]
    if (!tech) return toast.error('Selecciona un técnico.')
    const { error } = await supabase.from('work_assignments').insert({ item_id: itemId, technician_id: tech })
    if (error) return toast.error(errMsg(error))
    setPick((p) => ({ ...p, [itemId]: '' }))
    toast.ok('Técnico asignado.')
    await reload()
  }

  const removeItem = async (it: WorkItem) => {
    const hist = assigns.filter((a) => a.item_id === it.id).length
    const extra = hist > 0 ? ' También se borrará el historial de los técnicos que fueron quitados.' : ''
    if (!confirmar(`¿Eliminar el trabajo "${it.description}"?${extra} Esta acción no se puede deshacer.`)) return
    const { error } = await supabase.from('work_items').delete().eq('id', it.id)
    if (error) return toast.error(errMsg(error))
    toast.ok('Trabajo eliminado.')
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
        {canAdd && <button onClick={() => setForm({ item: null })}>Agregar trabajos</button>}
      </div>
      {items.length === 0 ? (
        <Empty text={canAdd ? 'Aún no hay trabajos. Agrega el primero para poder asignar técnicos.' : 'No hay trabajos en esta orden.'} />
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
                  {canEdit && (
                    <button className="small ghost" onClick={() => setForm({ item: it })}>
                      Editar
                    </button>
                  )}
                  {canEdit && active.length === 0 && it.status === 'pendiente_asignacion' && (
                    <button className="small danger" onClick={() => void removeItem(it)}>
                      Eliminar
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
                  {isAdmin && !closed && (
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
              {canAssign && (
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
                        {t.full_name || loginName(t.email)}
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
          techs={techs}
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

function ItemForm({
  orderId,
  item,
  techs,
  onClose,
  onSaved,
}: {
  orderId: string
  item: WorkItem | null
  techs: Profile[]
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [description, setDescription] = useState(item?.description ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [result, setResult] = useState(item?.final_result ?? '')
  const [allTech, setAllTech] = useState('')
  const [perLine, setPerLine] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)

  const lines = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const techOf = (i: number) => perLine[i] ?? allTech

  const techOptions = (
    <>
      <option value="">Sin asignar</option>
      {techs.map((t) => (
        <option key={t.id} value={t.id}>
          {t.full_name || loginName(t.email)}
          {t.specialty ? ` (${t.specialty})` : ''}
        </option>
      ))}
    </>
  )

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    if (item) {
      const r = await supabase
        .from('work_items')
        .update({ description: lines.join(' ') || description.trim(), notes: notes.trim() || null, final_result: result.trim() || null })
        .eq('id', item.id)
      setBusy(false)
      if (r.error) return toast.error(errMsg(r.error))
      toast.ok('Trabajo actualizado.')
      return onSaved()
    }
    // Cada línea es un trabajo independiente (y se cobra por separado).
    const rows = lines.map((d) => ({ id: crypto.randomUUID(), order_id: orderId, description: d, notes: notes.trim() || null }))
    const ins = await supabase.from('work_items').insert(rows)
    if (ins.error) {
      setBusy(false)
      return toast.error(errMsg(ins.error))
    }
    const assignRows = rows.map((r, i) => ({ item_id: r.id, technician_id: techOf(i) })).filter((a) => a.technician_id)
    if (assignRows.length) {
      const asg = await supabase.from('work_assignments').insert(assignRows)
      if (asg.error) {
        setBusy(false)
        toast.error(`Los trabajos se crearon, pero no se pudo asignar el técnico: ${errMsg(asg.error)}`)
        return onSaved()
      }
    }
    setBusy(false)
    toast.ok(
      lines.length === 1
        ? assignRows.length ? 'Trabajo creado y asignado.' : 'Trabajo agregado.'
        : `${lines.length} trabajos creados${assignRows.length ? `, ${assignRows.length} con técnico asignado` : ''}.`,
    )
    onSaved()
  }

  return (
    <Modal title={item ? 'Editar trabajo' : 'Nuevos trabajos'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field
          label="Descripción del trabajo"
          hint={item ? undefined : 'Escribe un trabajo por línea (Enter para saltar de línea). Cada línea será un trabajo independiente y se cobrará por separado.'}
        >
          <textarea required rows={item ? 3 : 5} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>

        {!item && techs.length > 0 && (
          <Field label="Asignar técnico a todos los trabajos (opcional)">
            <select
              value={allTech}
              onChange={(e) => {
                setAllTech(e.target.value)
                setPerLine({})
              }}
            >
              {techOptions}
            </select>
          </Field>
        )}

        {!item && lines.length > 0 && (
          <div className="line-list">
            <div className="line-title">
              {lines.length === 1 ? 'Se creará 1 trabajo' : `Se crearán ${lines.length} trabajos independientes`}
              {techs.length > 0 ? ' — elige el técnico de cada uno:' : ':'}
            </div>
            {lines.map((l, i) => (
              <div className="line-row" key={i}>
                <span className="n">{i + 1}</span>
                <span className="txt">{l}</span>
                {techs.length > 0 && (
                  <select
                    value={techOf(i)}
                    onChange={(e) => setPerLine((p) => ({ ...p, [i]: e.target.value }))}
                    aria-label={`Técnico del trabajo ${i + 1}`}
                  >
                    {techOptions}
                  </select>
                )}
              </div>
            ))}
            {techs.length === 0 && <div className="hint">No hay técnicos activos. Crea uno en el menú Usuarios para poder asignar trabajos.</div>}
          </div>
        )}

        <Field label="Instrucciones u observaciones" hint={item ? 'Las verán los técnicos asignados.' : 'Se aplican a todos los trabajos que se creen. Las verán los técnicos asignados.'}>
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
          <button disabled={busy || lines.length === 0}>{busy ? 'Guardando…' : item ? 'Guardar trabajo' : 'Crear trabajos'}</button>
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
  totalC,
  locked,
  reload,
}: {
  orderId: string
  parts: Part[]
  items: WorkItem[]
  techs: Profile[]
  totalC: number
  locked: boolean
  reload: () => Promise<void>
}) {
  const toast = useToast()
  const [form, setForm] = useState<{ part: Part | null } | null>(null)
  const [qtyPart, setQtyPart] = useState<Part | null>(null)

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
        {!locked && <button onClick={() => setForm({ part: null })}>Agregar repuesto</button>}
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
                {!locked && <th></th>}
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
                  {!locked && (
                    <td className="num">
                      <div className="actions" style={{ justifyContent: 'flex-end' }}>
                        <button className="small" onClick={() => setQtyPart(p)}>
                          + Cantidad
                        </button>
                        <button className="small ghost" onClick={() => setForm({ part: p })}>
                          Editar
                        </button>
                        <button className="small danger" onClick={() => void remove(p)}>
                          Eliminar
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              <tr className="tot-row">
                <td colSpan={3} className="num">
                  Total repuestos
                </td>
                <td className="num">{money(totalC / 100)}</td>
                <td colSpan={locked ? 1 : 2}></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {qtyPart && (
        <AddQuantityModal
          part={qtyPart}
          onClose={() => setQtyPart(null)}
          onSaved={() => {
            setQtyPart(null)
            void reload()
          }}
        />
      )}
      {form && (
        <PartModal
          orderId={orderId}
          part={form.part}
          items={items}
          techs={techs}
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

function AddQuantityModal({ part, onClose, onSaved }: { part: Part; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [add, setAdd] = useState('1')
  const [busy, setBusy] = useState(false)
  const n = Number(add)
  const next = Math.round((Number(part.quantity) + (Number.isFinite(n) ? n : 0)) * 100) / 100

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('parts_used').update({ quantity: next }).eq('id', part.id)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok(`Cantidad actualizada: ${next}.`)
    onSaved()
  }

  return (
    <Modal title="Añadir cantidad" onClose={onClose}>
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
          {part.unit_price != null && (
            <>
              {' '}
              · Importe: <b>{money(next * Number(part.unit_price))}</b>
            </>
          )}
        </div>
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy || !(n > 0)}>{busy ? 'Guardando…' : 'Añadir'}</button>
        </div>
      </form>
    </Modal>
  )
}

function PartModal({
  orderId,
  part,
  items,
  techs,
  onClose,
  onSaved,
}: {
  orderId: string
  part: Part | null
  items: WorkItem[]
  techs: Profile[]
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [description, setDescription] = useState(part?.description ?? '')
  const [quantity, setQuantity] = useState(part ? String(part.quantity) : '1')
  const [price, setPrice] = useState(part?.unit_price != null ? String(part.unit_price) : '')
  const [itemId, setItemId] = useState(part?.item_id ?? '')
  const [techId, setTechId] = useState(part?.technician_id ?? '')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const payload = {
      item_id: itemId || null,
      description: description.trim(),
      quantity: Number(quantity),
      unit_price: price.trim() === '' ? null : Number(price),
      technician_id: techId || null,
    }
    const { error } = part
      ? await supabase.from('parts_used').update(payload).eq('id', part.id)
      : await supabase.from('parts_used').insert({ ...payload, order_id: orderId })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok(part ? 'Repuesto actualizado.' : 'Repuesto registrado.')
    onSaved()
  }

  return (
    <Modal title={part ? 'Editar repuesto' : 'Agregar repuesto'} onClose={onClose}>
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
                {t.full_name || loginName(t.email)}
              </option>
            ))}
          </select>
        </Field>
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar repuesto'}</button>
        </div>
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
function CostsSection({
  items,
  assigns,
  costs,
  locked,
  reload,
}: {
  items: WorkItem[]
  assigns: Assignment[]
  costs: Record<string, number>
  locked: boolean
  reload: () => Promise<void>
}) {
  const toast = useToast()
  const key = JSON.stringify([items.map((i) => i.id), costs])
  const [vals, setVals] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const m: Record<string, string> = {}
    for (const i of items) m[i.id] = costs[i.id] != null ? String(costs[i.id]) : ''
    setVals(m)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const dirty = items.filter((i) => cents(vals[i.id] || 0) !== cents(costs[i.id] ?? 0))
  const totalC = items.reduce((s, i) => s + cents(vals[i.id] || 0), 0)

  const techNames = (itemId: string) => {
    const act = assigns.filter((x) => x.item_id === itemId && !x.unassigned_at)
    const names = [...new Set(act.map((x) => x.profiles?.full_name).filter(Boolean))]
    return names.length ? names.join(', ') : '—'
  }

  const save = async () => {
    setBusy(true)
    const rows = dirty.map((i) => ({ item_id: i.id, amount: Number(vals[i.id] || 0) }))
    const { error } = await supabase.from('item_costs').upsert(rows, { onConflict: 'item_id' })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('Importes guardados.')
    await reload()
  }

  return (
    <div className="card">
      <div className="page-head" style={{ marginBottom: 10 }}>
        <h2>Costos por trabajo</h2>
        {!locked && items.length > 0 && (
          <button disabled={busy || dirty.length === 0} onClick={() => void save()}>
            {busy ? 'Guardando…' : 'Guardar importes'}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <Empty text="Agrega trabajos para asignarles un importe." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Descripción</th>
                <th>Técnico</th>
                <th className="num">Importe</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td>{i.description}</td>
                  <td>{techNames(i.id)}</td>
                  <td className="num">
                    {locked ? (
                      money(costs[i.id] ?? 0)
                    ) : (
                      <input
                        className="money-in"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={vals[i.id] ?? ''}
                        onChange={(e) => setVals((v) => ({ ...v, [i.id]: e.target.value }))}
                        aria-label={`Importe de ${i.description}`}
                      />
                    )}
                  </td>
                </tr>
              ))}
              <tr className="tot-row">
                <td colSpan={2} className="num">
                  Total
                </td>
                <td className="num">{money(totalC / 100)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
function PaymentsSection({
  orderId,
  payments,
  partsC,
  costsC,
  paidC,
  locked,
  reload,
}: {
  orderId: string
  payments: Payment[]
  partsC: number
  costsC: number
  paidC: number
  locked: boolean
  reload: () => Promise<void>
}) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const today = new Date().toISOString().slice(0, 10)
  const [date, setDate] = useState(today)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('efectivo')
  const [notes, setNotes] = useState('')
  const totalC = partsC + costsC
  const pendingC = Math.max(totalC - paidC, 0)

  const openModal = () => {
    setAmount(pendingC > 0 ? (pendingC / 100).toFixed(2) : '')
    setOpen(true)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pendingC > 0 && cents(amount) > pendingC && !confirmar(`El importe supera el saldo pendiente (${money(pendingC / 100)}). ¿Registrar de todos modos?`)) return
    const { error } = await supabase
      .from('payments')
      .insert({ order_id: orderId, payment_date: date, amount: Number(amount), method, notes: notes.trim() || null })
    if (error) return toast.error(errMsg(error))
    toast.ok('Pago registrado.')
    setOpen(false)
    setNotes('')
    await reload()
  }

  return (
    <div className="card">
      <div className="page-head" style={{ marginBottom: 10 }}>
        <h2>Cobros y pagos</h2>
        {!locked && <button onClick={openModal}>Registrar pago</button>}
      </div>
      <div className="grid stats" style={{ marginBottom: 14 }}>
        <div className="stat">
          <div className="n">{money(totalC / 100)}</div>
          <div className="l">
            Total ({money(partsC / 100)} repuestos + {money(costsC / 100)} trabajos)
          </div>
        </div>
        <div className="stat good">
          <div className="n">{money(paidC / 100)}</div>
          <div className="l">Pagado</div>
        </div>
        <div className={`stat ${pendingC > 0 ? 'warn' : 'good'}`}>
          <div className="n">{money(pendingC / 100)}</div>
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
              <Field label={`Importe (${money(0).split(' ')[0]})`}>
                <input type="number" required min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            </div>
            {pendingC > 0 && (
              <div className="actions" style={{ marginBottom: 12 }}>
                <button type="button" className="small ghost" onClick={() => setAmount((pendingC / 100).toFixed(2))}>
                  Pagar el saldo total: {money(pendingC / 100)}
                </button>
              </div>
            )}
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
