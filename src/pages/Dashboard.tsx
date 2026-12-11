import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { Loading } from '../components/ui'
import { loadOrderBalances } from '../services/finance'
import { money } from '../lib/format'

interface Data {
  orders: Record<string, number>
  items: Record<string, number>
  byTech: { name: string; open: number }[]
  paid: number
  balance: number
}

export default function Dashboard() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [d, setD] = useState<Data | null>(null)

  useEffect(() => {
    void (async () => {
      const [o, i] = await Promise.all([supabase.from('work_orders').select('status'), supabase.from('work_items').select('status')])
      const count = (rows: { status: string }[] | null) => {
        const m: Record<string, number> = {}
        for (const r of rows ?? []) m[r.status] = (m[r.status] ?? 0) + 1
        return m
      }
      const data: Data = { orders: count(o.data), items: count(i.data), byTech: [], paid: 0, balance: 0 }
      if (isAdmin) {
        const [a, bal, pay] = await Promise.all([
          supabase.from('work_assignments').select('status, profiles!technician_id(full_name)').is('unassigned_at', null).neq('status', 'finalizado'),
          loadOrderBalances().catch(() => []),
          supabase.from('payments').select('amount'),
        ])
        const m = new Map<string, number>()
        for (const r of (a.data ?? []) as any[]) {
          const n = r.profiles?.full_name ?? 'Sin nombre'
          m.set(n, (m.get(n) ?? 0) + 1)
        }
        data.byTech = [...m.entries()].map(([name, open]) => ({ name, open })).sort((x, y) => y.open - x.open)
        data.balance = bal.reduce((s, r) => s + r.balance, 0)
        data.paid = (pay.data ?? []).reduce((s, r: any) => s + Number(r.amount), 0)
      }
      setD(data)
    })()
  }, [isAdmin])

  if (!d) return <Loading />

  return (
    <>
      <div className="page-head">
        <h1>Panel de control</h1>
        <Link className="btn" to="/ordenes">
          Ver órdenes
        </Link>
      </div>
      <h2 style={{ marginBottom: 10 }}>Órdenes</h2>
      <div className="grid stats" style={{ marginBottom: 22 }}>
        <div className="stat warn">
          <div className="n">{d.orders.en_diagnostico ?? 0}</div>
          <div className="l">Pendientes (en diagnóstico)</div>
        </div>
        <div className="stat">
          <div className="n">{d.orders.en_reparacion ?? 0}</div>
          <div className="l">En reparación</div>
        </div>
        <div className="stat good">
          <div className="n">{d.orders.finalizada ?? 0}</div>
          <div className="l">Finalizadas</div>
        </div>
      </div>
      <h2 style={{ marginBottom: 10 }}>Trabajos</h2>
      <div className="grid stats" style={{ marginBottom: 22 }}>
        <div className="stat warn">
          <div className="n">{(d.items.pendiente_asignacion ?? 0) + (d.items.asignado ?? 0)}</div>
          <div className="l">Pendientes (sin asignar o sin iniciar)</div>
        </div>
        <div className="stat">
          <div className="n">{d.items.en_proceso ?? 0}</div>
          <div className="l">En proceso</div>
        </div>
        <div className="stat good">
          <div className="n">{d.items.finalizado ?? 0}</div>
          <div className="l">Finalizados</div>
        </div>
      </div>
      {isAdmin && (
        <>
          <h2 style={{ marginBottom: 10 }}>Cobros</h2>
          <div className="grid stats" style={{ marginBottom: 22 }}>
            <div className="stat good">
              <div className="n">{money(d.paid)}</div>
              <div className="l">Pagos registrados</div>
            </div>
            <div className="stat warn">
              <div className="n">{money(d.balance)}</div>
              <div className="l">Saldos pendientes</div>
            </div>
          </div>
          <div className="card">
            <h2>Trabajos abiertos por técnico</h2>
            {d.byTech.length === 0 ? (
              <div className="empty">Ningún técnico tiene trabajos abiertos.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Técnico</th>
                      <th className="num">Trabajos abiertos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.byTech.map((t) => (
                      <tr key={t.name}>
                        <td>{t.name}</td>
                        <td className="num">{t.open}</td>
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
