"use client";

import React from "react";
import { formatCurrency, formatDate, numberToWordsPKR } from "@/lib/utils";
import { calculateConsignmentFinancials } from "@/lib/accounting-math";

interface BiltySalesTaxInvoiceProps {
  bilty: any;
}

export function BiltySalesTaxInvoice({ bilty }: BiltySalesTaxInvoiceProps) {
  if (!bilty) return null;

  const biltyNumber = bilty.biltyNumber || bilty.manualBiltyNumber || "PENDING";
  const taxInvoiceNo =
    bilty.salesTaxBillNumber ||
    bilty.salesTaxInvoiceNumber ||
    bilty.invoiceNumber ||
    `STI-${String(biltyNumber).replace(/^(BLT-|B-)/i, "")}`;
  const invoiceDate = bilty.bookingDate
    ? formatDate(bilty.bookingDate)
    : bilty.date
    ? formatDate(bilty.date)
    : formatDate(new Date());

  const isReceiver =
    bilty.billTo === "Receiver" ||
    bilty.billTo === "Consignee" ||
    (!bilty.billTo && (bilty.freightAsPer === "To Pay" || bilty.paymentMode === "To Pay"));

  const buyerName = isReceiver
    ? bilty.receiverName || "Receiver"
    : bilty.senderName || bilty.customer?.name || "Sender";

  const buyerAddress = isReceiver
    ? bilty.receiverAddress || `${bilty.destination || "Lahore"}, Pakistan`
    : bilty.senderAddress || `${bilty.origin || "Karachi"}, Pakistan`;

  const buyerPhone = isReceiver ? bilty.receiverPhone || "" : bilty.senderPhone || "";
  const buyerNtn =
    (isReceiver ? bilty.receiverNtn : bilty.customer?.ntn || bilty.senderNtn) ||
    "Unregistered / Final Consumer";

  const breakdown = bilty.additionalChargesBreakdown || {};
  const labour = parseFloat(breakdown.labour) || parseFloat(bilty.labourCharges) || 0;
  const lifterCrane = parseFloat(breakdown.lifterCrane) || 0;
  const pickupLocal = parseFloat(breakdown.pickupLocal) || 0;
  const deliveryLocal = parseFloat(breakdown.deliveryLocal) || 0;
  const godownStorage = parseFloat(breakdown.godownStorage) || 0;
  const otherCharges = parseFloat(breakdown.other) || parseFloat(bilty.otherCharges) || 0;

  const initialFreight =
    parseFloat(bilty.freightAmount !== undefined ? bilty.freightAmount : bilty.freight) || 0;
  const totalAdditional =
    labour + lifterCrane + pickupLocal + deliveryLocal + godownStorage + otherCharges > 0
      ? labour + lifterCrane + pickupLocal + deliveryLocal + godownStorage + otherCharges
      : parseFloat(bilty.additionalCharges) || 0;

  const discount = parseFloat(bilty.discount) || 0;
  const taxAuthority = bilty.taxAuthority || "PRA";

  const salesTaxRate =
    bilty.salesTaxEnabled === false
      ? 0
      : bilty.salesTaxRate !== undefined
      ? Number(bilty.salesTaxRate)
      : 15;
  const incomeTaxRate =
    bilty.incomeTaxRate !== undefined
      ? Number(bilty.incomeTaxRate)
      : bilty.incomeTaxEnabled
      ? 6
      : 0;

  const fin = calculateConsignmentFinancials({
    freight: initialFreight,
    additionalCharges: totalAdditional,
    discount,
    salesTaxRate,
    incomeTaxRate,
    paidAmount: parseFloat(bilty.paidAmount) || 0,
  });

  const taxableValue = fin.subTotal;
  const salesTaxAmount =
    bilty.salesTax !== undefined && bilty.salesTaxAmount === undefined
      ? Number(bilty.salesTax)
      : fin.salesTaxAmount;
  const incomeTaxAmount =
    bilty.incomeTax !== undefined && bilty.incomeTaxAmount === undefined
      ? Number(bilty.incomeTax)
      : fin.incomeTaxAmount;

  const grandTotal = taxableValue + salesTaxAmount + incomeTaxAmount;
  const amountInWords = numberToWordsPKR(grandTotal);

  return (
    <div
      id="printable-sales-tax-invoice"
      data-print-target="true"
      className="printable-document bg-white text-slate-900 font-sans text-xs selection:bg-red-100 max-w-4xl mx-auto print:max-w-none print:w-full"
    >
      <div className="p-6 border border-slate-300 rounded-xl print:border-none print:p-0 space-y-4 shadow-sm print:shadow-none bg-white">
        {/* Header Block */}
        <div className="border-b-2 border-slate-900 pb-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xl sm:text-2xl font-black uppercase tracking-tight text-slate-950">
                  SUPER PAK DATA WALE GOODS TRANSPORT CO.
                </span>
                <span className="text-[10px] font-black bg-red-700 text-white px-1.5 py-0.5 rounded tracking-wide">
                  REG.
                </span>
              </div>
              <p className="text-[11px] font-semibold text-slate-700">
                Nationwide Inter-City Heavy Freight, Container &amp; Logistics Network
              </p>
              <p className="text-[10px] text-slate-600 leading-snug">
                <span className="font-bold text-slate-800">Head Office:</span> Plot # 9, Gate No 1, Street No 4, Truck Stand Hawksbay Road, Karachi.
                <span className="mx-2 text-slate-400">|</span>
                <span className="font-bold text-slate-800">Phone:</span> 021-32351333, 0300-2024433
              </p>
            </div>

            <div className="text-right sm:text-right shrink-0">
              <div className="inline-block bg-slate-900 text-white font-black text-xs uppercase px-3 py-1 rounded tracking-wider shadow-sm">
                SALES TAX INVOICE
              </div>
              <p className="text-[9px] font-semibold text-slate-600 uppercase tracking-wide mt-1">
                Provincial Services Sales Tax ({taxAuthority})
              </p>
              <p className="text-[9px] text-slate-500">
                NTN: 4774077-5 &bull; Active Taxpayer
              </p>
            </div>
          </div>
        </div>

        {/* Complete Reference Metadata Grid (PDF Page 10 Spec) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[10px]">
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">Invoice Type</span>
            <span className="font-black text-slate-900">Sales Tax Invoice ({taxAuthority})</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">Bill / ST Invoice #</span>
            <span className="font-mono font-black text-red-700">{taxInvoiceNo}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">Reference / Bilty #</span>
            <span className="font-mono font-black text-slate-900">{biltyNumber}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">Date of Issue</span>
            <span className="text-slate-900 font-bold">{invoiceDate}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">Service Type</span>
            <span className="font-bold text-slate-900">{bilty.consignmentType || "Inter-City Freight"}</span>
          </div>

          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">PO #</span>
            <span className="font-mono font-bold text-slate-800">{bilty.poNumber || bilty.orderNumber || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">B/L No.</span>
            <span className="font-mono font-bold text-slate-800">{bilty.blNumber || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">LC #</span>
            <span className="font-mono font-bold text-slate-800">{bilty.lcNumber || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">From</span>
            <span className="font-bold text-slate-900">{bilty.origin || "Karachi"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8.5px] uppercase font-bold">To</span>
            <span className="font-bold text-slate-900">{bilty.destination || "Lahore"}</span>
          </div>
        </div>

        {/* Supplier & Recipient 2-Column Corporate Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
          <div className="border border-slate-200 rounded-lg p-3 bg-white space-y-1 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1">
              <span className="font-black uppercase text-[10px] text-red-700 tracking-wider">
                Service Provider (Supplier)
              </span>
              <span className="text-[9px] font-bold text-slate-500">Sender: {bilty.senderName || "—"}</span>
            </div>
            <p className="font-black text-xs text-slate-950">
              SUPER PAK DATA WALE GOODS TRANSPORT CO.®
            </p>
            <p className="text-[10px] text-slate-600 leading-snug">
              Plot # 9, Gate No 1, Street No 4, Truck Stand Hawksbay Road, Karachi, Pakistan.
            </p>
            <p className="text-[10px] pt-1 border-t border-slate-100">
              <span className="text-slate-500 font-semibold">Supplier NTN:</span>{" "}
              <span className="font-mono font-bold text-slate-950">4774077-5</span>
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-3 bg-white space-y-1 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1">
              <span className="font-black uppercase text-[10px] text-blue-900 tracking-wider">
                Billed Party (Buyer / Recipient)
              </span>
              <span className="text-[9px] font-bold text-slate-500">
                Receiver: {bilty.receiverName || "—"}
              </span>
            </div>
            <p className="font-black text-xs text-slate-950">{buyerName}</p>
            <p className="text-[10px] text-slate-600 leading-snug">{buyerAddress}</p>
            <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-slate-100">
              <p>
                <span className="text-slate-500 font-semibold">Buyer NTN:</span>{" "}
                <span className="font-mono font-bold text-slate-950">{buyerNtn}</span>
              </p>
              <p>
                <span className="text-slate-500 font-semibold">Phone:</span>{" "}
                <span className="font-mono text-slate-800">{buyerPhone || "—"}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Structured Services, Additional Charges & Tax Calculation Table */}
        <div className="border border-slate-300 rounded-lg overflow-hidden shadow-sm">
          <table className="w-full text-left border-collapse table-fixed">
            <colgroup>
              <col style={{ width: "6%" }} />
              <col style={{ width: "44%" }} />
              <col style={{ width: "16%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "12%" }} />
            </colgroup>
            <thead className="bg-slate-100 text-[9.5px] font-black uppercase border-b border-slate-300 text-slate-800">
              <tr>
                <th className="p-2 border-r border-slate-200 text-center">S.#</th>
                <th className="p-2 border-r border-slate-200">Description of Freight &amp; Taxable Services</th>
                <th className="p-2 border-r border-slate-200 text-right">Taxable Value (PKR)</th>
                <th className="p-2 border-r border-slate-200 text-center">ST %</th>
                <th className="p-2 border-r border-slate-200 text-right">Sales Tax</th>
                <th className="p-2 text-right">Amount Incl. Tax</th>
              </tr>
            </thead>
            <tbody className="text-[10.5px] divide-y divide-slate-200">
              <tr>
                <td className="p-2.5 border-r border-slate-200 text-center font-bold text-slate-500">1</td>
                <td className="p-2.5 border-r border-slate-200 text-slate-900 leading-snug space-y-1">
                  <p className="font-bold text-slate-950">
                    Freight &amp; Goods Transport Services ({bilty.origin || "Karachi"} &rarr; {bilty.destination || "Lahore"})
                  </p>
                  <p className="text-[9.5px] text-slate-600">
                    Cargo: {bilty.itemDescription || bilty.packageDetails || "Commercial Goods"} &bull;{" "}
                    Pkgs: {bilty.packagesCount || bilty.quantity || 1} &bull;{" "}
                    Weight: {bilty.weight ? `${bilty.weight} kg` : "—"}
                    {bilty.cbm || bilty.cpm ? ` • CBM: ${bilty.cbm || bilty.cpm}` : ""}
                  </p>
                </td>
                <td className="p-2.5 border-r border-slate-200 text-right font-mono font-bold text-slate-900">
                  {formatCurrency(Math.max(0, initialFreight - discount))}
                </td>
                <td className="p-2.5 border-r border-slate-200 text-center font-mono font-bold text-blue-900">
                  {salesTaxRate}%
                </td>
                <td className="p-2.5 border-r border-slate-200 text-right font-mono font-bold text-red-700">
                  {formatCurrency(salesTaxAmount)}
                </td>
                <td className="p-2.5 text-right font-mono font-black text-slate-950">
                  {formatCurrency(taxableValue + salesTaxAmount)}
                </td>
              </tr>
              {totalAdditional > 0 && (
                <tr>
                  <td className="p-2 border-r border-slate-200 text-center font-bold text-slate-500">2</td>
                  <td className="p-2 border-r border-slate-200 text-slate-800">
                    <span className="font-bold">Additional Charges</span>{" "}
                    <span className="text-[9.5px] text-slate-600">
                      (
                      {[
                        labour > 0 ? `Labour ${formatCurrency(labour)}` : "",
                        lifterCrane > 0 ? `Lifter ${formatCurrency(lifterCrane)}` : "",
                        pickupLocal > 0 ? `Pickup ${formatCurrency(pickupLocal)}` : "",
                        deliveryLocal > 0 ? `Delivery ${formatCurrency(deliveryLocal)}` : "",
                        godownStorage > 0 ? `Godown ${formatCurrency(godownStorage)}` : "",
                        otherCharges > 0 ? `Other ${formatCurrency(otherCharges)}` : "",
                      ]
                        .filter(Boolean)
                        .join(", ") || "Handling & Operational Charges"}
                      )
                    </span>
                  </td>
                  <td className="p-2 border-r border-slate-200 text-right font-mono font-bold text-slate-900">
                    {formatCurrency(totalAdditional)}
                  </td>
                  <td className="p-2 border-r border-slate-200 text-center font-mono text-slate-500">Incl.</td>
                  <td className="p-2 border-r border-slate-200 text-right font-mono text-slate-500">—</td>
                  <td className="p-2 text-right font-mono font-bold text-slate-900">—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Summary & Amount in Words */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7 border border-slate-200 p-3 bg-slate-50 rounded-lg flex flex-col justify-between space-y-2">
            <div>
              <span className="font-black uppercase text-[9.5px] text-slate-600 tracking-wider block">
                Grand Total in Words:
              </span>
              <p className="font-bold italic text-slate-950 text-xs leading-relaxed mt-0.5">
                {amountInWords}
              </p>
            </div>
            <div className="pt-2 border-t border-slate-200 text-[9px] text-slate-700 space-y-0.5">
              <p className="font-black uppercase text-red-700">Bank Payment Account (Meezan Bank):</p>
              <p>Title: <strong>SUPER PAK DATA WALE GOODS TRANSPORT CO.</strong></p>
              <p>A/C: <strong>11650111286305</strong> &bull; IBAN: <strong>PK50MEZN0011650111286305</strong></p>
            </div>
          </div>

          <div className="sm:col-span-5 border-2 border-slate-900 p-3 bg-white rounded-lg space-y-1.5 text-xs">
            <div className="flex justify-between font-black text-slate-950 border-b border-slate-200 pb-1">
              <span>TOTAL FREIGHT:</span>
              <span className="font-mono">{formatCurrency(taxableValue)}</span>
            </div>
            <div className="flex justify-between text-red-700 font-bold text-[11px]">
              <span>SALES TAX ({salesTaxRate}% {taxAuthority}):</span>
              <span className="font-mono">{formatCurrency(salesTaxAmount)}</span>
            </div>
            {incomeTaxAmount > 0 && (
              <div className="flex justify-between text-slate-800 font-bold text-[11px]">
                <span>INCOME TAX ({incomeTaxRate}% WHT):</span>
                <span className="font-mono">{formatCurrency(incomeTaxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between font-black text-sm text-red-700 border-t-2 border-slate-900 pt-1.5">
              <span>GRAND TOTAL:</span>
              <span className="font-mono">{formatCurrency(grandTotal)}</span>
            </div>
          </div>
        </div>

        {/* Statutory Tax Certification */}
        <div className="border border-slate-200 p-2.5 bg-slate-50/70 rounded-lg text-[9px] leading-relaxed text-slate-600">
          <p className="font-bold text-slate-800 uppercase text-[9.5px] mb-0.5">
            Statutory Legal &amp; Tax Declaration:
          </p>
          <p>
            We hereby certify that the particulars furnished in this Sales Tax Invoice are true and correct, and the
            amount of provincial sales tax charged herein on freight transportation services has been or will be duly
            deposited into the designated Government Treasury (PRA / SRB) in accordance with Section 23 of the Sales
            Tax Act, 1990 and applicable Provincial Sales Tax on Services Rules.
          </p>
        </div>

        {/* Executive Signatures & Seal Block */}
        <div className="grid grid-cols-2 gap-12 text-center text-xs pt-4 break-inside-avoid">
          <div>
            <div className="h-12 min-h-[45px]" />
            <div className="border-t border-slate-400 pt-1.5 font-bold uppercase text-[10px] text-slate-900">
              Prepared &amp; Verified By
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Accounts &amp; Billing Department</div>
          </div>
          <div>
            <div className="h-12 min-h-[45px]" />
            <div className="border-t border-slate-400 pt-1.5 font-bold uppercase text-[10px] text-slate-900">
              For Super Pak Data Wale Goods Transport Co.®
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Authorized Signatory &amp; Official Transport Seal</div>
          </div>
        </div>
      </div>
    </div>
  );
}
