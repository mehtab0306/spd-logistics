"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BookOpen,
  Printer,
  Eye,
  Plus,
  Search,
  RefreshCw,
  FileSpreadsheet,
  CreditCard,
  MapPin,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { useSmartHighlight } from "@/hooks/use-smart-highlight";
import { exportToExcel } from "@/lib/export-excel";

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const { highlightClass } = useSmartHighlight(accounts);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("ALL");

  const [viewLedgerAccount, setViewLedgerAccount] = useState<any>(null);
  const [addPaymentOpen, setAddPaymentOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [quickVoucherData, setQuickVoucherData] = useState({
    amount: "",
    date: new Date().toISOString().slice(0, 10),
    type: "CREDIT",
    paymentMethod: "CASH",
    description: "",
  });

  const loadAccountsData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/accounts");
      const json = await res.json();
      if (json.success && Array.isArray(json.accounts)) {
        setAccounts(json.accounts);
        if (viewLedgerAccount) {
          const updated = json.accounts.find((a: any) => a.id === viewLedgerAccount.id);
          if (updated) setViewLedgerAccount(updated);
        }
      }
    } catch (err) {
      console.error("Failed loading accounts:", err);
      toast.error("Unable to load accounts ledger.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccountsData();
  }, []);

  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match = [
          acc.accountName,
          acc.accountNumber,
          acc.homeCity,
          ...(acc.operatingCities || []),
        ]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(q));
        if (!match) return false;
      }
      const bal = Number(acc.currentBalance) || 0;
      if (balanceFilter === "WITH_BALANCE" && bal <= 0) return false;
      if (balanceFilter === "ZERO_BALANCE" && bal !== 0) return false;
      if (balanceFilter === "CREDIT_BALANCE" && bal >= 0) return false;
      return true;
    });
  }, [accounts, search, balanceFilter]);

  const totalReceivable = accounts.reduce(
    (sum, a) => sum + Math.max(0, Number(a.currentBalance) || 0),
    0
  );
  const totalCredits = accounts.reduce((sum, a) => sum + (Number(a.totalCredits) || 0), 0);
  const totalDebits = accounts.reduce((sum, a) => sum + (Number(a.totalDebits) || 0), 0);

  const handlePostAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewLedgerAccount || !quickVoucherData.amount) return;
    const amt = parseFloat(quickVoucherData.amount) || 0;
    if (amt <= 0) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_transaction",
          idempotencyKey: `acc-${viewLedgerAccount.id}-${Date.now()}`,
          accountId: viewLedgerAccount.id,
          customerId: viewLedgerAccount.customerId,
          accountName: viewLedgerAccount.accountName,
          date: quickVoucherData.date,
          debit: quickVoucherData.type === "DEBIT" ? amt : 0,
          credit: quickVoucherData.type === "CREDIT" ? amt : 0,
          paymentMethod: quickVoucherData.paymentMethod,
          description:
            quickVoucherData.description.trim() ||
            (quickVoucherData.type === "CREDIT" ? "Payment Received / Settlement" : "Freight / Misc Charge"),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        toast.error(json?.error || "Failed to record adjustment");
        return;
      }
      toast.success("Ledger entry posted to cloud.");
      setAddPaymentOpen(false);
      setQuickVoucherData({
        amount: "",
        date: new Date().toISOString().slice(0, 10),
        type: "CREDIT",
        paymentMethod: "CASH",
        description: "",
      });
      await loadAccountsData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportSingleAccountExcel = (acc: any) => {
    const txs = acc.transactions || [];
    if (!txs.length) {
      toast.info("No ledger rows to export for this party.");
      return;
    }
    exportToExcel(
      txs.map((tx: any) => ({
        Date: tx.date ? formatDate(tx.date) : "",
        "Bill #": tx.billNumber || "-",
        "Bilty #": tx.biltyNumber || "-",
        "Order #": tx.orderNumber || "-",
        "BL #": tx.blNumber || "-",
        "Goods / Weight / Route": tx.goodsSummary || "",
        "Sales Tax": tx.hasSalesTax ? "Yes" : "No",
        "Freight (PKR)": tx.freight || 0,
        "Tax (PKR)": tx.tax || 0,
        "Total (PKR)": tx.total || 0,
        "Debit (+)": tx.debit || 0,
        "Credit (-)": tx.credit || 0,
        "Running Balance": tx.balance || 0,
        Status: tx.rowStatus || "Pending",
      })),
      `Ledger_${(acc.accountName || "Party").replace(/[^a-zA-Z0-9]/g, "_")}`
    );
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Clean Corporate Header (Zero clutter) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 print:hidden">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Financial Accounting &amp; Client Ledgers
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white flex items-center gap-2.5 mt-0.5">
            <BookOpen className="w-7 h-7 text-spd-blue" />
            <span>Accounts Ledger &amp; Client Statements</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Live reconciled client balances sorted with most recently active accounts first.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={loadAccountsData}
          disabled={loading}
          className="rounded-xl text-xs font-bold gap-2 h-10 px-4 self-start sm:self-auto"
        >
          <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
          <span>Refresh Ledgers</span>
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 print:hidden">
        <div className="p-4 rounded-2xl border bg-white dark:bg-slate-900">
          <span className="text-[11px] font-bold uppercase text-slate-500 block">Active Accounts</span>
          <span className="text-2xl font-black text-slate-900 dark:text-white font-mono mt-1 block">
            {accounts.length}
          </span>
        </div>
        <div className="p-4 rounded-2xl border bg-white dark:bg-slate-900">
          <span className="text-[11px] font-bold uppercase text-rose-600 block">Total Billed (Debits)</span>
          <span className="text-2xl font-black text-rose-600 font-mono mt-1 block">
            {formatCurrency(totalDebits)}
          </span>
        </div>
        <div className="p-4 rounded-2xl border bg-white dark:bg-slate-900">
          <span className="text-[11px] font-bold uppercase text-emerald-600 block">Total Received (Credits)</span>
          <span className="text-2xl font-black text-emerald-600 font-mono mt-1 block">
            {formatCurrency(totalCredits)}
          </span>
        </div>
        <div className="p-4 rounded-2xl border bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900">
          <span className="text-[11px] font-bold uppercase text-spd-blue block">Net Outstanding Receivable</span>
          <span className="text-2xl font-black text-spd-blue font-mono mt-1 block">
            {formatCurrency(totalReceivable)}
          </span>
        </div>
      </div>

      {/* Search & Balance Filter */}
      <div className="p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row gap-3 items-center justify-between print:hidden">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search party name, account #, or operating city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 rounded-xl text-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Select value={balanceFilter} onValueChange={setBalanceFilter}>
            <SelectTrigger className="h-10 rounded-xl text-xs w-48 font-semibold">
              <SelectValue placeholder="Filter by Balance" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Active Parties ({accounts.length})</SelectItem>
              <SelectItem value="WITH_BALANCE">Receivable Balance (&gt; 0)</SelectItem>
              <SelectItem value="ZERO_BALANCE">Settled / Clear (= 0)</SelectItem>
              <SelectItem value="CREDIT_BALANCE">Advance Credit (&lt; 0)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Party Directory Table (Clean, sorted latest activity to top, NO phone/delete/outer export clutter) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs print:hidden">
        <Table>
          <TableHeader className="bg-slate-50 dark:bg-slate-800/60">
            <TableRow>
              <TableHead className="text-xs font-bold">Account / Party</TableHead>
              <TableHead className="text-xs font-bold">Home &amp; Operating City</TableHead>
              <TableHead className="text-xs font-bold">Billing Type</TableHead>
              <TableHead className="text-xs font-bold text-right">Total Debit / Credit</TableHead>
              <TableHead className="text-xs font-bold text-right">Closing Balance</TableHead>
              <TableHead className="text-xs font-bold">Last Tx Date</TableHead>
              <TableHead className="text-xs font-bold text-right">Ledger</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="p-8 text-center text-xs text-slate-400">
                  Reconciling cloud ledgers...
                </TableCell>
              </TableRow>
            ) : filteredAccounts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="p-8 text-center text-xs text-slate-400">
                  No matching client accounts found.
                </TableCell>
              </TableRow>
            ) : (
              filteredAccounts.map((acc) => {
                const bal = Number(acc.currentBalance) || 0;
                return (
                  <TableRow
                    key={acc.id}
                    className={cn("hover:bg-slate-50/70 dark:hover:bg-slate-800/40", highlightClass(acc.id))}
                  >
                    <TableCell>
                      <span className="font-bold text-xs text-slate-900 dark:text-white block">
                        {acc.accountName}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {acc.accountNumber}
                        {acc.monthlyBusiness > 0 ? ` • This Month: ${formatCurrency(acc.monthlyBusiness)}` : ""}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-spd-red shrink-0" />
                        {acc.homeCity || "Karachi"}
                      </span>
                      {Array.isArray(acc.operatingCities) && acc.operatingCities.length > 0 && (
                        <span className="text-[10px] text-slate-500 block">
                          Ops: {acc.operatingCities.slice(0, 4).join(", ")}
                          {acc.operatingCities.length > 4 ? ` +${acc.operatingCities.length - 4}` : ""}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] font-bold",
                          acc.billingType === "Cash"
                            ? "border-emerald-300 text-emerald-700 bg-emerald-50"
                            : "border-blue-300 text-spd-blue bg-blue-50"
                        )}
                      >
                        {acc.billingType || "Credit"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      <span className="text-rose-600 block font-semibold">+{formatCurrency(acc.totalDebits || 0)}</span>
                      <span className="text-emerald-600 block">-{formatCurrency(acc.totalCredits || 0)}</span>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      <span
                        className={cn(
                          "text-sm font-black block",
                          bal > 0 ? "text-rose-600" : bal < 0 ? "text-emerald-600" : "text-slate-600"
                        )}
                      >
                        {formatCurrency(Math.abs(bal))}
                      </span>
                      <span className="text-[9.5px] font-bold uppercase text-slate-400">
                        {bal > 0 ? "Receivable" : bal < 0 ? "Advance Credit" : "Clear"}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs font-mono text-slate-500">
                      {acc.lastTxDate ? formatDate(acc.lastTxDate) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setViewLedgerAccount(acc)}
                        className="rounded-xl text-xs font-bold gap-1.5 h-8 border-spd-blue/30 text-spd-blue hover:bg-spd-blue/10"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Ledger</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* OPENED LEDGER STATEMENT MODAL */}
      <Dialog open={!!viewLedgerAccount} onOpenChange={(open) => !open && setViewLedgerAccount(null)}>
        <DialogContent className="max-w-6xl max-h-[92vh] flex flex-col rounded-2xl p-6 bg-white dark:bg-slate-900 overflow-hidden print:max-w-none print:max-h-none print:border-none print:shadow-none print:p-0">
          <DialogHeader className="shrink-0 border-b pb-4 print:hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <DialogTitle className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-spd-blue" />
                  <span>{viewLedgerAccount?.accountName}</span>
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Account {viewLedgerAccount?.accountNumber} &bull; {viewLedgerAccount?.homeCity} &bull; {viewLedgerAccount?.billingType}
                </DialogDescription>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  size="sm"
                  onClick={() => setAddPaymentOpen(true)}
                  className="rounded-xl text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white h-9"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Post Payment / Entry</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => viewLedgerAccount && handleExportSingleAccountExcel(viewLedgerAccount)}
                  className="rounded-xl text-xs font-bold gap-1.5 bg-emerald-50 border-emerald-300 text-emerald-800 h-9"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Export Excel</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.print()}
                  className="rounded-xl text-xs font-bold gap-1.5 border-blue-200 text-spd-blue h-9"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Statement</span>
                </Button>
              </div>
            </div>

            {/* Summary Cards + Monthly Business + Latest Bilty */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 mt-3 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Opening</span>
                <span className="font-mono font-black text-sm">{formatCurrency(viewLedgerAccount?.openingBalance || 0)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200">
                <span className="text-[10px] font-bold uppercase text-indigo-700 block flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" /> Monthly Business
                </span>
                <span className="font-mono font-black text-sm text-indigo-700">
                  {formatCurrency(viewLedgerAccount?.monthlyBusiness || 0)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200">
                <span className="text-[10px] font-bold uppercase text-rose-700 block">Total Debits</span>
                <span className="font-mono font-black text-sm text-rose-600">{formatCurrency(viewLedgerAccount?.totalDebits || 0)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200">
                <span className="text-[10px] font-bold uppercase text-emerald-700 block">Total Credits</span>
                <span className="font-mono font-black text-sm text-emerald-600">{formatCurrency(viewLedgerAccount?.totalCredits || 0)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200">
                <span className="text-[10px] font-bold uppercase text-spd-blue block">Closing Balance</span>
                <span className="font-mono font-black text-sm text-spd-blue">{formatCurrency(viewLedgerAccount?.currentBalance || 0)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200">
                <span className="text-[10px] font-bold uppercase text-amber-800 block">Latest Bilty</span>
                {viewLedgerAccount?.latestBilty ? (
                  <>
                    <span className="font-mono font-black text-xs text-red-700 block">
                      #{viewLedgerAccount.latestBilty.biltyNumber} ({formatCurrency(viewLedgerAccount.latestBilty.amount)})
                    </span>
                    <span className="text-[9.5px] text-amber-700 truncate block">{viewLedgerAccount.latestBilty.route}</span>
                  </>
                ) : (
                  <span className="text-xs text-slate-400">None yet</span>
                )}
              </div>
            </div>
          </DialogHeader>

          {/* Screen 14-Column Ledger Statement Table */}
          <div className="flex-1 overflow-auto pt-3 print:hidden">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 uppercase text-[10px] font-bold sticky top-0">
                <tr>
                  <th className="p-2 border-b">Date</th>
                  <th className="p-2 border-b">Bill #</th>
                  <th className="p-2 border-b">Bilty #</th>
                  <th className="p-2 border-b">Order #</th>
                  <th className="p-2 border-b">BL #</th>
                  <th className="p-2 border-b">Goods / Weight / Route</th>
                  <th className="p-2 border-b text-center">ST</th>
                  <th className="p-2 border-b text-right">Freight</th>
                  <th className="p-2 border-b text-right">Tax</th>
                  <th className="p-2 border-b text-right">Total</th>
                  <th className="p-2 border-b text-right text-rose-600">Debit (+)</th>
                  <th className="p-2 border-b text-right text-emerald-600">Credit (-)</th>
                  <th className="p-2 border-b text-right">Balance</th>
                  <th className="p-2 border-b text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(!viewLedgerAccount?.transactions || viewLedgerAccount.transactions.length === 0) ? (
                  <tr>
                    <td colSpan={14} className="p-8 text-center text-slate-400">
                      No transactions recorded for this party yet.
                    </td>
                  </tr>
                ) : (
                  viewLedgerAccount.transactions.map((tx: any) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-2 font-mono whitespace-nowrap">{tx.date ? formatDate(tx.date) : "—"}</td>
                      <td className="p-2 font-mono font-bold text-indigo-700">{tx.billNumber || "-"}</td>
                      <td className="p-2 font-mono font-bold text-red-600">{tx.biltyNumber || "-"}</td>
                      <td className="p-2 font-mono">{tx.orderNumber || "-"}</td>
                      <td className="p-2 font-mono">{tx.blNumber || "-"}</td>
                      <td className="p-2 max-w-[220px]">{tx.goodsSummary}</td>
                      <td className="p-2 text-center font-bold">{tx.hasSalesTax ? "Yes" : "No"}</td>
                      <td className="p-2 text-right font-mono">{tx.freight ? formatCurrency(tx.freight) : "—"}</td>
                      <td className="p-2 text-right font-mono">{tx.tax ? formatCurrency(tx.tax) : "—"}</td>
                      <td className="p-2 text-right font-mono font-semibold">{tx.total ? formatCurrency(tx.total) : "—"}</td>
                      <td className="p-2 text-right font-mono text-rose-600 font-bold">
                        {tx.debit > 0 ? formatCurrency(tx.debit) : "—"}
                      </td>
                      <td className="p-2 text-right font-mono text-emerald-600 font-bold">
                        {tx.credit > 0 ? formatCurrency(tx.credit) : "—"}
                      </td>
                      <td className="p-2 text-right font-mono font-black">
                        {formatCurrency(tx.balance || 0)}
                      </td>
                      <td className="p-2 text-center">
                        <span
                          className={cn(
                            "px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase",
                            tx.rowStatus === "Clear"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-800"
                          )}
                        >
                          {tx.rowStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <DialogFooter className="shrink-0 border-t pt-3 print:hidden">
            <Button variant="outline" size="sm" onClick={() => setViewLedgerAccount(null)} className="rounded-xl text-xs">
              Close
            </Button>
          </DialogFooter>

          {/* PRINTABLE A4 STATEMENT */}
          <div id="printable-account-ledger" data-print-target="true" className="hidden print:block p-4 bg-white text-black font-sans text-[10px] space-y-3">
            <div className="flex justify-between items-center border-b-2 border-black pb-2">
              <div>
                <h1 className="text-lg font-black text-red-700 uppercase">SUPER PAK DATA WALE GOODS TRANSPORT CO.</h1>
                <p className="text-[10px] font-bold">ACCOUNT LEDGER STATEMENT — {viewLedgerAccount?.accountName}</p>
              </div>
              <div className="text-right">
                <p className="font-mono font-bold">{viewLedgerAccount?.accountNumber}</p>
                <p>Closing Balance: {formatCurrency(viewLedgerAccount?.currentBalance || 0)}</p>
              </div>
            </div>
            <table className="w-full border-collapse border border-black text-[9px]">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black p-1">Date</th>
                  <th className="border border-black p-1">Bill #</th>
                  <th className="border border-black p-1">Bilty #</th>
                  <th className="border border-black p-1">Order / BL</th>
                  <th className="border border-black p-1">Goods / Route</th>
                  <th className="border border-black p-1">ST</th>
                  <th className="border border-black p-1 text-right">Freight</th>
                  <th className="border border-black p-1 text-right">Tax</th>
                  <th className="border border-black p-1 text-right">Debit</th>
                  <th className="border border-black p-1 text-right">Credit</th>
                  <th className="border border-black p-1 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {(viewLedgerAccount?.transactions || []).map((tx: any) => (
                  <tr key={tx.id}>
                    <td className="border border-black p-1 font-mono">{tx.date ? formatDate(tx.date) : ""}</td>
                    <td className="border border-black p-1 font-mono">{tx.billNumber || "-"}</td>
                    <td className="border border-black p-1 font-mono">{tx.biltyNumber || "-"}</td>
                    <td className="border border-black p-1 font-mono">{[tx.orderNumber, tx.blNumber].filter((v) => v && v !== "-").join(" / ") || "-"}</td>
                    <td className="border border-black p-1">{tx.goodsSummary}</td>
                    <td className="border border-black p-1 text-center">{tx.hasSalesTax ? "Y" : "N"}</td>
                    <td className="border border-black p-1 text-right font-mono">{tx.freight ? Number(tx.freight).toLocaleString() : "-"}</td>
                    <td className="border border-black p-1 text-right font-mono">{tx.tax ? Number(tx.tax).toLocaleString() : "-"}</td>
                    <td className="border border-black p-1 text-right font-mono">{tx.debit > 0 ? Number(tx.debit).toLocaleString() : "-"}</td>
                    <td className="border border-black p-1 text-right font-mono">{tx.credit > 0 ? Number(tx.credit).toLocaleString() : "-"}</td>
                    <td className="border border-black p-1 text-right font-mono font-bold">{Number(tx.balance || 0).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>

      {/* Post Quick Payment / Adjustment Modal */}
      <Dialog open={addPaymentOpen} onOpenChange={setAddPaymentOpen}>
        <DialogContent className="max-w-md rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-600" />
              <span>Post Ledger Payment / Adjustment</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              For {viewLedgerAccount?.accountName}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePostAdjustment} className="space-y-3 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Entry Type</Label>
                <select
                  value={quickVoucherData.type}
                  onChange={(e) => setQuickVoucherData({ ...quickVoucherData, type: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-xl border text-xs font-bold"
                >
                  <option value="CREDIT">Payment Received (-)</option>
                  <option value="DEBIT">Freight / Charge (+)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Date</Label>
                <Input
                  type="date"
                  value={quickVoucherData.date}
                  onChange={(e) => setQuickVoucherData({ ...quickVoucherData, date: e.target.value })}
                  className="h-9 text-xs rounded-xl"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Amount (PKR) *</Label>
              <Input
                type="number"
                required
                min={1}
                value={quickVoucherData.amount}
                onChange={(e) => setQuickVoucherData({ ...quickVoucherData, amount: e.target.value })}
                className="h-9 text-xs font-mono font-bold rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Description / Reference</Label>
              <Input
                value={quickVoucherData.description}
                onChange={(e) => setQuickVoucherData({ ...quickVoucherData, description: e.target.value })}
                className="h-9 text-xs rounded-xl"
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setAddPaymentOpen(false)} className="rounded-xl text-xs">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white">
                Save to Ledger
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
