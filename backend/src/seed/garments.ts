import { daysAgo, type Add } from './index';

export function seedGarments(add: Add) {
  const buyers = ['H&M Sourcing', 'Zara Inditex', 'Target USA', 'Nordstrom'];
  buyers.forEach((name, i) => add('customers', { name, contact_person: ['Elin Berg', 'Marta Ruiz', 'Josh Cole', 'Dana Lee'][i], email: `sourcing${i + 1}@example.com` }));

  const suppliers = ['Square Textiles', 'Envoy Trims', 'Coats Thread BD'];
  suppliers.forEach((name) => add('suppliers', { name, phone: '02-9881200' }));

  const materials: [string, string, string, number, number][] = [
    ['Cotton single jersey 160 gsm', 'Fabric', 'kg', 2500, 1500], ['Stretch denim 10 oz', 'Fabric', 'm', 4000, 2000],
    ['Brushed fleece 280 gsm', 'Fabric', 'kg', 900, 1200], ['Spun polyester thread', 'Thread', 'cone', 600, 200],
    ['Metal zipper 20 cm', 'Trims', 'pcs', 9000, 5000], ['Export carton 5 ply', 'Packaging', 'pcs', 700, 800],
  ];
  const codes = materials.map(([name, category, unit, opening_qty, reorder_level]) =>
    add('materials', { name, category, unit, opening_qty, reorder_level }).code as string);

  const staff: [string, string, string, number][] = [
    ['Tanvir Alam', 'Merchandising', 'Merchandiser', 520], ['Shirin Akter', 'Sewing', 'Line supervisor', 310],
    ['Habib Ullah', 'Cutting', 'Cutting master', 340], ['Rina Das', 'Quality', 'QC inspector', 270],
    ['Mamun Sarkar', 'Commercial', 'Commercial officer', 380], ['Parvin Sultana', 'Finishing', 'Finishing in-charge', 290],
  ];
  staff.forEach(([name, department, designation, salary]) => add('employees', { name, department, designation, salary }));
  for (let d = 6; d >= 0; d--) {
    staff.forEach(([employee], i) => add('attendance', { date: daysAgo(d), employee, shift: 'General', status: (i * 3 + d) % 13 === 0 ? 'Absent' : 'Present', overtime_hours: i % 2 ? 2 : 0 }));
  }

  // [buyer, style, item, qty, price, placed days ago, ship in days, share completed]
  const orders: [number, string, string, number, number, number, number, number][] = [
    [0, 'HM-9982', 'Men crewneck T-shirt', 12000, 2.85, 55, -8, 1],
    [1, 'ZR-4410', 'Women slim denim jacket', 6000, 8.5, 42, 6, 0.8],
    [2, 'TG-1029', 'Kids fleece hoodie', 9000, 5.2, 33, 18, 0.55],
    [3, 'NS-7731', 'Men pique polo', 7500, 4.1, 24, -1, 0.35],
    [0, 'HM-9990', 'Women jogger pant', 10000, 3.9, 12, 40, 0.1],
    [1, 'ZR-4502', 'Linen shorts set', 5000, 6.3, 3, 60, 0],
  ];
  const lines = ['Line 1', 'Line 2', 'Line 3', 'Line 4', 'Line 5', 'Line 6'];

  orders.forEach(([buyer, style_no, item, quantity, unit_price, placed, shipIn, done], i) => {
    const customer = buyers[buyer];
    const order = add('orders', {
      date: daysAgo(placed), customer, style_no, item, quantity, unit_price, ship_date: daysAgo(-shipIn),
      status: done === 1 ? 'Completed' : done > 0 ? 'In production' : 'Confirmed',
    });
    const order_no = order.order_no as string;
    add('samples', { date: daysAgo(Math.max(placed - 2, 0)), order_no, type: 'Pre-production', status: done > 0 ? 'Approved' : 'Sent', sent_on: daysAgo(Math.max(placed - 4, 0)) });
    add('costings', { date: daysAgo(Math.max(placed - 1, 0)), order_no, fabric: unit_price * 0.48, trims: unit_price * 0.12, cm: unit_price * 0.18, overhead: unit_price * 0.07 });
    add('purchase_orders', { date: daysAgo(placed), supplier: suppliers[i % 3], material: codes[i % codes.length], order_no, quantity: 800 + i * 100, rate: 4.2 + i * 0.3, status: placed > 5 ? 'Received' : 'Approved' });
    add('material_issues', { date: daysAgo(Math.max(placed - 3, 0)), material: codes[i % codes.length], order_no, quantity: 300 + i * 40, issued_to: 'Cutting section' });
    add('plans', { date: daysAgo(placed), order_no, line: lines[i], start_date: daysAgo(Math.max(placed - 6, 0)), end_date: daysAgo(-shipIn + 4), daily_target: 600, status: done === 1 ? 'Done' : done > 0 ? 'Running' : 'Planned' });
    add('letters_of_credit', { lc_no: `LC-2026-${4100 + i}`, date: daysAgo(placed), order_no, bank: ['HSBC', 'Standard Chartered', 'BRAC Bank'][i % 3], value: quantity * unit_price, expiry_date: daysAgo(-shipIn - 30), status: done === 1 ? 'Realised' : 'Accepted' });
    if (!done) return;

    // Spread production over recent days so the trend chart has a shape.
    const cut = Math.round(quantity * done);
    const sewn = done === 1 ? cut : Math.round(cut * 0.9);
    const packed = done === 1 ? sewn : Math.round(sewn * 0.85);
    const runs = 6;
    for (let r = 0; r < runs; r++) {
      const date = daysAgo((runs - 1 - r) * 2 + (i % 2));
      const share = (total: number) => (r === runs - 1 ? total - Math.floor(total / runs) * (runs - 1) : Math.floor(total / runs));
      add('cutting', { date, order_no, quantity: share(cut), fabric_used_kg: Math.round(share(cut) * 0.22), wastage_pct: 3 + (r % 3) });
      add('sewing', { date, order_no, line: lines[i], quantity: share(sewn), operators: 38 + i, hours: 10, smv: [8.5, 22, 16, 11, 12][i] });
      add('finishing', { date, order_no, quantity: share(packed), cartons: Math.ceil(share(packed) / 40) });
      add('inspections', { date, order_no, stage: r % 2 ? 'End line' : 'Inline sewing', checked: 200, defects: 3 + ((r + i) % 6), inspector: 'Rina Das', result: r === runs - 1 && i === 3 ? 'Pending' : 'Passed' });
    }
    add('print_embroidery', { date: daysAgo(i + 2), order_no, process: i % 2 ? 'Embroidery' : 'Screen print', quantity: Math.round(cut * 0.6), rejected: 12 + i, status: done === 1 ? 'Returned' : 'In process' });

    if (done >= 0.8) {
      const shipped = done === 1 ? packed : Math.round(packed * 0.6);
      add('shipments', { date: daysAgo(4 + i), order_no, quantity: shipped, mode: 'Sea', bl_no: `MAEU${778100 + i}`, destination: ['Hamburg', 'Barcelona', 'Long Beach', 'Seattle'][buyer], status: done === 1 ? 'Delivered' : 'Shipped' });
      const amount = Math.round(shipped * unit_price * 100) / 100;
      const inv = add('invoices', { date: daysAgo(4 + i), customer, order_no, amount, due_date: daysAgo(done === 1 ? -20 : 1), status: 'Issued' });
      if (done === 1) add('payments', { date: daysAgo(1), direction: 'Received', party: customer, invoice_no: inv.invoice_no, amount: Math.round(amount * 0.7), method: 'Letter of credit' });
    }
  });

  add('payments', { date: daysAgo(6), direction: 'Paid out', party: suppliers[0], amount: 7400, method: 'Bank transfer' });
  add('payments', { date: daysAgo(13), direction: 'Paid out', party: suppliers[1], amount: 3150, method: 'Letter of credit' });

  const costs: [string, number, string][] = [['Wages', 24500, 'Approved'], ['Utilities', 6200, 'Approved'], ['Freight', 8900, 'Approved'], ['Compliance', 1800, 'Pending'], ['Maintenance', 2400, 'Approved']];
  costs.forEach(([category, amount, status], i) => add('expenses', { date: daysAgo(i * 5 + 2), category, amount, method: 'Bank transfer', status }));
}
