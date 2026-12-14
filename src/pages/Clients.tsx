import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { Badge, Empty, Field, Loading, Modal } from '../components/ui'
import { dateShort, errMsg, orderNo } from '../lib/format'
import type { Client, Truck } from '../types'

export function ClientForm({ client, onClose, onSaved }: { client?: Client | null; onClose: () => void; onSaved: (id?: string) => void }) {
  const toast = useToast()
  const [name, setName] = useState(client?.name ?? '')
  const [phone, setPhone] = useState(client?.phone ?? '')
  const [notes, setNotes] = useState(client?.notes ?? '')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const payload = { name: name.trim(), phone: phone.trim() || null, notes: notes.trim() || null }
    const r = client
      ? await supabase.from('clients').update(payload).eq('id', client.id).select('id').single()
      : await supabase.from('clients').insert(payload).select('id').single()
    setBusy(false)
    if (r.error) return toast.error(errMsg(r.error))
    toast.ok(client ? 'Cliente actualizado.' : 'Cliente registrado.')
    onSaved(r.data?.id)
  }

  return (
    <Modal title={client ? 'Editar cliente' : 'Nuevo cliente'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Nombre o razón social">
          <input required autoCapitalize="words" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Teléfono">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        </Field>
        <Field label="Observaciones">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar cliente'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Clients() {
  const { profile } = useAuth()
  const canEdit = profile?.role !== 'tecnico'
  const [list, setList] = useState<Client[] | null>(null)
  const [q, setQ] = useState('')
  const [form, setForm] = useState<{ client: Client | null } | null>(null)
  const [hist, setHist] = useState<Client | null>(null)
  const toast = useToast()

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('clients').select('*').order('name')
    if (error) toast.error(errMsg(error))
    setList((data as Client[]) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (list ?? []).filter((c) => !t || c.name.toLowerCase().includes(t) || (c.phone ?? '').includes(t))
  }, [list, q])

  return (
    <>
      <div className="page-head">
        <h1>Clientes</h1>
        <button onClick={() => setForm({ client: null })}>Nuevo cliente</button>
      </div>
      <div className="toolbar">
        <input placeholder="Buscar por nombre o teléfono" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list === null ? (
        <Loading />
      ) : shown.length === 0 ? (
        <Empty text="No hay clientes. Registra el primero con «Nuevo cliente»." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Teléfono</th>
                <th>Registro</th>
                <th>Observaciones</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id}>
                  <td>
                    <b>{c.name}</b>
                  </td>
                  <td>{c.phone ?? '—'}</td>
                  <td>{dateShort(c.created_at)}</td>
                  <td className="muted">{c.notes ?? ''}</td>
                  <td className="num">
                    <div className="actions" style={{ justifyContent: 'flex-end' }}>
                      <button className="small ghost" onClick={() => setHist(c)}>
                        {canEdit ? 'Historial' : 'Camiones'}
                      </button>
                      {canEdit && (
                        <button className="small ghost" onClick={() => setForm({ client: c })}>
                          Editar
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
      {form && (
        <ClientForm
          client={form.client}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null)
            void load()
          }}
        />
      )}
      {hist && <ClientHistory client={hist} canSeeOrders={canEdit} onClose={() => setHist(null)} />}
    </>
  )
}

function ClientHistory({ client, canSeeOrders, onClose }: { client: Client; canSeeOrders: boolean; onClose: () => void }) {
  const [trucks, setTrucks] = useState<Truck[] | null>(null)
  const [orders, setOrders] = useState<any[] | null>(null)
  useEffect(() => {
    void supabase
      .from('trucks')
      .select('*')
      .eq('client_id', client.id)
      .order('plate')
      .then(({ data }) => setTrucks((data as Truck[]) ?? []))
    if (canSeeOrders)
      void supabase
        .from('work_orders')
        .select('id, order_number, entry_date, status, reported_problem, trucks(plate)')
        .eq('client_id', client.id)
        .order('order_number', { ascending: false })
        .then(({ data }) => setOrders(data ?? []))
  }, [client.id, canSeeOrders])

  return (
    <Modal title={client.name} onClose={onClose} wide>
      <h3>Camiones</h3>
      {trucks === null ? (
        <Loading />
      ) : trucks.length === 0 ? (
        <Empty text="Este cliente no tiene camiones registrados." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Placa</th>
                <th>Marca</th>
                <th>Modelo</th>
              </tr>
            </thead>
            <tbody>
              {trucks.map((t) => (
                <tr key={t.id}>
                  <td>
                    <b>{t.plate}</b>
                  </td>
                  <td>{t.brand ?? '—'}</td>
                  <td>{t.model ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canSeeOrders && (
        <>
          <h3 style={{ marginTop: 18 }}>Historial de órdenes</h3>
          {orders === null ? (
            <Loading />
          ) : orders.length === 0 ? (
            <Empty text="Sin órdenes todavía." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Orden</th>
                    <th>Ingreso</th>
                    <th>Placa</th>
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
                      <td>{o.trucks?.plate}</td>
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
        </>
      )}
    </Modal>
  )
}
