"use client";

import React, { useState, useEffect, useCallback } from "react";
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
import {
  Shield,
  ShieldCheck,
  Plus,
  Search,
  KeyRound,
  Trash2,
  CheckCircle,
  AlertTriangle,
  Loader2,
  RefreshCw,
  Lock,
} from "lucide-react";
import { formatDate } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import {
  ALL_PERMISSION_DEFINITIONS,
  ADMIN_EMPLOYEE_ROLES,
  ROLE_PERMISSION_PRESETS,
  resolveEffectivePermissions,
  PermissionKey,
} from "@/lib/permissions";

const PRIMARY_SUPER_ADMIN_ID = "a42a888d-75d5-43e9-8d80-f42587510bc5";
const PROTECTED_EMAILS = [
  "spd@gmail.com",
  "admin@spdlogistics.com",
  "superpakdata@gmail.com",
];

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Admin (Full Access)",
  ADMIN: "Administrator (All Modules)",
  BOOKING_OPERATOR: "Booking Operator (Bilty & Customers)",
  DISPATCH_MANAGER: "Dispatch Manager (Challan & Fleet)",
  ACCOUNTANT: "Accountant (Cash Books, Invoices & Reports)",
  DELIVERY_CLERK: "Delivery Clerk (Arrivals & Handover)",
  FLEET_MANAGER: "Fleet Manager (Vehicles & Drivers)",
  VIEW_ONLY: "View-Only Monitor",
  STAFF: "General Staff Operator",
  CUSTOMER: "Customer Portal Account",
  DRIVER: "Driver Portal Account",
};

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editRightsUser, setEditRightsUser] = useState<any>(null);
  const [editRole, setEditRole] = useState("STAFF");
  const [editPermissions, setEditPermissions] = useState<PermissionKey[]>([]);
  const [resetPasswordUser, setResetPasswordUser] = useState<any>(null);
  const [newPassword, setNewPassword] = useState("");
  const [deleteUser, setDeleteUser] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [actionFeedback, setActionFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "BOOKING_OPERATOR",
    permissions: Array.from(resolveEffectivePermissions("BOOKING_OPERATOR")) as PermissionKey[],
  });

  // Authoritative server fetch from Supabase-backed API
  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (roleFilter !== "ALL") params.append("role", roleFilter);
      if (statusFilter !== "ALL") params.append("status", statusFilter);

      const res = await fetch(`/api/admin/users?${params.toString()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setUsers(data.data);
      }
    } catch (err) {
      console.error("Error fetching authoritative users:", err);
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);

  // Real-time synchronization & auto-refresh across devices
  useEffect(() => {
    fetchUsers();

    // Supabase Realtime Channel
    const channel = supabase
      .channel("realtime-admin-users-mgmt")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "admin_users" },
        () => {
          fetchUsers();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "customers" },
        () => {
          fetchUsers();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "drivers" },
        () => {
          fetchUsers();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_settings" },
        () => {
          fetchUsers();
        }
      )
      .subscribe();

    // Browser focus & online listeners for instant reconnect refresh (mobile / laptop)
    const handleRevalidate = () => fetchUsers();
    window.addEventListener("focus", handleRevalidate);
    window.addEventListener("online", handleRevalidate);

    return () => {
      channel.unsubscribe();
      window.removeEventListener("focus", handleRevalidate);
      window.removeEventListener("online", handleRevalidate);
    };
  }, [fetchUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.error || "Failed to create user account.");
        return;
      }

      setAddModalOpen(false);
      setFormData({
        name: "",
        email: "",
        phone: "",
        password: "",
        role: "BOOKING_OPERATOR",
        permissions: Array.from(resolveEffectivePermissions("BOOKING_OPERATOR")) as PermissionKey[],
      });
      setActionFeedback({ type: "success", text: `User account "${data.data?.name || formData.name}" registered successfully.` });
      fetchUsers();
    } catch (err: any) {
      setFormError(err.message || "Network error. Failed to create user.");
    } finally {
      setSubmitting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleSaveRights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRightsUser) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editRightsUser.id,
          role: editRole,
          permissions: editPermissions,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setEditRightsUser(null);
        setActionFeedback({
          type: "success",
          text: `Rights and role updated for "${editRightsUser.name}" (${editPermissions.length} permissions enabled).`,
        });
        fetchUsers();
      } else {
        setActionFeedback({ type: "error", text: data.error || "Failed to update employee rights." });
      }
    } catch {
      setActionFeedback({ type: "error", text: "Network error saving rights." });
    } finally {
      setSubmitting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleToggleStatus = async (user: any) => {
    if (isProtectedUser(user.email) || user.id === PRIMARY_SUPER_ADMIN_ID) {
      setActionFeedback({ type: "error", text: "Cannot deactivate the primary Super Administrator account." });
      setTimeout(() => setActionFeedback(null), 5000);
      return;
    }

    const nextStatus = user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: user.id, status: nextStatus }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: nextStatus } : u)));
        setActionFeedback({ type: "success", text: `User status updated to ${nextStatus}.` });
        fetchUsers();
      } else {
        setActionFeedback({ type: "error", text: data.error || "Failed to update user status in the database." });
      }
    } catch {
      setActionFeedback({ type: "error", text: "Network error. Failed to update status." });
    } finally {
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordUser || !newPassword) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: resetPasswordUser.id, password: newPassword }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setResetPasswordUser(null);
        setNewPassword("");
        setActionFeedback({ type: "success", text: `Password for "${resetPasswordUser.name}" reset successfully.` });
      } else {
        setActionFeedback({ type: "error", text: data.error || "Failed to reset password." });
      }
    } catch {
      setActionFeedback({ type: "error", text: "Network error. Failed to reset user password." });
    } finally {
      setSubmitting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUser) return;

    if (isProtectedUser(deleteUser.email) || deleteUser.id === PRIMARY_SUPER_ADMIN_ID) {
      setActionFeedback({ type: "error", text: "Cannot delete the primary Super Administrator account." });
      setTimeout(() => setActionFeedback(null), 5000);
      setDeleteUser(null);
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/users?id=${encodeURIComponent(deleteUser.id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        setUsers((prev) => prev.filter((u) => u.id !== deleteUser.id));
        setActionFeedback({ type: "success", text: data.message || `User "${deleteUser.name}" removed successfully.` });
        setDeleteUser(null);
        fetchUsers();
      } else {
        // Safe deletion rule: If database request fails, retain record in UI and show clear error
        setActionFeedback({ type: "error", text: data.error || "Failed to delete user in the database." });
      }
    } catch (err: any) {
      setActionFeedback({ type: "error", text: err.message || "Network error. User deletion aborted." });
    } finally {
      setDeleting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const isProtectedUser = (email?: string) => {
    if (!email) return false;
    return PROTECTED_EMAILS.includes(email.toLowerCase().trim());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            User Management &amp; Authorization
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Authoritative cloud database directory: manage Super Admins, System Staff, Customers, and Fleet Pilots with real-time multi-device sync.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          <Button
            onClick={fetchUsers}
            variant="outline"
            size="sm"
            className="w-full sm:w-auto rounded-xl border-slate-200 dark:border-slate-800 text-xs font-bold gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
          <Button
            onClick={() => setAddModalOpen(true)}
            className="w-full sm:w-auto bg-spd-red hover:bg-spd-redHover text-white font-bold text-xs rounded-xl shadow-md gap-2 h-10 px-4"
          >
            <Plus className="w-4 h-4" />
            <span>Add Authorized User</span>
          </Button>
        </div>
      </div>

      {actionFeedback && (
        <div
          className={`p-4 rounded-xl text-xs font-bold flex items-center justify-between gap-3 border animate-fade-in ${
            actionFeedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
              : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === "success" ? (
              <CheckCircle className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{actionFeedback.text}</span>
          </div>
          <button
            onClick={() => setActionFeedback(null)}
            className="text-slate-400 hover:text-slate-600 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search by name, email, phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs w-full"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex-1 sm:flex-initial min-w-[140px]"
          >
            <option value="ALL">All Roles</option>
            {ADMIN_EMPLOYEE_ROLES.map((r) => (
              <option key={r} value={r}>{r.replace(/_/g, " ")}</option>
            ))}
            <option value="CUSTOMER">Customer</option>
            <option value="DRIVER">Driver</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex-1 sm:flex-initial min-w-[120px]"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-8 h-8 animate-spin text-spd-red" />
          <p className="text-xs text-slate-500 font-medium">Loading authoritative user accounts from Supabase...</p>
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          icon={Shield}
          title="No users found"
          description="Try adjusting your search criteria or register a new system user."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <Table className="min-w-[850px]">
            <TableHeader className="bg-slate-50/80 dark:bg-slate-800/50">
              <TableRow>
                <TableHead className="font-bold text-xs">Name &amp; Identity</TableHead>
                <TableHead className="font-bold text-xs">Email / Login</TableHead>
                <TableHead className="font-bold text-xs">Phone</TableHead>
                <TableHead className="font-bold text-xs">Role &amp; Rights</TableHead>
                <TableHead className="font-bold text-xs">Access Status</TableHead>
                <TableHead className="font-bold text-xs">Registered Date</TableHead>
                <TableHead className="font-bold text-xs text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => {
                const isOwner = isProtectedUser(u.email) || u.id === PRIMARY_SUPER_ADMIN_ID;
                const isStaffAccount = u.role !== "CUSTOMER" && u.role !== "DRIVER";
                return (
                  <TableRow key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center border border-slate-200 dark:border-slate-700 shrink-0">
                          {u.name ? u.name.slice(0, 2).toUpperCase() : "US"}
                        </div>
                        <div>
                          <span className="font-bold text-xs text-slate-900 dark:text-white block">
                            {u.name}
                          </span>
                          {isOwner && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.2 rounded border border-amber-200 dark:border-amber-800">
                              <Lock className="w-2.5 h-2.5" /> Primary Super Admin
                            </span>
                          )}
                          {u.customer && (
                            <span className="text-[10px] text-slate-400 block truncate max-w-[150px]">
                              Customer: {u.customer.companyName || u.customer.name}
                            </span>
                          )}
                          {u.driver && (
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block">
                              Fleet Pilot {u.driver.vehicleNumber ? `(${u.driver.vehicleNumber})` : ""}
                            </span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {u.email}
                    </TableCell>
                    <TableCell className="text-xs text-slate-500 font-medium">
                      {u.phone || "—"}
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <span
                          className={`inline-block text-[10px] px-2.5 py-1 rounded-full font-black uppercase tracking-wider ${
                            u.role === "SUPER_ADMIN"
                              ? "bg-red-100 dark:bg-red-950/60 text-spd-red border border-red-200 dark:border-red-900"
                              : u.role === "ADMIN"
                              ? "bg-blue-100 dark:bg-blue-950/60 text-spd-blue border border-blue-200 dark:border-blue-900"
                              : u.role === "DRIVER"
                              ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900"
                              : u.role === "CUSTOMER"
                              ? "bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-900"
                              : "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                          }`}
                        >
                          {String(u.role || "STAFF").replace(/_/g, " ")}
                        </span>
                        {isStaffAccount && (
                          <span className="block text-[10px] text-slate-500">
                            {isOwner ? "All Modules (Full Root Rights)" : `${Array.isArray(u.permissions) ? u.permissions.length : 0} module rights enabled`}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <button
                        onClick={() => handleToggleStatus(u)}
                        disabled={isOwner}
                        className={`text-[10px] px-2.5 py-1 rounded-full font-bold transition-colors ${
                          isOwner
                            ? "cursor-not-allowed opacity-90 "
                            : "cursor-pointer hover:opacity-80 "
                        }${
                          u.status === "ACTIVE"
                            ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                        }`}
                        title={isOwner ? "Primary account status cannot be changed" : "Click to toggle status"}
                      >
                        {u.status}
                      </button>
                    </TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {u.createdAt ? formatDate(u.createdAt) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {isStaffAccount && !isOwner && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5 rounded-lg text-[11px] font-bold text-indigo-600 border-indigo-200 hover:bg-indigo-50 dark:border-indigo-900 dark:hover:bg-indigo-950/50 gap-1"
                            title="Assign Role & Module Rights"
                            onClick={() => {
                              setEditRightsUser(u);
                              setEditRole(u.role || "STAFF");
                              setEditPermissions(
                                Array.from(resolveEffectivePermissions(u.role || "STAFF", u.permissions)) as PermissionKey[]
                              );
                            }}
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Rights</span>
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50"
                          title="Reset Password"
                          onClick={() => {
                            setResetPasswordUser(u);
                            setNewPassword("");
                          }}
                        >
                          <KeyRound className="w-4 h-4" />
                        </Button>

                        {isOwner ? (
                          <span
                            className="h-8 w-8 flex items-center justify-center text-slate-300 dark:text-slate-600"
                            title="Primary system administrator account is protected and cannot be deleted"
                          >
                            <Lock className="w-4 h-4" />
                          </span>
                        ) : (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                            title="Delete User"
                            onClick={() => setDeleteUser(u)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* MODAL 1: ADD NEW USER + GRANULAR RIGHTS */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-spd-red" />
              Register New Employee / System User
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Create an employee login and control exactly which modules they can view, book, account, or edit.
            </DialogDescription>
          </DialogHeader>

          {formError && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-xs font-semibold rounded-xl border border-red-200 dark:border-red-800">
              {formError}
            </div>
          )}

          <form onSubmit={handleCreateUser} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                  Full Name *
                </Label>
                <Input
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="rounded-xl h-10 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                  Login Email / Identifier *
                </Label>
                <Input
                  required
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="rounded-xl h-10 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                  Contact Phone
                </Label>
                <Input
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="rounded-xl h-10 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                  Initial Password *
                </Label>
                <Input
                  required
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="rounded-xl h-10 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                Role Preset *
              </Label>
              <select
                value={formData.role}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  const preset = Array.from(resolveEffectivePermissions(nextRole)) as PermissionKey[];
                  setFormData({ ...formData, role: nextRole, permissions: preset });
                }}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                <option value="BOOKING_OPERATOR">{ROLE_LABELS.BOOKING_OPERATOR}</option>
                <option value="DISPATCH_MANAGER">{ROLE_LABELS.DISPATCH_MANAGER}</option>
                <option value="ACCOUNTANT">{ROLE_LABELS.ACCOUNTANT}</option>
                <option value="DELIVERY_CLERK">{ROLE_LABELS.DELIVERY_CLERK}</option>
                <option value="FLEET_MANAGER">{ROLE_LABELS.FLEET_MANAGER}</option>
                <option value="VIEW_ONLY">{ROLE_LABELS.VIEW_ONLY}</option>
                <option value="STAFF">{ROLE_LABELS.STAFF}</option>
                <option value="ADMIN">{ROLE_LABELS.ADMIN}</option>
                <option value="CUSTOMER">{ROLE_LABELS.CUSTOMER}</option>
                <option value="DRIVER">{ROLE_LABELS.DRIVER}</option>
              </select>
            </div>

            {formData.role !== "CUSTOMER" && formData.role !== "DRIVER" && (
              <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                    Module Access Rights ({formData.permissions.length} Selected)
                  </Label>
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          permissions: ALL_PERMISSION_DEFINITIONS.map((p) => p.key),
                        })
                      }
                      className="text-spd-blue hover:underline"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, permissions: ["dashboard"] })}
                      className="text-slate-500 hover:underline"
                    >
                      Reset Minimal
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {ALL_PERMISSION_DEFINITIONS.map((perm) => {
                    const checked = formData.permissions.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? "bg-white dark:bg-slate-900 border-spd-blue/40 text-slate-900 dark:text-white"
                            : "bg-transparent border-slate-200 dark:border-slate-700 text-slate-500"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...formData.permissions, perm.key]
                              : formData.permissions.filter((k) => k !== perm.key);
                            setFormData({ ...formData, permissions: next });
                          }}
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          <strong className="block font-bold">{perm.label}</strong>
                          <span className="text-[10px] text-slate-400">{perm.group}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <DialogFooter className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddModalOpen(false)}
                className="rounded-xl text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-spd-red hover:bg-spd-redHover text-white font-bold text-xs rounded-xl shadow-md gap-2"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Create Employee Login</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 1B: EDIT EMPLOYEE ROLE & MODULE RIGHTS */}
      <Dialog open={!!editRightsUser} onOpenChange={(open) => !open && setEditRightsUser(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              Edit Employee Rights — {editRightsUser?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update role preset or toggle individual operational/accounting permissions for {editRightsUser?.email}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveRights} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                Role Preset
              </Label>
              <select
                value={editRole}
                onChange={(e) => {
                  const r = e.target.value;
                  setEditRole(r);
                  setEditPermissions(Array.from(resolveEffectivePermissions(r)) as PermissionKey[]);
                }}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {ADMIN_EMPLOYEE_ROLES.filter((r) => r !== "SUPER_ADMIN").map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                  Permissions ({editPermissions.length} Enabled)
                </Label>
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setEditPermissions(ALL_PERMISSION_DEFINITIONS.map((p) => p.key))}
                    className="text-spd-blue hover:underline"
                  >
                    Enable All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setEditPermissions(ROLE_PERMISSION_PRESETS[editRole] || ["dashboard"])}
                    className="text-slate-500 hover:underline"
                  >
                    Reset Role Default
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {ALL_PERMISSION_DEFINITIONS.map((perm) => {
                  const checked = editPermissions.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? "bg-white dark:bg-slate-900 border-indigo-500/40 text-slate-900 dark:text-white"
                          : "bg-transparent border-slate-200 dark:border-slate-700 text-slate-500"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setEditPermissions((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, perm.key]))
                              : prev.filter((k) => k !== perm.key)
                          );
                        }}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span>
                        <strong className="block font-bold">{perm.label}</strong>
                        <span className="text-[10px] text-slate-400">{perm.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditRightsUser(null)} className="rounded-xl text-xs font-semibold">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Employee Rights"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: RESET PASSWORD */}
      <Dialog open={!!resetPasswordUser} onOpenChange={() => setResetPasswordUser(null)}>
        <DialogContent className="max-w-md rounded-2xl p-6 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-500" />
              Reset Account Password
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update credentials for {resetPasswordUser?.name} ({resetPasswordUser?.email}).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleResetPassword} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                New Password
              </Label>
              <Input
                required
                type="password"
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetPasswordUser(null)}
                className="rounded-xl text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-md"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: CONFIRM DELETE USER */}
      <Dialog open={!!deleteUser} onOpenChange={(open) => !deleting && !open && setDeleteUser(null)}>
        <DialogContent className="max-w-md rounded-2xl p-6 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 text-red-600">
              <Trash2 className="w-5 h-5" />
              Delete User Account
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 mt-2 space-y-2">
              <span className="font-bold text-slate-900 dark:text-white text-sm block">
                Are you sure you want to delete this user?
              </span>
              <div className="p-3 bg-slate-100 dark:bg-slate-800/80 rounded-xl text-xs space-y-1 border border-slate-200/80 dark:border-slate-700/80">
                <p><strong>Name:</strong> {deleteUser?.name}</p>
                <p><strong>Email / Login:</strong> {deleteUser?.email}</p>
                <p><strong>Role:</strong> {deleteUser?.role}</p>
                <p><strong>Status:</strong> {deleteUser?.status}</p>
              </div>
              <span className="text-[11px] text-slate-500 block leading-relaxed">
                Deleting this account will immediately revoke all authentication access across all devices in real-time.
              </span>
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="flex gap-2 sm:justify-end mt-4">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteUser(null)}
              className="rounded-xl text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={handleDeleteUser}
              className="bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold gap-1.5 shadow-md"
            >
              {deleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>Delete User</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
