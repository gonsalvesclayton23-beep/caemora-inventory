import { getSettings, referenceData } from '@/lib/data';
import { monthStart, UK_TZ } from '@/lib/tz';
import { createClient } from '@/lib/supabase/server';
import { purchaseVendors } from '@/lib/suppliers';
import { nextBoxNo } from '@/lib/boxflow';
import PurchaseForm from './PurchaseForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New purchase' };

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<{ shipment?: string; vendor?: string }> }) {
  const { shipment: shipmentParam, vendor: vendorParam } = await searchParams;
  const [{ companies, vendors, periods }, thresholds] = await Promise.all([referenceData(), getSettings()]);
  const supabase = await createClient();
  const { data: shipments } = await supabase.from('shipments')
    .select('id, company_code, box_no, amazon_shipment_id, tracking_no, created_on')
    .eq('status', 'in_transit').order('id', { ascending: false }).limit(100);
  // SHP-06 AC2: arriving from a shipment's page preselects it (even if it is no longer in transit)
  let chosen = shipmentParam ? (shipments ?? []).find((s) => String(s.id) === shipmentParam) : undefined;
  if (shipmentParam && !chosen) {
    const { data } = await supabase.from('shipments').select('id, company_code, box_no, amazon_shipment_id, tracking_no, created_on')
      .eq('id', Number(shipmentParam)).maybeSingle();
    if (data) { chosen = data; (shipments ?? []).unshift(data); }
  }

  // PUR-09 AC1: the next box number for each company
  const { data: allBoxes } = await supabase.from('shipments').select('company_code, box_no').not('box_no', 'is', null).limit(20000);
  const nextBoxNos = Object.fromEntries(companies.map((c) => [c.code, nextBoxNo((allBoxes ?? []).filter((b) => b.company_code === c.code).map((b) => b.box_no))]));

  // SUP-13 AC5: couriers deliver the goods, they don't sell them; arriving from a supplier's page chooses that supplier
  const sellers = purchaseVendors(vendors);

  // current month first, plus any open months; settled months are listed so admins can add to them
  const current = monthStart(new Date());
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const months = periods.some((p) => p.month === current) ? periods : [{ month: current, status: 'open' as const }, ...periods];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">New purchase</h1>
      <p className="text-sm text-slate-500">One box at a time: who it is from, the box, then the products in it. Saving opens the box.</p>
      <PurchaseForm
        companies={companies}
        vendors={sellers}
        initialVendorId={sellers.some((v) => String(v.id) === vendorParam) ? Number(vendorParam) : undefined}
        months={months}
        defaultMonth={current}
        today={today}
        thresholds={thresholds}
        nextBoxNos={nextBoxNos}
        initialShipment={chosen ? { id: chosen.id, company_code: chosen.company_code } : undefined}
        shipments={(shipments ?? []).map((s) => ({
          id: s.id, company_code: s.company_code,
          label: [s.company_code, s.amazon_shipment_id, s.box_no && `Box ${s.box_no}`, s.tracking_no].filter(Boolean).join(' · '),
        }))}
      />
    </div>
  );
}
