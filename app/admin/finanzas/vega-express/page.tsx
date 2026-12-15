'use client';

import { FormEvent, useState } from 'react';
import AdminShell from '@/components/admin/AdminShell';
import { getSupabaseBrowserClient } from '@/lib/supabase';

type Named = { id: string; name: string };
type Entry = { id: string; business_id: string; courier_id: string; service_date: string; quantity: number; unit_fee: number; courier_bps: number };
type Payment = { id: string; courier_id: string; payment_date: string; amount: number; note: string };
type Ledger = { businesses: Named[]; couriers: Named[]; entries: Entry[]; payments: Payment[] };
const empty: Ledger = { businesses: [], couriers: [], entries: [], payments: [] };
const money = (n: number) => '$' + Number(n || 0).toLocaleString('es-CO');
function today() {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function shifted(days: number) { const d = new Date(today() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
const input = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const button = 'min-h-11 rounded-lg bg-[#D82016] px-4 font-bold text-white disabled:opacity-50';

export default function VegaExpress() {
  const [ledger, setLedger] = useState<Ledger>(empty);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [courierName, setCourierName] = useState('');
  const [business, setBusiness] = useState('');
  const [courier, setCourier] = useState('');
  const [serviceDate, setServiceDate] = useState(today);
  const [quantity, setQuantity] = useState('1');
  const [fee, setFee] = useState('4000');
  const [payCourier, setPayCourier] = useState('');
  const [payDate, setPayDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [period, setPeriod] = useState('week');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filterBusiness, setFilterBusiness] = useState('');
  const [filterCourier, setFilterCourier] = useState('');

  async function request(body?: Record<string, unknown>) {
    const session = (await getSupabaseBrowserClient()?.auth.getSession())?.data.session;
    if (!session) throw new Error('Entra a Mi cuenta con tu correo autorizado y vuelve aquí.');
    const res = await fetch('/api/admin/vega-express', { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo completar la operación.');
    return data;
  }
  async function refresh() { const data = await request(); setLedger(data); setLoaded(true); }
  async function run(event: FormEvent, body?: Record<string, unknown>, after?: () => void) {
    event.preventDefault(); if (busy) return; setBusy(true); setMessage('');
    try { if (body) await request(body); await refresh(); if (body) { after?.(); setMessage('Guardado correctamente.'); } }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  }
  const now = today();
  const weekday = (new Date(now + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const start = period === 'today' ? now : period === 'week' ? shifted(-weekday) : period === 'month' ? now.slice(0, 7) + '-01' : period === 'custom' ? from : '';
  const end = period === 'custom' ? to : period === 'all' ? '' : now;
  const visible = ledger.entries.filter(e => (!start || e.service_date >= start) && (!end || e.service_date <= end) && (!filterBusiness || e.business_id === filterBusiness) && (!filterCourier || e.courier_id === filterCourier)).sort((a,b) => b.service_date.localeCompare(a.service_date));
  const totals = visible.reduce((s,e) => { const gross = e.quantity * e.unit_fee; const share = Math.round(gross * e.courier_bps / 10000); return { count: s.count + e.quantity, gross: s.gross + gross, courier: s.courier + share, company: s.company + gross - share }; }, { count: 0, gross: 0, courier: 0, company: 0 });
  const balance = (id: string) => ledger.entries.filter(e => e.courier_id === id).reduce((s,e) => s + e.quantity * e.unit_fee - Math.round(e.quantity * e.unit_fee * e.courier_bps / 10000), 0) - ledger.payments.filter(p => p.courier_id === id).reduce((s,p) => s + Number(p.amount), 0);
  const name = (list: Named[], id: string) => list.find(x => x.id === id)?.name || 'No disponible';
  const select = (list: Named[], value: string, change: (v: string) => void, placeholder: string) => <select className={input} value={value} onChange={e => change(e.target.value)} required><option value="">{placeholder}</option>{list.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>;
  return <AdminShell active="finanzas" title="Vega Express" description="Liquidador independiente de domicilios: 70 % para el domiciliario y 30 % para Vega Express.">
    <a href="/admin/finanzas" className="mb-4 inline-block font-bold text-[#D82016]">Volver a Finanzas</a>
    {!loaded && <form onSubmit={e => run(e)} className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border bg-white p-4"><a href="/mi-cuenta" className="font-bold underline">Entrar a Mi cuenta</a><button disabled={busy} className={button}>Abrir liquidador</button></form>}
    {message && <p role="status" className="my-3 rounded-lg border bg-white p-3 text-sm font-bold">{message}</p>}
    {loaded && <div className="grid gap-5">
      <section className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-bold">Periodo<select className={input} value={period} onChange={e => setPeriod(e.target.value)}><option value="today">Hoy</option><option value="week">Esta semana</option><option value="month">Este mes</option><option value="custom">Fechas personalizadas</option><option value="all">Todo</option></select></label>
        <label className="text-sm font-bold">Negocio<select className={input} value={filterBusiness} onChange={e => setFilterBusiness(e.target.value)}><option value="">Todos</option>{ledger.businesses.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="text-sm font-bold">Domiciliario<select className={input} value={filterCourier} onChange={e => setFilterCourier(e.target.value)}><option value="">Todos</option>{ledger.couriers.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        {period === 'custom' && <><label className="text-sm font-bold">Desde<input type="date" className={input} value={from} onChange={e => setFrom(e.target.value)}/></label><label className="text-sm font-bold">Hasta<input type="date" className={input} value={to} onChange={e => setTo(e.target.value)}/></label></>}
      </section>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Domicilios', String(totals.count)], ['Total domicilio', money(totals.gross)], ['Domiciliarios 70 %', money(totals.courier)], ['Vega Express 30 %', money(totals.company)]].map(([label,value]) => <article key={label} className="rounded-lg border bg-white p-4"><p className="text-xs font-bold uppercase text-slate-500">{label}</p><p className="mt-2 text-2xl font-black">{value}</p></article>)}</section>
      <section className="grid gap-4 rounded-lg border bg-white p-4 lg:grid-cols-2"><div><h2 className="font-black">Crear negocio</h2><form className="mt-2 flex gap-2" onSubmit={e => run(e, { action: 'business', name: businessName }, () => setBusinessName(''))}><input className={input} placeholder="Nombre del negocio" value={businessName} onChange={e => setBusinessName(e.target.value)} required/><button disabled={busy} className={button}>Crear</button></form></div>
      <div><h2 className="font-black">Crear domiciliario</h2><form className="mt-2 flex gap-2" onSubmit={e => run(e, { action: 'courier', name: courierName }, () => setCourierName(''))}><input className={input} placeholder="Nombre del domiciliario" value={courierName} onChange={e => setCourierName(e.target.value)} required/><button disabled={busy} className={button}>Crear</button></form></div></section>
      <section className="rounded-lg border bg-white p-4"><h2 className="text-lg font-black">Registrar domicilios</h2><form className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" onSubmit={e => run(e, { action: 'entry', requestId: crypto.randomUUID(), businessId: business, courierId: courier, date: serviceDate, quantity: Number(quantity), unitFee: Number(fee) })}>
        <label className="text-sm font-bold">Negocio{select(ledger.businesses,business,setBusiness,'Seleccionar negocio')}</label><label className="text-sm font-bold">Domiciliario{select(ledger.couriers,courier,setCourier,'Seleccionar domiciliario')}</label>
        <label className="text-sm font-bold">Fecha<input type="date" className={input} value={serviceDate} onChange={e => setServiceDate(e.target.value)} required/><span className="mt-1 flex gap-2">{[0,1,2].map((n) => <button key={n} type="button" onClick={() => setServiceDate(shifted(n))} className="rounded border px-2 py-1 text-xs">{['Hoy','Mañana','Pasado mañana'][n]}</button>)}</span></label>
        <label className="text-sm font-bold">Cantidad<input type="number" min="1" max="10000" className={input} value={quantity} onChange={e => setQuantity(e.target.value)} required/></label>
        <label className="text-sm font-bold">Tarifa por domicilio (COP)<input type="number" min="1" max="1000000" className={input} value={fee} onChange={e => setFee(e.target.value)} required/></label>
        <p className="self-center text-sm font-bold">Total {money(Number(quantity)*Number(fee))}</p><button disabled={busy || !business || !courier} className={button}>Guardar liquidación</button>
      </form></section>
      <section className="rounded-lg border bg-white p-4"><h2 className="text-lg font-black">Saldos por cobrar</h2><p className="text-sm text-slate-600">Saldo acumulado de todos los registros y abonos.</p><div className="mt-3 grid gap-2">{ledger.couriers.map(c => <div key={c.id} className="flex justify-between rounded border p-3"><b>{c.name}</b><b>{money(balance(c.id))}</b></div>)}</div>
        <form className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" onSubmit={e => run(e, { action: 'payment', requestId: crypto.randomUUID(), courierId: payCourier, date: payDate, amount: Number(amount), note }, () => { setAmount(''); setNote(''); })}>
          <label className="text-sm font-bold">Domiciliario{select(ledger.couriers,payCourier,setPayCourier,'Seleccionar')}</label><label className="text-sm font-bold">Fecha del abono<input type="date" className={input} value={payDate} onChange={e => setPayDate(e.target.value)} required/></label><label className="text-sm font-bold">Valor recibido<input type="number" min="1" className={input} value={amount} onChange={e => setAmount(e.target.value)} required/></label><label className="text-sm font-bold">Nota opcional<input className={input} maxLength={250} value={note} onChange={e => setNote(e.target.value)}/></label><button disabled={busy || !payCourier} className={button}>Registrar abono</button>
        </form>
      </section>
      <section className="overflow-x-auto rounded-lg border bg-white p-4"><h2 className="mb-3 text-lg font-black">Liquidaciones del periodo</h2><table className="w-full text-left text-sm"><thead><tr>{['Fecha','Negocio','Domiciliario','Cantidad','Total','70 %','30 %'].map(t => <th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{visible.map(e => { const gross = e.quantity*e.unit_fee; const share = Math.round(gross*e.courier_bps/10000); return <tr key={e.id} className="border-t">{[e.service_date,name(ledger.businesses,e.business_id),name(ledger.couriers,e.courier_id),e.quantity,money(gross),money(share),money(gross-share)].map((v,i) => <td key={i} className="p-2">{v}</td>)}</tr>; })}</tbody></table>{!visible.length && <p className="p-3 text-slate-500">No hay liquidaciones para este filtro.</p>}</section>
      <section className="rounded-lg border bg-white p-4"><h2 className="font-black">Historial de abonos</h2>{[...ledger.payments].sort((a,b) => b.payment_date.localeCompare(a.payment_date)).filter(p => !filterCourier || p.courier_id === filterCourier).map(p => <p key={p.id} className="mt-2 border-t pt-2 text-sm">{p.payment_date} · {name(ledger.couriers,p.courier_id)} · {money(p.amount)} {p.note}</p>)}</section>
    </div>}
  </AdminShell>;
}
