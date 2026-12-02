"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  UserCog,
  Truck,
  Camera,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Phone,
  CreditCard,
  Calendar,
  Lock,
  MapPin,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormSectionCard } from "@/components/shared/form-section-card";
import { SearchableSelect, SearchableOption } from "@/components/shared/searchable-select";
import {
  getStoredVehicles,
  getDeletedVehicleIds,
  saveStoredDriver,
  mergeLocalWithApi,
} from "@/lib/local-persistence";
import { compressImageFile } from "@/lib/accounting-math";
import { supabase, isSupabaseConfigured, generateUUID } from "@/lib/supabase";

const LICENSE_OPTIONS = ["HTV", "LTV", "PSV", "Motorcar / Jeep", "Motorcycle"];
const VEHICLE_TYPE_OPTIONS = [
  "22-Wheeler Trailer",
  "Container Carrier",
  "10-Wheeler Truck",
  "6-Wheeler Mazda",
  "Open Body Truck",
  "Pickup / Shehzore",
];

export default function NewDriverPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(true);

  const [formData, setFormData] = useState({
    name: "",
    designation: "Fleet Driver",
    driverRank: "Senior Driver",
    employmentType: "Permanent",
    joiningDate: new Date().toISOString().slice(0, 10),
    experienceYears: "",
    licenseTypes: [] as string[],
    customLicenseType: "",
    drivenVehicleTypes: [] as string[],
    salary: "",
    salaryBasis: "Monthly Salary",
    phone: "",
    email: "",
    password: "",
    cnic: "",
    licenseNumber: "",
    licenseExpiry: "",
    cnicFrontPhoto: "",
    cnicBackPhoto: "",
    licenseFrontPhoto: "",
    licenseBackPhoto: "",
    address: "",
    emergencyContact: "",
    assignedVehicleId: "",
    vehicleNumber: "",
    status: "AVAILABLE",
    photo: "",
    notes: "",
  });

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    const fetchVehicles = async () => {
      try {
        setLoadingVehicles(true);
        let apiList: any[] = [];
        try {
          const res = await fetch("/api/admin/vehicles");
          const data = await res.json();
          if (data.success && Array.isArray(data.data)) {
            apiList = data.data;
          }
        } catch {}

        setVehicles(mergeLocalWithApi(getStoredVehicles(), apiList, getDeletedVehicleIds(), "registrationNumber"));
      } catch (err) {
        console.warn("Error fetching vehicles:", err);
        setVehicles(getStoredVehicles());
      } finally {
        setLoadingVehicles(false);
      }
    };

    fetchVehicles();
  }, []);

  const validateImageFile = (file: File): string | null => {
    const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    const ext = file.name.substring(file.name.lastIndexOf(".")).toLowerCase();
    const allowedExts = [".jpg", ".jpeg", ".png", ".webp"];
    if (!allowedTypes.includes(file.type.toLowerCase()) && !allowedExts.includes(ext)) {
      return "Invalid file format. Only JPG, JPEG, PNG, and WebP images are allowed.";
    }
    if (file.size > 5 * 1024 * 1024) {
      return "File size exceeds 5MB limit. Please choose a smaller photo.";
    }
    return null;
  };

  const handleUploadPhoto = async (file: File): Promise<string> => {
    if (isSupabaseConfigured) {
      try {
        const fileExt = file.name.split(".").pop() || "jpg";
        const filePath = `driver-${Date.now()}.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(filePath, file, { cacheControl: "3600", upsert: true });

        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage
            .from("avatars")
            .getPublicUrl(filePath);
          if (publicUrlData?.publicUrl) {
            return publicUrlData.publicUrl;
          }
        }
      } catch {}
    }
    try {
      return await compressImageFile(file, 768, 0.72);
    } catch {
      return "";
    }
  };

  const handleDocPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: "cnicFrontPhoto" | "cnicBackPhoto" | "licenseFrontPhoto" | "licenseBackPhoto"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1024, 0.72);
      if (compressed) {
        setFormData((prev) => ({ ...prev, [field]: compressed }));
      }
    } catch {}
    e.target.value = "";
  };

  const vehicleOptions: SearchableOption[] = vehicles.map((v) => ({
    value: v.id,
    label: v.vehicleNumber || v.registrationNumber || "Truck",
    subLabel: `${v.vehicleType || v.type || "Truck"} • ${v.make || ""} ${v.model || ""}`.trim(),
    meta: v,
  }));

  const isSubmittingRef = React.useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || submitting) return;

    if (!formData.name.trim()) {
      setFormError("Driver Full Name is required.");
      return;
    }

    isSubmittingRef.current = true;
    setSubmitting(true);
    setFormError("");
    setSuccessMessage("");

    try {
      let photoUrl = "";
      if (photoFile) {
        photoUrl = await handleUploadPhoto(photoFile);
      }

      const uniqueId = generateUUID();
      const timestamp = new Date().toISOString();
      const cleanPhone = formData.phone.trim() || null;
      const cleanEmail = formData.email.trim() || null;
      const cleanCnic = formData.cnic.trim() || null;
      const cleanLicense = formData.licenseNumber.trim() || null;
      const finalPassword = formData.password.trim() || "driver123";

      const selectedVeh = vehicles.find((v) => String(v.id) === String(formData.assignedVehicleId));
      const finalVehicleNumber =
        formData.vehicleNumber?.trim() || selectedVeh?.vehicleNumber || selectedVeh?.registrationNumber || null;

      const combinedLicenseTypes = [
        ...formData.licenseTypes,
        ...(formData.customLicenseType.trim() ? [formData.customLicenseType.trim()] : []),
      ];

      const apiRes = await fetch("/api/admin/drivers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: uniqueId,
          ...formData,
          licenseTypes: combinedLicenseTypes,
          phone: cleanPhone,
          email: cleanEmail,
          password: finalPassword,
          cnic: cleanCnic,
          licenseNumber: cleanLicense,
          vehicleNumber: finalVehicleNumber,
          photo: photoUrl || null,
        }),
      });
      const apiJson = await apiRes.json().catch(() => null);
      if (!apiRes.ok || !apiJson?.success) {
        throw new Error(apiJson?.error || "Database Save Failed: Could not register driver.");
      }

      const persisted = apiJson.data?.driver || {
        id: uniqueId,
        ...formData,
        licenseTypes: combinedLicenseTypes,
        phone: cleanPhone,
        cnic: cleanCnic,
        licenseNumber: cleanLicense,
        vehicleNumber: finalVehicleNumber,
        photo: photoUrl || null,
        createdAt: timestamp,
      };
      saveStoredDriver(persisted);

      setSuccessMessage(`Record created successfully! Driver ${formData.name} registered.`);
      setTimeout(() => {
        router.push(`/admin/drivers?highlight=${uniqueId}`);
      }, 900);
    } catch (err: any) {
      console.error("[NewDriver] Error:", err);
      setFormError(err.message || "Failed to register driver.");
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-20 max-w-5xl mx-auto">
      {/* Top Header / Breadcrumb / Back button */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link
            href="/admin/drivers"
            className="inline-flex items-center gap-1.5 text-spd-blue hover:text-spd-red transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Drivers</span>
          </Link>
          <span>/</span>
          <span className="text-slate-700 dark:text-slate-200">Register New Driver</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              Register New Driver
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Add verified commercial driver records, vehicle assignments & portal login access.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push("/admin/drivers")}
            className="w-fit rounded-xl text-xs font-bold gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Drivers</span>
          </Button>
        </div>
      </div>

      {formError && (
        <div className="p-4 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs font-bold rounded-xl border border-red-200 dark:border-red-800 flex items-center gap-2 animate-in fade-in">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {successMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {/* SECTION 1: PROFILE PHOTO */}
        <FormSectionCard
          title="Driver Profile Photograph"
          description="Upload clear passport size face photograph for ID badges"
          icon={Camera}
        >
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="w-24 h-24 rounded-full overflow-hidden shrink-0 border-2 border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center relative shadow-xs">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserCog className="w-10 h-10 text-slate-400" />
              )}
            </div>
            <div className="space-y-2 text-center sm:text-left flex-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const err = validateImageFile(file);
                  if (err) {
                    setFormError(err);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                    return;
                  }
                  setFormError("");
                  setPhotoFile(file);
                  setPhotoPreview(URL.createObjectURL(file));
                }}
              />
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl text-xs font-bold gap-1.5"
                >
                  <Camera className="w-4 h-4 text-spd-red" />
                  <span>{photoPreview ? "Change Photo" : "Upload Photo"}</span>
                </Button>
                {photoPreview && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoPreview("");
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Remove</span>
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-slate-400">JPG, JPEG, PNG, or WebP up to 5MB.</p>
            </div>
          </div>
        </FormSectionCard>

        {/* SECTION 2: DRIVER INFORMATION */}
        <FormSectionCard
          title="Driver Identification"
          description="Legal personal identity and operational status"
          icon={UserCog}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Driver Full Name *
              </Label>
              <Input
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Contact Phone Number (Optional)
              </Label>
              <Input
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                CNIC Number (Optional)
              </Label>
              <Input
                value={formData.cnic}
                onChange={(e) => setFormData({ ...formData, cnic: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Staff Designation / Role *
              </Label>
              <select
                value={formData.designation}
                onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="Fleet Driver">Fleet Driver</option>
                <option value="Branch Manager">Branch Manager</option>
                <option value="Cashier / Accountant">Cashier / Accountant</option>
                <option value="Labour / Loader">Labour / Loader</option>
                <option value="Thekadar">Thekadar</option>
                <option value="Market Staff">Market Staff</option>
                <option value="Office Staff">Office Staff</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Salary Basis / Type
              </Label>
              <select
                value={formData.salaryBasis}
                onChange={(e) => setFormData({ ...formData, salaryBasis: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="Monthly Salary">Monthly Salary</option>
                <option value="Per Trip Commission">Per Trip Commission</option>
                <option value="Daily Wage">Daily Wage</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Fixed Salary / Trip Rate (PKR)
              </Label>
              <Input
                type="number"
                placeholder="e.g. 45000"
                value={formData.salary}
                onChange={(e) => setFormData({ ...formData, salary: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Initial Duty Status
              </Label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
              >
                <option value="AVAILABLE">AVAILABLE (Ready for assignment)</option>
                <option value="ON_TRIP">ON_TRIP (En route on trip)</option>
                <option value="RESTING">RESTING (Off-duty rest period)</option>
                <option value="MAINTENANCE">MAINTENANCE (Assisting vehicle repair)</option>
                <option value="OFF_DUTY">OFF_DUTY (Leave / Off-duty)</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
          </div>
        </FormSectionCard>

        {/* SECTION 3: LICENSE, EXPERIENCE & DOCUMENTS */}
        <FormSectionCard
          title="License, Rank, Experience & Document Scans"
          description="Permits, vehicle class proficiency, seniority rank, joining date, and compressed ID/license photos"
          icon={FileText}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Driving License Number (Optional)
              </Label>
              <Input
                value={formData.licenseNumber}
                onChange={(e) => setFormData({ ...formData, licenseNumber: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                License Expiry Date
              </Label>
              <Input
                type="date"
                value={formData.licenseExpiry}
                onChange={(e) => setFormData({ ...formData, licenseExpiry: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Emergency Contact Phone
              </Label>
              <Input
                value={formData.emergencyContact}
                onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Driver Rank / Grade
              </Label>
              <select
                value={formData.driverRank}
                onChange={(e) => setFormData({ ...formData, driverRank: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
              >
                <option value="Senior Driver">Senior Driver</option>
                <option value="Junior Driver">Junior Driver</option>
                <option value="Helper / Cleaner">Helper / Cleaner</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Employment Classification
              </Label>
              <select
                value={formData.employmentType}
                onChange={(e) => setFormData({ ...formData, employmentType: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
              >
                <option value="Permanent">Permanent Staff</option>
                <option value="New">New / Probation</option>
                <option value="Contract">Trip / Contract Basis</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Joining Date &amp; Experience (Yrs)
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={formData.joiningDate}
                  onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                  className="rounded-xl h-10 text-xs flex-1"
                />
                <Input
                  type="number"
                  min={0}
                  max={50}
                  placeholder="Yrs"
                  value={formData.experienceYears}
                  onChange={(e) => setFormData({ ...formData, experienceYears: e.target.value })}
                  className="rounded-xl h-10 text-xs w-20"
                />
              </div>
            </div>
          </div>

          {/* License Types */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300 block">
              Held License Categories
            </Label>
            <div className="flex flex-wrap gap-2 items-center">
              {LICENSE_OPTIONS.map((opt) => {
                const checked = formData.licenseTypes.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        licenseTypes: checked
                          ? prev.licenseTypes.filter((x) => x !== opt)
                          : [...prev.licenseTypes, opt],
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      checked
                        ? "bg-spd-blue text-white border-spd-blue"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
              <Input
                value={formData.customLicenseType}
                onChange={(e) => setFormData({ ...formData, customLicenseType: e.target.value })}
                placeholder="Custom permit..."
                className="rounded-xl h-8 text-xs w-44"
              />
            </div>
          </div>

          {/* Driven Vehicle Types */}
          <div className="pt-3 space-y-2">
            <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300 block">
              Driven Vehicle Experience
            </Label>
            <div className="flex flex-wrap gap-2">
              {VEHICLE_TYPE_OPTIONS.map((vType) => {
                const active = formData.drivenVehicleTypes.includes(vType);
                return (
                  <button
                    key={vType}
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        drivenVehicleTypes: active
                          ? prev.drivenVehicleTypes.filter((x) => x !== vType)
                          : [...prev.drivenVehicleTypes, vType],
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      active
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {vType}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compressed Document Scans */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(
              [
                { key: "cnicFrontPhoto", label: "CNIC Front Pic" },
                { key: "cnicBackPhoto", label: "CNIC Back Pic" },
                { key: "licenseFrontPhoto", label: "License Front Pic" },
                { key: "licenseBackPhoto", label: "License Back Pic" },
              ] as const
            ).map((doc) => {
              const val = formData[doc.key];
              return (
                <div key={doc.key} className="p-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 text-center space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 block">
                    {doc.label}
                  </span>
                  {val ? (
                    <div className="relative">
                      <img src={val} alt={doc.label} className="h-16 w-full object-cover rounded-lg" />
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, [doc.key]: "" }))}
                        className="absolute top-1 right-1 bg-red-600 text-white rounded-full w-4 h-4 text-[10px] font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <label className="cursor-pointer inline-flex items-center justify-center gap-1 text-[11px] font-bold text-spd-blue hover:underline py-3">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleDocPhotoUpload(e, doc.key)}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </FormSectionCard>

        {/* SECTION 4: VEHICLE ASSIGNMENT */}
        <FormSectionCard
          title="Vehicle Assignment"
          description="Select existing fleet vehicle to assign to this driver"
          icon={Truck}
        >
          <div className="space-y-1.5 max-w-xl">
            <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
              Assigned Vehicle (Searchable Dropdown)
            </Label>
            <SearchableSelect
              options={vehicleOptions}
              value={formData.assignedVehicleId}
              onChange={(val, meta) => {
                setFormData({
                  ...formData,
                  assignedVehicleId: val,
                  vehicleNumber: meta?.vehicleNumber || "",
                });
              }}
              emptyMessage={loadingVehicles ? "Loading vehicles..." : "No vehicles available in database."}
            />
            {formData.vehicleNumber && (
              <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                Assigned: {formData.vehicleNumber}
              </p>
            )}
          </div>
        </FormSectionCard>

        {/* SECTION 5: ADDRESS & NOTES */}
        <FormSectionCard
          title="Address & Operational Notes"
          description="Permanent residential address and special notes"
          icon={MapPin}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Permanent Address
              </Label>
              <Input
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Operational / Medical Notes
              </Label>
              <Input
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>
          </div>
        </FormSectionCard>

        {/* SECTION 6: LOGIN CREDENTIALS */}
        <FormSectionCard
          title="Driver Portal Login Access"
          description="Direct credentials for driver consignment app access"
          icon={Lock}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-spd-blue">
                Driver Login Email (Optional)
              </Label>
              <Input
                type="email"
                placeholder="Optional login email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="rounded-xl h-10 text-xs border-blue-200 dark:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-spd-blue">
                Driver Portal Password (Optional)
              </Label>
              <Input
                type="password"
                placeholder="Defaults to admin"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="rounded-xl h-10 text-xs border-blue-200 dark:border-blue-900"
              />
            </div>
          </div>
        </FormSectionCard>

        {/* Sticky Action Bar */}
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-md flex items-center justify-end gap-3 sticky bottom-4 z-30">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push("/admin/drivers")}
            className="rounded-xl text-xs font-semibold px-5"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-spd-red hover:bg-spd-redHover text-white text-xs font-bold px-6 shadow-md gap-2"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCog className="w-4 h-4" />}
            <span>{submitting ? "Registering..." : "Register Driver"}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}
