import { supabase } from '../lib/supabase'
import { cents } from '../lib/format'

export interface OrderBalance {
  id: string
  order_number: number
  status: string
  client: string
  plate: string
  parts_total: number
  costs_total: number
  total: number
  paid: number
  balance: number
  closed: boolean
}

// Total a cobrar = repuestos + costos por trabajo.
// Orden cerrada = finalizada + al menos un pago + todo cobrado.
export async function loadOrderBalances(): Promise<OrderBalance[]> {
  const [o, p, r, c] = await Promise.all([
    supabase.from('work_orders').select('id, order_number, status, clients(name), trucks(plate)').order('order_number', { ascending: false }),
    supabase.from('payments').select('order_id, amount'),
    supabase.from('parts_used').select('order_id, amount'),
    supabase.from('item_costs').select('amount, work_items!inner(order_id)'),
  ])
  for (const x of [o, p, r, c]) if (x.error) throw x.error
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + cents(v))
  const paid = new Map<string, number>()
  const parts = new Map<string, number>()
  const costs = new Map<string, number>()
  for (const x of p.data ?? []) add(paid, x.order_id, x.amount)
  for (const x of r.data ?? []) add(parts, x.order_id, x.amount)
  for (const x of (c.data ?? []) as any[]) add(costs, x.work_items?.order_id, x.amount)
  return (o.data ?? []).map((x: any) => {
    const pt = parts.get(x.id) ?? 0
    const ct = costs.get(x.id) ?? 0
    const pd = paid.get(x.id) ?? 0
    const total = pt + ct
    return {
      id: x.id,
      order_number: x.order_number,
      status: x.status,
      client: x.clients?.name ?? '',
      plate: x.trucks?.plate ?? '',
      parts_total: pt / 100,
      costs_total: ct / 100,
      total: total / 100,
      paid: pd / 100,
      balance: x.status === 'cancelada' ? 0 : Math.max(total - pd, 0) / 100,
      closed: x.status === 'finalizada' && pd > 0 && total <= pd,
    }
  })
}
