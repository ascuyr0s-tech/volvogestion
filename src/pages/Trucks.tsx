import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { Badge, Empty, Field, Loading, Modal } from '../components/ui'
import { dateShort, errMsg, orderNo } from '../lib/format'
import { TRUCK_BRANDS } from '../lib/brand'
import type { Client, Truck } from '../types'

export function TruckForm({
  truck,
  clients,
  presetClientId,
  onClose,
  onSaved,
}: {
  truck?: Truck | null
  clients: Client[]
  presetClientId?: string
  onClose: () => void
  onSaved: (id?: string) => void
}) {
  const toast = useToast()
  const [clientId, setClientId] = useState(truck?.client_id ?? presetClientId ?? '')
  const [plate, setPlate] = useState(truck?.plate ?? '')
  const initBrand = truck?.brand ?? ''
  const known = TRUCK_BRANDS.includes(initBrand.toUpperCase())
  const [brandSel, setBrandSel] = useState(initBrand ? (known ? initBrand.toUpperCase() : 'OTROS') : '')
  const [brandOther, setBrandOther] = useState(initBrand && !known ? initBrand : '')
  const [model, setModel] = useState(truck?.model ?? '')
  const [notes, setNotes] = useState(truck?.notes ?? '')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!clientId) return toast.error('Selecciona el cliente propietario.')
    setBusy(true)
    const payload = {
      client_id: clientId,
      plate: plate.trim().toUpperCase(),
      brand: brandSel === 'OTROS' ? brandOther.trim() || 'OTROS' : brandSel || null,
      model: model.trim() || null,
      notes: notes.trim() || null,
    }
    const r = truck
      ? await supabase.from('trucks').update(payload).eq('id', truck.id).select('id').single()
      : await supabase.from('trucks').insert(payload).select('id').single()
    setBusy(false)
    if (r.error) return toast.error(errMsg(r.error))
    toast.ok(truck ? 'Camión actualizado.' : 'Camión registrado.')
    onSaved(r.data?.id)
  }

  return (
    <Modal title={truck ? 'Editar camión' : 'Nuevo camión'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Cliente propietario">
          <select required value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={Boolean(truck)}>
            <option value="">Selecciona…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Placa">
          <input required value={plate} onChange={(e) => setPlate(e.target.value)} autoCapitalize="characters" style={{ textTransform: 'uppercase' }} />
        </Field>
        <div className="row">
          <Field label="Marca">
            <select value={brandSel} onChange={(e) => setBrandSel(e.target.value)}>
              <option value="">Selecciona…</option>
              {TRUCK_BRANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Modelo">
            <input value={model} onChange={(e) => setModel(e.target.value)} />
          </Field>
        </div>
        {brandSel === 'OTROS' && (
          <Field label="¿Qué marca es? (opcional)">
            <input autoCapitalize="words" value={brandOther} onChange={(e) => setBrandOther(e.target.value)} />
          </Field>
        )}
        <Field label="Observaciones">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar camión'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Trucks() {
  const { profile } = useAuth()
  const canEdit = profile?.role !== 'tecnico'
  const toast = useToast()
  const [list, setList] = useState<Truck[] | null>(null)
  const [clients, setClients] = useState<Client[]>([])
  const [q, setQ] = useState('')
  const [form, setForm] = useState<{ truck: Truck | null } | null>(null)
  const [hist, setHist] = useState<Truck | null>(null)

  const load = useCallback(async () => {
    const [t, c] = await Promise.all([
      supabase.from('trucks').select('*, clients(name)').order('plate'),
      supabase.from('clients').select('*').order('name'),
    ])
    if (t.error) toast.error(errMsg(t.error))
    setList((t.data as Truck[]) ?? [])
    setClients((c.data as Client[]) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (list ?? []).filter(
      (x) => !t || x.plate.toLowerCase().includes(t) || (x.clients?.name ?? '').toLowerCase().includes(t) || (x.brand ?? '').toLowerCase().includes(t),
    )
  }, [list, q])

  return (
    <>
      <div className="page-head">
        <h1>Camiones</h1>
        <button onClick={() => setForm({ truck: null })}>Nuevo camión</button>
      </div>
      <div className="toolbar">
        <input placeholder="Buscar por placa, cliente o marca" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list === null ? (
        <Loading />
      ) : shown.length === 0 ? (
        <Empty text="No hay camiones. Registra el primero con «Nuevo camión»." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Placa</th>
                <th>Cliente</th>
                <th>Marca</th>
                <th>Modelo</th>
                <th>Observaciones</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.id}>
                  <td>
                    <b>{t.plate}</b>
                  </td>
                  <td>{t.clients?.name}</td>
                  <td>{t.brand ?? '—'}</td>
                  <td>{t.model ?? '—'}</td>
                  <td className="muted">{t.notes ?? ''}</td>
                  <td className="num">
                    {canEdit && (
                      <div className="actions" style={{ justifyContent: 'flex-end' }}>
                        <button className="small ghost" onClick={() => setHist(t)}>
                          Historial
                        </button>
                        <button className="small ghost" onClick={() => setForm({ truck: t })}>
                          Editar
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && (
        <TruckForm
          truck={form.truck}
          clients={clients}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null)
            void load()
          }}
        />
      )}
      {hist && <TruckHistory truck={hist} onClose={() => setHist(null)} />}
    </>
  )
}

function TruckHistory({ truck, onClose }: { truck: Truck; onClose: () => void }) {
  const [orders, setOrders] = useState<any[] | null>(null)
  useEffect(() => {
    void supabase
      .from('work_orders')
      .select('id, order_number, entry_date, finished_at, status, reported_problem')
      .eq('truck_id', truck.id)
      .order('order_number', { ascending: false })
      .then(({ data }) => setOrders(data ?? []))
  }, [truck.id])
  return (
    <Modal title={`Historial — ${truck.plate}`} onClose={onClose} wide>
      {orders === null ? (
        <Loading />
      ) : orders.length === 0 ? (
        <Empty text="Este camión no tiene órdenes." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Orden</th>
                <th>Ingreso</th>
                <th>Salida</th>
                <th>Problema</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link to={`/ordenes/${o.id}`}>{orderNo(o.order_number)}</Link>
                  </td>
                  <td>{dateShort(o.entry_date)}</td>
                  <td>{dateShort(o.finished_at)}</td>
                  <td>{o.reported_problem}</td>
                  <td>
                    <Badge value={o.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
