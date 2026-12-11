import { daysAgo, type Add } from './index';

export function seedSteel(add: Add) {
  const suppliers = ['Metal Recyclers Corp', 'Apex Scrap Suppliers', 'Alpha Alloys', 'Chittagong Ship Breakers'];
  suppliers.forEach((name, i) => add('suppliers', { name, contact_person: ['Jamal Uddin', 'Milon Das', 'Rahim Mia', 'Sujon Roy'][i], phone: `01711-55${i}210` }));

  const customers = ['Metro Infrastructures', 'Bengal Housing Ltd', 'Apex Bridges', 'Padma Constructions'];
  customers.forEach((name, i) => add('customers', { name, contact_person: ['Arif Khan', 'Lubna Haq', 'Peter Gomes', 'Sadia Noor'][i], phone: `01819-33${i}455`, credit_limit: 5_000_000 }));

  const staff: [string, string, string, number][] = [
    ['Kabir Ahmed', 'Furnace', 'Furnace master', 52000], ['Zahirul Haque', 'Furnace', 'Melter', 34000],
    ['Ataur Rahman', 'Casting', 'CCM operator', 31000], ['Masum Billah', 'Stores', 'Weighbridge operator', 24000],
    ['Shahana Begum', 'Quality', 'Lab chemist', 42000], ['Delwar Hossain', 'Rolling mill', 'Mill foreman', 45000],
  ];
  staff.forEach(([name, department, designation, salary]) => add('employees', { name, department, designation, salary }));
  for (let d = 6; d >= 0; d--) {
    staff.forEach(([employee], i) => add('attendance', { date: daysAgo(d), employee, shift: 'General', status: (i + d) % 11 === 0 ? 'Leave' : 'Present' }));
  }

  const grades = ['HMS 1', 'HMS 2', 'Shredded', 'Plate cutting'];
  // Scrap arrives every third day, comfortably ahead of the furnaces.
  for (let d = 48, i = 0; d >= 1; d -= 3, i++) {
    const supplier = suppliers[i % suppliers.length];
    const qty = 66_000 + (i % 4) * 3_000;
    const rate = 52 + (i % 3);
    const po = add('purchase_orders', { date: daysAgo(d + 2), supplier, material: grades[i % 4], quantity_kg: qty, rate, status: 'Approved' });
    const ticket = add('weighbridge', { date: daysAgo(d), direction: 'Inward', vehicle_no: `DHK-TA-${1100 + i * 7}`, party: supplier, gross_kg: qty + 9500, tare_kg: 9500 });
    add('scrap_receipts', { date: daysAgo(d), supplier, po_no: po.po_no, ticket_no: ticket.ticket_no, category: grades[i % 4], net_kg: qty, rate, yard_bay: ['Bay A', 'Bay B', 'Bay C'][i % 3] });
  }
  add('purchase_orders', { date: daysAgo(1), supplier: suppliers[1], material: 'Ferro alloys', quantity_kg: 4000, rate: 145, status: 'Draft' });

  const sizes = ['10MM', '12MM', '16MM', '20MM'];
  for (let d = 44, i = 0; d >= 0; d--, i++) {
    const scrap = 20_000 + (i % 5) * 600;
    const liquid = Math.round(scrap * (0.89 + (i % 4) * 0.006));
    const heat = add('heats', {
      date: daysAgo(d), furnace: i % 2 ? 'Furnace 2' : 'Furnace 1', shift: 'ABC'[i % 3], scrap_kg: scrap, liquid_kg: liquid,
      power_kwh: Math.round((liquid / 1000) * (595 + (i % 6) * 7)), tap_temp_c: 1540 + (i % 7) * 5, runtime_min: 50 + (i % 6),
      furnace_master: ['Kabir Ahmed', 'Zahirul Haque'][i % 2],
    });
    const billet = Math.round(liquid * 0.965);
    add('billets', { date: daysAgo(d), heat_no: heat.heat_no, section: i % 3 ? '100x100 mm' : '130x130 mm', output_kg: billet });
    const rolled = Math.round(billet * 0.93);
    add('rolling', { date: daysAgo(d), shift: 'ABC'[i % 3], rod_size: sizes[i % 4], billet_kg: rolled, rod_kg: Math.round(rolled * (0.953 + (i % 3) * 0.004)) });
    const failed = i === 31;
    add('quality', {
      date: daysAgo(d), heat_no: heat.heat_no, c_pct: failed ? 0.33 : 0.21 + (i % 4) * 0.008, mn_pct: 0.72 + (i % 5) * 0.02,
      si_pct: 0.21, s_pct: 0.034, p_pct: 0.031, yield_mpa: failed ? 468 : 520 + (i % 6) * 6, tensile_mpa: 640, elongation_pct: 17,
      result: d === 0 ? 'Pending' : failed ? 'Rejected' : 'Passed',
    });
    add('utilities', { date: daysAgo(d), power_kwh: 15_800 + (i % 7) * 240, gas_nm3: 2100 + (i % 5) * 40, peak_kva: 3350 + (i % 4) * 60, cost: 158_000 + (i % 7) * 2400 });
  }

  for (let i = 0; i < 11; i++) {
    const d = 38 - i * 3.5;
    const date = daysAgo(Math.round(d));
    const customer = customers[i % customers.length];
    const rod_size = sizes[i % 4];
    const quantity = 14_000 + (i % 3) * 3_000;
    const rate = 88 + (i % 4);
    // Only confirm and ship what the mill has already rolled.
    const order = add('sales_orders', { date, customer, rod_size, quantity_kg: quantity, rate, deliver_by: daysAgo(Math.round(d) - 7), status: i === 10 ? 'Draft' : 'Confirmed' });
    if (i >= 9) continue;
    const shipped = i === 8 ? Math.round(quantity / 2) : quantity;
    const shipDate = daysAgo(Math.max(Math.round(d) - 3, 0));
    const vehicle = `DHK-U-${2000 + i * 13}`;
    try {
      add('dispatches', { date: shipDate, order_no: order.order_no, quantity_kg: shipped, vehicle_no: vehicle, driver: ['Jamal', 'Milon', 'Rahim'][i % 3], status: i >= 7 ? 'In transit' : 'Delivered' });
    } catch {
      continue; // not enough stock of this size yet
    }
    add('weighbridge', { date: shipDate, direction: 'Outward', vehicle_no: vehicle, party: customer, gross_kg: shipped + 9000, tare_kg: 9000 });
    const amount = shipped * rate;
    const invoice = add('invoices', { date: shipDate, customer, order_no: order.order_no, amount, due_date: daysAgo(Math.max(Math.round(d) - 3, 0) - 15), status: 'Issued' });
    if (i < 6) {
      add('payments', { date: daysAgo(Math.max(Math.round(d) - 9, 0)), direction: 'Received', party: customer, invoice_no: invoice.invoice_no, amount: i === 5 ? Math.round(amount / 2) : amount, method: 'Bank transfer' });
    }
  }

  [3, 9, 17, 26].forEach((d, i) => add('payments', { date: daysAgo(d), direction: 'Paid out', party: suppliers[i], amount: 1_850_000 + i * 240_000, method: 'Bank transfer' }));

  const stops: [number, string, string, number, string, string, string][] = [
    [21, 'Casting', 'Electrical', 45, 'Mould stirrer sensor failed', 'Sensor replaced', 'Resolved'],
    [12, 'Rolling mill', 'Roll change', 90, 'Changeover to 16MM guide rolls', 'Sizing blocks replaced', 'Resolved'],
    [5, 'Furnace', 'Mechanical', 30, 'Ladle slide gate misaligned', 'Cylinder guides re-aligned', 'Resolved'],
    [0, 'Utilities', 'Power cut', 25, 'Grid voltage dip', '', 'Open'],
  ];
  stops.forEach(([d, area, category, minutes, cause, action, status]) => add('downtime', { date: daysAgo(d), area, category, minutes, cause, action, status }));

  const costs: [string, number, string][] = [['Power', 1_240_000, 'Approved'], ['Wages', 890_000, 'Approved'], ['Maintenance', 215_000, 'Approved'], ['Transport', 164_000, 'Approved'], ['Consumables', 98_000, 'Pending'], ['Administration', 55_000, 'Pending']];
  costs.forEach(([category, amount, status], i) => add('expenses', { date: daysAgo(i * 6 + 1), category, amount, method: 'Bank transfer', status }));
}
