"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Receipt,
  Plus,
  Printer,
  FileSpreadsheet,
  Wallet,
  Search,
  CheckCircle2,
  XCircle,
  Loader2,
  Building2,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, formatDate, numberToWordsPKR } from "@/lib/utils";
import { calculateConsignmentFinancials } from "@/lib/accounting-math";
import { exportToExcel } from "@/lib/export-excel";
import { generateUUID } from "@/lib/supabase";

export default function InvoicesPage() {
  const [activeTab, setActiveTab] = useState<"invoices" | "tax_register">("invoices");
  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState("3038");

  const [bilties, setBilties] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [cashBooks, setCashBooks] = useState<any[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [authorityFilter, setAuthorityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedBiltyIds, setSelectedBiltyIds] = useState<string[]>([]);
  const [invoiceForm, setInvoiceForm] = useState({
    invoiceType: "SALES_TAX" as "SALES_TAX" | "COMMERCIAL",
    taxAuthority: "PRA" as "PRA" | "SRB" | "Other",
    salesTaxRate: "15",
    incomeTaxRate: "0",
    invoiceDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    billingMonth: new Date().toISOString().slice(0, 7),
    manualInvoiceNumber: "",
    notes: "",
  });

  // View / Print Modal
  const [viewInvoice, setViewInvoice] = useState<any>(null);

  // Payment Modal
  const [payInvoice, setPayInvoice] = useState<any>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    date: new Date().toISOString().slice(0, 10),
    method: "Bank Transfer / Cheque",
    cashBookId: "",
    reference: "",
    notes: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (monthFilter) params.set("month", monthFilter);
      if (authorityFilter !== "ALL") params.set("taxAuthority", authorityFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);

      const [invRes, bRes, cRes, cbRes] = await Promise.all([
        fetch(`/api/admin/invoices?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/admin/bilty", { cache: "no-store" }),
        fetch("/api/admin/customers", { cache: "no-store" }),
        fetch("/api/admin/cash-books", { cache: "no-store" }),
      ]);

      const [invJson, bJson, cJson, cbJson] = await Promise.all([
        invRes.json().catch(() => ({})),
        bRes.json().catch(() => ({})),
        cRes.json().catch(() => ({})),
        cbRes.json().catch(() => ({})),
      ]);

      if (invJson.success) {
        setInvoices(Array.isArray(invJson.data) ? invJson.data : []);
        setSummary(invJson.summary || {});
        if (invJson.nextInvoiceNumber) setNextInvoiceNumber(String(invJson.nextInvoiceNumber));
      }
      if (bJson.success) setBilties(Array.isArray(bJson.data) ? bJson.data : []);
      if (cJson.success) setCustomers(Array.isArray(cJson.data) ? cJson.data : []);
      if (cbJson.success) {
        const books = Array.isArray(cbJson.data) ? cbJson.data : Array.isArray(cbJson.cashBooks) ? cbJson.cashBooks : [];
        setCashBooks(books);
      }
    } catch (err) {
      console.error("Error loading invoices:", err);
    } finally {
      setLoading(false);
    }
  }, [monthFilter, authorityFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Active Bilties that are already billed to avoid double billing
  const billedBiltyLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const inv of invoices) {
      if (inv.status === "CANCELLED") continue;
      for (const id of inv.biltyIds || []) map.set(String(id), inv.invoiceNumber);
      for (const no of inv.biltyNumbers || []) map.set(String(no), inv.invoiceNumber);
    }
    return map;
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter(
      (i) =>
        String(i.invoiceNumber || "").toLowerCase().includes(q) ||
        String(i.customerName || "").toLowerCase().includes(q) ||
        (i.biltyNumbers || []).some((b: string) => String(b).toLowerCase().includes(q))
    );
  }, [invoices, search]);

  const candidateCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(selectedCustomerId)),
    [customers, selectedCustomerId]
  );

  const candidateBilties = useMemo(() => {
    return bilties.filter((b) => {
      if (!b || b.shipmentStatus === "DELETED") return false;
      if (selectedCustomerId && candidateCustomer) {
        const custName = (candidateCustomer.name || "").toLowerCase();
        const matchesId = b.customerId === selectedCustomerId || b.senderId === selectedCustomerId || b.receiverId === selectedCustomerId;
        const matchesName =
          (b.senderName || "").toLowerCase() === custName ||
          (b.receiverName || "").toLowerCase() === custName;
        if (!matchesId && !matchesName) return false;
      }
      if (invoiceForm.billingMonth) {
        const bMonth = String(b.bookingDate || b.date || "").slice(0, 7);
        if (bMonth && bMonth !== invoiceForm.billingMonth) return false;
      }
      return true;
    });
  }, [bilties, selectedCustomerId, candidateCustomer, invoiceForm.billingMonth]);

  const previewTotals = useMemo(() => {
    const chosen = bilties.filter((b) => selectedBiltyIds.includes(String(b.id)));
    const stRate = invoiceForm.invoiceType === "SALES_TAX" ? parseFloat(invoiceForm.salesTaxRate) || 0 : 0;
    const whtRate = parseFloat(invoiceForm.incomeTaxRate) || 0;
    let subTotal = 0;
    let salesTax = 0;
    let incomeTax = 0;
    for (const b of chosen) {
      const calc = calculateConsignmentFinancials({
        freight: Number(b.freightAmount ?? b.freight) || 0,
        additionalCharges: Number(b.additionalCharges) || 0,
        discount: Number(b.discount) || 0,
        salesTaxRate: stRate,
        incomeTaxRate: whtRate,
      });
      subTotal += calc.subTotal;
      salesTax += calc.salesTaxAmount;
      incomeTax += calc.incomeTaxAmount;
    }
    return { count: chosen.length, subTotal, salesTax, incomeTax, grandTotal: subTotal + salesTax + incomeTax };
  }, [bilties, selectedBiltyIds, invoiceForm]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (selectedBiltyIds.length === 0) {
      toast.error("Please select at least one unbilled Bilty.");
      return;
    }

    const chosen = bilties.filter((b) => selectedBiltyIds.includes(String(b.id)));
    const firstB = chosen[0];
    const custName =
      candidateCustomer?.name ||
      (firstB?.billTo === "Receiver" ? firstB?.receiverName : firstB?.senderName) ||
      "Valued Client";

    setSubmitting(true);
    try {
      const payload = {
        idempotencyKey: `inv-${generateUUID()}`,
        customerId: candidateCustomer?.id || firstB?.customerId || null,
        customerName: custName,
        customerNtn: candidateCustomer?.ntn || firstB?.senderNtn || "",
        customerAddress: candidateCustomer?.address || firstB?.senderAddress || "",
        customerPhone: candidateCustomer?.phone || firstB?.senderPhone || "",
        invoiceType: invoiceForm.invoiceType,
        taxAuthority: invoiceForm.taxAuthority,
        salesTaxRate: invoiceForm.invoiceType === "SALES_TAX" ? parseFloat(invoiceForm.salesTaxRate) || 0 : 0,
        incomeTaxRate: parseFloat(invoiceForm.incomeTaxRate) || 0,
        invoiceDate: invoiceForm.invoiceDate,
        dueDate: invoiceForm.dueDate || undefined,
        billingMonth: invoiceForm.billingMonth,
        manualInvoiceNumber: invoiceForm.manualInvoiceNumber.trim() || undefined,
        notes: invoiceForm.notes.trim(),
        biltyIds: chosen.map((b) => String(b.id)),
        lineItems: chosen.map((b) => ({
          biltyId: String(b.id),
          biltyNumber: String(b.biltyNumber || b.id),
          date: String(b.bookingDate || b.date || "").slice(0, 10),
          origin: b.origin || "Karachi",
          destination: b.destination || "Lahore",
          poNumber: b.poNumber || "",
          blNumber: b.blNumber || "",
          lcNumber: b.lcNumber || "",
          serviceType: b.consignmentType || "Inter-City Freight",
          description: b.itemDescription || b.packageDetails || "Goods Transport Service",
          baseFreight: Number(b.freightAmount ?? b.freight) || 0,
          additionalCharges: Number(b.additionalCharges) || 0,
          discount: Number(b.discount) || 0,
        })),
      };

      const res = await fetch("/api/admin/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to generate invoice.");
        return;
      }

      toast.success(`Invoice #${json.data.invoiceNumber} created cleanly (${chosen.length} Bilties billed)!`);
      setCreateOpen(false);
      setSelectedBiltyIds([]);
      setViewInvoice(json.data);
      loadData();
    } catch (err: any) {
      toast.error(err?.message || "Network error generating invoice.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/invoices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: payInvoice.id,
          action: "RECORD_PAYMENT",
          idempotencyKey: `invpay-${payInvoice.id}-${Date.now()}`,
          paymentAmount: parseFloat(paymentForm.amount) || 0,
          paymentDate: paymentForm.date,
          paymentMethod: paymentForm.method,
          cashBookId: paymentForm.cashBookId || undefined,
          reference: paymentForm.reference,
          notes: paymentForm.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed recording payment.");
        return;
      }
      toast.success(`Payment of ${formatCurrency(parseFloat(paymentForm.amount) || 0)} recorded on Bill #${payInvoice.invoiceNumber}!`);
      setPayInvoice(null);
      loadData();
    } catch {
      toast.error("Network error recording payment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelInvoice = async (inv: any) => {
    if (!window.confirm(`Cancel Bill #${inv.invoiceNumber}? Linked Bilties will become unbilled again.`)) return;
    try {
      const res = await fetch("/api/admin/invoices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: inv.id, action: "CANCEL" }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Bill #${inv.invoiceNumber} cancelled and linked Bilties released.`);
        loadData();
      }
    } catch {}
  };

  const exportTaxRegisterExcel = () => {
    const active = filteredInvoices.filter((i) => i.status !== "CANCELLED");
    exportToExcel(
      `SPD_Tax_Register_${monthFilter || "ALL"}_${authorityFilter}`,
      [
        { header: "Bill / Invoice #", accessor: (r) => r.invoiceNumber },
        { header: "Date", accessor: (r) => r.invoiceDate },
        { header: "Type", accessor: (r) => r.invoiceType },
        { header: "Tax Authority", accessor: (r) => r.taxAuthority },
        { header: "Client / Buyer Name", accessor: (r) => r.customerName },
        { header: "Buyer NTN", accessor: (r) => r.customerNtn || "Unregistered" },
        { header: "Bilty Numbers", accessor: (r) => (r.biltyNumbers || []).join(", ") },
        { header: "Taxable Freight (Excl. Tax)", accessor: (r) => Number(r.subTotal || 0) },
        { header: "Sales Tax Rate (%)", accessor: (r) => Number(r.salesTaxRate || 0) },
        { header: "Sales Tax Amount (PKR)", accessor: (r) => Number(r.salesTaxAmount || 0) },
        { header: "Income Tax WHT (PKR)", accessor: (r) => Number(r.incomeTaxAmount || 0) },
        { header: "Grand Total (Incl. Tax)", accessor: (r) => Number(r.grandTotal || 0) },
        { header: "Status", accessor: (r) => r.status },
      ],
      active
    );
    toast.success("Tax Register exported to Excel.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Receipt className="w-7 h-7 text-spd-red" />
            Invoices, Consolidated Billing &amp; Tax Registers
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Generate single or monthly consolidated Bills with double-billing protection, track partial collections, and export PRA / SRB Sales Tax Registers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} className="rounded-xl text-xs font-bold gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
          <Button
            onClick={() => setCreateOpen(true)}
            className="bg-spd-red hover:bg-spd-redHover text-white font-bold text-xs rounded-xl shadow-md gap-1.5 h-10 px-4"
          >
            <Plus className="w-4 h-4" />
            <span>Create / Consolidate Bill</span>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab("invoices")}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
            activeTab === "invoices"
              ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          Bills &amp; Consolidated Invoices ({invoices.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tax_register")}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
            activeTab === "tax_register"
              ? "bg-spd-red text-white shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          PRA / SRB Tax Registers (Accountant / Lawyer)
        </button>
      </div>

      {/* Filters */}
      <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap gap-3 items-center justify-between print:hidden">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search Bill #, Customer, Bilty #..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 rounded-xl text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="h-9 rounded-xl text-xs w-40"
          />
          <select
            value={authorityFilter}
            onChange={(e) => setAuthorityFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="ALL">All Authorities</option>
            <option value="PRA">PRA (Punjab)</option>
            <option value="SRB">SRB (Sindh)</option>
            <option value="Other">Other / FBR</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="ALL">All Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          {activeTab === "tax_register" && (
            <>
              <Button size="sm" variant="outline" onClick={exportTaxRegisterExcel} className="h-9 rounded-xl text-xs font-bold text-emerald-700 border-emerald-300 gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </Button>
              <Button size="sm" variant="outline" onClick={() => window.print()} className="h-9 rounded-xl text-xs font-bold gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                <span>Print Register</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:grid-cols-4">
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-[10px] font-bold uppercase text-slate-400">Taxable Freight (Excl. Tax)</p>
          <p className="text-lg font-black font-mono text-slate-900 dark:text-white mt-1">{formatCurrency(summary.totalExclTax || 0)}</p>
        </div>
        <div className="p-4 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20">
          <p className="text-[10px] font-bold uppercase text-blue-600">Sales Tax (PRA / SRB)</p>
          <p className="text-lg font-black font-mono text-blue-700 dark:text-blue-300 mt-1">{formatCurrency(summary.totalSalesTax || 0)}</p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            PRA: {formatCurrency(summary.byAuthority?.PRA || 0)} &bull; SRB: {formatCurrency(summary.byAuthority?.SRB || 0)}
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20">
          <p className="text-[10px] font-bold uppercase text-emerald-600">Collected Against Bills</p>
          <p className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-300 mt-1">{formatCurrency(summary.totalPaid || 0)}</p>
        </div>
        <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20">
          <p className="text-[10px] font-bold uppercase text-amber-700">Outstanding Receivables</p>
          <p className="text-lg font-black font-mono text-amber-800 dark:text-amber-300 mt-1">{formatCurrency(summary.totalRemaining || 0)}</p>
        </div>
      </div>

      {/* Main Directory Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-12 flex flex-col items-center gap-2">
            <Loader2 className="w-7 h-7 animate-spin text-spd-red" />
            <p className="text-xs text-slate-500">Loading invoices and tax registers...</p>
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            No bills generated yet for the selected filters. Click <strong>Create / Consolidate Bill</strong> to bill one or more Bilties.
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-slate-50 dark:bg-slate-800/50">
              <TableRow>
                <TableHead className="text-xs font-bold">Bill #</TableHead>
                <TableHead className="text-xs font-bold">Date</TableHead>
                <TableHead className="text-xs font-bold">Customer / Party</TableHead>
                <TableHead className="text-xs font-bold">Bilty Ref(s)</TableHead>
                <TableHead className="text-xs font-bold">Authority</TableHead>
                <TableHead className="text-xs font-bold text-right">Freight</TableHead>
                <TableHead className="text-xs font-bold text-right">Sales Tax</TableHead>
                <TableHead className="text-xs font-bold text-right">Grand Total</TableHead>
                <TableHead className="text-xs font-bold text-right">Balance</TableHead>
                <TableHead className="text-xs font-bold">Status</TableHead>
                <TableHead className="text-xs font-bold text-right print:hidden">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredInvoices.map((inv) => (
                <TableRow key={inv.id} className="text-xs hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <TableCell className="font-mono font-black text-spd-red">{inv.invoiceNumber}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(inv.invoiceDate)}</TableCell>
                  <TableCell>
                    <p className="font-bold text-slate-900 dark:text-white">{inv.customerName}</p>
                    {inv.customerNtn && <p className="text-[10px] font-mono text-slate-500">NTN: {inv.customerNtn}</p>}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] max-w-[160px] truncate">
                    {(inv.biltyNumbers || []).join(", ")} ({inv.lineItems?.length || 1})
                  </TableCell>
                  <TableCell>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 dark:bg-slate-800">
                      {inv.taxAuthority || "PRA"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono">{formatCurrency(inv.subTotal || 0)}</TableCell>
                  <TableCell className="text-right font-mono text-blue-700 dark:text-blue-300">{formatCurrency(inv.salesTaxAmount || 0)}</TableCell>
                  <TableCell className="text-right font-mono font-black">{formatCurrency(inv.grandTotal || 0)}</TableCell>
                  <TableCell className="text-right font-mono font-bold text-amber-700">{formatCurrency(inv.remainingBalance || 0)}</TableCell>
                  <TableCell>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        inv.status === "PAID"
                          ? "bg-emerald-100 text-emerald-800"
                          : inv.status === "PARTIAL"
                          ? "bg-blue-100 text-blue-800"
                          : inv.status === "CANCELLED"
                          ? "bg-slate-200 text-slate-600"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {inv.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right print:hidden">
                    <div className="flex items-center justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setViewInvoice(inv)} className="h-7 px-2 text-xs font-bold gap-1">
                        <Printer className="w-3.5 h-3.5" />
                        <span>View</span>
                      </Button>
                      {inv.status !== "PAID" && inv.status !== "CANCELLED" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPayInvoice(inv);
                            setPaymentForm({
                              amount: String(inv.remainingBalance || ""),
                              date: new Date().toISOString().slice(0, 10),
                              method: "Bank Transfer / Cheque",
                              cashBookId: cashBooks[0]?.id || "",
                              reference: inv.invoiceNumber,
                              notes: "",
                            });
                          }}
                          className="h-7 px-2 text-xs font-bold text-emerald-700 border-emerald-300 gap-1"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Pay</span>
                        </Button>
                      )}
                      {inv.status !== "CANCELLED" && (
                        <Button size="sm" variant="ghost" onClick={() => handleCancelInvoice(inv)} className="h-7 px-2 text-red-600">
                          <XCircle className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* CREATE SINGLE OR CONSOLIDATED MONTHLY BILL MODAL */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 bg-white dark:bg-slate-900">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2">
              <Building2 className="w-5 h-5 text-spd-red" />
              Create Single or Monthly Consolidated Invoice (Next #: {nextInvoiceNumber})
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Select a party and one or more unbilled Bilties. Already-billed Bilties are locked against double billing.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateInvoice} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Filter by Party / Customer</Label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    setSelectedCustomerId(e.target.value);
                    setSelectedBiltyIds([]);
                  }}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="">All Customers</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Billing Month</Label>
                <Input
                  type="month"
                  value={invoiceForm.billingMonth}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, billingMonth: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Invoice Type &amp; Authority</Label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={invoiceForm.invoiceType}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, invoiceType: e.target.value as any })}
                    className="h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="SALES_TAX">Sales Tax Invoice</option>
                    <option value="COMMERCIAL">Commercial Invoice</option>
                  </select>
                  <select
                    value={invoiceForm.taxAuthority}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, taxAuthority: e.target.value as any })}
                    className="h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="PRA">PRA</option>
                    <option value="SRB">SRB</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Sales Tax %</Label>
                <Input
                  type="number"
                  step="any"
                  value={invoiceForm.salesTaxRate}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, salesTaxRate: e.target.value })}
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Income Tax WHT %</Label>
                <Input
                  type="number"
                  step="any"
                  value={invoiceForm.incomeTaxRate}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, incomeTaxRate: e.target.value })}
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Issue Date</Label>
                <Input
                  type="date"
                  value={invoiceForm.invoiceDate}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, invoiceDate: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Manual Bill # (Optional)</Label>
                <Input
                  value={invoiceForm.manualInvoiceNumber}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, manualInvoiceNumber: e.target.value })}
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
            </div>

            {/* Bilty Selection Checklist */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2 max-h-60 overflow-y-auto bg-slate-50/70 dark:bg-slate-800/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-slate-600">
                  Select Bilties ({selectedBiltyIds.length} Selected)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const unbilled = candidateBilties
                      .filter((b) => !billedBiltyLookup.has(String(b.id)) && !billedBiltyLookup.has(String(b.biltyNumber)))
                      .map((b) => String(b.id));
                    setSelectedBiltyIds(unbilled);
                  }}
                  className="text-xs font-bold text-spd-blue hover:underline"
                >
                  Select All Unbilled ({candidateBilties.filter((b) => !billedBiltyLookup.has(String(b.id)) && !billedBiltyLookup.has(String(b.biltyNumber))).length})
                </button>
              </div>
              {candidateBilties.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No matching Bilties found for this customer/month.</p>
              ) : (
                candidateBilties.map((b) => {
                  const lockedBy = billedBiltyLookup.get(String(b.id)) || billedBiltyLookup.get(String(b.biltyNumber));
                  const checked = selectedBiltyIds.includes(String(b.id));
                  return (
                    <label
                      key={b.id}
                      className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs ${
                        lockedBy
                          ? "opacity-60 bg-slate-100 dark:bg-slate-900 cursor-not-allowed border-slate-200"
                          : checked
                          ? "bg-white dark:bg-slate-900 border-spd-blue cursor-pointer"
                          : "bg-white/70 dark:bg-slate-900/50 border-slate-200 cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={Boolean(lockedBy)}
                          checked={checked}
                          onChange={(e) => {
                            const id = String(b.id);
                            setSelectedBiltyIds((prev) =>
                              e.target.checked ? [...prev, id] : prev.filter((x) => x !== id)
                            );
                          }}
                        />
                        <span className="font-mono font-black text-spd-blue">#{b.biltyNumber}</span>
                        <span>{b.senderName} &rarr; {b.receiverName}</span>
                        <span className="text-slate-400">({b.origin} - {b.destination})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {lockedBy && (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                            Billed #{lockedBy}
                          </span>
                        )}
                        <span className="font-mono font-bold">{formatCurrency(b.freightAmount ?? b.freight ?? 0)}</span>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 text-white grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-[10px] text-slate-400 uppercase">Total Freight</p>
                <p className="font-mono font-black text-sm">{formatCurrency(previewTotals.subTotal)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase">Sales Tax ({invoiceForm.taxAuthority})</p>
                <p className="font-mono font-black text-sm text-blue-300">{formatCurrency(previewTotals.salesTax)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase">Income Tax WHT</p>
                <p className="font-mono font-black text-sm text-amber-300">{formatCurrency(previewTotals.incomeTax)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase">Grand Total</p>
                <p className="font-mono font-black text-base text-emerald-400">{formatCurrency(previewTotals.grandTotal)}</p>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} className="rounded-xl text-xs">Cancel</Button>
              <Button type="submit" disabled={submitting} className="bg-spd-red hover:bg-spd-redHover text-white font-bold text-xs rounded-xl gap-1.5">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Generate Official Invoice</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* RECORD PARTIAL / FULL PAYMENT MODAL */}
      <Dialog open={!!payInvoice} onOpenChange={() => setPayInvoice(null)}>
        <DialogContent className="max-w-md rounded-2xl p-6 bg-white dark:bg-slate-900">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Record Payment — Bill #{payInvoice?.invoiceNumber}</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Remaining Balance: <strong>{formatCurrency(payInvoice?.remainingBalance || 0)}</strong>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Amount Received (PKR) *</Label>
              <Input
                type="number"
                required
                step="any"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                className="h-9 rounded-xl text-xs font-mono font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Date</Label>
                <Input
                  type="date"
                  value={paymentForm.date}
                  onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Deposit Cash Book (Auto Sync)</Label>
                <select
                  value={paymentForm.cashBookId}
                  onChange={(e) => setPaymentForm({ ...paymentForm, cashBookId: e.target.value })}
                  className="w-full h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="">Ledger Only (No Cash Book)</option>
                  {cashBooks.map((cb: any) => (
                    <option key={cb.id} value={cb.id}>{cb.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Payment Method &amp; Cheque/Ref</Label>
              <Input
                value={paymentForm.reference}
                onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayInvoice(null)} className="rounded-xl text-xs">Cancel</Button>
              <Button type="submit" disabled={submitting} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Post Settlement"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* VIEW & PRINT CONSOLIDATED / SINGLE SALES TAX INVOICE MODAL */}
      <Dialog open={!!viewInvoice} onOpenChange={() => setViewInvoice(null)}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl p-6 bg-white text-slate-900">
          {viewInvoice && (
            <div id="printable-consolidated-invoice" className="space-y-4">
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <h2 className="text-xl font-black uppercase text-slate-950">SUPER PAK DATA WALE GOODS TRANSPORT CO.</h2>
                  <p className="text-xs text-slate-600">Plot # 9, Gate No 1, Truck Stand Hawksbay Road, Karachi &bull; NTN: 4774077-5</p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-3 py-1 bg-slate-900 text-white font-black text-xs uppercase rounded">
                    {viewInvoice.invoiceType === "SALES_TAX" ? `SALES TAX INVOICE (${viewInvoice.taxAuthority})` : "INVOICE"}
                  </span>
                  <p className="font-mono font-black text-red-700 text-sm mt-1">Bill #: {viewInvoice.invoiceNumber}</p>
                  <p className="text-xs text-slate-600">Date: {formatDate(viewInvoice.invoiceDate)}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Billed Party / Buyer</p>
                  <p className="font-black text-sm">{viewInvoice.customerName}</p>
                  <p className="text-slate-600">{viewInvoice.customerAddress || "Pakistan"}</p>
                  <p className="font-mono text-[11px]">NTN: {viewInvoice.customerNtn || "Unregistered"}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Billing Reference Summary</p>
                  <p className="font-bold">Bilties Billed: {viewInvoice.lineItems?.length || 1}</p>
                  <p className="font-mono text-[11px]">Period: {viewInvoice.billingMonth || viewInvoice.invoiceDate?.slice(0, 7)}</p>
                  <p className="font-bold text-emerald-700">Status: {viewInvoice.status}</p>
                </div>
              </div>

              <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                <thead className="bg-slate-100 font-black uppercase text-[10px]">
                  <tr>
                    <th className="p-2 border border-slate-300">Bilty #</th>
                    <th className="p-2 border border-slate-300">Date</th>
                    <th className="p-2 border border-slate-300">PO / BL / LC #</th>
                    <th className="p-2 border border-slate-300">Route &amp; Description</th>
                    <th className="p-2 border border-slate-300 text-right">Freight + Addl</th>
                    <th className="p-2 border border-slate-300 text-right">Sales Tax</th>
                    <th className="p-2 border border-slate-300 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewInvoice.lineItems || []).map((li: any, idx: number) => (
                    <tr key={idx}>
                      <td className="p-2 border border-slate-300 font-mono font-bold">{li.biltyNumber}</td>
                      <td className="p-2 border border-slate-300 whitespace-nowrap">{formatDate(li.date)}</td>
                      <td className="p-2 border border-slate-300 font-mono text-[10px]">
                        {[li.poNumber ? `PO:${li.poNumber}` : "", li.blNumber ? `BL:${li.blNumber}` : "", li.lcNumber ? `LC:${li.lcNumber}` : ""].filter(Boolean).join(" ") || "—"}
                      </td>
                      <td className="p-2 border border-slate-300">{li.origin} &rarr; {li.destination} ({li.description})</td>
                      <td className="p-2 border border-slate-300 text-right font-mono">{formatCurrency(li.subTotal)}</td>
                      <td className="p-2 border border-slate-300 text-right font-mono">{formatCurrency(li.salesTaxAmount)}</td>
                      <td className="p-2 border border-slate-300 text-right font-mono font-bold">{formatCurrency(li.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="grid grid-cols-12 gap-4">
                <div className="col-span-7 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Grand Total in Words</p>
                  <p className="font-bold italic">{numberToWordsPKR(viewInvoice.grandTotal || 0)}</p>
                  <p className="pt-2 text-[10px] text-slate-600">
                    Bank: <strong>Meezan Bank</strong> &bull; A/C Title: <strong>SUPER PAK DATA WALE GOODS TRANSPORT CO.</strong> &bull; A/C: <strong>11650111286305</strong>
                  </p>
                </div>
                <div className="col-span-5 p-3 rounded-lg border-2 border-slate-900 space-y-1 text-xs">
                  <div className="flex justify-between font-black">
                    <span>TOTAL FREIGHT:</span>
                    <span className="font-mono">{formatCurrency(viewInvoice.subTotal || 0)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-red-700">
                    <span>SALES TAX ({viewInvoice.salesTaxRate}% {viewInvoice.taxAuthority}):</span>
                    <span className="font-mono">{formatCurrency(viewInvoice.salesTaxAmount || 0)}</span>
                  </div>
                  {Number(viewInvoice.incomeTaxAmount) > 0 && (
                    <div className="flex justify-between font-bold">
                      <span>INCOME TAX ({viewInvoice.incomeTaxRate}% WHT):</span>
                      <span className="font-mono">{formatCurrency(viewInvoice.incomeTaxAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-sm border-t-2 border-slate-900 pt-1 text-red-700">
                    <span>GRAND TOTAL:</span>
                    <span className="font-mono">{formatCurrency(viewInvoice.grandTotal || 0)}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 print:hidden">
                <Button variant="outline" onClick={() => setViewInvoice(null)} className="rounded-xl text-xs">Close</Button>
                <Button onClick={() => window.print()} className="bg-slate-900 text-white font-bold text-xs rounded-xl gap-1.5">
                  <Printer className="w-4 h-4" />
                  <span>Print Bill</span>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
