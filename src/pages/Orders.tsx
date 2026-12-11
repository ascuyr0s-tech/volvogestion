import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useToast } from '../hooks/useToast'
import { Badge, Empty, Field, Loading, Modal } from '../components/ui'
import { dateShort, errMsg, ORDER_STATUS, orderNo } from '../lib/format'
import { ClientForm } from './Clients'
import { TruckForm } from './Trucks'
import type { Client, Truck, WorkOrder } from '../types'

export default function Orders() {
  const nav = useNavigate()
  const toast = useToast()
  const [list, setList] = useState<WorkOrder[] | null>(null)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [showNew, setShowNew] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('work_orders')
      .select('*, clients(name, phone), trucks(plate, brand, model)')
      .order('order_number', { ascending: false })
    if (error) toast.error(errMsg(error))
    setList((data as WorkOrder[]) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^ot-?0*/, '')
    return (list ?? []).filter((o) => {
      if (status && o.status !== status) return false
      if (!t) return true
      return (
        String(o.order_number).includes(t) ||
        (o.trucks?.plate ?? '').toLowerCase().includes(q.trim().toLowerCase()) ||
        (o.clients?.name ?? '').toLowerCase().includes(q.trim().toLowerCase())
      )
    })
  }, [list, q, status])

  return (
    <>
      <div className="page-head">
        <h1>Órdenes de trabajo</h1>
        <button onClick={() => setShowNew(true)}>Nueva orden</button>
      </div>
      <div className="toolbar">
        <input placeholder="Buscar por número de orden, placa o cliente" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrar por estado">
          <option value="">Todos los estados</option>
          {Object.entries(ORDER_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {list === null ? (
        <Loading />
      ) : shown.length === 0 ? (
        <Empty text="No hay órdenes que coincidan." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Orden</th>
                <th>Ingreso</th>
                <th>Cliente</th>
                <th>Placa</th>
                <th>Problema reportado</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id} className="click" onClick={() => nav(`/ordenes/${o.id}`)}>
                  <td>
                    <b>{orderNo(o.order_number)}</b>
                  </td>
                  <td>{dateShort(o.entry_date)}</td>
                  <td>{o.clients?.name}</td>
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
      {showNew && <NewOrder onClose={() => setShowNew(false)} onCreated={(id) => nav(`/ordenes/${id}`)} />}
    </>
  )
}

function NewOrder({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const toast = useToast()
  const [clients, setClients] = useState<Client[]>([])
  const [trucks, setTrucks] = useState<Truck[]>([])
  const [clientId, setClientId] = useState('')
  const [truckId, setTruckId] = useState('')
  const [problem, setProblem] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [sub, setSub] = useState<'client' | 'truck' | null>(null)

  const load = useCallback(async () => {
    const [c, t] = await Promise.all([supabase.from('clients').select('*').order('name'), supabase.from('trucks').select('*').order('plate')])
    setClients((c.data as Client[]) ?? [])
    setTrucks((t.data as Truck[]) ?? [])
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const ofClient = trucks.filter((t) => t.client_id === clientId)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!clientId || !truckId) return toast.error('Selecciona el cliente y el camión.')
    setBusy(true)
    const { data, error } = await supabase
      .from('work_orders')
      .insert({ client_id: clientId, truck_id: truckId, reported_problem: problem.trim(), notes: notes.trim() || null })
      .select('id')
      .single()
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('Orden creada.')
    onCreated(data.id)
  }

  return (
    <Modal title="Nueva orden de trabajo" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Cliente">
          <div className="actions" style={{ flexWrap: 'nowrap' }}>
            <select
              required
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value)
                setTruckId('')
              }}
            >
              <option value="">Selecciona…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" className="ghost small" onClick={() => setSub('client')}>
              Nuevo
            </button>
          </div>
        </Field>
        <Field label="Camión">
          <div className="actions" style={{ flexWrap: 'nowrap' }}>
            <select required value={truckId} onChange={(e) => setTruckId(e.target.value)} disabled={!clientId}>
              <option value="">{clientId ? 'Selecciona…' : 'Primero elige un cliente'}</option>
              {ofClient.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.plate} {[t.brand, t.model].filter(Boolean).join(' ')}
                </option>
              ))}
            </select>
            <button type="button" className="ghost small" disabled={!clientId} onClick={() => setSub('truck')}>
              Nuevo
            </button>
          </div>
        </Field>
        <Field label="Problema reportado">
          <textarea required value={problem} onChange={(e) => setProblem(e.target.value)} />
        </Field>
        <Field label="Observaciones">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Creando…' : 'Crear orden'}</button>
        </div>
      </form>
      {sub === 'client' && (
        <ClientForm
          onClose={() => setSub(null)}
          onSaved={async (id) => {
            setSub(null)
            await load()
            if (id) {
              setClientId(id)
              setTruckId('')
            }
          }}
        />
      )}
      {sub === 'truck' && (
        <TruckForm
          clients={clients}
          presetClientId={clientId}
          onClose={() => setSub(null)}
          onSaved={async (id) => {
            setSub(null)
            await load()
            if (id) setTruckId(id)
          }}
        />
      )}
    </Modal>
  )
}
