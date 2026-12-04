// ─── GST Tax Invoice Generator (Print-Ready HTML / PDF via Browser Print) ───
// Authenticated user fetches a formal 18% GST Tax Invoice (SAC 998314) for any
// of their own PAID Razorpay orders stored in SQLite WAL.

import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { getAppDb } from '@/lib/db/sqlite';
import { MI007_PLANS, PaidPlanId, StoredPaymentOrder } from '@/lib/auth/serverSubscriptionStore';

export const dynamic = 'force-dynamic';

function esc(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function GET(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }

  const orderId = request.nextUrl.searchParams.get('orderId')?.trim();
  if (!orderId) {
    return NextResponse.json({ success: false, error: 'Missing orderId parameter' }, { status: 400 });
  }

  const row = getAppDb()
    .prepare(`SELECT user_id, data_json FROM payment_orders WHERE order_id = ? LIMIT 1`)
    .get(orderId);

  if (!row) {
    return NextResponse.json({ success: false, error: 'Invoice not found' }, { status: 404 });
  }

  if (String(row.user_id) !== user.id) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  const order = JSON.parse(String(row.data_json)) as StoredPaymentOrder;
  if (order.status !== 'PAID') {
    return NextResponse.json({ success: false, error: 'Invoice is only available for PAID orders' }, { status: 400 });
  }

  const totalInr = Math.round(order.amountPaise / 100);
  const taxableValue = +(totalInr / 1.18).toFixed(2);
  const gstTotal = +(totalInr - taxableValue).toFixed(2);
  const cgst = +(gstTotal / 2).toFixed(2);
  const sgst = +(gstTotal - cgst).toFixed(2);
  const plan = MI007_PLANS[order.planId as PaidPlanId];
  const invoiceNo = `MI007-${order.receipt || order.orderId.slice(-8).toUpperCase()}`;
  const paidDate = new Date(order.paidAt || order.createdAt).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice ${esc(invoiceNo)} — Market Intelligence - 007</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 32px; }
    .sheet { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 36px; box-shadow: 0 10px 30px rgba(15,23,42,0.06); }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #059669; padding-bottom: 20px; margin-bottom: 24px; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: 0.04em; }
    .brand span { color: #059669; }
    .meta { text-align: right; font-size: 13px; color: #475569; line-height: 1.6; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px; font-size: 13px; line-height: 1.6; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th { text-align: left; background: #f1f5f9; padding: 10px 12px; border-bottom: 1px solid #cbd5e1; }
    td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total-row td { font-weight: 800; font-size: 15px; background: #ecfdf5; border-top: 2px solid #059669; }
    .foot { margin-top: 28px; font-size: 11.5px; color: #64748b; display: flex; justify-content: space-between; align-items: center; }
    .print-btn { background: #059669; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; box-shadow: none; } .print-btn { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <div class="brand">MARKET INTELLIGENCE <span>- 007</span></div>
        <div style="font-size:12px;color:#475569;margin-top:4px;">Synthetix Analytics · Institutional SaaS Platform</div>
      </div>
      <div class="meta">
        <div><strong>TAX INVOICE (GST)</strong></div>
        <div>Invoice #: ${esc(invoiceNo)}</div>
        <div>Date: ${esc(paidDate)}</div>
        <div>SAC Code: 998314</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Billed To</div>
        <div><strong>${esc(user.name)}</strong></div>
        <div>${esc(user.email)}</div>
        ${user.phone ? `<div>${esc(user.phone)}</div>` : ''}
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Payment Reference</div>
        <div>Razorpay Order: ${esc(order.orderId)}</div>
        <div>Payment ID: ${esc(order.paymentId || 'Verified')}</div>
        <div>Status: <strong style="color:#059669;">PAID</strong></div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>Cycle</th>
          <th class="num">Amount (INR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${esc(plan?.name || order.planId)} Subscription</td>
          <td>${esc(order.billingCycle)}</td>
          <td class="num">₹${taxableValue.toFixed(2)}</td>
        </tr>
        <tr>
          <td colspan="2">CGST (9%)</td>
          <td class="num">₹${cgst.toFixed(2)}</td>
        </tr>
        <tr>
          <td colspan="2">SGST (9%)</td>
          <td class="num">₹${sgst.toFixed(2)}</td>
        </tr>
        <tr class="total-row">
          <td colspan="2">Total Paid (Inclusive of 18% GST)</td>
          <td class="num">₹${totalInr.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <div class="foot">
      <span>Computer-generated GST invoice · marketintelligence-007.com</span>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
