"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  TrendingUp,
  Printer,
  FileSpreadsheet,
  MapPin,
  Wallet,
  RefreshCw,
  Truck,
  Landmark,
  FolderKanban,
  Users,
  ReceiptText,
} from "lucide-react";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { LogisticsCardSkeleton } from "@/components/shared/logistics-loader";
import { exportToExcel } from "@/lib/export-excel";
import { PrintHeader, PrintFooter } from "@/components/shared/print-letterhead";

type ReportTab = "SUMMARY" | "CHALLAN_PNL" | "TAX_REGISTER" | "EXPENSE_FOLDERS" | "RECEIVABLES_PAYABLES";

export default function ReportsPage() {
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ReportTab>("SUMMARY");
  const [taxFilter, setTaxFilter] = useState<"ALL" | "PRA" | "SRB" | "OTHER">("ALL");

  const fetchReports = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/reports", { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.data) {
        setReportData(data.data);
      }
    } catch (err) {
      console.error("Error fetching reports:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const summary = reportData?.summary || {};
  const challanPnl: any[] = reportData?.challanPnl || [];
  const taxRegisterRows: any[] = reportData?.taxRegisterRows || [];
  const expenseFolders: any[] = reportData?.expenseFolders || [];
  const customerReceivables: any[] = reportData?.customerReceivables || [];
  const marketPayables: any[] = reportData?.marketPayables || [];
  const supplierStaffPayables: any[] = reportData?.supplierStaffPayables || [];

  const filteredTaxRows =
    taxFilter === "ALL"
      ? taxRegisterRows
      : taxRegisterRows.filter((r) => String(r.authority || "").toUpperCase() === taxFilter);

  const handleExportActiveExcel = () => {
    if (activeTab === "CHALLAN_PNL") {
      exportToExcel(
        challanPnl.map((r) => ({
          "Challan #": r.challanNumber,
          Date: r.date ? formatDate(r.date) : "-",
          "Truck #": r.truckNumber,
          Mode: r.hiringMode === "MARKET_BROKER" ? "Market" : "Company Fleet",
          Broker: r.brokerName || "-",
          Route: `${r.origin} → ${r.destination}`,
          "Bilties Freight (PKR)": r.biltiesFreight,
          "Truck Hire (PKR)": r.truckHire,
          "Commission (PKR)": r.commission,
          "Labour (PKR)": r.labourCost,
          "Vehicle Exp (PKR)": r.vehicleExpense,
          "Other Exp (PKR)": r.otherExpenses,
          "Net Trip P&L (PKR)": r.netProfit,
        })),
        "SPD_Challan_Trip_PnL"
      );
      return;
    }

    if (activeTab === "TAX_REGISTER") {
      exportToExcel(
        filteredTaxRows.map((r) => ({
          Authority: r.authority,
          "Doc Type": r.docType,
          "Doc #": r.docNumber,
          Date: r.date ? formatDate(r.date) : "-",
          Party: r.party,
          "Freight Base (PKR)": r.baseAmount,
          "Tax Rate %": r.salesTaxRate,
          "Sales Tax Payable (PKR)": r.salesTaxAmount,
          "Income Tax WHT (PKR)": r.whtAmount,
          "Net Payable (PKR)": r.netPayable,
        })),
        `SPD_Sales_Tax_Register_${taxFilter}`
      );
      return;
    }

    if (activeTab === "EXPENSE_FOLDERS") {
      exportToExcel(
        expenseFolders.map((f) => ({
          "Expense Folder": f.folder,
          "Voucher Count": f.count,
          "Total Expense (PKR)": f.totalAmount,
        })),
        "SPD_Operating_Expense_Folders"
      );
      return;
    }

    if (activeTab === "RECEIVABLES_PAYABLES") {
      exportToExcel(
        customerReceivables.map((c) => ({
          Party: c.name,
          City: c.city,
          Phone: c.phone,
          "Total Billed (PKR)": c.billed,
          "Total Paid (PKR)": c.paid,
          "Net Receivable Balance (PKR)": c.balance,
        })),
        "SPD_Party_Receivables"
      );
      return;
    }

    exportToExcel(
      [
        { Metric: "Net Freight Revenue (Excl. Sales Tax)", Amount_PKR: summary.netFreightRevenue || 0 },
        { Metric: "Sales Tax Held Payable (PRA + SRB + Other)", Amount_PKR: summary.totalSalesTaxCollected || 0 },
        { Metric: "PRA Punjab Tax Total", Amount_PKR: summary.praTaxTotal || 0 },
        { Metric: "SRB Sindh Tax Total", Amount_PKR: summary.srbTaxTotal || 0 },
        { Metric: "Income Tax WHT Deducted", Amount_PKR: summary.totalWhtDeducted || 0 },
        { Metric: "Total Operating Expenses (Excl. Internal Transfers)", Amount_PKR: summary.operatingExpensesTotal || 0 },
        { Metric: "Net Operating Profit (Excl. Tax & Transfers)", Amount_PKR: summary.netOperatingProfit || 0 },
        { Metric: "Total Collections Received", Amount_PKR: summary.totalCollected || 0 },
        { Metric: "Total Customer Receivables", Amount_PKR: summary.totalOutstanding || 0 },
        { Metric: "Challan Dispatch Trip Profit", Amount_PKR: summary.totalChallanProfit || 0 },
      ],
      "SPD_Executive_Financial_Summary"
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-7 h-7 text-spd-blue" />
            Financial &amp; Tax Reports Hub
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Cloud-reconciled P&amp;L (excluding Sales Tax &amp; internal transfers), Challan Trip P&amp;L, PRA/SRB Registers, Expense Folders &amp; Party Balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchReports} className="rounded-xl text-xs font-bold gap-1.5">
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
          <Button
            variant="outline"
            onClick={handleExportActiveExcel}
            className="rounded-xl bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-xs font-bold gap-2 shadow-xs"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Export Excel
          </Button>
          <Button
            onClick={() => window.print()}
            className="bg-spd-blue hover:bg-blue-800 text-white font-bold text-xs rounded-xl shadow-md gap-2"
          >
            <Printer className="w-4 h-4" />
            Print Report
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 print:hidden">
        {(
          [
            ["SUMMARY", "Executive P&L Summary", TrendingUp],
            ["CHALLAN_PNL", `Challan Trip P&L (${challanPnl.length})`, Truck],
            ["TAX_REGISTER", `PRA / SRB Tax Registers (${taxRegisterRows.length})`, Landmark],
            ["EXPENSE_FOLDERS", `Expense Folders (${expenseFolders.length})`, FolderKanban],
            ["RECEIVABLES_PAYABLES", "Receivables & Payables", Users],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={cn(
                "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border",
                active
                  ? "bg-spd-blue text-white border-spd-blue shadow-sm"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50"
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <LogisticsCardSkeleton count={6} subtitle="Compiling Real-Time Cloud Financial Reports..." />
      ) : (
        <div className="space-y-6">
          <div className="hidden print:block mb-4">
            <PrintHeader title="FINANCIAL & TAX REPORT SUMMARY" subtitle={`Tab: ${activeTab.replace(/_/g, " ")}`} />
          </div>

          {activeTab === "SUMMARY" && (
            <div className="space-y-6">
              {/* Top KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="p-5 rounded-2xl border bg-white dark:bg-slate-900 shadow-xs">
                  <span className="text-[11px] font-bold uppercase text-slate-400">Net Freight Revenue (Excl. Tax)</span>
                  <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 font-mono">
                    {formatCurrency(summary.netFreightRevenue || 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">{summary.totalConsignments || 0} active bilties</p>
                </div>

                <div className="p-5 rounded-2xl border bg-white dark:bg-slate-900 shadow-xs">
                  <span className="text-[11px] font-bold uppercase text-rose-600">Operating Expenses</span>
                  <p className="text-2xl font-black text-rose-600 mt-1 font-mono">
                    {formatCurrency(summary.operatingExpensesTotal || 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Excludes {summary.internalTransfersCount || 0} internal cash transfer(s)
                  </p>
                </div>

                <div className="p-5 rounded-2xl border bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 shadow-xs">
                  <span className="text-[11px] font-bold uppercase text-emerald-700">Net Operating Profit</span>
                  <p
                    className={cn(
                      "text-2xl font-black mt-1 font-mono",
                      (summary.netOperatingProfit || 0) >= 0 ? "text-emerald-700" : "text-rose-600"
                    )}
                  >
                    {formatCurrency(summary.netOperatingProfit || 0)}
                  </p>
                  <p className="text-[11px] text-emerald-700/80 mt-1">Excludes PRA/SRB Sales Tax payable</p>
                </div>

                <div className="p-5 rounded-2xl border bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 shadow-xs">
                  <span className="text-[11px] font-bold uppercase text-amber-700">Sales Tax Held Payable</span>
                  <p className="text-2xl font-black text-amber-700 mt-1 font-mono">
                    {formatCurrency(summary.totalSalesTaxCollected || 0)}
                  </p>
                  <p className="text-[11px] text-amber-700/80 mt-1">
                    PRA: {formatCurrency(summary.praTaxTotal || 0)} • SRB: {formatCurrency(summary.srbTaxTotal || 0)}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="p-4 rounded-xl border bg-white dark:bg-slate-900">
                  <span className="text-[11px] font-bold uppercase text-slate-400">Customer Receivables Due</span>
                  <p className="text-xl font-black text-blue-700 mt-1 font-mono">
                    {formatCurrency(summary.totalOutstanding || 0)}
                  </p>
                </div>
                <div className="p-4 rounded-xl border bg-white dark:bg-slate-900">
                  <span className="text-[11px] font-bold uppercase text-slate-400">Income Tax WHT Deducted</span>
                  <p className="text-xl font-black text-slate-800 dark:text-slate-100 mt-1 font-mono">
                    {formatCurrency(summary.totalWhtDeducted || 0)}
                  </p>
                </div>
                <div className="p-4 rounded-xl border bg-white dark:bg-slate-900">
                  <span className="text-[11px] font-bold uppercase text-slate-400">Total Internal Transfers (Audit Only)</span>
                  <p className="text-xl font-black text-slate-600 mt-1 font-mono">
                    {formatCurrency(summary.internalTransfersTotal || 0)}
                  </p>
                </div>
              </div>

              {/* Hub Comparison */}
              <div className="p-6 rounded-2xl border bg-white dark:bg-slate-900 space-y-5">
                <div className="flex items-center justify-between border-b pb-3">
                  <h2 className="text-base font-black flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-spd-red" />
                    Karachi Hub vs. Lahore Hub Operations
                  </h2>
                  <span className="text-xs font-bold text-slate-400">{summary.totalConsignments || 0} Total Bilties</span>
                </div>
                <div className="grid gap-6 sm:grid-cols-2">
                  <div className="p-4 rounded-xl border border-blue-200/60 bg-blue-50/30 space-y-2">
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-spd-blue uppercase">Karachi Station</span>
                      <span>
                        {reportData?.warehouseComparison?.karachi?.count || 0} ({reportData?.warehouseComparison?.karachi?.percentage || 0}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-spd-blue rounded-full"
                        style={{ width: `${reportData?.warehouseComparison?.karachi?.percentage || 0}%` }}
                      />
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-red-200/60 bg-red-50/30 space-y-2">
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-spd-red uppercase">Lahore Station</span>
                      <span>
                        {reportData?.warehouseComparison?.lahore?.count || 0} ({reportData?.warehouseComparison?.lahore?.percentage || 0}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-spd-red rounded-full"
                        style={{ width: `${reportData?.warehouseComparison?.lahore?.percentage || 0}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Cash Books Balances */}
              <div className="p-6 rounded-2xl border bg-white dark:bg-slate-900 space-y-4">
                <h2 className="text-base font-black flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  Operating Cash Book Balances
                </h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {(reportData?.cashBooks || []).map((cb: any) => (
                    <div key={cb.id} className="p-4 rounded-xl border bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold">{cb.name}</p>
                          {String(cb.status || '').toUpperCase() === 'ARCHIVED' && (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-amber-100 text-amber-800 border border-amber-300">
                              Archived
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">{cb.city}</p>
                      </div>
                      <p className="text-base font-black font-mono">{formatCurrency(cb.balance || 0)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "CHALLAN_PNL" && (
            <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden">
              <div className="p-4 border-b flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-black">Challan Dispatch Trip Profit &amp; Loss (Management View)</h2>
                  <p className="text-xs text-slate-500">Consolidated trip freight vs truck hire, broker commission, labour &amp; road expenses.</p>
                </div>
                <Badge className="bg-spd-blue text-white font-mono">
                  Net Dispatch Profit: {formatCurrency(summary.totalChallanProfit || 0)}
                </Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800 border-b font-bold text-slate-600">
                    <tr>
                      <th className="p-3 text-left">Challan #</th>
                      <th className="p-3 text-left">Truck &amp; Route</th>
                      <th className="p-3 text-right">Bilties Freight</th>
                      <th className="p-3 text-right">Truck Hire</th>
                      <th className="p-3 text-right">Comm + Labour + Exp</th>
                      <th className="p-3 text-right">Net Trip Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {challanPnl.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400">
                          No Challan dispatch records available.
                        </td>
                      </tr>
                    ) : (
                      challanPnl.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="p-3 font-mono font-bold">
                            {r.challanNumber}
                            <div className="text-[10px] text-slate-400 font-sans">{r.date ? formatDate(r.date) : "-"}</div>
                          </td>
                          <td className="p-3">
                            <span className="font-bold">{r.truckNumber}</span>
                            <div className="text-[11px] text-slate-500">
                              {r.origin} → {r.destination} {r.brokerName ? `(${r.brokerName})` : ""}
                            </div>
                          </td>
                          <td className="p-3 text-right font-mono font-bold">{formatCurrency(r.biltiesFreight)}</td>
                          <td className="p-3 text-right font-mono text-rose-600">{formatCurrency(r.truckHire)}</td>
                          <td className="p-3 text-right font-mono text-amber-700">
                            {formatCurrency((r.commission || 0) + (r.labourCost || 0) + (r.vehicleExpense || 0) + (r.otherExpenses || 0))}
                          </td>
                          <td className={cn("p-3 text-right font-mono font-black", r.netProfit >= 0 ? "text-emerald-600" : "text-rose-600")}>
                            {formatCurrency(r.netProfit)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === "TAX_REGISTER" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border">
                <div className="flex items-center gap-2">
                  {(["ALL", "PRA", "SRB", "OTHER"] as const).map((k) => (
                    <button
                      key={k}
                      onClick={() => setTaxFilter(k)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-xs font-bold border",
                        taxFilter === k ? "bg-spd-blue text-white border-spd-blue" : "bg-slate-50 text-slate-700"
                      )}
                    >
                      {k === "ALL" ? "All Tax Authorities" : `${k} Register`}
                    </button>
                  ))}
                </div>
                <div className="text-xs font-mono font-bold text-slate-700">
                  PRA: {formatCurrency(summary.praTaxTotal || 0)} &bull; SRB: {formatCurrency(summary.srbTaxTotal || 0)} &bull; WHT: {formatCurrency(summary.totalWhtDeducted || 0)}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 border-b font-bold">
                      <tr>
                        <th className="p-3 text-left">Authority</th>
                        <th className="p-3 text-left">Doc # &amp; Type</th>
                        <th className="p-3 text-left">Date</th>
                        <th className="p-3 text-left">Party</th>
                        <th className="p-3 text-right">Freight Base</th>
                        <th className="p-3 text-right">Sales Tax</th>
                        <th className="p-3 text-right">WHT Deducted</th>
                        <th className="p-3 text-right">Net Payable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredTaxRows.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-slate-400">
                            No Sales Tax records found for selected authority.
                          </td>
                        </tr>
                      ) : (
                        filteredTaxRows.map((r) => (
                          <tr key={`${r.docType}-${r.id}`}>
                            <td className="p-3">
                              <Badge variant="outline" className="font-bold text-[10px]">
                                {r.authority}
                              </Badge>
                            </td>
                            <td className="p-3 font-mono font-bold">
                              {r.docNumber} <span className="text-[10px] text-slate-400 font-sans">({r.docType})</span>
                            </td>
                            <td className="p-3 font-mono">{r.date ? formatDate(r.date) : "-"}</td>
                            <td className="p-3 font-semibold">{r.party}</td>
                            <td className="p-3 text-right font-mono">{formatCurrency(r.baseAmount)}</td>
                            <td className="p-3 text-right font-mono font-bold text-amber-700">
                              {formatCurrency(r.salesTaxAmount)} ({r.salesTaxRate}%)
                            </td>
                            <td className="p-3 text-right font-mono text-rose-600">{formatCurrency(r.whtAmount)}</td>
                            <td className="p-3 text-right font-mono font-black">{formatCurrency(r.netPayable)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === "EXPENSE_FOLDERS" && (
            <div className="bg-white dark:bg-slate-900 border rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h2 className="text-sm font-black">Operating Expense Folders (Internal Cash Transfers Excluded)</h2>
                  <p className="text-xs text-slate-500">
                    Categorized expenditure across Staff Salaries, Office, Godown Rent, Utilities, Fuel, Maintenance &amp; Trips.
                  </p>
                </div>
                <span className="font-mono font-black text-rose-600">
                  Total: {formatCurrency(summary.operatingExpensesTotal || 0)}
                </span>
              </div>

              {expenseFolders.length === 0 ? (
                <p className="text-xs text-center py-8 text-slate-400">No operating Cash OUT expense entries recorded yet.</p>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {expenseFolders.map((f) => (
                    <div key={f.folder} className="p-4 rounded-xl border bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black">{f.folder}</p>
                        <p className="text-[11px] text-slate-500">{f.count} voucher entry(s)</p>
                      </div>
                      <p className="font-mono font-black text-rose-600">{formatCurrency(f.totalAmount)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "RECEIVABLES_PAYABLES" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden">
                <div className="p-4 border-b flex items-center justify-between">
                  <h2 className="text-sm font-black flex items-center gap-2">
                    <ReceiptText className="w-4 h-4 text-blue-600" />
                    Customer Receivables ({customerReceivables.length})
                  </h2>
                </div>
                <div className="max-h-96 overflow-y-auto divide-y">
                  {customerReceivables.map((c) => (
                    <div key={c.id} className="p-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold">{c.name}</p>
                        <p className="text-[10px] text-slate-500">{c.city} • Billed: {formatCurrency(c.billed)}</p>
                      </div>
                      <span className={cn("font-mono font-black", c.balance > 0 ? "text-blue-700" : "text-emerald-600")}>
                        {formatCurrency(c.balance)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden">
                <div className="p-4 border-b flex items-center justify-between">
                  <h2 className="text-sm font-black flex items-center gap-2">
                    <Truck className="w-4 h-4 text-rose-600" />
                    Market Vehicle, Staff &amp; Supplier Payables
                  </h2>
                </div>
                <div className="max-h-96 overflow-y-auto divide-y">
                  {marketPayables.map((m) => (
                    <div key={m.id} className="p-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold">{m.name}</p>
                        <p className="text-[10px] text-slate-500">{m.sublabel} (Market Truck)</p>
                      </div>
                      <span className="font-mono font-black text-rose-600">{formatCurrency(m.balanceDue)}</span>
                    </div>
                  ))}
                  {supplierStaffPayables.map((s) => (
                    <div key={s.id} className="p-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold">{s.name}</p>
                        <p className="text-[10px] text-slate-500">{s.kind}</p>
                      </div>
                      <span className="font-mono font-black text-amber-700">{formatCurrency(s.balanceDue)}</span>
                    </div>
                  ))}
                  {marketPayables.length === 0 && supplierStaffPayables.length === 0 && (
                    <p className="p-8 text-center text-xs text-slate-400">No pending vendor/truck payables.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="hidden print:block mt-8">
            <PrintFooter />
          </div>
        </div>
      )}
    </div>
  );
}
