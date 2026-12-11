import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useToast } from '../hooks/useToast'
import { Empty, Field, Loading } from '../components/ui'
import { loadOrderBalances } from '../services/finance'
import { dateShort, errMsg, money, orderNo } from '../lib/format'

interface Result {
  created: number
  finished: number
  collected: number
  balance: number
  jobs: any[]
  productivity: { name: string; done: number; hours: number | null; open: number }[]
}

const iso = (d: Date) => d.toISOString().slice(0, 10)

export default function Reports() {
  const toast = useToast()
  const now = new Date()
  const [from, setFrom] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)))
  const [to, setTo] = useState(iso(now))
  const [res, setRes] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)

  const run = useCallback(async () => {
    setBusy(true)
    try {
      const a = new Date(`${from}T00:00:00`).toISOString()
      const b = new Date(`${to}T23:59:59.999`).toISOString()
      const [created, finished, pays, done, open, bal] = await Promise.all([
        supabase.from('work_orders').select('id', { count: 'exact', head: true }).gte('entry_date', a).lte('entry_date', b),
        supabase.from('work_orders').select('id', { count: 'exact', head: true }).gte('finished_at', a).lte('finished_at', b),
        supabase.from('payments').select('amount').gte('payment_date', from).lte('payment_date', to),
        supabase
          .from('work_assignments')
          .select(
            'id, technician_id, started_at, finished_at, profiles!technician_id(full_name), work_items(description, work_orders(id, order_number, trucks(plate)))',
          )
          .eq('status', 'finalizado')
          .gte('finished_at', a)
          .lte('finished_at', b)
          .order('finished_at', { ascending: false }),
        supabase.from('work_assignments').select('technician_id, profiles!technician_id(full_name)').is('unassigned_at', null).neq('status', 'finalizado'),
        loadOrderBalances(),
      ])
      for (const r of [created, finished, pays, done, open]) if (r.error) throw r.error

      const jobs = (done.data ?? []) as any[]
      const map = new Map<string, { name: string; done: number; ms: number; timed: number; open: number }>()
      const get = (id: string, name: string) => {
        if (!map.has(id)) map.set(id, { name, done: 0, ms: 0, timed: 0, open: 0 })
        return map.get(id)!
      }
      for (const j of jobs) {
        const e = get(j.technician_id, j.profiles?.full_name ?? 'Sin nombre')
        e.done++
        if (j.started_at && j.finished_at) {
          e.ms += new Date(j.finished_at).getTime() - new Date(j.started_at).getTime()
          e.timed++
        }
      }
      for (const j of (open.data ?? []) as any[]) get(j.technician_id, j.profiles?.full_name ?? 'Sin nombre').open++

      setRes({
        created: created.count ?? 0,
        finished: finished.count ?? 0,
        collected: (pays.data ?? []).reduce((s, r: any) => s + Number(r.amount), 0),
        balance: bal.reduce((s, r) => s + r.balance, 0),
        jobs,
        productivity: [...map.values()]
          .map((e) => ({ name: e.name, done: e.done, open: e.open, hours: e.timed ? e.ms / e.timed / 3600000 : null }))
          .sort((x, y) => y.done - x.done),
      })
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to])

  useEffect(() => {
    void run()
  }, [run])

  return (
    <>
      <div className="page-head">
        <h1>Reportes</h1>
      </div>
      <div className="card">
        <div className="row">
          <Field label="Desde">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Hasta">
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
      </div>
      {!res || busy ? (
        <Loading />
      ) : (
        <>
          <div className="grid stats" style={{ marginBottom: 18 }}>
            <div className="stat">
              <div className="n">{res.created}</div>
              <div className="l">Órdenes ingresadas en el período</div>
            </div>
            <div className="stat good">
              <div className="n">{res.finished}</div>
              <div className="l">Órdenes finalizadas en el período</div>
            </div>
            <div className="stat good">
              <div className="n">{money(res.collected)}</div>
              <div className="l">Cobrado en el período</div>
            </div>
            <div className="stat warn">
              <div className="n">{money(res.balance)}</div>
              <div className="l">Saldo pendiente actual (todas las órdenes)</div>
            </div>
          </div>

          <div className="card">
            <h2>Productividad por técnico</h2>
            {res.productivity.length === 0 ? (
              <Empty text="Sin actividad de técnicos en el período." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Técnico</th>
                      <th className="num">Trabajos finalizados</th>
                      <th className="num">Horas promedio por trabajo</th>
                      <th className="num">Abiertos ahora</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.productivity.map((p) => (
                      <tr key={p.name}>
                        <td>{p.name}</td>
                        <td className="num">{p.done}</td>
                        <td className="num">{p.hours != null ? p.hours.toFixed(1) : '—'}</td>
                        <td className="num">{p.open}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Trabajos finalizados en el período</h2>
            {res.jobs.length === 0 ? (
              <Empty text="No hay trabajos finalizados en este período." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Orden</th>
                      <th>Placa</th>
                      <th>Trabajo</th>
                      <th>Técnico</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.jobs.map((j) => (
                      <tr key={j.id}>
                        <td>{dateShort(j.finished_at)}</td>
                        <td>
                          <Link to={`/ordenes/${j.work_items?.work_orders?.id}`}>{orderNo(j.work_items?.work_orders?.order_number)}</Link>
                        </td>
                        <td>{j.work_items?.work_orders?.trucks?.plate}</td>
                        <td>{j.work_items?.description}</td>
                        <td>{j.profiles?.full_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  )
}
