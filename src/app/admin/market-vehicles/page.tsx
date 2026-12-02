"use client";

import React, { useEffect, useState } from "react";
import { Truck, Search, RefreshCw, Phone, UserCheck, Handshake, History, FileSpreadsheet, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { LogisticsTableSkeleton } from "@/components/shared/logistics-loader";
import { formatCurrency, formatDate } from "@/lib/utils";
import { exportToExcel } from "@/lib/export-excel";

export default function MarketVehiclesPage() {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedVehicle, setSelectedVehicle] = useState<any>(null);

  const loadMarketVehicles = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/market-vehicles${search ? `?search=${encodeURIComponent(search)}` : ""}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setVehicles(json.data);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadMarketVehicles();
  }, []);

  const filtered = vehicles.filter((v) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [v.vehicleNumber, v.ownerName, v.ownerPhone, v.driverName, v.driverPhone, v.brokerName, v.lastChallanNumber]
      .filter(Boolean)
      .some((x) => String(x).toLowerCase().includes(q));
  });

  const handleExport = () => {
    if (!filtered.length) return;
    exportToExcel(
      filtered.map((v) => ({
        "Vehicle Number": v.vehicleNumber,
        "Owner Name": v.ownerName || "-",
        "Owner Phone": v.ownerPhone || "-",
        "Driver Name": v.driverName || "-",
        "Driver Phone": v.driverPhone || "-",
        "Broker": v.brokerName || "-",
        "Broker Phone": v.brokerPhone || "-",
        "Total Chakar (Trips)": v.tripCount || 0,
        "Total Freight (PKR)": v.totalFreight || 0,
        "Advance Paid (PKR)": v.totalAdvance || 0,
        "Balance Payable (PKR)": v.balancePayable || 0,
        "Last Route": v.lastRoute || "-",
      })),
      "Market_Vehicles_Registry"
    );
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Hired Fleet Operations
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <Truck className="w-7 h-7 text-indigo-600" />
            <span>Market Vehicles &amp; Owner Registry</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Automatically tracks every hired market truck dispatched through Challan with owner, driver, broker, chakar count, and balance payable.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={handleExport}
            disabled={!filtered.length}
            className="bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 rounded-xl text-xs font-bold gap-2 h-10 px-4"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Export Excel</span>
          </Button>
          <Button variant="outline" onClick={loadMarketVehicles} className="rounded-xl text-xs font-bold gap-2 h-10 px-4">
            <RefreshCw className="w-4 h-4" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      <div className="p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search truck #, owner, driver, broker..."
            className="pl-9 h-10 rounded-xl text-xs"
          />
        </div>
        <span className="text-xs font-bold text-slate-500">
          {filtered.length} Hired Vehicles Tracked
        </span>
      </div>

      {loading ? (
        <LogisticsTableSkeleton rows={5} subtitle="Loading Hired Market Trucks..." />
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
          <Truck className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">No Market Vehicles Recorded Yet</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Whenever you dispatch a Challan using &ldquo;Market Truck / Broker Hiring&rdquo;, the truck, owner contact, driver, broker, and trip freight appear here automatically.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <Table>
            <TableHeader className="bg-slate-50 dark:bg-slate-800/70">
              <TableRow>
                <TableHead className="text-xs font-bold">Truck # / Last Route</TableHead>
                <TableHead className="text-xs font-bold">Owner (Malik) Contact</TableHead>
                <TableHead className="text-xs font-bold">Driver Contact</TableHead>
                <TableHead className="text-xs font-bold">Broker Link</TableHead>
                <TableHead className="text-xs font-bold text-center">Chakar (Trips)</TableHead>
                <TableHead className="text-xs font-bold text-right">Freight / Balance</TableHead>
                <TableHead className="text-xs font-bold text-right">History</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((v) => (
                <TableRow key={v.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <TableCell>
                    <span className="font-mono font-black text-sm text-indigo-700 dark:text-indigo-300 block">
                      {v.vehicleNumber}
                    </span>
                    <span className="text-[11px] text-slate-500 block">{v.lastRoute || "Active Route"}</span>
                    {v.lastChallanNumber && (
                      <span className="text-[10px] font-mono text-slate-400">Last Challan: {v.lastChallanNumber}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="font-semibold text-xs block text-slate-800 dark:text-slate-200">{v.ownerName || "N/A"}</span>
                    {v.ownerPhone && (
                      <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {v.ownerPhone}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="font-semibold text-xs block text-slate-800 dark:text-slate-200">
                      <UserCheck className="w-3 h-3 inline mr-1 text-emerald-600" />
                      {v.driverName || "N/A"}
                    </span>
                    {v.driverPhone && (
                      <span className="text-[11px] font-mono text-slate-500 block">{v.driverPhone}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="font-semibold text-xs block text-blue-700 dark:text-blue-300">
                      <Handshake className="w-3 h-3 inline mr-1" />
                      {v.brokerName || "Direct"}
                    </span>
                    {v.brokerPhone && (
                      <span className="text-[11px] font-mono text-slate-500 block">{v.brokerPhone}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {v.tripCount || 0} Chakar
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    <span className="font-bold block text-slate-800 dark:text-slate-200">
                      {formatCurrency(v.totalFreight || 0)}
                    </span>
                    <span className="text-[10px] text-slate-500 block">
                      Adv: {formatCurrency(v.totalAdvance || 0)}
                    </span>
                    <span className="text-[11px] font-black text-rose-600 block">
                      Bal: {formatCurrency(v.balancePayable || 0)}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedVehicle(v)}
                      className="rounded-xl text-xs font-bold gap-1 h-8"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Trips</span>
                      <ChevronRight className="w-3 h-3" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!selectedVehicle} onOpenChange={(open) => !open && setSelectedVehicle(null)}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2">
              <Truck className="w-5 h-5 text-indigo-600" />
              <span>Market Vehicle Trip History — {selectedVehicle?.vehicleNumber}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Owner: {selectedVehicle?.ownerName || "N/A"} ({selectedVehicle?.ownerPhone || "N/A"}) &bull; Broker: {selectedVehicle?.brokerName || "N/A"} ({selectedVehicle?.brokerPhone || "N/A"})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            {(selectedVehicle?.trips || []).length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">No trips found.</p>
            ) : (
              (selectedVehicle?.trips || []).map((t: any, idx: number) => (
                <div key={t.challanId || idx} className="p-3 rounded-xl border bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-mono font-black text-indigo-700 block">
                      Challan #{t.challanNumber} &bull; {t.route}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {t.dispatchDate ? formatDate(t.dispatchDate) : ""} &bull; Driver: {t.driverName} &bull; Broker: {t.brokerName || "N/A"}
                    </span>
                  </div>
                  <div className="text-right font-mono">
                    <span className="font-bold block">Freight: {formatCurrency(t.freight || 0)}</span>
                    <span className="text-[10.5px] text-rose-600 font-black">Bal: {formatCurrency(t.balance || 0)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
