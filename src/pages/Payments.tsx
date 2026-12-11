import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadOrderBalances, type OrderBalance } from '../services/finance'
import { useToast } from '../hooks/useToast'
import { Badge, Empty, Loading } from '../components/ui'
import { errMsg, money, orderNo } from '../lib/format'

export default function Payments() {
  const toast = useToast()
  const [rows, setRows] = useState<OrderBalance[] | null>(null)
  const [onlyDebt, setOnlyDebt] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    loadOrderBalances()
      .then(setRows)
      .catch((e) => {
        toast.error(errMsg(e))
        setRows([])
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) =>
        (!onlyDebt || r.balance > 0) &&
        (!t || orderNo(r.order_number).toLowerCase().includes(t) || r.client.toLowerCase().includes(t) || r.plate.toLowerCase().includes(t)),
    )
  }, [rows, onlyDebt, q])

  if (rows === null) return <Loading />
  const sum = (k: 'total' | 'paid' | 'balance') => shown.reduce((s, r) => s + r[k], 0)

  return (
    <>
      <div className="page-head">
        <h1>Cobros y pagos</h1>
      </div>
      <div className="grid stats" style={{ marginBottom: 16 }}>
        <div className="stat">
          <div className="n">{money(sum('total'))}</div>
          <div className="l">Total a cobrar</div>
        </div>
        <div className="stat good">
          <div className="n">{money(sum('paid'))}</div>
          <div className="l">Cobrado</div>
        </div>
        <div className="stat warn">
          <div className="n">{money(sum('balance'))}</div>
          <div className="l">Saldo pendiente</div>
        </div>
      </div>
      <div className="toolbar">
        <input placeholder="Buscar por orden, cliente o placa" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={onlyDebt ? '1' : '0'} onChange={(e) => setOnlyDebt(e.target.value === '1')} aria-label="Filtro de saldo">
          <option value="1">Solo con saldo pendiente</option>
          <option value="0">Todas las órdenes</option>
        </select>
      </div>
      {shown.length === 0 ? (
        <Empty text="No hay órdenes que coincidan." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Orden</th>
                <th>Cliente</th>
                <th>Placa</th>
                <th>Estado</th>
                <th className="num">Total</th>
                <th className="num">Pagado</th>
                <th className="num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/ordenes/${r.id}`}>{orderNo(r.order_number)}</Link>
                  </td>
                  <td>{r.client}</td>
                  <td>{r.plate}</td>
                  <td>
                    <Badge value={r.status} />
                  </td>
                  <td className="num">{money(r.total)}</td>
                  <td className="num">{money(r.paid)}</td>
                  <td className="num">
                    <b>{money(r.balance)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
