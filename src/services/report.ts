import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { supabase } from '../lib/supabase'
import { BRAND } from '../lib/brand'
import { dateShort, money, orderNo, ITEM_STATUS } from '../lib/format'

export async function buildRepairReport(orderId: string): Promise<Blob> {
  const [o, it, as, pt, rp] = await Promise.all([
    supabase
      .from('work_orders')
      .select('*, clients(name, phone), trucks(plate, brand, model)')
      .eq('id', orderId)
      .single(),
    supabase.from('work_items').select('*').eq('order_id', orderId).order('created_at'),
    supabase
      .from('work_assignments')
      .select('item_id, status, result, notes, unassigned_at, profiles!technician_id(full_name), work_items!inner(order_id)')
      .eq('work_items.order_id', orderId),
    supabase.from('parts_used').select('*').eq('order_id', orderId).order('created_at'),
    supabase.from('repair_reports').select('recommendations').eq('order_id', orderId).maybeSingle(),
  ])
  for (const r of [o, it, as, pt, rp]) if (r.error) throw r.error

  const order: any = o.data
  const items: any[] = it.data ?? []
  const costsRes = items.length
    ? await supabase.from('item_costs').select('item_id, amount').in('item_id', items.map((i) => i.id))
    : { data: [] as any[], error: null }
  if (costsRes.error) throw costsRes.error
  const costMap = new Map<string, number>((costsRes.data ?? []).map((c: any) => [c.item_id, Number(c.amount)]))
  // Solo técnicos que siguen asignados: los que fueron quitados de un trabajo no aparecen en el informe.
  const assigns: any[] = ((as.data ?? []) as any[]).filter((x) => !x.unassigned_at)
  const parts: any[] = pt.data ?? []

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const M = 15
  let y = 18

  doc.setFont('helvetica', 'bold').setFontSize(18).text(BRAND.name, M, y)
  doc.setFont('helvetica', 'normal').setFontSize(10)
  y += 6
  doc.text(BRAND.subtitle, M, y)
  const contact = [BRAND.phone, BRAND.address].filter(Boolean).join('  |  ')
  if (contact) {
    y += 5
    doc.text(contact, M, y)
  }
  doc.setFont('helvetica', 'bold').setFontSize(14).text('INFORME TÉCNICO DE REPARACIÓN', W - M, 18, { align: 'right' })
  doc.setFontSize(11).text(orderNo(order.order_number), W - M, 25, { align: 'right' })
  y += 4
  doc.setDrawColor(40).line(M, y, W - M, y)
  y += 4

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [233, 235, 231], cellWidth: 42 } },
    body: [
      ['Número de orden', orderNo(order.order_number)],
      ['Fecha de ingreso', dateShort(order.entry_date)],
      ['Fecha de finalización', dateShort(order.finished_at)],
      ['Cliente', `${order.clients?.name ?? ''}${order.clients?.phone ? '  —  Tel. ' + order.clients.phone : ''}`],
      ['Camión', [order.trucks?.brand, order.trucks?.model].filter(Boolean).join(' ') || '—'],
      ['Placa', order.trucks?.plate ?? '—'],
      ['Problema reportado', order.reported_problem ?? ''],
    ],
  })
  y = (doc as any).lastAutoTable.finalY + 8

  doc.setFont('helvetica', 'bold').setFontSize(12).text('Trabajos ejecutados', M, y)
  autoTable(doc, {
    startY: y + 2,
    head: [['Trabajo', 'Técnicos', 'Resultado', 'Estado']],
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [23, 33, 43] },
    body: items.length
      ? items.map((i) => {
          const a = assigns.filter((x) => x.item_id === i.id)
          const names = [...new Set(a.map((x) => x.profiles?.full_name).filter(Boolean))].join(', ') || '—'
          const results =
            i.final_result ||
            a
              .filter((x) => x.result)
              .map((x) => `${x.profiles?.full_name ?? ''}: ${x.result}`)
              .join('\n') ||
            '—'
          return [i.description, names, results, ITEM_STATUS[i.status] ?? i.status]
        })
      : [['Sin trabajos registrados', '', '', '']],
    columnStyles: { 0: { cellWidth: 55 }, 1: { cellWidth: 38 }, 3: { cellWidth: 28 } },
  })
  y = (doc as any).lastAutoTable.finalY + 8

  doc.setFont('helvetica', 'bold').setFontSize(12).text('Repuestos utilizados', M, y)
  const total = parts.reduce((s, p) => s + Number(p.amount), 0)
  autoTable(doc, {
    startY: y + 2,
    head: [['Descripción', 'Cant.', 'P. unitario', 'Importe']],
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [23, 33, 43] },
    body: parts.length
      ? parts.map((p) => [p.description, String(p.quantity), p.unit_price != null ? money(p.unit_price) : '—', money(p.amount)])
      : [['Sin repuestos registrados', '', '', '']],
    foot: parts.length ? [['', '', 'Total repuestos', money(total)]] : undefined,
    footStyles: { fillColor: [233, 235, 231], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
  })
  y = (doc as any).lastAutoTable.finalY + 8

  if (y > 230) {
    doc.addPage()
    y = 20
  }
  doc.setFont('helvetica', 'bold').setFontSize(12).text('Costos por trabajo', M, y)
  const costsTotal = items.reduce((sum, i) => sum + (costMap.get(i.id) ?? 0), 0)
  autoTable(doc, {
    startY: y + 2,
    head: [['Descripción', 'Técnico', 'Importe']],
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [23, 33, 43] },
    body: items.length
      ? items.map((i) => {
          const names =
            [...new Set(assigns.filter((x) => x.item_id === i.id).map((x) => x.profiles?.full_name).filter(Boolean))].join(', ') || '—'
          return [i.description, names, money(costMap.get(i.id) ?? 0)]
        })
      : [['Sin trabajos registrados', '', '']],
    foot: items.length ? [['', 'Total', money(costsTotal)]] : undefined,
    footStyles: { fillColor: [233, 235, 231], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 90 }, 2: { halign: 'right' } },
  })
  y = (doc as any).lastAutoTable.finalY + 6

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [233, 235, 231] }, 1: { halign: 'right', cellWidth: 45 } },
    body: [
      ['Total repuestos', money(total)],
      ['Total trabajos', money(costsTotal)],
      ['TOTAL GENERAL', money(total + costsTotal)],
    ],
    didParseCell: (d) => {
      if (d.row.index === 2) d.cell.styles.fontStyle = 'bold'
    },
  })
  y = (doc as any).lastAutoTable.finalY + 8

  const techs = [...new Set(assigns.map((x) => x.profiles?.full_name).filter(Boolean))]
  if (y > 255) {
    doc.addPage()
    y = 20
  }
  doc.setFont('helvetica', 'bold').setFontSize(12).text('Técnicos responsables', M, y)
  doc.setFont('helvetica', 'normal').setFontSize(10)
  const techLines = doc.splitTextToSize(techs.length ? techs.join(', ') : '—', W - 2 * M)
  doc.text(techLines, M, y + 6)
  y += 6 + techLines.length * 5 + 6

  if (y > 250) {
    doc.addPage()
    y = 20
  }
  doc.setFont('helvetica', 'bold').setFontSize(12).text('Recomendaciones', M, y)
  doc.setFont('helvetica', 'normal').setFontSize(10)
  const recLines = doc.splitTextToSize(rp.data?.recommendations?.trim() || '—', W - 2 * M)
  let yy = y + 6
  for (const line of recLines) {
    if (yy > 280) {
      doc.addPage()
      yy = 20
    }
    doc.text(line, M, yy)
    yy += 5
  }

  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setFontSize(8).setTextColor(110)
    doc.text(`${BRAND.name} — ${orderNo(order.order_number)} — Página ${p} de ${pages}`, W / 2, 290, { align: 'center' })
  }
  return doc.output('blob')
}
