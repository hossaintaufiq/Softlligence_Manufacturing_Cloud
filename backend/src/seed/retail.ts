import { daysAgo, type Add } from './index';

export function seedRetail(add: Add) {
  const catalogue: [string, string, number, number, number, number][] = [
    // name, category, cost, price, opening stock, reorder level
    ['Safety helmet, yellow', 'Safety', 320, 450, 220, 40], ['Welding gloves', 'Safety', 210, 320, 180, 40],
    ['Cutting discs 4 inch, pack of 25', 'Hardware', 540, 760, 90, 20], ['LED bulb 12 W', 'Electrical', 95, 160, 400, 80],
    ['Extension cord 5 m', 'Electrical', 280, 420, 70, 25], ['Detergent powder 1 kg', 'Household', 135, 175, 260, 60],
    ['Rice 5 kg', 'Grocery', 390, 465, 150, 40], ['Soybean oil 2 L', 'Grocery', 305, 355, 55, 50],
    ['A4 paper ream', 'Stationery', 410, 520, 60, 20], ['Measuring tape 5 m', 'Hardware', 90, 150, 35, 30],
  ];
  const skus = catalogue.map(([name, category, cost, price, opening_qty, reorder_level]) =>
    add('products', { name, category, cost, price, opening_qty, reorder_level }).sku as string);

  const suppliers = ['Dhaka Wholesale House', 'BuildMart Distributors', 'FreshLine Foods'];
  suppliers.forEach((name) => add('suppliers', { name, phone: '01911-220045' }));
  const customers = ['Rahim Traders', 'Green Engineering Works', 'City Builders'];
  customers.forEach((name, i) => add('customers', { name, phone: `01711-2233${40 + i}`, credit_limit: 100000 }));

  const staff: [string, string, string, number][] = [
    ['Imran Hossain', 'Counter', 'Cashier', 18000], ['Mitu Rahman', 'Stockroom', 'Stock keeper', 20000],
    ['Sohel Rana', 'Delivery', 'Rider', 16000], ['Claire Adams', 'Management', 'Proprietor', 60000],
  ];
  staff.forEach(([name, department, designation, salary]) => add('employees', { name, department, designation, salary }));
  for (let d = 6; d >= 0; d--) staff.forEach(([employee]) => add('attendance', { date: daysAgo(d), employee, shift: 'General', status: 'Present' }));

  for (let i = 0; i < 8; i++) {
    const p = (i * 3) % catalogue.length;
    add('purchases', { date: daysAgo(30 - i * 4), supplier: suppliers[i % 3], product: skus[p], quantity: 40 + i * 5, rate: catalogue[p][2], status: i === 7 ? 'Ordered' : 'Received' });
  }

  const receipts: { invoice_no: string; sku: string; price: number }[] = [];
  for (let d = 29; d >= 0; d--) {
    const count = 3 + (d % 3);
    for (let s = 0; s < count; s++) {
      const a = (d + s * 3) % catalogue.length;
      const b = (d * 2 + s + 5) % catalogue.length;
      const items = [{ sku: skus[a], qty: 1 + ((d + s) % 3) }];
      if (b !== a && s % 2) items.push({ sku: skus[b], qty: 1 });
      try {
        const sale = add('sales', { date: daysAgo(d), customer: s === 0 ? customers[d % 3] : 'Walk-in', items, payment_mode: ['Cash', 'Mobile banking', 'Card'][s % 3], status: 'Paid' });
        receipts.push({ invoice_no: sale.invoice_no, sku: skus[a], price: catalogue[a][3] });
      } catch {
        // that product has sold out, which is a realistic state to show
      }
    }
  }

  const recent = receipts.slice(-6);
  recent.slice(0, 3).forEach((r, i) => add('deliveries', { date: daysAgo(i), invoice_no: r.invoice_no, rider: 'Sohel Rana', address: ['House 12, Road 5, Dhanmondi', 'Plot 7, Tongi industrial area', '44 Station Road, Uttara'][i], status: ['Packing', 'On the way', 'Delivered'][i] }));
  add('returns', { date: daysAgo(1), invoice_no: recent[4].invoice_no, product: recent[4].sku, quantity: 1, refund: recent[4].price, restock: 'Return to shelf', reason: 'Wrong item picked', status: 'Requested' });

  add('campaigns', { name: 'Winter hardware week', date: daysAgo(3), end_date: daysAgo(-4), channel: 'SMS', discount_pct: 10, budget: 15000, status: 'Live' });
  add('campaigns', { name: 'New year household offer', date: daysAgo(-20), end_date: daysAgo(-30), channel: 'Social media', discount_pct: 8, budget: 22000, status: 'Planned' });
  add('reviews', { date: daysAgo(2), customer: 'Nusrat J.', rating: 5, comment: 'Delivered the same afternoon.', status: 'New' });
  add('reviews', { date: daysAgo(9), customer: 'Rahim Traders', rating: 4, comment: 'Good prices, billing was slow.', reply: 'We have added a second counter.', status: 'Replied' });

  const inv = add('invoices', { date: daysAgo(20), customer: 'City Builders', amount: 48500, due_date: daysAgo(5), status: 'Issued' });
  add('payments', { date: daysAgo(8), direction: 'Received', party: 'City Builders', invoice_no: inv.invoice_no, amount: 20000, method: 'Cheque' });

  add('payments', { date: daysAgo(7), direction: 'Paid out', party: suppliers[0], amount: 38500, method: 'Bank transfer' });
  add('payments', { date: daysAgo(15), direction: 'Paid out', party: suppliers[2], amount: 21200, method: 'Cash' });

  const costs: [string, number][] = [['Rent', 35000], ['Wages', 54000], ['Utilities', 7800], ['Transport', 4200], ['Marketing', 6000]];
  costs.forEach(([category, amount], i) => add('expenses', { date: daysAgo(i * 4 + 1), category, amount, method: 'Cash', status: i === 4 ? 'Pending' : 'Approved' }));
}
