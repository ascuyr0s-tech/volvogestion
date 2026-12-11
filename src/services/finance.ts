import { supabase } from '../lib/supabase'

export interface OrderBalance {
  id: string
  order_number: number
  status: string
  client: string
  plate: string
  parts_total: number
  total: number
  paid: number
  balance: number
}

// Total a cobrar = importe total fijado en la orden; si no hay, la suma de repuestos.
export async function loadOrderBalances(): Promise<OrderBalance[]> {
  const [o, p, r] = await Promise.all([
    supabase
      .from('work_orders')
      .select('id, order_number, status, total_amount, clients(name), trucks(plate)')
      .order('order_number', { ascending: false }),
    supabase.from('payments').select('order_id, amount'),
    supabase.from('parts_used').select('order_id, amount'),
  ])
  if (o.error) throw o.error
  if (p.error) throw p.error
  if (r.error) throw r.error
  const paid = new Map<string, number>()
  for (const x of p.data ?? []) paid.set(x.order_id, (paid.get(x.order_id) ?? 0) + Number(x.amount))
  const parts = new Map<string, number>()
  for (const x of r.data ?? []) parts.set(x.order_id, (parts.get(x.order_id) ?? 0) + Number(x.amount))
  return (o.data ?? []).map((x: any) => {
    const pt = parts.get(x.id) ?? 0
    const total = x.total_amount != null ? Number(x.total_amount) : pt
    const pd = paid.get(x.id) ?? 0
    return {
      id: x.id,
      order_number: x.order_number,
      status: x.status,
      client: x.clients?.name ?? '',
      plate: x.trucks?.plate ?? '',
      parts_total: pt,
      total,
      paid: pd,
      balance: x.status === 'cancelada' ? 0 : Math.max(total - pd, 0),
    }
  })
}
