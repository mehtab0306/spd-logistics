"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { LogisticsTableSkeleton } from "@/components/shared/logistics-loader";
import {
  Truck,
  Plus,
  Search,
  MapPin,
  UserCog,
  RefreshCw,
  Loader2,
  Calendar,
  FileText,
  Package,
  Trash2,
  AlertTriangle,
  Printer,
  Phone,
  Edit,
  FileSpreadsheet,
} from "lucide-react";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { useSmartHighlight } from "@/hooks/use-smart-highlight";
import {
  getStoredVehicles,
  saveStoredVehicle,
  removeStoredVehicle,
  getDeletedVehicleIds as getStoredDeletedVehicleIds,
  getStoredDrivers,
  getDeletedDriverIds,
  getStoredBilties,
  mergeLocalWithApi,
} from "@/lib/local-persistence";
import { exportToExcel } from "@/lib/export-excel";
import { supabase, isSupabaseConfigured, safeUpsertVehicle, generateUUID } from "@/lib/supabase";

export default function VehiclesPage() {
  const router = useRouter();
  const [vehicles, setVehicles] = useState<any[]>([]);
  const { highlightClass } = useSmartHighlight(vehicles);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [selectedVehicle, setSelectedVehicle] = useState<any>(null);
  const [accountTab, setAccountTab] = useState<"TRIPS" | "EXPENSES" | "BILTIES" | "SPECS">("TRIPS");
  const [vehAccData, setVehAccData] = useState<any>({ trips: [], expenses: [], summary: {} });
  const [loadingAcc, setLoadingAcc] = useState(false);
  const [tripForm, setTripForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    challanNumber: "",
    route: "",
    grossEarnings: "",
    dieselLiters: "",
    dieselCost: "",
    tollCost: "",
    bhattaCost: "",
    otherCost: "",
  });
  const [expenseForm, setExpenseForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: "TYRES",
    itemName: "",
    supplierName: "",
    amount: "",
    paidAmount: "",
  });

  const loadVehicleAccounting = async (vId: string) => {
    setLoadingAcc(true);
    try {
      const res = await fetch(`/api/admin/vehicle-accounting?vehicleId=${encodeURIComponent(vId)}`);
      const json = await res.json();
      if (json.success && json.data) {
        setVehAccData(json.data);
      }
    } catch {}
    setLoadingAcc(false);
  };

  const handleOpenVehicleAccounts = (v: any) => {
    setSelectedVehicle(v);
    setAccountTab("TRIPS");
    loadVehicleAccounting(v.id);
  };

  const handleSaveTripSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle || !tripForm.route.trim()) return;
    const res = await fetch("/api/admin/vehicle-accounting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId: selectedVehicle.id, recordType: "TRIP", ...tripForm }),
    });
    const json = await res.json().catch(() => null);
    if (json?.success) {
      setTripForm({
        date: new Date().toISOString().slice(0, 10),
        challanNumber: "",
        route: "",
        grossEarnings: "",
        dieselLiters: "",
        dieselCost: "",
        tollCost: "",
        bhattaCost: "",
        otherCost: "",
      });
      loadVehicleAccounting(selectedVehicle.id);
    }
  };

  const handleSaveVehicleExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle || !expenseForm.itemName.trim() || !expenseForm.amount) return;
    const res = await fetch("/api/admin/vehicle-accounting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId: selectedVehicle.id, recordType: "EXPENSE", ...expenseForm }),
    });
    const json = await res.json().catch(() => null);
    if (json?.success) {
      setExpenseForm({
        date: new Date().toISOString().slice(0, 10),
        category: "TYRES",
        itemName: "",
        supplierName: "",
        amount: "",
        paidAmount: "",
      });
      loadVehicleAccounting(selectedVehicle.id);
    }
  };

  const [historySearch, setHistorySearch] = useState("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState("");

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deleteVehicle, setDeleteVehicle] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const [formData, setFormData] = useState({
    vehicleNumber: "",
    registrationNumber: "",
    vehicleType: "Heavy Truck (22-Wheeler)",
    make: "Hino",
    model: "700 Series",
    year: "2022",
    capacity: "35",
    ownerName: "SPD Logistics Fleet",
    currentLocation: "Lahore Terminal",
    route: "Lahore - Karachi Highway",
    driverId: "",
    status: "AVAILABLE",
    notes: "",
  });

  const getLocalVehicles = (): any[] => {
    return getStoredVehicles();
  };

  const getDeletedVehicleIds = (): string[] => {
    return getStoredDeletedVehicleIds();
  };

  const saveLocalVehicle = (v: any) => {
    saveStoredVehicle(v);
  };

  const removeLocalVehicle = (id: string, vehicleNumber?: string) => {
    removeStoredVehicle(id);
    if (vehicleNumber) removeStoredVehicle(vehicleNumber);
  };

  const fetchVehicles = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (statusFilter) params.append("status", statusFilter);

      let apiList: any[] = [];
      try {
        const res = await fetch(`/api/admin/vehicles?${params.toString()}`);
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          apiList = data.data;
        }
      } catch (err) {
        console.warn("API vehicle fetch error:", err);
      }

      if (apiList.length === 0 && isSupabaseConfigured) {
        try {
          const { data, error } = await supabase
            .from("vehicles")
            .select("*")
            .order("created_at", { ascending: false });
          if (!error && Array.isArray(data)) {
            apiList = data.map((sv: any) => ({
              ...sv,
              id: sv.id,
              vehicleNumber: sv.vehicle_number || sv.registration_number,
              registrationNumber: sv.registration_number || sv.vehicle_number,
              vehicleType: sv.vehicle_type || sv.type || "Heavy Truck",
              capacity: sv.capacity || "",
              status: sv.status || "AVAILABLE",
              createdAt: sv.created_at,
            }));
          }
        } catch {}
      }

      if (apiList.length > 0 && typeof window !== "undefined") {
        try {
          localStorage.setItem("spd_vehicles", JSON.stringify(apiList));
        } catch {}
      }

      // Fallback merge
      const localList = getLocalVehicles();
      const deletedIds = getDeletedVehicleIds();
      let list = mergeLocalWithApi(localList, apiList, deletedIds, "vehicleNumber").filter(
        (v) => !deletedIds.includes(v.vehicleNumber)
      );

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (v) =>
            v.vehicleNumber?.toLowerCase().includes(q) ||
            v.registrationNumber?.toLowerCase().includes(q) ||
            v.make?.toLowerCase().includes(q) ||
            v.model?.toLowerCase().includes(q) ||
            v.ownerName?.toLowerCase().includes(q) ||
            v.driver?.name?.toLowerCase().includes(q)
        );
      }
      if (statusFilter) {
        list = list.filter((v) => v.status === statusFilter);
      }

      // Dynamically link created and local bilties to vehicles
      const allBilties = getStoredBilties();

      for (const v of list) {
        const vNumNorm = (v.vehicleNumber || v.registrationNumber || "").toLowerCase().replace(/[\s-]/g, "");
        const matched = allBilties.filter((b: any) => {
          const bVNumNorm = (b.vehicleNumber || b.vehicle?.vehicleNumber || "").toLowerCase().replace(/[\s-]/g, "");
          const matchVNum = bVNumNorm && vNumNorm && (bVNumNorm === vNumNorm || bVNumNorm.includes(vNumNorm) || vNumNorm.includes(bVNumNorm));
          const matchVId = b.vehicleId && String(b.vehicleId) === String(v.id);
          const matchDriver = (v.driverId && String(b.driverId) === String(v.driverId)) || (v.driver?.name && b.driverName?.toLowerCase() === v.driver.name.toLowerCase());
          return matchVNum || matchVId || matchDriver;
        });

        const existing = Array.isArray(v.consignments) ? v.consignments : [];
        const combined = [...existing];
        for (const m of matched) {
          if (!combined.some((c: any) => c.id === m.id || c.biltyNumber === m.biltyNumber)) {
            combined.unshift(m);
          }
        }

        v.consignments = combined;
      }

      setVehicles(list);
    } catch (err) {
      console.error("Error fetching vehicles:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteVehicle = async () => {
    if (!deleteVehicle) return;
    setDeleting(true);
    try {
      removeLocalVehicle(deleteVehicle.id, deleteVehicle.vehicleNumber);
      setVehicles((prev) =>
        prev.filter((v) => v.id !== deleteVehicle.id && v.vehicleNumber !== deleteVehicle.vehicleNumber)
      );

      if (selectedVehicle?.id === deleteVehicle.id || selectedVehicle?.vehicleNumber === deleteVehicle.vehicleNumber) {
        setSelectedVehicle(null);
      }

      if (isSupabaseConfigured && deleteVehicle) {
        try {
          await supabase.from("vehicles").delete().eq("id", deleteVehicle.id);
        } catch (sbErr) {
          console.warn("Supabase vehicle delete error:", sbErr);
        }
      }

      fetch(`/api/admin/vehicles?id=${deleteVehicle.id}`, {
        method: "DELETE",
      }).catch(() => {});

      setActionFeedback({
        type: "success",
        text: `Vehicle ${deleteVehicle.vehicleNumber} deleted successfully from fleet.`,
      });
      setDeleteVehicle(null);
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      setActionFeedback({ type: "error", text: "Unable to delete vehicle." });
    } finally {
      setDeleting(false);
    }
  };

  const fetchDrivers = async () => {
    try {
      let apiDrivers: any[] = [];
      try {
        const res = await fetch("/api/admin/drivers");
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          apiDrivers = data.data;
        }
      } catch {}
      setDrivers(mergeLocalWithApi(getStoredDrivers(), apiDrivers, getDeletedDriverIds()));
    } catch (err) {
      console.error("Error fetching drivers:", err);
      setDrivers(getStoredDrivers());
    }
  };

  useEffect(() => {
    fetchVehicles();
    fetchDrivers();

    let channel: any = null;
    if (isSupabaseConfigured) {
      channel = supabase
        .channel("realtime-vehicles")
        .on("postgres_changes", { event: "*", schema: "public", table: "vehicles" }, () => {
          fetchVehicles();
        })
        .subscribe();
    }

    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [search, statusFilter]);

  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError("");

    try {
      const assignedDriver = drivers.find((d) => d.id === formData.driverId);
      const clientUuid = generateUUID();
      const newVeh = {
        id: clientUuid,
        vehicleNumber: formData.vehicleNumber.trim().toUpperCase(),
        registrationNumber: formData.registrationNumber.trim() || `REG-${formData.vehicleNumber.trim().toUpperCase()}`,
        vehicleType: formData.vehicleType,
        make: formData.make,
        model: formData.model,
        year: formData.year ? parseInt(formData.year) : 2022,
        capacity: formData.capacity ? parseFloat(formData.capacity) : 35,
        ownerName: formData.ownerName,
        currentLocation: formData.currentLocation,
        route: formData.route,
        status: formData.status,
        driver: assignedDriver ? { id: assignedDriver.id, name: assignedDriver.name, phone: assignedDriver.phone } : null,
        consignments: [],
        _count: { consignments: 0 },
        createdAt: new Date().toISOString(),
      };

      // Save to localStorage immediately
      saveLocalVehicle(newVeh);

      // Prepend to vehicles state immediately
      setVehicles((prev) => [newVeh, ...prev]);

      // Fire background API call
      fetch("/api/admin/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      }).catch((err) => console.warn("Background vehicle API save:", err));

      if (isSupabaseConfigured) {
        try {
          const { success, data: sbData } = await safeUpsertVehicle({
            vehicle_number: newVeh.vehicleNumber,
            registration_number: newVeh.registrationNumber || newVeh.vehicleNumber,
            vehicle_type: newVeh.vehicleType || "22-Wheeler Container Carrier",
            capacity: newVeh.capacity || null,
            driver_name: assignedDriver?.name || null,
            driver_phone: assignedDriver?.phone || null,
            status: newVeh.status || "AVAILABLE",
            created_at: newVeh.createdAt,
          });
          if (success && sbData?.id) {
            newVeh.id = sbData.id;
          }
        } catch (sbErr: any) {
          console.warn("Supabase vehicle save notice:", sbErr);
        }
      }

      setAddModalOpen(false);
      setFormData({
        vehicleNumber: "",
        registrationNumber: "",
        vehicleType: "Heavy Truck (22-Wheeler)",
        make: "Hino",
        model: "700 Series",
        year: "2022",
        capacity: "35",
        ownerName: "SPD Logistics Fleet",
        currentLocation: "Lahore Terminal",
        route: "Lahore - Karachi Highway",
        driverId: "",
        status: "AVAILABLE",
        notes: "",
      });
    } catch (err: any) {
      setFormError(err.message || "Failed to add vehicle");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportExcel = () => {
    if (!vehicles.length) return;
    const data = vehicles.map((v) => ({
      "Vehicle #": v.vehicleNumber || "",
      "Registration #": v.registrationNumber || "",
      "Type": v.vehicleType || "",
      "Make & Model": `${v.make || ""} ${v.model || ""}`.trim(),
      "Year": v.year || "",
      "Capacity (Tons)": v.capacity || "",
      "Owner / Fleet": v.ownerName || "",
      "Current Location": v.currentLocation || "",
      "Route": v.route || "",
      "Assigned Driver": v.driver?.name || v.driverName || "-",
      "Status": v.status || "AVAILABLE",
      "Notes": v.notes || "",
    }));
    exportToExcel(data, "SPD_Fleet_Vehicles");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            Fleet Vehicles & Transport Assets
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage heavy cargo trucks, trailers, container carriers, driver assignments, and routes.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            onClick={handleExportExcel}
            disabled={!vehicles.length}
            className="w-full sm:w-auto rounded-xl bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300 text-xs font-bold gap-2 h-10 px-4 shadow-xs"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Export Excel</span>
          </Button>

          <Button
            onClick={() => router.push("/admin/vehicles/new")}
            className="w-full sm:w-auto bg-spd-blue hover:bg-spd-blueHover text-white font-bold text-xs rounded-xl shadow-md gap-2 h-10 px-4 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Register Vehicle</span>
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search vehicle #, model, route, location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs w-full"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="flex-1 sm:flex-initial h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-[130px]"
          >
            <option value="">All Statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="ON_TRIP">On Trip</option>
            <option value="MAINTENANCE">Maintenance</option>
          </select>
          <Button
            variant="ghost"
            size="icon"
            onClick={fetchVehicles}
            className="h-10 w-10 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {actionFeedback && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-center justify-between transition-all ${
            actionFeedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300"
              : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === "success" ? (
              <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span>{actionFeedback.text}</span>
          </div>
          <button
            onClick={() => setActionFeedback(null)}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            ✕
          </button>
        </div>
      )}

      {/* Vehicles Table */}
      {loading ? (
        <LogisticsTableSkeleton rows={6} subtitle="Loading Fleet Vehicles & Status..." />
      ) : vehicles.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No records found"
          description="Click '+ Add New' to create your first entry."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <Table className="min-w-[850px]">
            <TableHeader className="bg-slate-50/70 dark:bg-slate-800/50">
              <TableRow>
                <TableHead className="text-xs font-bold">Plate / Number</TableHead>
                <TableHead className="text-xs font-bold">Type & Model</TableHead>
                <TableHead className="text-xs font-bold">Capacity</TableHead>
                <TableHead className="text-xs font-bold">Assigned Driver</TableHead>
                <TableHead className="text-xs font-bold">Current Hub & Route</TableHead>
                <TableHead className="text-xs font-bold">Status</TableHead>
                <TableHead className="text-xs font-bold text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vehicles.map((v) => (
                <TableRow
                  key={v.id}
                  id={`record-${v.id}`}
                  data-record-id={v.id}
                  className={cn(
                    "hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-all",
                    highlightClass(v.id) || highlightClass(v.vehicleNumber)
                  )}
                >
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-spd-blue flex items-center justify-center font-bold text-xs">
                        <Truck className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-black text-xs text-slate-900 dark:text-white">{v.vehicleNumber}</p>
                        <p className="text-[10px] text-slate-400">{v.ownerName}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {v.vehicleType}
                    </p>
                    <p className="text-[10px] text-slate-400">{v.make} {v.model} ({v.year || "N/A"})</p>
                  </TableCell>
                  <TableCell className="text-xs font-bold text-slate-900 dark:text-white">
                    <span className="block">{v.authorizedCapacity || v.capacity ? `${v.authorizedCapacity || v.capacity} Tons` : "N/A"}</span>
                    {v.loadedCapacity && (
                      <span className="text-[10px] text-slate-500 font-normal block">Loaded: {v.loadedCapacity} T</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {v.driver ? (
                      <div className="flex items-center gap-1.5">
                        <UserCog className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {v.driver.name}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 italic">No driver assigned</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-spd-red" />
                        {v.currentLocation || "Hub"}
                      </p>
                      <p className="text-[10px] text-slate-400">{v.currentRoute || v.route || "National Highway"}</p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span
                      className={`text-[10px] px-2.5 py-1 rounded-full font-bold ${
                        v.status === "AVAILABLE"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                          : v.status === "ASSIGNED" || v.status === "ON_TRIP" || v.status === "IN_TRANSIT"
                          ? "bg-blue-100 text-spd-blue dark:bg-blue-950/60 dark:text-blue-400"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                      }`}
                    >
                      {v.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenVehicleAccounts(v)}
                        className="h-8 px-2.5 rounded-lg text-xs font-bold gap-1.5 border-spd-blue/30 text-spd-blue hover:bg-spd-blue/10"
                        title="Open Vehicle Accounts, Trip Settlement & Maintenance"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Accounts</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => router.push(`/admin/vehicles/${v.id}/edit`)}
                        className="h-8 w-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg"
                        title="Edit vehicle details & specs"
                      >
                        <Edit className="w-4 h-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* VEHICLE ACCOUNTS, TRIP SETTLEMENT, MAINTENANCE & HISTORY MODAL */}
      <Dialog
        open={!!selectedVehicle}
        onOpenChange={() => {
          setSelectedVehicle(null);
          setHistorySearch("");
          setHistoryStatusFilter("");
        }}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col rounded-2xl p-6 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 overflow-hidden">
          <DialogHeader className="border-b pb-3 shrink-0 print:hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <DialogTitle className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Truck className="w-5 h-5 text-spd-blue" />
                  Vehicle Accounts — {selectedVehicle?.vehicleNumber}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-1">
                  {selectedVehicle?.vehicleType} &bull; {selectedVehicle?.make || ""} {selectedVehicle?.model || ""} &bull; Location: {selectedVehicle?.currentLocation || "Hub"} &bull; Route: {selectedVehicle?.currentRoute || selectedVehicle?.route || "Nationwide"}
                </DialogDescription>
              </div>
              <span className="text-xs px-3 py-1 rounded-full font-bold bg-blue-50 text-spd-blue border border-blue-200">
                {selectedVehicle?.status}
              </span>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-emerald-700 block">Trip Earnings</span>
                <span className="font-mono font-black text-emerald-700 text-sm">
                  {formatCurrency(vehAccData.summary?.totalTripEarnings || 0)}
                </span>
              </div>
              <div className="bg-rose-50 dark:bg-rose-950/40 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-rose-700 block">Diesel &amp; Road Costs</span>
                <span className="font-mono font-black text-rose-700 text-sm">
                  {formatCurrency(vehAccData.summary?.totalTripCosts || 0)}
                </span>
              </div>
              <div className="bg-blue-50 dark:bg-blue-950/40 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-spd-blue block">Net Trip Balance</span>
                <span className="font-mono font-black text-spd-blue text-sm">
                  {formatCurrency(vehAccData.summary?.netTripResult || 0)}
                </span>
              </div>
              <div className="bg-amber-50 dark:bg-amber-950/40 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-amber-700 block">Tyres / Parts Credit Due</span>
                <span className="font-mono font-black text-amber-700 text-sm">
                  {formatCurrency(vehAccData.summary?.totalMaintenanceCreditPending || 0)}
                </span>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1.5 pt-2 flex-wrap">
              {(
                [
                  { id: "TRIPS", label: "Trip Settlements" },
                  { id: "EXPENSES", label: "Tyres / Spare Parts / Credit" },
                  { id: "SPECS", label: "Technical Specs & Docs" },
                  { id: "BILTIES", label: `Bilty History (${selectedVehicle?.consignments?.length || 0})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAccountTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    accountTab === tab.id
                      ? "bg-spd-blue text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto pt-3 space-y-4 print:hidden">
            {accountTab === "TRIPS" && (
              <div className="space-y-4">
                <form onSubmit={handleSaveTripSettlement} className="p-3 rounded-xl border bg-slate-50 dark:bg-slate-800/40 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <Input
                    type="date"
                    value={tripForm.date}
                    onChange={(e) => setTripForm({ ...tripForm, date: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    placeholder="Challan #"
                    value={tripForm.challanNumber}
                    onChange={(e) => setTripForm({ ...tripForm, challanNumber: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    required
                    placeholder="Route (e.g. KHI -> LHR) *"
                    value={tripForm.route}
                    onChange={(e) => setTripForm({ ...tripForm, route: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900 sm:col-span-2"
                  />
                  <Input
                    type="number"
                    placeholder="Trip Earnings (PKR)"
                    value={tripForm.grossEarnings}
                    onChange={(e) => setTripForm({ ...tripForm, grossEarnings: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    type="number"
                    placeholder="Diesel Litres"
                    value={tripForm.dieselLiters}
                    onChange={(e) => setTripForm({ ...tripForm, dieselLiters: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    type="number"
                    placeholder="Diesel Cost (PKR)"
                    value={tripForm.dieselCost}
                    onChange={(e) => setTripForm({ ...tripForm, dieselCost: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    type="number"
                    placeholder="Toll / Police (PKR)"
                    value={tripForm.tollCost}
                    onChange={(e) => setTripForm({ ...tripForm, tollCost: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    type="number"
                    placeholder="Driver Bhatta (PKR)"
                    value={tripForm.bhattaCost}
                    onChange={(e) => setTripForm({ ...tripForm, bhattaCost: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    type="number"
                    placeholder="Other Expense (PKR)"
                    value={tripForm.otherCost}
                    onChange={(e) => setTripForm({ ...tripForm, otherCost: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Button type="submit" size="sm" className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold sm:col-span-2">
                    + Record Trip Settlement
                  </Button>
                </form>

                {loadingAcc ? (
                  <p className="text-xs text-slate-400">Loading trips...</p>
                ) : (vehAccData.trips || []).length === 0 ? (
                  <p className="text-xs text-slate-400 italic text-center py-4">No trip settlement entries recorded yet.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px] font-bold">Date / Challan</TableHead>
                        <TableHead className="text-[11px] font-bold">Route</TableHead>
                        <TableHead className="text-[11px] font-bold text-right">Earnings</TableHead>
                        <TableHead className="text-[11px] font-bold text-right">Diesel</TableHead>
                        <TableHead className="text-[11px] font-bold text-right">Toll/Bhatta/Other</TableHead>
                        <TableHead className="text-[11px] font-bold text-right">Net</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {vehAccData.trips.map((t: any) => (
                        <TableRow key={t.id} className="text-xs">
                          <TableCell className="font-mono">{t.date} {t.challanNumber ? `• #${t.challanNumber}` : ""}</TableCell>
                          <TableCell className="font-semibold">{t.route}</TableCell>
                          <TableCell className="text-right font-mono text-emerald-600">{formatCurrency(t.grossEarnings || 0)}</TableCell>
                          <TableCell className="text-right font-mono">{t.dieselLiters ? `${t.dieselLiters}L • ` : ""}{formatCurrency(t.dieselCost || 0)}</TableCell>
                          <TableCell className="text-right font-mono">{formatCurrency((t.tollCost || 0) + (t.bhattaCost || 0) + (t.otherCost || 0))}</TableCell>
                          <TableCell className="text-right font-mono font-black">{formatCurrency(t.netBalance || 0)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            )}

            {accountTab === "EXPENSES" && (
              <div className="space-y-4">
                <form onSubmit={handleSaveVehicleExpense} className="p-3 rounded-xl border bg-slate-50 dark:bg-slate-800/40 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <Input
                    type="date"
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <select
                    value={expenseForm.category}
                    onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                    className="h-9 px-2 rounded-xl border bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <option value="TYRES">Tyres / Tube</option>
                    <option value="SPARE_PARTS">Spare Parts</option>
                    <option value="OIL_SERVICE">Engine / Gear / Diff Oil</option>
                    <option value="CREDIT_PURCHASE">Credit Purchase (Udhaar)</option>
                    <option value="WORKSHOP">Workshop / Mechanic</option>
                  </select>
                  <Input
                    required
                    placeholder="Item / Work Description *"
                    value={expenseForm.itemName}
                    onChange={(e) => setExpenseForm({ ...expenseForm, itemName: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    placeholder="Supplier / Vendor Shop"
                    value={expenseForm.supplierName}
                    onChange={(e) => setExpenseForm({ ...expenseForm, supplierName: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <Input
                    type="number"
                    required
                    placeholder="Total Bill (PKR) *"
                    value={expenseForm.amount}
                    onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                    className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                  />
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      placeholder="Paid Now"
                      value={expenseForm.paidAmount}
                      onChange={(e) => setExpenseForm({ ...expenseForm, paidAmount: e.target.value })}
                      className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900 flex-1"
                    />
                    <Button type="submit" size="sm" className="h-9 rounded-xl bg-spd-blue hover:bg-blue-700 text-white text-xs font-bold">
                      + Add
                    </Button>
                  </div>
                </form>

                {(vehAccData.expenses || []).length === 0 ? (
                  <p className="text-xs text-slate-400 italic text-center py-4">No tyre, oil, spare parts, or credit purchases logged yet.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px] font-bold">Date</TableHead>
                        <TableHead className="text-[11px] font-bold">Category</TableHead>
                        <TableHead className="text-[11px] font-bold">Item / Supplier</TableHead>
                        <TableHead className="text-[11px] font-bold text-right">Bill</TableHead>
                        <TableHead className="text-[11px] font-bold text-right">Paid</TableHead>
                        <TableHead className="text-[11px] font-bold text-right">Credit Due</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {vehAccData.expenses.map((ex: any) => (
                        <TableRow key={ex.id} className="text-xs">
                          <TableCell className="font-mono">{ex.date}</TableCell>
                          <TableCell className="font-bold">{ex.category}</TableCell>
                          <TableCell>
                            <span className="font-semibold block">{ex.itemName}</span>
                            {ex.supplierName && <span className="text-[10px] text-slate-500">{ex.supplierName}</span>}
                          </TableCell>
                          <TableCell className="text-right font-mono">{formatCurrency(ex.amount || 0)}</TableCell>
                          <TableCell className="text-right font-mono text-emerald-600">{formatCurrency(ex.paidAmount || 0)}</TableCell>
                          <TableCell className="text-right font-mono font-bold text-rose-600">{formatCurrency(ex.creditDue || 0)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            )}

            {accountTab === "SPECS" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Diesel Avg (km/L)</span>
                    <span className="font-bold">{selectedVehicle?.fuelConsumptionKmPerLiter || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Dual Tank Capacity</span>
                    <span className="font-bold">{selectedVehicle?.dualTankLiters ? `${selectedVehicle.dualTankLiters} L` : "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Tyre Size</span>
                    <span className="font-bold">{selectedVehicle?.tyreSize || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Authorized / Loaded</span>
                    <span className="font-bold">{selectedVehicle?.authorizedCapacity || selectedVehicle?.capacity || "N/A"} / {selectedVehicle?.loadedCapacity || "—"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Engine Oil</span>
                    <span className="font-bold">{selectedVehicle?.engineOilSpec || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Gear Oil</span>
                    <span className="font-bold">{selectedVehicle?.gearOilSpec || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Diff Oil</span>
                    <span className="font-bold">{selectedVehicle?.diffOilSpec || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Synced Location</span>
                    <span className="font-bold text-spd-red">{selectedVehicle?.currentLocation || "Hub"}</span>
                  </div>
                </div>
                {Array.isArray(selectedVehicle?.documentPhotos) && selectedVehicle.documentPhotos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {selectedVehicle.documentPhotos.map((src: string, idx: number) => (
                      <div key={idx} className="rounded-xl overflow-hidden border h-20 bg-slate-100">
                        <img src={src} alt={`Vehicle Doc ${idx + 1}`} className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {accountTab === "BILTIES" && (() => {
              const list = (selectedVehicle?.consignments || []).filter((c: any) => {
                const matchesSearch = !historySearch ||
                  c.biltyNumber?.toLowerCase().includes(historySearch.toLowerCase()) ||
                  c.senderName?.toLowerCase().includes(historySearch.toLowerCase()) ||
                  c.receiverName?.toLowerCase().includes(historySearch.toLowerCase());
                const matchesStatus = !historyStatusFilter || c.shipmentStatus === historyStatusFilter;
                return matchesSearch && matchesStatus;
              });

              if (list.length === 0) {
                return (
                  <div className="py-10 text-center">
                    <Package className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No consignments found</p>
                  </div>
                );
              }

              return (
                <Table className="min-w-[700px]">
                  <TableHeader className="bg-slate-50/70 dark:bg-slate-800/50">
                    <TableRow>
                      <TableHead className="text-xs font-bold">Bilty #</TableHead>
                      <TableHead className="text-xs font-bold">Date</TableHead>
                      <TableHead className="text-xs font-bold">Route</TableHead>
                      <TableHead className="text-xs font-bold">Customer &amp; Consignee</TableHead>
                      <TableHead className="text-xs font-bold">Weight</TableHead>
                      <TableHead className="text-xs font-bold">Freight</TableHead>
                      <TableHead className="text-xs font-bold">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map((c: any) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-mono font-black text-xs text-spd-red">{c.biltyNumber}</TableCell>
                        <TableCell className="text-xs whitespace-nowrap">{formatDate(c.date)}</TableCell>
                        <TableCell className="text-xs font-semibold">{c.origin} &rarr; {c.destination}</TableCell>
                        <TableCell className="text-xs">{c.receiverName} ({c.senderName})</TableCell>
                        <TableCell className="text-xs font-bold">{c.weight ? `${c.weight} kg` : "N/A"}</TableCell>
                        <TableCell className="text-xs font-black">{formatCurrency(c.totalAmount || 0)}</TableCell>
                        <TableCell className="text-[10px] font-bold">{c.shipmentStatus?.replace(/_/g, " ")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              );
            })()}
          </div>

          {/* Modal Footer (Screen-only) */}
          <DialogFooter className="border-t pt-3 mt-2 flex flex-row items-center justify-between print:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedVehicle(null)}
              className="rounded-xl text-xs font-semibold"
            >
              Close
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => window.print()}
              className="bg-spd-blue hover:bg-blue-700 text-white font-bold text-xs rounded-xl gap-2 shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Statement</span>
            </Button>
          </DialogFooter>

          {/* DEDICATED A4 PRINTABLE LEDGER SHEET */}
          <div
            id="printable-statement"
            data-print-target="true"
            className="printable-document hidden print:block font-sans text-black p-4 space-y-3 bg-white"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3">
              <div className="flex items-center gap-3">
                <img
                  src="/images/spd-logo.jpg"
                  alt="SPD Logistics"
                  className="h-14 w-auto object-contain rounded border border-slate-300"
                />
                <div>
                  <h1 className="text-xl font-black tracking-tight text-red-600">
                    SUPER PAK DATA GOODS TRANSPORT CO.
                  </h1>
                  <p className="text-[11px] font-bold text-blue-900 uppercase">
                    Fleet Operations &bull; Vehicle Ledger & Bilty History Statement &bull; Est. 1996
                  </p>
                  <p className="text-[10px] text-slate-600">
                    Central Terminal: Bhati Gate Transport Center, Lahore &bull; Karachi Port Hub &bull; 0325 2024433 / 0300 2024433
                  </p>
                </div>
              </div>
              <div className="text-right border-2 border-slate-900 p-2 rounded-lg bg-slate-50">
                <p className="text-[9px] font-bold uppercase text-slate-500">STATEMENT DATE</p>
                <p className="text-xs font-black text-slate-900">{new Date().toLocaleDateString("en-PK", { dateStyle: "long" })}</p>
                <p className="text-[9px] font-mono text-slate-600 mt-0.5">FLEET REF: {selectedVehicle?.vehicleNumber}</p>
              </div>
            </div>

            {/* Vehicle Specifications Block */}
            <div className="border border-slate-300 rounded-lg p-2.5 bg-slate-50/50">
              <p className="text-[10px] font-bold uppercase text-blue-900 border-b border-slate-200 pb-1 mb-2">
                Commercial Fleet Vehicle Profile
              </p>
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Registration / Plate</span>
                  <span className="font-mono font-bold text-slate-900">{selectedVehicle?.vehicleNumber}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Type & Body</span>
                  <span className="font-semibold text-slate-800">{selectedVehicle?.vehicleType}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Make / Model / Year</span>
                  <span className="font-semibold text-slate-800">{selectedVehicle?.make} {selectedVehicle?.model} ({selectedVehicle?.year || "N/A"})</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Rated Capacity</span>
                  <span className="font-bold text-slate-900">{selectedVehicle?.capacity ? `${selectedVehicle.capacity} Tons` : "N/A"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Primary Highway Route</span>
                  <span className="font-semibold text-slate-800">{selectedVehicle?.route || "Nationwide Highway"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Current Terminal Hub</span>
                  <span className="font-semibold text-slate-800">{selectedVehicle?.currentLocation || "Lahore Central Terminal"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Assigned Driver</span>
                  <span className="font-bold text-slate-900">{selectedVehicle?.driver?.name || "Assigned Fleet Driver"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Operational Status</span>
                  <span className="font-bold uppercase text-slate-900">{selectedVehicle?.status}</span>
                </div>
              </div>
            </div>

            {/* Performance Summary Metrics */}
            <div className="grid grid-cols-4 gap-2 border border-slate-300 rounded-lg p-2 text-center bg-white">
              <div>
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Total Consignments</span>
                <span className="text-sm font-black text-slate-900">{selectedVehicle?.consignments?.length || 0}</span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-emerald-600 block">Delivered Trips</span>
                <span className="text-sm font-black text-emerald-700">
                  {selectedVehicle?.consignments?.filter((c: any) => c.shipmentStatus === 'DELIVERED').length || 0}
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-blue-600 block">Active In-Transit</span>
                <span className="text-sm font-black text-blue-700">
                  {selectedVehicle?.consignments?.filter((c: any) => c.shipmentStatus !== 'DELIVERED' && c.shipmentStatus !== 'CANCELLED').length || 0}
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-red-600 block">Total Freight Value</span>
                <span className="text-sm font-black text-red-700">
                  {formatCurrency(selectedVehicle?.consignments?.reduce((sum: number, c: any) => sum + (c.totalAmount || 0), 0) || 0)}
                </span>
              </div>
            </div>

            {/* Bilty Records Table */}
            <div>
              <p className="text-[11px] font-black uppercase text-slate-800 mb-1">
                Consignment Bilty Records & Trip Manifest
              </p>
              <table className="w-full border-collapse border border-slate-300 text-[10px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-300 p-1.5 text-left">Bilty #</th>
                    <th className="border border-slate-300 p-1.5 text-left">Date</th>
                    <th className="border border-slate-300 p-1.5 text-left">Shipper / Sender</th>
                    <th className="border border-slate-300 p-1.5 text-left">Consignee / Receiver</th>
                    <th className="border border-slate-300 p-1.5 text-left">Route</th>
                    <th className="border border-slate-300 p-1.5 text-right">Cargo</th>
                    <th className="border border-slate-300 p-1.5 text-right">Freight (PKR)</th>
                    <th className="border border-slate-300 p-1.5 text-center">Payment</th>
                    <th className="border border-slate-300 p-1.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedVehicle?.consignments || []).slice(0, 8).map((c: any, i: number) => (
                    <tr key={c.id || i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                      <td className="border border-slate-300 p-1 font-mono font-bold text-red-700">{c.biltyNumber}</td>
                      <td className="border border-slate-300 p-1 whitespace-nowrap">{formatDate(c.date)}</td>
                      <td className="border border-slate-300 p-1 font-medium">{c.senderName}</td>
                      <td className="border border-slate-300 p-1 font-medium">{c.receiverName}</td>
                      <td className="border border-slate-300 p-1">{c.origin} &rarr; {c.destination}</td>
                      <td className="border border-slate-300 p-1 text-right font-medium">{c.weight ? `${c.weight} kg` : `${c.quantity || 1} pkgs`}</td>
                      <td className="border border-slate-300 p-1 text-right font-black">{formatCurrency(c.totalAmount || 0)}</td>
                      <td className="border border-slate-300 p-1 text-center font-bold uppercase">{c.paymentStatus}</td>
                      <td className="border border-slate-300 p-1 text-center font-semibold">{c.shipmentStatus?.replace(/_/g, ' ')}</td>
                    </tr>
                  ))}
                  {(selectedVehicle?.consignments?.length || 0) > 8 && (
                    <tr className="bg-slate-50 text-[9px] text-slate-600 italic font-medium">
                      <td colSpan={9} className="border border-slate-300 p-1 text-center">
                        (+ {(selectedVehicle?.consignments?.length || 0) - 8} additional consignments recorded in SPD Portal)
                      </td>
                    </tr>
                  )}
                  {(!selectedVehicle?.consignments || selectedVehicle.consignments.length === 0) && (
                    <tr>
                      <td colSpan={9} className="border border-slate-300 p-2 text-center text-slate-400 italic">
                        No recent consignment history found for this vehicle.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Official Signatures Row */}
            <div className="grid grid-cols-3 gap-8 pt-4 text-center text-xs">
              <div className="border-t border-slate-400 pt-1.5">
                <p className="font-bold text-slate-900">Fleet Dispatch Officer</p>
                <p className="text-[10px] text-slate-500 mt-0.5">SPD Logistics Terminal</p>
              </div>
              <div className="border-t border-slate-400 pt-1.5">
                <p className="font-bold text-slate-900">Vehicle Driver / Incharge</p>
                <p className="text-[10px] text-slate-500 mt-0.5">Verified & Signed</p>
              </div>
              <div className="border-t border-slate-400 pt-1.5">
                <p className="font-bold text-slate-900">Accounts & Audit Department</p>
                <p className="text-[10px] text-slate-500 mt-0.5">Official Stamp & Date</p>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* DELETE VEHICLE CONFIRMATION DIALOG */}
      <Dialog open={!!deleteVehicle} onOpenChange={(open) => !open && setDeleteVehicle(null)}>
        <DialogContent className="max-w-md rounded-2xl p-6 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <DialogTitle className="text-lg font-black text-slate-900 dark:text-white">
              Delete Fleet Vehicle?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 pt-1 leading-relaxed">
              Are you sure you want to remove vehicle <span className="font-bold text-slate-900 dark:text-white">{deleteVehicle?.vehicleNumber}</span> ({deleteVehicle?.vehicleType}) from the fleet roster? This action will remove it from active assignments.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-0 mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteVehicle(null)}
              disabled={deleting}
              className="rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteVehicle}
              disabled={deleting}
              className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white gap-2 shadow-md shadow-rose-600/20"
            >
              {deleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>Confirm Delete</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
