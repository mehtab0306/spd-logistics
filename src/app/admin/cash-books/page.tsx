"use client";

import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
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
  Wallet,
  Plus,
  Search,
  Printer,
  Download,
  ArrowUpRight,
  ArrowDownLeft,
  Loader2,
  RefreshCw,
  Building2,
  Calendar,
  CheckCircle2,
  Trash2,
  RotateCcw,
  Archive,
  Pencil,
  AlertTriangle,
  FileSpreadsheet,
  Truck,
  UserCheck,
  Package,
  FileText,
  Filter,
  Clock,
  ArrowRight,
  ArrowLeft,
  X,
  CreditCard,
  ChevronRight,
  ChevronLeft,
  Paperclip,
  ArrowLeftRight,
  FolderKanban,
  Users,
  Eye,
  EyeOff,
  History,
  ShieldAlert,
} from "lucide-react";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { useSmartHighlight } from "@/hooks/use-smart-highlight";
import { exportToExcel } from "@/lib/export-excel";
import { HybridCombobox } from "@/components/ui/hybrid-combobox";
import { VoucherImageAttachment } from "@/components/shared/voucher-image-attachment";
import { PrintHeader, PrintFooter } from "@/components/shared/print-letterhead";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

interface CashBookItem {
  id: string;
  name: string;
  city: string;
  station?: string;
  operatorName?: string;
  officeAddress?: string;
  description?: string;
  openingBalance: number;
  totalCredits: number;
  totalDebits: number;
  currentBalance: number;
  balance?: number;
  transactionCount: number;
  status: string;
  previousMonthBalance?: number;
  monthCashIn?: number;
  monthCashOut?: number;
  monthClosingBalance?: number;
  monthOperatingIn?: number;
  monthOperatingOut?: number;
  monthEntryCount?: number;
  hasIncompleteDates?: boolean;
  month?: string;
  nextVoucherNumber?: number;
}

interface TransactionAuditEntry {
  editedAt: string;
  editedBy: string;
  editReason?: string;
  previous: Record<string, any>;
  updated: Record<string, any>;
}

interface TransactionItem {
  id: string;
  cashBookId: string;
  date: string;
  voucherNumber?: string;
  supplierBillNumber?: string;
  description: string;
  category?: string;
  expenseFolder?: string;
  party?: string;
  accountPerson?: string;
  debit: number;
  credit: number;
  balance: number;
  runningBalance?: number;
  paymentMethod: string;
  notes?: string;
  targetAccountType?: string;
  targetAccountId?: string;
  targetAccountName?: string;
  targetCashBookId?: string;
  isInternalTransfer?: boolean;
  customerId?: string;
  customer?: { id: string; name: string; phone?: string; companyName?: string };
  vehicleId?: string;
  vehicleNumber?: string;
  vehicle?: { id: string; vehicleNumber: string; ownerName?: string };
  driverId?: string;
  driverName?: string;
  driver?: { id: string; name: string; phone?: string };
  biltyId?: string;
  biltyNumber?: string;
  bilty?: { id: string; biltyNumber: string; origin?: string; destination?: string };
  invoiceId?: string;
  invoiceNumber?: string;
  challanId?: string;
  challanNumber?: string;
  challan?: { id: string; challanNumber: string; truckNumber?: string };
  route?: string;
  attachment?: string;
  createdAt?: string;
  updatedAt?: string;
  editedBy?: string;
  auditTrail?: TransactionAuditEntry[];
}

function getKarachiMonthString(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
    }).format(date).slice(0, 7);
  } catch {
    return new Date().toISOString().slice(0, 7);
  }
}

function getKarachiTodayString(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function shiftMonthString(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split("-");
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = parseInt(mStr, 10) || 1;
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (!y || !m) return ym;
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

const DEFAULT_CASH_IN_CATEGORIES = [
  "Freight Collection",
  "Customer Payment",
  "Bank Withdrawal",
  "Capital Inflow",
  "Advance Received",
  "Driver Advance Return",
  "Refund / Claim",
  "Inter-Cash-Book Transfer In",
  "Other Income",
];

const DEFAULT_CASH_OUT_CATEGORIES = [
  "Diesel / Fuel",
  "Driver Advance / Trip Expense",
  "Driver Salary",
  "Employee Salary",
  "Transporter Payment",
  "Broker Payment",
  "Market Vehicle Freight Payment",
  "Vehicle Maintenance / Repair",
  "Tyres & Spare Parts",
  "Labour / Loading / Unloading",
  "Lifter / Crane Charges",
  "Local Delivery Expense",
  "Bilty Specific Expense",
  "Challan Trip Expense",
  "Godown Rent",
  "Electricity & Utilities",
  "Office Expense / Stationery",
  "Inter-Cash-Book Transfer",
  "Toll & Tax / Chungi",
  "Bank Deposit",
  "Other Operational Expense",
];

const DEFAULT_PAYMENT_MODES = [
  "CASH",
  "BANK TRANSFER",
  "CHEQUE",
  "ONLINE / JAZZCASH / EASYPAISA",
];

const EXPENSE_FOLDERS = [
  "Staff Salaries",
  "Office Expenses",
  "Godown Rent",
  "Electricity & Utilities",
  "Diesel / Fuel",
  "Driver & Trip Expense",
  "Broker & Freight Payment",
  "Tyres & Maintenance",
  "Loading / Labour",
  "Taxes & Tolls",
  "Internal Transfer",
  "Misc",
];

const LINKED_ACCOUNT_TYPES = [
  { value: "NONE", label: "Direct Counter / Expense Only (No Sub-Ledger)" },
  { value: "CUSTOMER", label: "Customer Account Ledger (Receivable / Credit)" },
  { value: "DRIVER", label: "Driver Account Ledger (Advance / Salary / Trip Allowance)" },
  { value: "MARKET_VEHICLE", label: "Market Vehicle Ledger (Hired Truck Advance / Balance)" },
  { value: "BROKER", label: "Broker / Commission Agent Payment" },
  { value: "COMPANY_VEHICLE_TRIP", label: "Company Vehicle Ledger (Diesel / Tyres / Parts / Repair)" },
  { value: "STAFF_EMPLOYEE", label: "Office Staff / Employee Salary & Advance" },
  { value: "SUPPLIER", label: "Supplier / Vendor (Tyre Shop / Fuel Pump / Parts)" },
  { value: "CASH_BOOK_TRANSFER", label: "Inter-Cash-Book Transfer (Move Cash Between Books)" },
];

export default function CashBooksPage() {
  return (
    <Suspense fallback={
      <div className="p-4">
        <LogisticsTableSkeleton rows={6} subtitle="Loading Cashbooks & Accounts Ledger..." />
      </div>
    }>
      <CashBooksContent />
    </Suspense>
  );
}

function CashBooksContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Highlight & navigation from Global Search
  const highlightParam = searchParams?.get("highlight");
  const bookIdParam = searchParams?.get("bookId");

  const [cashBooks, setCashBooks] = useState<CashBookItem[]>([]);
  const [selectedBook, setSelectedBook] = useState<CashBookItem | null>(null);
  const selectedBookRef = useRef<CashBookItem | null>(null);
  selectedBookRef.current = selectedBook;
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [txLoading, setTxLoading] = useState(false);
  const [apiLoadError, setApiLoadError] = useState<string | null>(null);
  const [txLoadError, setTxLoadError] = useState<string | null>(null);

  // Outer dashboard month selector & archive toggle
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getKarachiMonthString());
  const [includeArchived, setIncludeArchived] = useState<boolean>(false);

  // Persisted Custom Categories & Payment Modes
  const [customOptions, setCustomOptions] = useState<{
    cashInCategories: string[];
    cashOutCategories: string[];
    paymentModes: string[];
  }>({
    cashInCategories: [],
    cashOutCategories: [],
    paymentModes: [],
  });
  const [addOptionModal, setAddOptionModal] = useState<{
    open: boolean;
    optionType: "cashInCategory" | "cashOutCategory" | "paymentMode";
    value: string;
    saving: boolean;
  }>({
    open: false,
    optionType: "cashOutCategory",
    value: "",
    saving: false,
  });

  const allCashInCategories = useMemo(
    () => Array.from(new Set([...DEFAULT_CASH_IN_CATEGORIES, ...customOptions.cashInCategories])),
    [customOptions.cashInCategories]
  );
  const allCashOutCategories = useMemo(
    () => Array.from(new Set([...DEFAULT_CASH_OUT_CATEGORIES, ...customOptions.cashOutCategories])),
    [customOptions.cashOutCategories]
  );
  const allPaymentModes = useMemo(
    () => Array.from(new Set([...DEFAULT_PAYMENT_MODES, ...customOptions.paymentModes])),
    [customOptions.paymentModes]
  );

  // Reference data for transport & account linking
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [marketVehicles, setMarketVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerLoadError, setCustomerLoadError] = useState<string | null>(null);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [challans, setChallans] = useState<any[]>([]);
  const [bilties, setBilties] = useState<any[]>([]);

  // Dependent Challan Bilties (Cash OUT) & Customer Bills (Cash IN)
  const [challanBilties, setChallanBilties] = useState<any[]>([]);
  const [challanBiltiesLoading, setChallanBiltiesLoading] = useState(false);
  const [challanBiltiesError, setChallanBiltiesError] = useState<string | null>(null);
  const [customerBills, setCustomerBills] = useState<any[]>([]);
  const [customerBillsLoading, setCustomerBillsLoading] = useState(false);
  const [customerBillsError, setCustomerBillsError] = useState<string | null>(null);
  const [showTransportOverride, setShowTransportOverride] = useState(false);

  // Search & Filter state
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [expenseFolderFilter, setExpenseFolderFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "IN" | "OUT">("ALL");
  const [dateFilterMode, setDateFilterMode] = useState<"ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM">("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Modals
  const [cashInModalOpen, setCashInModalOpen] = useState(false);
  const [cashOutModalOpen, setCashOutModalOpen] = useState(false);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffForm, setStaffForm] = useState({
    kind: "STAFF" as "STAFF" | "SUPPLIER",
    name: "",
    phone: "",
    roleOrCategory: "",
    city: "Lahore",
    salaryMonthly: "",
    openingBalance: "0",
  });
  const [createBookOpen, setCreateBookOpen] = useState(false);
  const [deleteTx, setDeleteTx] = useState<TransactionItem | null>(null);
  const [deletingTx, setDeletingTx] = useState(false);
  const [archiveBookOpen, setArchiveBookOpen] = useState(false);
  const [archivingBook, setArchivingBook] = useState(false);
  const [editBookOpen, setEditBookOpen] = useState(false);
  const [editingBookData, setEditingBookData] = useState({
    name: "",
    city: "Lahore",
    description: "",
  });
  const [savingBookName, setSavingBookName] = useState(false);
  const [deleteBookOpen, setDeleteBookOpen] = useState(false);
  const [deletingBook, setDeletingBook] = useState(false);
  const [deleteBookPassword, setDeleteBookPassword] = useState("");
  const [showDeleteBookPassword, setShowDeleteBookPassword] = useState(false);
  const [deleteBookPasswordError, setDeleteBookPasswordError] = useState("");
  const [deleteBookHasTransactions, setDeleteBookHasTransactions] = useState<number | null>(null);

  // Full Entry View (Eye) & Password-Protected Edit Transaction Modals
  const [viewTx, setViewTx] = useState<TransactionItem | null>(null);
  const [editTx, setEditTx] = useState<TransactionItem | null>(null);
  const [editTxForm, setEditTxForm] = useState({
    date: "",
    amount: "",
    category: "",
    expenseFolder: "",
    paymentMethod: "CASH",
    supplierBillNumber: "",
    party: "",
    description: "",
    notes: "",
    vehicleNumber: "",
    driverName: "",
    challanNumber: "",
    biltyNumber: "",
    invoiceNumber: "",
    route: "",
    editReason: "",
    adminPassword: "",
  });
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editTxError, setEditTxError] = useState("");
  const [savingEditTx, setSavingEditTx] = useState(false);

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const submitLockRef = useRef(false);

  // Form states
  const [newBookData, setNewBookData] = useState({
    name: "",
    city: "Lahore",
    operatorName: "",
    officeAddress: "",
    description: "",
    openingBalance: "",
  });

  const initialTxState = {
    date: getKarachiTodayString(),
    amount: "",
    category: "",
    expenseFolder: "",
    party: "",
    description: "",
    paymentMethod: "CASH",
    voucherNumber: "",
    supplierBillNumber: "",
    notes: "",
    targetAccountType: "NONE",
    targetAccountId: "",
    targetAccountName: "",
    targetCashBookId: "",
    customerId: "",
    vehicleId: "",
    vehicleNumber: "",
    driverId: "",
    driverName: "",
    biltyId: "",
    biltyNumber: "",
    invoiceId: "",
    invoiceNumber: "",
    challanId: "",
    challanNumber: "",
    route: "",
    attachment: "",
  };

  const [txFormData, setTxFormData] = useState(initialTxState);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Dedicated Party Statement & Export state
  interface PartyStatementData {
    partyName: string;
    transactions: any[];
    totalIn: number;
    totalOut: number;
    balance: number;
    dateRange: string;
  }
  const [partyStatementModal, setPartyStatementModal] = useState<PartyStatementData | null>(null);
  const [printTarget, setPrintTarget] = useState<"BOOK" | "PARTY">("BOOK");

  // Smart highlight hook
  const { highlightClass } = useSmartHighlight(transactions);

  // 1. Initial Load of Cashbooks and Dropdown data with Real-time synchronization
  useEffect(() => {
    fetchCashBooks();
    fetchDropdownData();

    const handleFocus = () => {
      fetchCashBooks();
      if (selectedBookRef.current) {
        fetchTransactions(selectedBookRef.current.id);
      }
    };
    window.addEventListener("focus", handleFocus);

    if (isSupabaseConfigured) {
      const channel = supabase
        .channel("realtime-cash-books")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "cash_books" },
          () => {
            fetchCashBooks();
            if (selectedBookRef.current) {
              fetchTransactions(selectedBookRef.current.id);
            }
          }
        )
        .subscribe();

      return () => {
        window.removeEventListener("focus", handleFocus);
        supabase.removeChannel(channel);
      };
    }

    return () => window.removeEventListener("focus", handleFocus);
  }, [selectedMonth, includeArchived]);

  // 2. Respond to bookIdParam when books are loaded
  useEffect(() => {
    if (bookIdParam && cashBooks.length > 0) {
      const match = cashBooks.find((b) => b.id === bookIdParam);
      if (match && selectedBook?.id !== match.id) {
        setSelectedBook(match);
      }
    }
  }, [bookIdParam, cashBooks]);

  // 3. Fetch transactions whenever selectedBook or filters change
  useEffect(() => {
    if (selectedBook) {
      fetchTransactions(selectedBook.id);
    }
  }, [selectedBook?.id, categoryFilter, expenseFolderFilter, typeFilter, startDate, endDate]);

  // Helper: Clear legacy stale localStorage cache so deleted Cashbooks never resurrect
  useEffect(() => {
    try {
      localStorage.removeItem("spd_cash_books");
    } catch {}
  }, []);

  const fetchCashBooks = async () => {
    try {
      setLoading(true);
      setApiLoadError(null);
      const params = new URLSearchParams({ month: selectedMonth });
      if (includeArchived) params.append("includeArchived", "1");

      const res = await fetch(`/api/admin/cash-books?${params.toString()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-store" },
      });
      const data = await res.json();
      if (!res.ok || !data.success || !Array.isArray(data.data)) {
        throw new Error(data.error || "Failed to load Cashbooks from server");
      }

      if (data.customOptions) {
        setCustomOptions({
          cashInCategories: Array.isArray(data.customOptions.cashInCategories) ? data.customOptions.cashInCategories : [],
          cashOutCategories: Array.isArray(data.customOptions.cashOutCategories) ? data.customOptions.cashOutCategories : [],
          paymentModes: Array.isArray(data.customOptions.paymentModes) ? data.customOptions.paymentModes : [],
        });
      }

      // Authoritative backend list only (no stale localStorage resurrection)
      const activeBooks: CashBookItem[] = [];
      const seenIds = new Set<string>();
      for (const b of data.data) {
        if (!b || !b.id || !b.name) continue;
        if (String(b.status).toUpperCase() === "DELETED") continue;
        const idKey = String(b.id).trim().toLowerCase();
        if (seenIds.has(idKey)) continue;
        seenIds.add(idKey);
        activeBooks.push(b);
      }

      setCashBooks(activeBooks);

      setSelectedBook((prev) => {
        if (bookIdParam) {
          const paramMatch = activeBooks.find((b) => b.id === bookIdParam);
          if (paramMatch) return paramMatch;
        }
        if (prev) {
          const currentMatch = activeBooks.find((b) => b.id === prev.id);
          if (currentMatch) return currentMatch;
        }
        return null;
      });
    } catch (err: any) {
      console.error("Error fetching cash books:", err);
      setApiLoadError(err?.message || "Unable to fetch Cashbooks from database");
      toast.error(err?.message || "Failed to load Cashbooks");
    } finally {
      setLoading(false);
    }
  };

  const fetchTransactions = async (bookId: string) => {
    try {
      setTxLoading(true);
      setTxLoadError(null);
      const params = new URLSearchParams({ cashBookId: bookId, month: selectedMonth });
      if (categoryFilter !== "ALL") params.append("category", categoryFilter);
      if (expenseFolderFilter !== "ALL") params.append("expenseFolder", expenseFolderFilter);
      if (typeFilter !== "ALL") params.append("type", typeFilter);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);

      const res = await fetch(`/api/admin/cash-books?${params.toString()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-store" },
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        throw new Error(data.error || "Failed to load Cashbook ledger entries");
      }

      if (data.customOptions) {
        setCustomOptions({
          cashInCategories: Array.isArray(data.customOptions.cashInCategories) ? data.customOptions.cashInCategories : [],
          cashOutCategories: Array.isArray(data.customOptions.cashOutCategories) ? data.customOptions.cashOutCategories : [],
          paymentModes: Array.isArray(data.customOptions.paymentModes) ? data.customOptions.paymentModes : [],
        });
      }

      const apiTxs: TransactionItem[] = Array.isArray(data.data.transactions) ? data.data.transactions : [];
      setTransactions(apiTxs);
      setSelectedBook((prev) => {
        if (!prev || prev.id !== bookId) return prev;
        return {
          ...prev,
          totalCredits: data.data.totalCredits ?? prev.totalCredits,
          totalDebits: data.data.totalDebits ?? prev.totalDebits,
          currentBalance: data.data.currentBalance ?? prev.currentBalance,
          transactionCount: data.data.totalTransactionCount ?? apiTxs.length,
          nextVoucherNumber: data.data.nextVoucherNumber ?? prev.nextVoucherNumber,
          previousMonthBalance: data.data.monthlySummary?.previousMonthBalance ?? prev.previousMonthBalance,
          monthCashIn: data.data.monthlySummary?.monthCashIn ?? prev.monthCashIn,
          monthCashOut: data.data.monthlySummary?.monthCashOut ?? prev.monthCashOut,
          monthClosingBalance: data.data.monthlySummary?.monthClosingBalance ?? prev.monthClosingBalance,
          hasIncompleteDates: data.data.monthlySummary?.hasIncompleteDates ?? prev.hasIncompleteDates,
        };
      });
    } catch (err: any) {
      console.error("Error fetching transactions:", err);
      setTxLoadError(err?.message || "Failed to load ledger entries. Balances are not displayed as zero.");
      toast.error(err?.message || "Failed to load ledger transactions");
    } finally {
      setTxLoading(false);
    }
  };

  const fetchDropdownData = async () => {
    try {
      setCustomerLoadError(null);
      const [vRes, mvRes, dRes, cRes, ssRes, chRes, bRes] = await Promise.allSettled([
        fetch("/api/admin/vehicles", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/market-vehicles", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/drivers", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/customers?limit=500", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/staff-suppliers", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/challan?limit=200", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/bilty?limit=200", { cache: "no-store" }).then((r) => r.json()),
      ]);

      if (vRes.status === "fulfilled" && (Array.isArray(vRes.value?.vehicles) || Array.isArray(vRes.value?.data))) {
        setVehicles(vRes.value.vehicles || vRes.value.data || []);
      }
      if (mvRes.status === "fulfilled" && (Array.isArray(mvRes.value?.marketVehicles) || Array.isArray(mvRes.value?.data))) {
        setMarketVehicles(mvRes.value.marketVehicles || mvRes.value.data || []);
      }
      if (dRes.status === "fulfilled" && (Array.isArray(dRes.value?.drivers) || Array.isArray(dRes.value?.data))) {
        setDrivers(dRes.value.drivers || dRes.value.data || []);
      }
      if (cRes.status === "fulfilled" && cRes.value?.success !== false) {
        const custList = cRes.value?.data || cRes.value?.customers || [];
        setCustomers(Array.isArray(custList) ? custList : []);
      } else {
        setCustomerLoadError("Failed to load active customers from database.");
      }
      if (ssRes.status === "fulfilled") {
        if (Array.isArray(ssRes.value?.staff)) setStaffList(ssRes.value.staff);
        if (Array.isArray(ssRes.value?.suppliers)) setSuppliers(ssRes.value.suppliers);
      }
      if (chRes.status === "fulfilled" && (Array.isArray(chRes.value?.challans) || Array.isArray(chRes.value?.data))) {
        setChallans(chRes.value.challans || chRes.value.data || []);
      }
      if (bRes.status === "fulfilled" && (Array.isArray(bRes.value?.consignments) || Array.isArray(bRes.value?.data))) {
        setBilties(bRes.value.consignments || bRes.value.data || []);
      }
    } catch (err: any) {
      console.warn("Dropdown data load warning:", err);
      setCustomerLoadError(err?.message || "Failed to load dropdown lists.");
    }
  };

  // Load Bilties linked to selected Challan (strict dependent lookup)
  const loadChallanBilties = async (challanId: string) => {
    if (!challanId) {
      setChallanBilties([]);
      setChallanBiltiesError(null);
      return;
    }
    try {
      setChallanBiltiesLoading(true);
      setChallanBiltiesError(null);
      const res = await fetch(`/api/admin/cash-books?challanBilties=1&challanId=${encodeURIComponent(challanId)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load Challan Bilties");
      }
      setChallanBilties(Array.isArray(data.data) ? data.data : []);
    } catch (err: any) {
      setChallanBilties([]);
      setChallanBiltiesError(err?.message || "Error loading Bilties for selected Challan");
    } finally {
      setChallanBiltiesLoading(false);
    }
  };

  // Load Customer's genuine Bilties & Invoices for Cash IN receipt linking
  const loadCustomerBills = async (customerId: string) => {
    if (!customerId) {
      setCustomerBills([]);
      setCustomerBillsError(null);
      return;
    }
    try {
      setCustomerBillsLoading(true);
      setCustomerBillsError(null);
      const res = await fetch(`/api/admin/cash-books?customerBills=1&customerId=${encodeURIComponent(customerId)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load customer invoices/Bilties");
      }
      setCustomerBills(Array.isArray(data.data) ? data.data : []);
    } catch (err: any) {
      setCustomerBills([]);
      setCustomerBillsError(err?.message || "Error loading customer unpaid Bilties");
    } finally {
      setCustomerBillsLoading(false);
    }
  };

  // Save custom Cash IN/OUT Category or Payment Mode persistently
  const handleAddCustomOption = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = addOptionModal.value.trim();
    if (!val) return;
    try {
      setAddOptionModal((prev) => ({ ...prev, saving: true }));
      const res = await fetch("/api/admin/cash-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_CUSTOM_OPTION",
          optionType: addOptionModal.optionType,
          value: val,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save custom option");
      }
      if (data.customOptions) {
        setCustomOptions({
          cashInCategories: Array.isArray(data.customOptions.cashInCategories) ? data.customOptions.cashInCategories : [],
          cashOutCategories: Array.isArray(data.customOptions.cashOutCategories) ? data.customOptions.cashOutCategories : [],
          paymentModes: Array.isArray(data.customOptions.paymentModes) ? data.customOptions.paymentModes : [],
        });
      }
      if (addOptionModal.optionType === "paymentMode") {
        setTxFormData((prev) => ({ ...prev, paymentMethod: val.toUpperCase() }));
      } else {
        setTxFormData((prev) => ({ ...prev, category: val }));
      }
      toast.success(data.message || `Added "${val}"`);
      setAddOptionModal({ open: false, optionType: "cashOutCategory", value: "", saving: false });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save custom option");
      setAddOptionModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Quick Date Filter presets
  const handleDatePreset = (preset: "ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH") => {
    setDateFilterMode(preset);
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    if (preset === "ALL") {
      setStartDate("");
      setEndDate("");
    } else if (preset === "TODAY") {
      const t = fmt(today);
      setStartDate(t);
      setEndDate(t);
    } else if (preset === "YESTERDAY") {
      const y = new Date();
      y.setDate(today.getDate() - 1);
      const yStr = fmt(y);
      setStartDate(yStr);
      setEndDate(yStr);
    } else if (preset === "THIS_WEEK") {
      const first = new Date(today);
      first.setDate(today.getDate() - today.getDay());
      setStartDate(fmt(first));
      setEndDate(fmt(today));
    } else if (preset === "THIS_MONTH") {
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(fmt(first));
      setEndDate(fmt(today));
    }
  };

  // Filter transactions locally by search query
  const filteredTransactions = useMemo(() => {
    if (!search.trim()) return transactions;
    const q = search.toLowerCase().trim();
    return transactions.filter((t) => {
      return (
        t.description?.toLowerCase().includes(q) ||
        t.party?.toLowerCase().includes(q) ||
        t.accountPerson?.toLowerCase().includes(q) ||
        t.voucherNumber?.toLowerCase().includes(q) ||
        t.supplierBillNumber?.toLowerCase().includes(q) ||
        t.invoiceNumber?.toLowerCase().includes(q) ||
        t.category?.toLowerCase().includes(q) ||
        t.vehicleNumber?.toLowerCase().includes(q) ||
        t.driverName?.toLowerCase().includes(q) ||
        t.biltyNumber?.toLowerCase().includes(q) ||
        t.challanNumber?.toLowerCase().includes(q) ||
        t.route?.toLowerCase().includes(q)
      );
    });
  }, [transactions, search]);

  // Open Cash IN Modal
  const openCashIn = () => {
    setCustomerBills([]);
    setCustomerBillsError(null);
    setChallanBilties([]);
    setTxFormData({
      ...initialTxState,
      date: getKarachiTodayString(),
      category: "Freight Collection",
      expenseFolder: "Customer / Freight Receipt",
      targetAccountType: "CUSTOMER",
      paymentMethod: "CASH",
    });
    setCashInModalOpen(true);
  };

  // Open Cash OUT Modal
  const openCashOut = () => {
    setChallanBilties([]);
    setChallanBiltiesError(null);
    setShowTransportOverride(false);
    setTxFormData({
      ...initialTxState,
      date: getKarachiTodayString(),
      category: "Diesel / Fuel",
      expenseFolder: "Diesel / Fuel",
      targetAccountType: "NONE",
      paymentMethod: "CASH",
    });
    setCashOutModalOpen(true);
    setTimeout(() => amountInputRef.current?.focus(), 120);
  };

  // Open Inter-Cash-Book Transfer Shortcut
  const openBookTransfer = () => {
    const otherBook = cashBooks.find((b) => b.id !== selectedBook?.id && b.status !== "ARCHIVED");
    setChallanBilties([]);
    setShowTransportOverride(false);
    setTxFormData({
      ...initialTxState,
      date: getKarachiTodayString(),
      category: "Inter-Cash-Book Transfer",
      expenseFolder: "Internal Transfer",
      targetAccountType: "CASH_BOOK_TRANSFER",
      targetCashBookId: otherBook?.id || "",
      targetAccountId: otherBook?.id || "",
      targetAccountName: otherBook?.name || "",
      party: otherBook?.name || "",
      paymentMethod: "CASH",
    });
    setCashOutModalOpen(true);
    setTimeout(() => amountInputRef.current?.focus(), 120);
  };

  const handleSaveStaffOrSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.name.trim()) return;
    setSavingStaff(true);
    try {
      const res = await fetch("/api/admin/staff-suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(staffForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to create entry");
      toast.success(`${staffForm.kind === "STAFF" ? "Staff employee" : "Supplier"} added to directory!`);
      setStaffForm({
        kind: staffForm.kind,
        name: "",
        phone: "",
        roleOrCategory: "",
        city: "Lahore",
        salaryMonthly: "",
        openingBalance: "0",
      });
      await fetchDropdownData();
    } catch (err: any) {
      toast.error(err.message || "Failed to add directory member");
    } finally {
      setSavingStaff(false);
    }
  };

  // Submit Cash IN
  const handleSaveCashIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook || submitLockRef.current) return;
    if (String(selectedBook.status).toUpperCase() === "ARCHIVED") {
      setFeedback({ type: "error", message: "Cannot add entries to an archived Cashbook. Restore it first." });
      return;
    }
    const amountVal = parseFloat(txFormData.amount);
    if (!amountVal || amountVal <= 0) {
      setFeedback({ type: "error", message: "Please enter a valid amount greater than 0" });
      return;
    }

    try {
      submitLockRef.current = true;
      setSubmitting(true);
      const idempotencyKey = `cbin-${selectedBook.id}-${txFormData.date}-${amountVal}-${Date.now()}`;
      const payload = {
        cashBookId: selectedBook.id,
        type: "IN",
        amount: amountVal,
        date: txFormData.date,
        supplierBillNumber: txFormData.supplierBillNumber.trim() || undefined,
        category: txFormData.category || "Freight Collection",
        expenseFolder: txFormData.expenseFolder || "Customer / Freight Receipt",
        targetAccountType: txFormData.targetAccountType || "NONE",
        targetAccountId: txFormData.targetAccountId || txFormData.customerId || txFormData.driverId || undefined,
        targetAccountName: txFormData.targetAccountName || txFormData.party || undefined,
        party: txFormData.party || txFormData.targetAccountName || undefined,
        accountPerson: txFormData.party || txFormData.targetAccountName || undefined,
        description: txFormData.description || `${txFormData.category || "Cash Inflow"} - ${txFormData.party || txFormData.targetAccountName || "Counter"}`,
        paymentMethod: txFormData.paymentMethod || "CASH",
        notes: txFormData.notes || undefined,
        customerId: txFormData.customerId || (txFormData.targetAccountType === "CUSTOMER" ? txFormData.targetAccountId : undefined) || undefined,
        driverId: txFormData.driverId || (txFormData.targetAccountType === "DRIVER" ? txFormData.targetAccountId : undefined) || undefined,
        driverName: txFormData.driverName || undefined,
        biltyId: txFormData.biltyId || undefined,
        biltyNumber: txFormData.biltyNumber || undefined,
        invoiceId: txFormData.invoiceId || undefined,
        invoiceNumber: txFormData.invoiceNumber || undefined,
        attachment: txFormData.attachment || undefined,
        idempotencyKey,
      };

      const res = await fetch("/api/admin/cash-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to record Cash IN");
      }

      if (data.data) {
        setTransactions((prev) => [data.data, ...prev.filter((t) => t.id !== data.data.id)]);
      }

      setCashInModalOpen(false);
      toast.success(data.message || `Cash IN Rs ${amountVal.toLocaleString()} recorded!`);
      setFeedback({ type: "success", message: data.message || `Cash IN Rs ${amountVal.toLocaleString()} recorded successfully!` });
      await Promise.all([
        fetchCashBooks(),
        fetchTransactions(selectedBook.id),
        fetchDropdownData(),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Failed to record Cash IN");
      setFeedback({ type: "error", message: err.message || "Failed to record Cash IN" });
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  // Submit Cash OUT (supports both Save & Save And Add More)
  const submitCashOut = async (saveAndAddMore: boolean) => {
    if (!selectedBook || submitLockRef.current) return;
    if (String(selectedBook.status).toUpperCase() === "ARCHIVED") {
      setFeedback({ type: "error", message: "Cannot add entries to an archived Cashbook. Restore it first." });
      return;
    }
    const amountVal = parseFloat(txFormData.amount);
    if (!amountVal || amountVal <= 0) {
      toast.error("Please enter a valid amount greater than 0");
      setFeedback({ type: "error", message: "Please enter a valid amount greater than 0" });
      return;
    }

    if (txFormData.targetAccountType === "CASH_BOOK_TRANSFER" && (!txFormData.targetCashBookId || txFormData.targetCashBookId === selectedBook.id)) {
      toast.error("Please choose a different destination Cashbook for transfer.");
      setFeedback({ type: "error", message: "Please choose a different destination Cashbook for transfer." });
      return;
    }

    try {
      submitLockRef.current = true;
      setSubmitting(true);
      const idempotencyKey = `cbout-${selectedBook.id}-${txFormData.date}-${amountVal}-${Date.now()}`;
      const payload = {
        cashBookId: selectedBook.id,
        type: "OUT",
        amount: amountVal,
        date: txFormData.date,
        supplierBillNumber: txFormData.supplierBillNumber.trim() || undefined,
        category: txFormData.category || "Diesel / Fuel",
        expenseFolder: txFormData.expenseFolder || undefined,
        targetAccountType: txFormData.targetAccountType || "NONE",
        targetAccountId: txFormData.targetAccountId || undefined,
        targetAccountName: txFormData.targetAccountName || txFormData.party || undefined,
        targetCashBookId: txFormData.targetCashBookId || undefined,
        party: txFormData.party || txFormData.targetAccountName || undefined,
        accountPerson: txFormData.party || txFormData.targetAccountName || undefined,
        description:
          txFormData.description ||
          `${txFormData.category}${txFormData.vehicleNumber ? " • " + txFormData.vehicleNumber : ""}${txFormData.targetAccountName || txFormData.party ? " • " + (txFormData.targetAccountName || txFormData.party) : ""}`,
        paymentMethod: txFormData.paymentMethod || "CASH",
        notes: txFormData.notes || undefined,
        customerId: txFormData.customerId || (txFormData.targetAccountType === "CUSTOMER" ? txFormData.targetAccountId : undefined) || undefined,
        vehicleId: txFormData.vehicleId || (txFormData.targetAccountType === "COMPANY_VEHICLE_TRIP" ? txFormData.targetAccountId : undefined) || undefined,
        vehicleNumber: txFormData.vehicleNumber || undefined,
        driverId: txFormData.driverId || (txFormData.targetAccountType === "DRIVER" ? txFormData.targetAccountId : undefined) || undefined,
        driverName: txFormData.driverName || undefined,
        challanId: txFormData.challanId || undefined,
        challanNumber: txFormData.challanNumber || undefined,
        biltyId: txFormData.biltyId || undefined,
        biltyNumber: txFormData.biltyNumber || undefined,
        invoiceId: txFormData.invoiceId || undefined,
        invoiceNumber: txFormData.invoiceNumber || undefined,
        route: txFormData.route || undefined,
        attachment: txFormData.attachment || undefined,
        idempotencyKey,
      };

      const res = await fetch("/api/admin/cash-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to record Cash OUT");
      }

      if (data.data) {
        setTransactions((prev) => [data.data, ...prev.filter((t) => t.id !== data.data.id)]);
      }

      toast.success(data.message || `Cash OUT Rs ${amountVal.toLocaleString()} saved!`);
      setFeedback({ type: "success", message: data.message || `Cash OUT Rs ${amountVal.toLocaleString()} recorded successfully!` });

      if (saveAndAddMore) {
        // Reset per-entry fields while strictly preserving selected Date (and category/mode workflow context)
        const preservedDate = txFormData.date;
        const preservedCategory = txFormData.category;
        const preservedFolder = txFormData.expenseFolder;
        const preservedMode = txFormData.paymentMethod;
        const preservedTargetType = txFormData.targetAccountType;
        setChallanBilties([]);
        setChallanBiltiesError(null);
        setTxFormData({
          ...initialTxState,
          date: preservedDate,
          category: preservedCategory,
          expenseFolder: preservedFolder,
          paymentMethod: preservedMode,
          targetAccountType: preservedTargetType,
        });
        setTimeout(() => {
          amountInputRef.current?.focus();
        }, 80);
      } else {
        setCashOutModalOpen(false);
      }

      await Promise.all([
        fetchCashBooks(),
        fetchTransactions(selectedBook.id),
        fetchDropdownData(),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Failed to record Cash OUT");
      setFeedback({ type: "error", message: err.message || "Failed to record Cash OUT" });
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const handleSaveCashOut = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCashOut(false);
  };

  // Delete Transaction (strict backend-first confirmation)
  const handleDeleteTransaction = async () => {
    if (!deleteTx || !selectedBook) return;
    try {
      setDeletingTx(true);
      const targetTxId = deleteTx.id;

      const res = await fetch(`/api/admin/cash-books?txId=${encodeURIComponent(targetTxId)}&cashBookId=${encodeURIComponent(selectedBook.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete entry");
      }

      setDeleteTx(null);
      toast.success("Transaction deleted and running balances recalculated.");
      setFeedback({ type: "success", message: "Transaction deleted successfully." });
      await Promise.all([
        fetchCashBooks(),
        fetchTransactions(selectedBook.id),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete entry");
      setFeedback({ type: "error", message: err.message || "Delete error" });
    } finally {
      setDeletingTx(false);
    }
  };

  // Create New Cashbook (strict backend-first confirmation)
  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const bName = newBookData.name.trim();
    const bCity = newBookData.city.trim();
    if (!bName || !bCity) {
      setFeedback({ type: "error", message: "Cashbook Name and City are required." });
      return;
    }

    const existingMatch = cashBooks.find(
      (b) => b.name.trim().toLowerCase() === bName.toLowerCase() && String(b.status).toUpperCase() !== "DELETED"
    );
    if (existingMatch) {
      setSelectedBook(existingMatch);
      setCreateBookOpen(false);
      toast.info(`Cashbook "${existingMatch.name}" already exists.`);
      return;
    }

    try {
      setSubmitting(true);
      const openBal = parseFloat(newBookData.openingBalance) || 0;
      const res = await fetch("/api/admin/cash-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_BOOK",
          name: bName,
          city: bCity,
          operatorName: newBookData.operatorName.trim(),
          officeAddress: newBookData.officeAddress.trim(),
          description: newBookData.description.trim() || `Operating cashbook for ${bCity}`,
          openingBalance: openBal,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        throw new Error(data.error || "Failed to create Cashbook on server");
      }

      const createdBook = data.data as CashBookItem;
      setCreateBookOpen(false);
      setNewBookData({
        name: "",
        city: "Lahore",
        operatorName: "",
        officeAddress: "",
        description: "",
        openingBalance: "",
      });
      toast.success(`Cashbook "${createdBook.name}" created!`);
      setFeedback({ type: "success", message: `Cashbook "${createdBook.name}" created successfully.` });
      await fetchCashBooks();
      setSelectedBook(createdBook);
    } catch (err: any) {
      toast.error(err.message || "Failed to create Cashbook");
      setFeedback({ type: "error", message: err.message || "Failed to create Cashbook" });
    } finally {
      setSubmitting(false);
    }
  };

  // Archive Cashbook (Authorized, non-destructive — preserves 100% transaction & report history)
  const handleArchiveBook = async () => {
    if (!selectedBook || archivingBook) return;
    try {
      setArchivingBook(true);
      setDeleteBookPasswordError("");
      const res = await fetch("/api/admin/cash-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ARCHIVE_BOOK",
          cashBookId: selectedBook.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setDeleteBookPasswordError(data.error || "Failed to archive Cashbook");
        throw new Error(data.error || "Failed to archive Cashbook");
      }

      setArchiveBookOpen(false);
      setDeleteBookOpen(false);
      setDeleteBookPassword("");
      setShowDeleteBookPassword(false);
      setDeleteBookHasTransactions(null);
      setSelectedBook(null);
      toast.success(data.message || `"${selectedBook.name}" archived safely.`);
      setFeedback({ type: "success", message: data.message || `"${selectedBook.name}" archived safely.` });
      await fetchCashBooks();
    } catch (err: any) {
      toast.error(err.message || "Archive failed");
    } finally {
      setArchivingBook(false);
    }
  };

  // Restore Archived Cashbook
  const handleRestoreBook = async (book: CashBookItem) => {
    try {
      const res = await fetch("/api/admin/cash-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESTORE_BOOK",
          cashBookId: book.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to restore Cashbook");
      }
      toast.success(data.message || `"${book.name}" restored to Active Cashbooks.`);
      await fetchCashBooks();
    } catch (err: any) {
      toast.error(err.message || "Restore failed");
    }
  };

  // Open Edit Cash Book modal
  const openEditBook = () => {
    if (!selectedBook) return;
    setEditingBookData({
      name: selectedBook.name || "",
      city: selectedBook.city || "Lahore",
      description: selectedBook.description || "",
    });
    setEditBookOpen(true);
  };

  // Update Cash Book Name & Details (PUT /api/admin/cash-books)
  const handleUpdateBookName = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedBook || !editingBookData.name.trim()) return;
    try {
      setSavingBookName(true);
      const res = await fetch("/api/admin/cash-books", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedBook.id,
          name: editingBookData.name.trim(),
          city: editingBookData.city,
          description: editingBookData.description,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update cashbook");
      }

      const updatedBook: CashBookItem = {
        ...selectedBook,
        name: editingBookData.name.trim(),
        city: editingBookData.city,
        description: editingBookData.description,
      };

      setSelectedBook(updatedBook);
      setEditBookOpen(false);
      setFeedback({ type: "success", message: `Cashbook renamed to "${updatedBook.name}".` });
      toast.success("Cashbook name updated successfully");
      await fetchCashBooks();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Failed to update cashbook" });
      toast.error(err.message || "Failed to update cashbook");
    } finally {
      setSavingBookName(false);
    }
  };

  // Permanent Delete Cashbook (strictly empty Cashbooks + dedicated server deletion password)
  const handleDeleteBook = async () => {
    if (!selectedBook || deletingBook) return;
    if ((selectedBook.transactionCount || 0) > 0 || (deleteBookHasTransactions ?? 0) > 0) {
      setDeleteBookPasswordError(
        "Cashbooks containing historical transactions cannot be permanently deleted. Use Archive Cashbook instead."
      );
      return;
    }
    if (!deleteBookPassword.trim()) {
      setDeleteBookPasswordError("Deletion authorization password is required.");
      return;
    }

    try {
      setDeletingBook(true);
      setDeleteBookPasswordError("");
      const res = await fetch(`/api/admin/cash-books?cashBookId=${encodeURIComponent(selectedBook.id)}`, {
        method: "DELETE",
        headers: {
          "x-safe-delete-password": deleteBookPassword.trim(),
        },
      });
      const data = await res.json();
      if (res.status === 409 && data.hasTransactions) {
        setDeleteBookHasTransactions(Number(data.transactionCount || 1));
        setDeleteBookPasswordError(
          data.error || "This Cashbook has historical transactions and cannot be permanently deleted. Archive it instead."
        );
        await fetchCashBooks();
        return;
      }
      if (!res.ok || !data.success) {
        setDeleteBookPasswordError(data.error || "Deletion rejected by server.");
        throw new Error(data.error || "Failed to delete cashbook");
      }

      setDeleteBookOpen(false);
      setArchiveBookOpen(false);
      setDeleteBookPassword("");
      setShowDeleteBookPassword(false);
      setDeleteBookPasswordError("");
      setDeleteBookHasTransactions(null);
      setSelectedBook(null);
      setFeedback({ type: "success", message: data.message || `"${selectedBook.name}" permanently deleted.` });
      toast.success(data.message || `"${selectedBook.name}" deleted permanently.`);
      await fetchCashBooks();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Delete error" });
      toast.error(err.message || "Delete error");
    } finally {
      setDeletingBook(false);
    }
  };

  // Open Password-Protected Transaction Editor
  const openEditTx = (tx: TransactionItem) => {
    const amt = tx.credit > 0 ? tx.credit : tx.debit;
    setEditTx(tx);
    setEditTxError("");
    setShowEditPassword(false);
    setEditTxForm({
      date: (tx.date || "").slice(0, 10) || getKarachiTodayString(),
      amount: String(amt || ""),
      category: tx.category || "",
      expenseFolder: tx.expenseFolder || "",
      paymentMethod: tx.paymentMethod || "CASH",
      supplierBillNumber: tx.supplierBillNumber || "",
      party: tx.party || tx.accountPerson || "",
      description: tx.description || "",
      notes: tx.notes || "",
      vehicleNumber: tx.vehicleNumber || "",
      driverName: tx.driverName || "",
      challanNumber: tx.challanNumber || "",
      biltyNumber: tx.biltyNumber || "",
      invoiceNumber: tx.invoiceNumber || "",
      route: tx.route || "",
      editReason: "",
      adminPassword: "",
    });
  };

  const handleSaveEditTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTx || !selectedBook) return;
    const amtVal = parseFloat(editTxForm.amount);
    if (!amtVal || amtVal <= 0) {
      setEditTxError("Amount must be greater than 0.");
      return;
    }
    if (!editTxForm.adminPassword.trim()) {
      setEditTxError("Admin password is required to edit a financial entry.");
      return;
    }

    try {
      setSavingEditTx(true);
      setEditTxError("");
      const res = await fetch("/api/admin/cash-books", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "EDIT_TRANSACTION",
          txId: editTx.id,
          cashBookId: selectedBook.id,
          adminPassword: editTxForm.adminPassword.trim(),
          editReason: editTxForm.editReason.trim() || "Authorized ledger correction",
          date: editTxForm.date,
          amount: amtVal,
          category: editTxForm.category,
          expenseFolder: editTxForm.expenseFolder,
          paymentMethod: editTxForm.paymentMethod,
          supplierBillNumber: editTxForm.supplierBillNumber.trim(),
          party: editTxForm.party.trim(),
          description: editTxForm.description.trim(),
          notes: editTxForm.notes.trim(),
          vehicleNumber: editTxForm.vehicleNumber.trim(),
          driverName: editTxForm.driverName.trim(),
          challanNumber: editTxForm.challanNumber.trim(),
          biltyNumber: editTxForm.biltyNumber.trim(),
          invoiceNumber: editTxForm.invoiceNumber.trim(),
          route: editTxForm.route.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setEditTxError(data.error || "Authorization or validation failed.");
        return;
      }

      setEditTx(null);
      toast.success("Transaction updated & audit history recorded.");
      setFeedback({ type: "success", message: "Transaction updated with audit trail & recalculated balances." });
      await Promise.all([
        fetchCashBooks(),
        fetchTransactions(selectedBook.id),
        fetchDropdownData(),
      ]);
    } catch (err: any) {
      setEditTxError(err.message || "Failed to update transaction");
    } finally {
      setSavingEditTx(false);
    }
  };

  // Helper to extract clean party name
  const getTxPartyName = (t: TransactionItem): string => {
    return (t.party || t.accountPerson || t.customer?.name || t.driverName || "").trim();
  };

  // Build statement for a party
  const getPartyStatement = (partyName: string): PartyStatementData | null => {
    const pName = partyName.trim();
    if (!pName) return null;
    const normalized = pName.toLowerCase();

    const partyTxs = (transactions || [])
      .filter((t) => getTxPartyName(t).toLowerCase() === normalized)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    if (partyTxs.length === 0) return null;

    let running = 0;
    const enrichedTxs = partyTxs.map((t) => {
      const cr = Number(t.credit) || 0;
      const dr = Number(t.debit) || 0;
      running += (cr - dr);
      return {
        ...t,
        partyRunningBalance: running,
      };
    });

    const totalIn = enrichedTxs.reduce((sum, t) => sum + (Number(t.credit) || 0), 0);
    const totalOut = enrichedTxs.reduce((sum, t) => sum + (Number(t.debit) || 0), 0);
    const balance = totalIn - totalOut;

    const dates = enrichedTxs.map((t) => t.date).filter(Boolean).sort();
    const dateRange = dates.length > 0
      ? `${new Date(dates[0]).toLocaleDateString("en-GB")} — ${new Date(dates[dates.length - 1]).toLocaleDateString("en-GB")}`
      : "All Recorded Entries";

    return {
      partyName: pName,
      transactions: enrichedTxs,
      totalIn,
      totalOut,
      balance,
      dateRange,
    };
  };

  // Open statement modal
  const handleOpenPartyStatement = (partyName: string) => {
    const statement = getPartyStatement(partyName);
    if (!statement) {
      setFeedback({ type: "error", message: `No ledger records found for party: ${partyName}` });
      return;
    }
    setPartyStatementModal(statement);
  };

  // Print party statement (A4)
  const handlePrintPartyStatement = (partyName: string) => {
    const statement = getPartyStatement(partyName);
    if (!statement) {
      setFeedback({ type: "error", message: `No ledger records found for party: ${partyName}` });
      return;
    }
    setPartyStatementModal(statement);
    setPrintTarget("PARTY");
    setTimeout(() => {
      window.print();
    }, 100);
  };

  // Export single party ledger to Excel (.xlsx)
  const handleExportPartyExcel = (partyName: string) => {
    const statement = getPartyStatement(partyName);
    if (!statement || !statement.transactions.length) {
      setFeedback({ type: "error", message: `No ledger records found for party: ${partyName}` });
      return;
    }

    let running = 0;
    const exportRows = statement.transactions.map((t: any) => {
      const cr = Number(t.credit) || 0;
      const dr = Number(t.debit) || 0;
      running += (cr - dr);
      return {
        "Date": t.date ? new Date(t.date).toLocaleDateString("en-GB") : "",
        "SPD Voucher #": t.voucherNumber || t.id?.slice(0, 8) || "",
        "Supplier Bill / Slip #": t.supplierBillNumber || "",
        "Party / Account": statement.partyName,
        "Description": t.description || "",
        "Category": t.category || "",
        "Payment Mode": t.paymentMethod || "CASH",
        "Cash IN / Credit (آمد)": cr,
        "Cash OUT / Debit (خرچہ)": dr,
        "Running Balance (بقایا)": running,
        "Vehicle #": t.vehicleNumber || "",
        "Driver": t.driverName || "",
        "Bilty #": t.biltyNumber || "",
        "Invoice / Bill #": t.invoiceNumber || "",
        "Challan #": t.challanNumber || "",
        "Route": t.route || "",
        "Remarks": t.notes || "",
      };
    });

    exportToExcel(
      exportRows,
      `Party_Ledger_${statement.partyName.replace(/[^a-zA-Z0-9_-]/g, "_")}`
    );
    setFeedback({ type: "success", message: `Exported ledger for "${statement.partyName}" to Excel (.xlsx)` });
  };

  // Complete Cashbook Export to Excel (.xlsx) respecting active filters
  const handleExportExcel = () => {
    if (!filteredTransactions.length || !selectedBook) return;
    const periodLabel = startDate || endDate
      ? `${startDate || "Start"}_to_${endDate || "Today"}`
      : "All_Time";

    const data = filteredTransactions.map((t) => ({
      "Cashbook": selectedBook.name,
      "Export Period": startDate || endDate ? `${startDate || "..."} to ${endDate || "..."}` : "Complete Ledger",
      "Date": t.date ? new Date(t.date).toLocaleDateString("en-GB") : "",
      "SPD Voucher #": t.voucherNumber || t.id?.slice(0, 8) || "",
      "Supplier Bill / Slip #": t.supplierBillNumber || "",
      "Description": t.description || "",
      "Category": t.category || "",
      "Expense Folder": t.expenseFolder || "",
      "Party / Vendor": t.party || t.accountPerson || "",
      "Payment Mode": t.paymentMethod || "CASH",
      "Cash IN (آمد)": t.credit || 0,
      "Cash OUT (خرچہ)": t.debit || 0,
      "Running Balance": t.runningBalance ?? t.balance ?? 0,
      "Internal Transfer": t.isInternalTransfer ? "Yes" : "No",
      "Vehicle #": t.vehicleNumber || "",
      "Driver": t.driverName || "",
      "Challan #": t.challanNumber || "",
      "Bilty #": t.biltyNumber || "",
      "Invoice / Bill #": t.invoiceNumber || "",
      "Route": t.route || "",
      "Proof Slip": t.attachment ? "Attached" : "No",
      "Remarks / Notes": t.notes || "",
    }));

    exportToExcel(
      data,
      `Cashbook_${selectedBook.name.replace(/\s+/g, "_")}_${periodLabel}`
    );
    toast.success(`Exported ${data.length} ledger rows for "${selectedBook.name}"`);
  };

  // Print Day Book
  const handlePrint = () => {
    setPrintTarget("BOOK");
    setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Toast Feedback */}
      {feedback && (
        <div
          className={cn(
            "p-3.5 rounded-xl border flex items-center justify-between text-xs font-medium animate-in fade-in slide-in-from-top-2",
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300"
              : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300"
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="text-muted-foreground hover:text-foreground text-xs p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW 1: CASHBOOKS OVERVIEW & MONTHLY SUMMARY */}
      {/* ======================================================== */}
      {!selectedBook && (
        <div className="print:hidden space-y-6">
          {/* Header */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-spd-blue/10 dark:bg-spd-blue/20 text-spd-blue shrink-0">
                <Wallet className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  Cashbooks
                </h1>
                <p className="text-xs text-muted-foreground">
                  Monthly balances, station cashbooks, collections &amp; verified day ledgers ({formatMonthLabel(selectedMonth)}).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Month Switcher */}
              <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5 shadow-xs">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedMonth((m) => shiftMonthString(m, -1))}
                  className="h-8 w-8 p-0 rounded-lg"
                  title="Previous Month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <div className="flex items-center gap-1.5 px-2.5">
                  <Calendar className="w-3.5 h-3.5 text-spd-blue" />
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                    className="text-xs font-bold bg-transparent border-none outline-none cursor-pointer w-[112px]"
                    aria-label="Select Accounting Month"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedMonth((m) => shiftMonthString(m, 1))}
                  className="h-8 w-8 p-0 rounded-lg"
                  title="Next Month"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>

              <Button
                type="button"
                variant={includeArchived ? "secondary" : "outline"}
                size="sm"
                onClick={() => setIncludeArchived((v) => !v)}
                className="rounded-xl text-xs h-9 font-bold gap-1.5"
              >
                <Archive className="w-3.5 h-3.5" />
                {includeArchived ? "Hide Archived" : "Archived"}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={fetchCashBooks}
                className="rounded-xl text-xs h-9 font-bold"
              >
                <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", loading && "animate-spin")} />
                Sync
              </Button>

              <Button
                size="sm"
                onClick={() => setCreateBookOpen(true)}
                className="bg-spd-blue hover:bg-blue-800 text-white rounded-xl text-xs h-9 font-bold gap-1.5 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                New Cashbook
              </Button>
            </div>
          </div>

          {apiLoadError && (
            <div className="p-4 rounded-2xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-bold">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                <span>Database Retrieval Error: {apiLoadError} (Balances are withheld rather than showing Rs 0.)</span>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={fetchCashBooks} className="h-7 text-xs">
                Retry
              </Button>
            </div>
          )}

          {/* 4 Combined KPI Cards (Outer Monthly Summary) */}
          {(() => {
            const activeOnly = cashBooks.filter((b) => String(b.status).toUpperCase() !== "ARCHIVED");
            const combinedCashInHand = activeOnly.reduce((sum, b) => sum + (Number(b.monthClosingBalance ?? b.currentBalance) || 0), 0);
            const combinedPrevMonth = activeOnly.reduce((sum, b) => sum + (Number(b.previousMonthBalance ?? b.openingBalance) || 0), 0);
            const combinedMonthIn = activeOnly.reduce((sum, b) => sum + (Number(b.monthOperatingIn ?? b.monthCashIn) || 0), 0);
            const combinedMonthOut = activeOnly.reduce((sum, b) => sum + (Number(b.monthOperatingOut ?? b.monthCashOut) || 0), 0);

            return (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-slate-900 text-white border border-slate-800 rounded-2xl p-4 shadow-sm">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Cash in Hand</p>
                  <p className="text-xl font-black text-amber-300 mt-1 font-mono">
                    {apiLoadError ? "Unavailable" : `Rs ${combinedCashInHand.toLocaleString()}`}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Closing ({formatMonthLabel(selectedMonth)}) • Prev: Rs {combinedPrevMonth.toLocaleString()}
                  </p>
                </div>

                <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl p-4 shadow-sm">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Total Cash IN</p>
                  <p className="text-xl font-black text-emerald-700 dark:text-emerald-400 mt-1 font-mono">
                    +Rs {combinedMonthIn.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-400/80 mt-0.5">
                    {formatMonthLabel(selectedMonth)} (excl. transfers)
                  </p>
                </div>

                <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 rounded-2xl p-4 shadow-sm">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-800 dark:text-rose-300">Total Cash OUT</p>
                  <p className="text-xl font-black text-rose-700 dark:text-rose-400 mt-1 font-mono">
                    -Rs {combinedMonthOut.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-rose-600 dark:text-rose-400/80 mt-0.5">
                    {formatMonthLabel(selectedMonth)} (excl. transfers)
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Active Cashbooks</p>
                  <p className="text-xl font-black text-slate-900 dark:text-white mt-1 font-mono">
                    {activeOnly.length} Stations
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {cashBooks.length > activeOnly.length ? `${cashBooks.length - activeOnly.length} archived • ` : ""}
                    Live synced registers
                  </p>
                </div>
              </div>
            );
          })()}

          {/* Grid of Interactive Cashbook Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {cashBooks.map((b) => {
              const isArchived = String(b.status).toUpperCase() === "ARCHIVED";
              const prevMonthBal = b.previousMonthBalance ?? b.openingBalance ?? 0;
              const monthIn = b.monthCashIn ?? 0;
              const monthOut = b.monthCashOut ?? 0;
              const monthClosing = b.monthClosingBalance ?? b.currentBalance ?? 0;

              return (
                <div
                  key={b.id}
                  onClick={() => setSelectedBook(b)}
                  className={cn(
                    "bg-card border-2 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between cursor-pointer group",
                    isArchived
                      ? "border-amber-300/70 dark:border-amber-800 opacity-85"
                      : "border-slate-200 dark:border-slate-800 hover:border-spd-blue"
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2.5 py-1 rounded-lg text-xs font-black uppercase bg-spd-blue/10 text-spd-blue border border-spd-blue/20">
                          {b.city || "Branch"} Station
                        </span>
                        {isArchived && (
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-300">
                            Archived
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground">
                        {b.monthEntryCount ?? 0} this mo • {b.transactionCount || 0} total
                      </span>
                    </div>

                    <h3 className="text-lg font-black text-foreground group-hover:text-spd-blue transition-colors">
                      {b.name}
                    </h3>
                    {b.operatorName && (
                      <p className="text-xs text-muted-foreground mt-0.5 font-medium">
                        In-Charge: <span className="font-bold text-foreground">{b.operatorName}</span>
                      </p>
                    )}
                    {b.officeAddress && (
                      <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">
                        {b.officeAddress}
                      </p>
                    )}

                    {b.hasIncompleteDates && (
                      <div className="mt-2 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800 flex items-center gap-1.5">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>Some historical rows have missing dates; review ledger dates.</span>
                      </div>
                    )}

                    {/* 3-column Monthly Breakdown */}
                    <div className="grid grid-cols-3 gap-2 p-3 my-4 bg-muted/40 rounded-xl text-center">
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-bold leading-tight">
                          Previous Month Balance
                        </span>
                        <span className="text-xs font-mono font-bold text-foreground mt-0.5 block">
                          Rs {prevMonthBal.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-emerald-600 block font-bold leading-tight">
                          Month Cash IN
                        </span>
                        <span className="text-xs font-mono font-bold text-emerald-600 mt-0.5 block">
                          +{monthIn.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-rose-600 block font-bold leading-tight">
                          Month Cash OUT
                        </span>
                        <span className="text-xs font-mono font-bold text-rose-600 mt-0.5 block">
                          -{monthOut.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Current Month Closing Balance Highlight Box */}
                    <div className="p-3.5 rounded-xl bg-gradient-to-r from-slate-900 to-slate-800 text-white flex items-center justify-between">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-300 block">
                          {formatMonthLabel(selectedMonth)} Closing Balance
                        </span>
                        <span className="text-xl font-black font-mono text-amber-300">
                          Rs {monthClosing.toLocaleString()}
                        </span>
                        {b.currentBalance !== monthClosing && (
                          <span className="text-[10px] text-slate-400 block font-mono">
                            All-Time Ledger Bal: Rs {(b.currentBalance || 0).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <Wallet className="h-6 w-6 text-amber-400 opacity-80" />
                    </div>
                  </div>

                  {/* Footer Action */}
                  <div className="mt-4 pt-3 border-t border-border flex items-center gap-2">
                    <Button
                      size="sm"
                      className="flex-1 bg-spd-blue hover:bg-blue-800 text-white font-bold text-xs rounded-xl gap-2"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedBook(b);
                      }}
                    >
                      <span>Open Cashbook Ledger</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                    {isArchived && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRestoreBook(b);
                        }}
                        className="text-xs font-bold rounded-xl border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1" />
                        Restore
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW 2: SPECIFIC CASHBOOK HISTORICAL LEDGER */}
      {/* ======================================================== */}
      {selectedBook && (
        <div className="print:hidden space-y-6">
          {String(selectedBook.status).toUpperCase() === "ARCHIVED" && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold">
                <Archive className="w-4 h-4 text-amber-600 shrink-0" />
                <span>This Cashbook is archived. Historical entries remain intact, and new postings are locked until restored.</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleRestoreBook(selectedBook)}
                className="border-emerald-400 bg-white text-emerald-700 hover:bg-emerald-50 text-xs font-bold h-8"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                Restore Cashbook
              </Button>
            </div>
          )}

          {/* Top Bar with "← Back to Cashbooks" */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 rounded-2xl border">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedBook(null)}
                className="font-bold text-xs rounded-xl gap-1.5 border-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="w-4 h-4 text-spd-red" />
                <span>← Back to Cashbooks</span>
              </Button>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg font-black text-foreground">{selectedBook.name}</h1>
                  <Badge variant="outline" className="text-xs font-bold">{selectedBook.city}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{selectedBook.description || "Daily station transactions and balance ledger"}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => { fetchCashBooks(); fetchTransactions(selectedBook.id); }}
                className="rounded-xl text-xs h-9 font-bold"
              >
                <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", (loading || txLoading) && "animate-spin")} />
                Sync
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                disabled={!filteredTransactions.length}
                className="rounded-xl text-xs h-9 font-bold bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 shadow-xs"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                Export Excel
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handlePrint}
                className="rounded-xl text-xs h-9 font-bold"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Print Cashbook
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={openEditBook}
                className="text-xs text-spd-blue hover:bg-spd-blue/10 h-9 font-bold"
              >
                <Pencil className="w-3.5 h-3.5 mr-1" />
                Rename
              </Button>

              {String(selectedBook.status).toUpperCase() !== "ARCHIVED" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDeleteBookHasTransactions(null);
                    setDeleteBookPassword("");
                    setDeleteBookPasswordError("");
                    setShowDeleteBookPassword(false);
                    setDeleteBookOpen(true);
                  }}
                  className={cn(
                    "text-xs h-9 font-bold",
                    (selectedBook.transactionCount || 0) > 0
                      ? "text-amber-700 hover:bg-amber-50 dark:text-amber-400"
                      : "text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                  )}
                >
                  {(selectedBook.transactionCount || 0) > 0 ? (
                    <>
                      <Archive className="w-3.5 h-3.5 mr-1" />
                      Archive
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5 mr-1" />
                      Delete Book
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>

      {/* ======================================================== */}
      {/* CASH BOOK TABS SELECTOR */}
      {/* ======================================================== */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-slate-200 dark:border-slate-800">
        {cashBooks.map((b) => {
          const isActive = selectedBook?.id === b.id;
          return (
            <button
              key={b.id}
              id={`record-${b.id}`}
              data-record-id={b.id}
              onClick={() => setSelectedBook(b)}
              className={cn(
                "flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 border",
                isActive
                  ? "bg-spd-blue text-white border-spd-blue shadow-md shadow-spd-blue/20"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60",
                highlightClass(b.id)
              )}
            >
              <Building2 className={cn("w-3.5 h-3.5", isActive ? "text-white" : "text-spd-blue")} />
              <span>{b.name}</span>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] px-1.5 py-0 font-mono",
                  isActive
                    ? "bg-white/20 text-white border-white/30"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-transparent"
                )}
              >
                {b.city}
              </Badge>
              <span
                className={cn(
                  "text-[11px] font-mono font-black ml-1",
                  isActive
                    ? "text-white"
                    : b.currentBalance >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                Rs {b.currentBalance.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {/* ======================================================== */}
      {/* TWO PRIMARY ACTION BUTTONS (CASH IN & CASH OUT) */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* GREEN + CASH IN (AAMAD) */}
        <button
          onClick={openCashIn}
          disabled={!selectedBook}
          className="group relative flex items-center justify-between p-5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/20 hover:shadow-xl hover:shadow-emerald-600/30 transition-all duration-200 transform active:scale-[0.99] text-left overflow-hidden border border-emerald-500/30"
        >
          <div className="flex items-center gap-4">
            <div className="w-13 h-13 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white shrink-0 group-hover:scale-110 transition-transform">
              <ArrowDownLeft className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-black tracking-tight">+ Cash IN</span>
                <span className="text-xs font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                  آمد / Wasool
                </span>
              </div>
              <p className="text-xs text-emerald-100 font-medium mt-0.5">
                Freight collections, customer payments, cash receipts
              </p>
            </div>
          </div>
          <ChevronRight className="w-6 h-6 text-white/70 group-hover:text-white group-hover:translate-x-1 transition-all shrink-0" />
        </button>

        {/* RED - CASH OUT (KHARCHA) */}
        <button
          onClick={openCashOut}
          disabled={!selectedBook}
          className="group relative flex items-center justify-between p-5 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white shadow-lg shadow-rose-600/20 hover:shadow-xl hover:shadow-rose-600/30 transition-all duration-200 transform active:scale-[0.99] text-left overflow-hidden border border-rose-500/30"
        >
          <div className="flex items-center gap-4">
            <div className="w-13 h-13 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white shrink-0 group-hover:scale-110 transition-transform">
              <ArrowUpRight className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-black tracking-tight">- Cash OUT</span>
                <span className="text-xs font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                  خرچہ / Adaigi
                </span>
              </div>
              <p className="text-xs text-rose-100 font-medium mt-0.5">
                Diesel, driver advance, challan expense, labour, repairs
              </p>
            </div>
          </div>
          <ChevronRight className="w-6 h-6 text-white/70 group-hover:text-white group-hover:translate-x-1 transition-all shrink-0" />
        </button>
      </div>

      {/* LINKED ACCOUNTS TRANSFER & DIRECTORY SHORTCUT BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5">
        <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
          <FolderKanban className="w-4 h-4 text-spd-blue shrink-0" />
          <span>Every payment automatically routes to the selected Driver, Broker, Vehicle, Customer, Staff, Supplier, or Cash Book ledger.</span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openBookTransfer}
            disabled={!selectedBook || cashBooks.length < 2}
            className="h-8 rounded-lg text-xs font-bold gap-1.5 border-blue-200 text-spd-blue hover:bg-blue-50"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Transfer to Another Cash Book
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setStaffModalOpen(true)}
            className="h-8 rounded-lg text-xs font-bold gap-1.5"
          >
            <Users className="w-3.5 h-3.5 text-emerald-600" />
            Staff &amp; Suppliers ({staffList.length + suppliers.length})
          </Button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 4 TOP SUMMARY STAT CARDS */}
      {/* ======================================================== */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {/* Opening Balance */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Opening Balance
          </p>
          <p className="text-lg sm:text-xl font-black text-slate-800 dark:text-slate-100 mt-1 font-mono">
            Rs {(selectedBook?.openingBalance || 0).toLocaleString()}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Initial base ledger</p>
        </div>

        {/* Total Cash IN */}
        <div className="bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/40 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              Total Cash IN
            </p>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
            +Rs {(selectedBook?.totalCredits || 0).toLocaleString()}
          </p>
          <p className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
            Total Inflow / Wasool
          </p>
        </div>

        {/* Total Cash OUT */}
        <div className="bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-800/40 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
              Total Cash OUT
            </p>
            <ArrowUpRight className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400 mt-1 font-mono">
            -Rs {(selectedBook?.totalDebits || 0).toLocaleString()}
          </p>
          <p className="text-[10px] text-rose-700/80 dark:text-rose-400/80 mt-0.5">
            Total Expenses / Kharcha
          </p>
        </div>

        {/* Net Cash Balance */}
        <div
          className={cn(
            "border rounded-2xl p-4 shadow-xs",
            (selectedBook?.currentBalance || 0) >= 0
              ? "bg-slate-900 text-white border-slate-800 dark:bg-slate-800"
              : "bg-rose-900 text-white border-rose-800"
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Net Cash in Hand
            </p>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-lg sm:text-xl font-black text-amber-300 mt-1 font-mono">
            Rs {(selectedBook?.currentBalance || 0).toLocaleString()}
          </p>
          <p className="text-[10px] text-slate-300 mt-0.5">
            {selectedBook?.transactionCount || 0} Total entries recorded
          </p>
        </div>
      </div>

      {/* ======================================================== */}
      {/* QUICK DATE RANGE FILTER PILLS & SEARCH BAR */}
      {/* ======================================================== */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs">
        {/* Fast Date Filter Pills */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-muted-foreground mr-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Date:
            </span>
            {(
              [
                ["ALL", "All Time"],
                ["TODAY", "Today"],
                ["YESTERDAY", "Yesterday"],
                ["THIS_WEEK", "This Week"],
                ["THIS_MONTH", "This Month"],
              ] as const
            ).map(([key, label]) => {
              const active = dateFilterMode === key;
              return (
                <button
                  key={key}
                  onClick={() => handleDatePreset(key)}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-bold transition-all border",
                    active
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Custom Date Range Inputs */}
          <div className="flex items-center gap-2 text-xs">
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDateFilterMode("CUSTOM");
              }}
              className="h-8 text-xs w-34 rounded-lg bg-slate-50 dark:bg-slate-800"
            />
            <span className="text-muted-foreground font-bold">to</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDateFilterMode("CUSTOM");
              }}
              className="h-8 text-xs w-34 rounded-lg bg-slate-50 dark:bg-slate-800"
            />
          </div>
        </div>

        {/* Filter bar: Search, Type, Expense Folder, Category */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="sm:col-span-4 relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search party, diesel, vehicle, challan, bilty..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs rounded-xl"
            />
          </div>

          <div className="sm:col-span-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as any)}
              className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="ALL">IN &amp; OUT</option>
              <option value="IN">Cash IN (آمد)</option>
              <option value="OUT">Cash OUT (خرچہ)</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              value={expenseFolderFilter}
              onChange={(e) => setExpenseFolderFilter(e.target.value)}
              className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="ALL">All Expense Folders</option>
              {EXPENSE_FOLDERS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="ALL">All Categories</option>
              <optgroup label="Cash IN">
                {allCashInCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Cash OUT">
                {allCashOutCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* TRANSACTIONS DAY BOOK TABLE WITH RUNNING BALANCES */}
      {/* ======================================================== */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <FileSpreadsheet className="w-4 h-4 text-spd-blue" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              Ledger Transactions ({filteredTransactions.length})
            </h2>
            {selectedBook && (
              <Badge variant="outline" className="text-[10px] font-mono">
                {selectedBook.name}
              </Badge>
            )}
            {(startDate || endDate) && (
              <Badge className="text-[10px] bg-blue-50 text-spd-blue border border-blue-200">
                Period: {startDate || "..."} → {endDate || "..."}
              </Badge>
            )}
          </div>

          <span className="text-[11px] text-muted-foreground">
            Sorted latest-first • Running balance computed chronologically
          </span>
        </div>

        {txLoadError ? (
          <div className="p-8 text-center space-y-3">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              <span>{txLoadError}</span>
            </div>
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => selectedBook && fetchTransactions(selectedBook.id)}
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry Loading Ledger
              </Button>
            </div>
          </div>
        ) : txLoading && transactions.length === 0 ? (
          <div className="py-4">
            <LogisticsTableSkeleton rows={4} subtitle="Loading Cashbook Transactions..." />
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="p-12 text-center">
            <EmptyState
              icon={Wallet}
              title="No records found"
              description="Click '+ Cash IN' or '- Cash OUT' to record an entry."
            />
          </div>
        ) : (
          <div className="overflow-x-auto overflow-y-visible">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80 dark:bg-slate-800/50">
                  <TableHead className="text-xs font-bold w-28">Date / ID</TableHead>
                  <TableHead className="text-xs font-bold">Details &amp; Transport Linking</TableHead>
                  <TableHead className="text-xs font-bold">Party / Vendor</TableHead>
                  <TableHead className="text-xs font-bold w-20">Mode</TableHead>
                  <TableHead className="text-xs font-bold text-right text-emerald-600 dark:text-emerald-400 w-28">
                    Cash IN (آمد)
                  </TableHead>
                  <TableHead className="text-xs font-bold text-right text-rose-600 dark:text-rose-400 w-28">
                    Cash OUT (خرچہ)
                  </TableHead>
                  <TableHead className="text-xs font-bold text-right font-mono w-32">
                    Running Bal
                  </TableHead>
                  <TableHead className="text-xs font-bold text-center w-28">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTransactions.map((tx) => {
                  const isIn = tx.credit > 0;
                  const partyName = (tx.party || tx.accountPerson || "").trim();
                  const runningBal = Number(tx.runningBalance ?? tx.balance ?? 0);
                  const editCount = Array.isArray(tx.auditTrail) ? tx.auditTrail.length : 0;
                  return (
                    <TableRow
                      key={tx.id}
                      id={`tx-row-${tx.id}`}
                      data-record-id={tx.id}
                      className={cn(
                        "hover:bg-slate-50/60 dark:hover:bg-slate-800/40 text-xs transition-all",
                        highlightClass(tx.id) || highlightClass(tx.voucherNumber)
                      )}
                    >
                      {/* Date + Voucher ID stacked directly below */}
                      <TableCell className="align-top whitespace-nowrap">
                        <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {tx.date ? new Date(tx.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-"}
                        </div>
                        <div className="mt-1 flex items-center gap-1 flex-wrap">
                          <span
                            className="font-mono font-bold text-[10px] text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700"
                            title="SPD Internal Voucher ID"
                          >
                            #{tx.voucherNumber || tx.id.slice(0, 8)}
                          </span>
                          {tx.supplierBillNumber && (
                            <span
                              className="font-mono text-[10px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800"
                              title="Supplier Bill / Slip #"
                            >
                              Slip: {tx.supplierBillNumber}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Details & Transport Linking Badges */}
                      <TableCell className="align-top">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-slate-900 dark:text-white text-xs">
                              {tx.description}
                            </p>
                            {tx.attachment && (
                              <button
                                type="button"
                                onClick={() => setLightboxImage(tx.attachment!)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-300 transition-colors shrink-0"
                                title="Click to view attached voucher receipt proof"
                              >
                                <Paperclip className="w-3 h-3 text-amber-600" />
                                <span>Receipt Proof</span>
                              </button>
                            )}
                            {editCount > 0 && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-purple-50 text-purple-700 border border-purple-200"
                                title={`Edited ${editCount} time(s)`}
                              >
                                <History className="w-2.5 h-2.5" />
                                Edited
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {tx.category && (
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] px-1.5 py-0 font-medium",
                                  isIn
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300"
                                    : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300"
                                )}
                              >
                                {tx.category}
                              </Badge>
                            )}

                            {tx.isInternalTransfer && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-cyan-50 text-cyan-800 border-cyan-200">
                                Transfer
                              </Badge>
                            )}

                            {/* Transport & Document Badges */}
                            {tx.vehicleNumber && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300 flex items-center gap-1"
                              >
                                <Truck className="w-2.5 h-2.5" />
                                {tx.vehicleNumber}
                              </Badge>
                            )}

                            {tx.driverName && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950 dark:text-indigo-300 flex items-center gap-1"
                              >
                                <UserCheck className="w-2.5 h-2.5" />
                                {tx.driverName}
                              </Badge>
                            )}

                            {tx.challanNumber && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 flex items-center gap-1"
                              >
                                <FileText className="w-2.5 h-2.5" />
                                Challan: {tx.challanNumber}
                              </Badge>
                            )}

                            {tx.biltyNumber && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950 dark:text-purple-300 flex items-center gap-1"
                              >
                                <Package className="w-2.5 h-2.5" />
                                Bilty: {tx.biltyNumber}
                              </Badge>
                            )}

                            {tx.invoiceNumber && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 bg-teal-50 text-teal-800 border-teal-200"
                              >
                                Bill: {tx.invoiceNumber}
                              </Badge>
                            )}

                            {tx.route && (
                              <span className="text-[10px] text-muted-foreground font-medium">
                                ({tx.route})
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* Party */}
                      <TableCell className="align-top">
                        {partyName ? (
                          <button
                            type="button"
                            onClick={() => handleOpenPartyStatement(partyName)}
                            className="font-bold text-slate-800 dark:text-slate-200 text-xs text-left hover:text-spd-blue hover:underline cursor-pointer flex items-center gap-1 group transition-colors"
                            title="Click to view party ledger & statement"
                          >
                            <span>{partyName}</span>
                            <ChevronRight className="w-3 h-3 text-slate-400 group-hover:text-spd-blue group-hover:translate-x-0.5 transition-transform" />
                          </button>
                        ) : (
                          <span className="font-bold text-slate-400 text-xs">-</span>
                        )}
                      </TableCell>

                      {/* Mode */}
                      <TableCell className="align-top">
                        <span className="text-[11px] font-mono font-semibold text-muted-foreground uppercase whitespace-nowrap">
                          {tx.paymentMethod || "CASH"}
                        </span>
                      </TableCell>

                      {/* Cash IN (Green) */}
                      <TableCell className="align-top text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {tx.credit > 0 ? `+Rs ${tx.credit.toLocaleString()}` : "-"}
                      </TableCell>

                      {/* Cash OUT (Red) */}
                      <TableCell className="align-top text-right font-mono font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {tx.debit > 0 ? `-Rs ${tx.debit.toLocaleString()}` : "-"}
                      </TableCell>

                      {/* Running Balance (Actual chronological runningBalance) */}
                      <TableCell
                        className={cn(
                          "align-top text-right font-mono font-black whitespace-nowrap",
                          runningBal >= 0
                            ? "text-slate-900 dark:text-white"
                            : "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        Rs {runningBal.toLocaleString()}
                      </TableCell>

                      {/* Actions: View Full Entry (Eye), Edit (Pencil), Print Party, Delete */}
                      <TableCell className="align-top text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewTx(tx)}
                            className="p-1.5 rounded-md text-slate-600 hover:text-spd-blue hover:bg-blue-50 dark:text-slate-300 dark:hover:bg-blue-950/40 transition-colors"
                            title="View Full Entry Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditTx(tx)}
                            className="p-1.5 rounded-md text-slate-600 hover:text-amber-700 hover:bg-amber-50 dark:text-slate-300 dark:hover:bg-amber-950/40 transition-colors"
                            title="Edit Entry (Password Protected)"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {partyName && (
                            <button
                              type="button"
                              onClick={() => handlePrintPartyStatement(partyName)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-spd-blue hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                              title={`Print / PDF Statement for ${partyName}`}
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setDeleteTx(tx)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
      </div>
      )}

      {/* ======================================================== */}
      {/* DEDICATED A4 PRINTABLE CASHBOOK STATEMENT */}
      {/* ======================================================== */}
      <div
        id="cash-book-printable"
        data-print-target={printTarget === "BOOK" ? "true" : "false"}
        className={cn(
          printTarget === "BOOK" ? "print:block" : "print:hidden",
          "printable-document hidden font-sans text-black p-3 space-y-3 bg-white"
        )}
      >
        <PrintHeader
          companyName="SUPER PAK DATA WALE GOODS TRANSPORT CO."
          title={`Cashbook Statement: ${selectedBook?.name || "Cashbook"}`}
          subtitle={
            (selectedBook?.city || selectedBook?.name || "").toLowerCase().includes("karachi")
              ? "Plot # 9, Gate No 1, Street No 4, Truck Stand, Hawksbay Road, Karachi, Pakistan. Tel: 021-32354575 / 0300-8266299"
              : "Saggian Bypass, Near Ravi Toll Plaza, Lahore, Pakistan. Tel: 042-37145789 / 0306-4444001"
          }
          documentNumber={selectedBook?.id}
          station={
            (selectedBook?.city || selectedBook?.name || "").toLowerCase().includes("karachi")
              ? "Karachi Head Office — Hawksbay Truck Stand"
              : `${selectedBook?.station || selectedBook?.city || "Lahore"} Station`
          }
        />

        {/* Financial Summary Box */}
        <div className="border border-black rounded p-2.5 bg-slate-50/70">
          <div className="grid grid-cols-5 gap-2 text-[10px]">
            <div>
              <span className="text-[8.5px] text-slate-600 block uppercase font-bold">Cashbook Name</span>
              <span className="font-black text-black">{selectedBook?.name || "Cashbook"}</span>
            </div>
            <div>
              <span className="text-[8.5px] text-slate-600 block uppercase font-bold">Station</span>
              <span className="font-bold text-black">{selectedBook?.station || selectedBook?.city || "-"}</span>
            </div>
            <div>
              <span className="text-[8.5px] text-slate-600 block uppercase font-bold">Period / Range</span>
              <span className="font-bold text-black">
                {startDate || endDate ? `${startDate || "..."} to ${endDate || "..."}` : `Month: ${formatMonthLabel(selectedMonth)} (All)`}
              </span>
            </div>
            <div>
              <span className="text-[8.5px] text-slate-600 block uppercase font-bold">Previous Month Bal</span>
              <span className="font-bold font-mono text-black">
                {formatCurrency(selectedBook?.previousMonthBalance ?? selectedBook?.openingBalance ?? 0)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[8.5px] text-slate-600 block uppercase font-bold">Closing Balance</span>
              <span className="font-black font-mono text-black">
                {formatCurrency(selectedBook?.currentBalance ?? selectedBook?.balance ?? 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Financial KPI Totals Bar */}
        {(() => {
          const printTotalIn = filteredTransactions.reduce((acc, t) => acc + (Number(t.credit) || 0), 0);
          const printTotalOut = filteredTransactions.reduce((acc, t) => acc + (Number(t.debit) || 0), 0);
          const printClosing = selectedBook?.currentBalance ?? ((Number(selectedBook?.openingBalance) || 0) + printTotalIn - printTotalOut);

          return (
            <div className="grid grid-cols-4 gap-2 border border-black rounded p-2 text-center bg-white">
              <div>
                <span className="text-[8.5px] uppercase font-bold text-slate-600 block">Opening Balance</span>
                <span className="text-xs font-black font-mono text-black">
                  {formatCurrency(selectedBook?.openingBalance || 0)}
                </span>
              </div>
              <div>
                <span className="text-[8.5px] uppercase font-bold text-emerald-700 block">Period Cash IN (آمد)</span>
                <span className="text-xs font-black font-mono text-emerald-700">
                  +{formatCurrency(printTotalIn)}
                </span>
              </div>
              <div>
                <span className="text-[8.5px] uppercase font-bold text-rose-700 block">Period Cash OUT (خرچہ)</span>
                <span className="text-xs font-black font-mono text-rose-700">
                  -{formatCurrency(printTotalOut)}
                </span>
              </div>
              <div>
                <span className="text-[8.5px] uppercase font-bold text-black block">Closing Balance (بقایا)</span>
                <span className="text-xs font-black font-mono text-black">
                  {formatCurrency(printClosing)}
                </span>
              </div>
            </div>
          );
        })()}

        {/* Itemized Financial Statement Table */}
        <div className="w-full">
          <p className="text-[10px] font-black uppercase text-black mb-1">
            Cashbook Ledger Statement ({filteredTransactions.length} Entries)
          </p>
          <table
            className="w-full border-collapse border border-black text-[8.5px] table-fixed"
            style={{ width: "100%", tableLayout: "fixed" }}
          >
            <colgroup>
              <col style={{ width: "10%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "26%" }} />
              <col style={{ width: "15%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "12%" }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-100 text-black font-bold">
                <th className="border border-black p-1 text-center">Date</th>
                <th className="border border-black p-1 text-center">Voucher ID</th>
                <th className="border border-black p-1 text-left">Description &amp; Transport Link</th>
                <th className="border border-black p-1 text-left">Party / Vendor</th>
                <th className="border border-black p-1 text-center">Mode</th>
                <th className="border border-black p-1 text-right text-emerald-700">Cash IN</th>
                <th className="border border-black p-1 text-right text-rose-700">Cash OUT</th>
                <th className="border border-black p-1 text-right">Running Bal</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.map((tx: any, idx: number) => {
                const rb = Number(tx.runningBalance ?? tx.balance ?? 0);
                return (
                  <tr key={tx.id || idx} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                    <td className="border border-black p-1 text-center font-mono text-[8px]">
                      {tx.date ? new Date(tx.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-"}
                    </td>
                    <td className="border border-black p-1 text-center font-mono font-bold text-black">
                      <div>#{tx.voucherNumber || tx.id?.slice(0, 8)}</div>
                      {tx.supplierBillNumber && (
                        <div className="text-[7.5px] font-normal text-slate-600">Slip: {tx.supplierBillNumber}</div>
                      )}
                    </td>
                    <td className="border border-black p-1 align-top">
                      <div className="font-semibold text-black leading-snug">{tx.description || tx.category}</div>
                      <div className="text-[7.5px] text-slate-600 leading-tight mt-0.5">
                        {tx.category}
                        {tx.vehicleNumber ? ` • Veh: ${tx.vehicleNumber}` : ""}
                        {tx.driverName ? ` • Drv: ${tx.driverName}` : ""}
                        {tx.challanNumber ? ` • Chl: ${tx.challanNumber}` : ""}
                        {tx.biltyNumber ? ` • Blt: ${tx.biltyNumber}` : ""}
                        {tx.invoiceNumber ? ` • Bill: ${tx.invoiceNumber}` : ""}
                      </div>
                    </td>
                    <td className="border border-black p-1 font-medium text-black">
                      {tx.party || tx.accountPerson || "—"}
                    </td>
                    <td className="border border-black p-1 text-center font-mono uppercase text-[8px]">
                      {tx.paymentMethod || "CASH"}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-bold text-emerald-700">
                      {tx.credit > 0 ? formatCurrency(tx.credit) : "—"}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-bold text-rose-700">
                      {tx.debit > 0 ? formatCurrency(tx.debit) : "—"}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-black text-black">
                      {formatCurrency(rb)}
                    </td>
                  </tr>
                );
              })}
              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={8} className="border border-black p-3 text-center text-slate-500 italic">
                    No cash transactions recorded for this period.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              {(() => {
                const totalIn = filteredTransactions.reduce((acc, t) => acc + (Number(t.credit) || 0), 0);
                const totalOut = filteredTransactions.reduce((acc, t) => acc + (Number(t.debit) || 0), 0);
                const netBal = selectedBook?.currentBalance ?? ((Number(selectedBook?.openingBalance) || 0) + totalIn - totalOut);
                return (
                  <tr className="bg-slate-100 font-black border-t-2 border-black text-[9px]">
                    <td colSpan={5} className="p-1 text-right uppercase text-black">
                      Period Totals ({filteredTransactions.length} entries):
                    </td>
                    <td className="p-1 text-right font-mono text-emerald-700">
                      +{formatCurrency(totalIn)}
                    </td>
                    <td className="p-1 text-right font-mono text-rose-700">
                      -{formatCurrency(totalOut)}
                    </td>
                    <td className="p-1 text-right font-mono text-black">
                      {formatCurrency(netBal)}
                    </td>
                  </tr>
                );
              })()}
            </tfoot>
          </table>
        </div>

        <PrintFooter
          notes="Official Cashbook Ledger generated from Super Pak Data Wale Goods Transport Co. Accounting System. Printed totals & running balances reflect verified ledger records."
          preparedByLabel="Prepared By"
          checkedByLabel="Checked By"
          authorizedLabel="Authorized Signature"
        />
      </div>

      {/* ======================================================== */}
      {/* DEDICATED A4 PRINTABLE PARTY STATEMENT */}
      {/* ======================================================== */}
      <div
        id="party-statement-printable"
        data-print-target={printTarget === "PARTY" && !!partyStatementModal ? "true" : "false"}
        className={cn(
          printTarget === "PARTY" && partyStatementModal ? "print:block" : "print:hidden",
          "printable-document hidden font-sans text-black p-4 space-y-3 bg-white"
        )}
      >
        {partyStatementModal && (
          <>
            <PrintHeader
              companyName="SUPER PAK DATA WALE GOODS TRANSPORT CO."
              title={`Party Ledger Statement: ${partyStatementModal.partyName}`}
              subtitle="Consolidated Party Ledger Statement • Debits, Credits & Running Balance"
              documentNumber={`STMT-${partyStatementModal.partyName.slice(0, 8).toUpperCase().replace(/[^A-Z0-9]/g, "")}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`}
              station={selectedBook?.station || selectedBook?.city || "All Operating Stations"}
            />

            {/* Financial Summary Box */}
            <div className="border border-slate-300 rounded-lg p-2.5 bg-slate-50/50">
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Party / Account Name</span>
                  <span className="font-bold text-slate-900 text-sm">{partyStatementModal.partyName}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Operating Cash Book</span>
                  <span className="font-bold text-slate-900">{selectedBook?.name || "Cash Book"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Statement Period</span>
                  <span className="font-semibold text-slate-800">{partyStatementModal.dateRange}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase">Net Running Balance</span>
                  <span className={cn(
                    "font-black text-sm",
                    partyStatementModal.balance >= 0 ? "text-slate-900" : "text-rose-700"
                  )}>
                    {formatCurrency(partyStatementModal.balance)}
                  </span>
                </div>
              </div>
            </div>

            {/* Financial KPI Cards */}
            <div className="grid grid-cols-3 gap-2 border border-slate-300 rounded-lg p-2 text-center bg-white">
              <div>
                <span className="text-[9px] uppercase font-bold text-emerald-600 block">Total Received / Credit (+ آمد)</span>
                <span className="text-sm font-black text-emerald-700">
                  +{formatCurrency(partyStatementModal.totalIn)}
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-rose-600 block">Total Paid / Debit (- خرچہ)</span>
                <span className="text-sm font-black text-rose-700">
                  -{formatCurrency(partyStatementModal.totalOut)}
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-slate-700 block">Closing Balance (بقایا جات)</span>
                <span className={cn("text-sm font-black", partyStatementModal.balance >= 0 ? "text-slate-900" : "text-rose-700")}>
                  {formatCurrency(partyStatementModal.balance)}
                </span>
              </div>
            </div>

            {/* Itemized Party Transactions - 100% fixed auto-fit */}
            <div className="w-full overflow-hidden">
              <p className="text-[11px] font-black uppercase text-slate-800 mb-1">
                Itemized Chronological Transaction History ({partyStatementModal.transactions.length} Records)
              </p>
              <table
                className="w-full border-collapse border border-black text-[9px] table-fixed"
                style={{ width: "100%", tableLayout: "fixed" }}
              >
                <colgroup>
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "12%" }} />
                  <col style={{ width: "23%" }} />
                  <col style={{ width: "14%" }} />
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "12%" }} />
                </colgroup>
                <thead>
                  <tr className="bg-slate-100 text-black text-center font-bold">
                    <th className="border border-black p-1">Date</th>
                    <th className="border border-black p-1">Voucher #</th>
                    <th className="border border-black p-1 text-left">Description</th>
                    <th className="border border-black p-1">Transport / Ref</th>
                    <th className="border border-black p-1">Mode</th>
                    <th className="border border-black p-1 text-right text-emerald-700">Cash IN (آمد)</th>
                    <th className="border border-black p-1 text-right text-rose-700">Cash OUT (خرچہ)</th>
                    <th className="border border-black p-1 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {partyStatementModal.transactions.map((tx: any, idx: number) => (
                    <tr key={tx.id || idx} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                      <td className="border border-black p-1 text-center whitespace-nowrap font-mono text-[8.5px] truncate">
                        {tx.date ? new Date(tx.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-"}
                      </td>
                      <td className="border border-black p-1 font-mono font-bold text-slate-800 truncate">
                        {tx.voucherNumber || tx.id?.slice(0, 8)}
                      </td>
                      <td className="border border-black p-1 truncate">
                        <div className="font-semibold text-slate-900 truncate">{tx.description || tx.category}</div>
                        <div className="text-[8px] text-slate-500 truncate">{tx.category}</div>
                      </td>
                      <td className="border border-black p-1 font-mono text-[8.5px] truncate">
                        {tx.biltyNumber && <span className="block truncate">Bilty: <strong>{tx.biltyNumber}</strong></span>}
                        {tx.challanNumber && <span className="block truncate">Chl: <strong>{tx.challanNumber}</strong></span>}
                        {tx.vehicleNumber && <span className="block truncate">Veh: {tx.vehicleNumber}</span>}
                        {!tx.biltyNumber && !tx.challanNumber && !tx.vehicleNumber && "—"}
                      </td>
                      <td className="border border-black p-1 text-center font-mono uppercase text-[8.5px] truncate">
                        {tx.paymentMethod || "CASH"}
                      </td>
                      <td className="border border-black p-1 text-right font-mono font-bold text-emerald-700 truncate">
                        {tx.credit > 0 ? formatCurrency(tx.credit) : "—"}
                      </td>
                      <td className="border border-black p-1 text-right font-mono font-bold text-rose-700 truncate">
                        {tx.debit > 0 ? formatCurrency(tx.debit) : "—"}
                      </td>
                      <td className="border border-black p-1 text-right font-mono font-black text-slate-900 truncate">
                        {formatCurrency(tx.partyRunningBalance || 0)}
                      </td>
                    </tr>
                  ))}
                  {partyStatementModal.transactions.length === 0 && (
                    <tr>
                      <td colSpan={8} className="border border-black p-3 text-center text-slate-400 italic">
                        No transactions recorded for this party.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-black border-t-2 border-black text-[9px]">
                    <td colSpan={5} className="p-1 text-right uppercase text-black">
                      Party Totals ({partyStatementModal.transactions.length}):
                    </td>
                    <td className="p-1 text-right font-mono text-emerald-700 truncate">
                      +{formatCurrency(partyStatementModal.totalIn)}
                    </td>
                    <td className="p-1 text-right font-mono text-rose-700 truncate">
                      -{formatCurrency(partyStatementModal.totalOut)}
                    </td>
                    <td className="p-1 text-right font-mono text-slate-900 truncate">
                      {formatCurrency(partyStatementModal.balance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <PrintFooter
              notes={`Official Individual Party Account Statement for ${partyStatementModal.partyName} generated by Super Pak Data Wale Goods Transport Co. Verified against Cash Book records.`}
              preparedByLabel="Accountant"
              checkedByLabel="Station Manager"
              authorizedLabel="Authorized Signatory"
            />
          </>
        )}
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: + CASH IN (AAMAD) */}
      {/* ======================================================== */}
      <Dialog open={cashInModalOpen} onOpenChange={setCashInModalOpen}>
        <DialogContent className="sm:max-w-[600px] max-h-[88vh] overflow-y-auto overflow-x-visible p-6 pb-8">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 text-emerald-600 pr-6">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-600">
                  <ArrowDownLeft className="w-5 h-5" />
                </div>
                <span>Record Cash IN (+ آمد)</span>
              </div>
              <Badge variant="outline" className="font-mono text-[11px] bg-emerald-50 text-emerald-700 border-emerald-200">
                SPD Voucher #{selectedBook?.nextVoucherNumber ?? 1} (Auto)
              </Badge>
            </DialogTitle>
            <DialogDescription>
              Record incoming freight collections, customer receipts, or inflows into {selectedBook?.name}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCashIn} className="space-y-4">
            {/* 1. Transaction Info: Date + Receipt Ref below Date | Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50/70 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800">
              <div className="space-y-2.5">
                <div>
                  <Label className="text-xs font-bold">Date *</Label>
                  <Input
                    type="date"
                    required
                    value={txFormData.date}
                    onChange={(e) => setTxFormData({ ...txFormData, date: e.target.value })}
                    className="h-9 text-xs mt-1 bg-background"
                  />
                </div>
                <div>
                  <Label className="text-xs font-bold">Customer Receipt / Slip # (Optional)</Label>
                  <Input
                    placeholder="External slip / cheque / deposit ref"
                    value={txFormData.supplierBillNumber}
                    onChange={(e) => setTxFormData({ ...txFormData, supplierBillNumber: e.target.value })}
                    className="h-9 text-xs mt-1 bg-background font-mono"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Amount Received (PKR) *
                </Label>
                <Input
                  type="number"
                  required
                  min="1"
                  step="any"
                  placeholder="Enter amount"
                  value={txFormData.amount}
                  onChange={(e) => setTxFormData({ ...txFormData, amount: e.target.value })}
                  className="h-10 text-base font-mono font-black border-emerald-300 focus-visible:ring-emerald-500 mt-1 bg-background"
                />
                <p className="text-[10px] text-muted-foreground mt-1.5">
                  SPD Voucher ID <span className="font-mono font-bold">#{selectedBook?.nextVoucherNumber ?? 1}</span> will be assigned sequentially on save.
                </p>
              </div>
            </div>

            {/* 2. Category & Payment Mode with + Add */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Category *</Label>
                  <button
                    type="button"
                    onClick={() => setAddOptionModal({ open: true, optionType: "cashInCategory", value: "", saving: false })}
                    className="text-[10px] font-bold text-spd-blue hover:underline"
                  >
                    + Add Category
                  </button>
                </div>
                <HybridCombobox
                  value={txFormData.category}
                  onChange={(val) => setTxFormData({ ...txFormData, category: val })}
                  options={allCashInCategories.map((c) => ({ value: c, label: c }))}
                  className="mt-1"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Payment Mode</Label>
                  <button
                    type="button"
                    onClick={() => setAddOptionModal({ open: true, optionType: "paymentMode", value: "", saving: false })}
                    className="text-[10px] font-bold text-spd-blue hover:underline"
                  >
                    + Add Mode
                  </button>
                </div>
                <select
                  value={txFormData.paymentMethod}
                  onChange={(e) => setTxFormData({ ...txFormData, paymentMethod: e.target.value })}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1 font-medium"
                >
                  {allPaymentModes.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Account Routing + Genuine Customer & Unpaid Bilty / Invoice Selection */}
            <div className="p-3.5 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-[11px] font-bold">Source Account Ledger</Label>
                  <select
                    value={txFormData.targetAccountType}
                    onChange={(e) => {
                      setCustomerBills([]);
                      setCustomerBillsError(null);
                      setTxFormData({
                        ...txFormData,
                        targetAccountType: e.target.value,
                        targetAccountId: "",
                        targetAccountName: "",
                        customerId: "",
                        driverId: "",
                        biltyId: "",
                        biltyNumber: "",
                        invoiceId: "",
                        invoiceNumber: "",
                        party: "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs mt-1"
                  >
                    <option value="CUSTOMER">Customer Payment / Receivable</option>
                    <option value="DRIVER">Driver Return / Recovery</option>
                    <option value="NONE">Direct Counter Cash / Misc</option>
                  </select>
                </div>

                {txFormData.targetAccountType === "CUSTOMER" && (
                  <div>
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] font-bold">Select Customer Account *</Label>
                      {customerLoadError && (
                        <button type="button" onClick={fetchDropdownData} className="text-[10px] font-bold text-rose-600 underline">
                          Retry Load
                        </button>
                      )}
                    </div>
                    {customerLoadError ? (
                      <div className="mt-1 p-2 rounded-md bg-rose-50 border border-rose-200 text-[11px] text-rose-700 font-semibold">
                        {customerLoadError}
                      </div>
                    ) : (
                      <select
                        value={txFormData.customerId}
                        onChange={(e) => {
                          const cid = e.target.value;
                          const cust = customers.find((c) => c.id === cid);
                          setTxFormData({
                            ...txFormData,
                            customerId: cid,
                            targetAccountId: cid,
                            targetAccountName: cust ? (cust.companyName || cust.name) : "",
                            party: cust ? (cust.companyName || cust.name) : "",
                            biltyId: "",
                            biltyNumber: "",
                            invoiceId: "",
                            invoiceNumber: "",
                          });
                          loadCustomerBills(cid);
                        }}
                        className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1 font-medium"
                      >
                        <option value="">
                          {customers.length === 0 ? "-- Loading Customers... --" : `-- Select Customer (${customers.length} active) --`}
                        </option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.companyName || c.name} {c.city ? `(${c.city})` : ""}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {txFormData.targetAccountType === "DRIVER" && (
                  <div>
                    <Label className="text-[11px] font-bold">Select Driver Account</Label>
                    <select
                      value={txFormData.driverId}
                      onChange={(e) => {
                        const drv = drivers.find((d) => d.id === e.target.value);
                        setTxFormData({
                          ...txFormData,
                          driverId: e.target.value,
                          driverName: drv ? drv.name : "",
                          targetAccountId: e.target.value,
                          targetAccountName: drv ? drv.name : "",
                          party: drv ? drv.name : "",
                        });
                      }}
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                    >
                      <option value="">-- Select Driver --</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.phone || "Driver"})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Dependent Customer Unpaid Bilties / Invoices */}
              {txFormData.targetAccountType === "CUSTOMER" && txFormData.customerId && (
                <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-800/50 space-y-2">
                  <Label className="text-[11px] font-bold flex items-center justify-between">
                    <span>Link Customer Bilty / Invoice #</span>
                    {customerBillsLoading && <span className="text-[10px] text-emerald-700 font-normal">Loading customer Bilties...</span>}
                  </Label>

                  {customerBillsError ? (
                    <div className="p-2 rounded bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-center justify-between">
                      <span>{customerBillsError}</span>
                      <button type="button" onClick={() => loadCustomerBills(txFormData.customerId)} className="underline font-bold">
                        Retry
                      </button>
                    </div>
                  ) : customerBills.length === 0 && !customerBillsLoading ? (
                    <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-emerald-200/70 text-[11px] text-muted-foreground">
                      No unpaid Bilties or Invoices found for this customer. You can still record an on-account payment.
                    </div>
                  ) : (
                    <>
                      <select
                        value={txFormData.biltyId}
                        onChange={(e) => {
                          const bill = customerBills.find((b) => b.biltyId === e.target.value);
                          setTxFormData({
                            ...txFormData,
                            biltyId: e.target.value,
                            biltyNumber: bill?.biltyNumber || "",
                            invoiceId: bill?.invoiceId || "",
                            invoiceNumber: bill?.invoiceNumber || "",
                            description: bill && !txFormData.description
                              ? `Receipt for Bilty #${bill.biltyNumber}${bill.invoiceNumber ? ` (Bill ${bill.invoiceNumber})` : ""}`
                              : txFormData.description,
                          });
                        }}
                        className="w-full h-9 rounded-md border border-emerald-300 bg-background px-3 text-xs font-medium"
                      >
                        <option value="">-- On Account (Or choose specific Bilty / Bill) --</option>
                        {customerBills.map((b) => (
                          <option key={b.biltyId} value={b.biltyId}>
                            Bilty #{b.biltyNumber} • {b.invoiceNumber ? `Bill: ${b.invoiceNumber}` : "No Invoice Linked"} • Rem: Rs {Number(b.remainingBalance || 0).toLocaleString()} (of Rs {Number(b.totalAmount || 0).toLocaleString()})
                          </option>
                        ))}
                      </select>

                      {txFormData.biltyId && (() => {
                        const selectedBill = customerBills.find((b) => b.biltyId === txFormData.biltyId);
                        if (!selectedBill) return null;
                        const amtPaying = parseFloat(txFormData.amount) || 0;
                        const afterRem = Math.max(0, Number(selectedBill.remainingBalance || 0) - amtPaying);
                        return (
                          <div className="grid grid-cols-4 gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 text-[10px]">
                            <div>
                              <span className="text-muted-foreground block">Bilty / Bill #</span>
                              <span className="font-mono font-bold">
                                #{selectedBill.biltyNumber} {selectedBill.invoiceNumber ? `/ ${selectedBill.invoiceNumber}` : "(No Invoice)"}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block">Billed Freight</span>
                              <span className="font-mono font-bold">Rs {Number(selectedBill.totalAmount || 0).toLocaleString()}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block">Outstanding</span>
                              <span className="font-mono font-bold text-rose-600">Rs {Number(selectedBill.remainingBalance || 0).toLocaleString()}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block">After Receipt</span>
                              <span className="font-mono font-black text-emerald-700">Rs {afterRem.toLocaleString()}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Payer Name only needed when Direct Counter / NONE is chosen */}
            {txFormData.targetAccountType === "NONE" && (
              <div>
                <Label className="text-xs font-bold">Party / Payer Name (Optional)</Label>
                <Input
                  placeholder="Who paid cash?"
                  value={txFormData.party}
                  onChange={(e) => setTxFormData({ ...txFormData, party: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>
            )}

            <div>
              <Label className="text-xs font-bold">Description / Remarks</Label>
              <Input
                placeholder="Payment description or notes"
                value={txFormData.description}
                onChange={(e) => setTxFormData({ ...txFormData, description: e.target.value })}
                className="h-9 text-xs mt-1"
              />
            </div>

            <VoucherImageAttachment
              value={txFormData.attachment}
              onChange={(val) => setTxFormData({ ...txFormData, attachment: val })}
              label="Attach Voucher / Deposit Slip Proof (Optional)"
            />

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCashInModalOpen(false)}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                Save Cash IN (+ آمد)
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 2: - CASH OUT (KHARCHA) — ORGANIZED & FAST ENTRY */}
      {/* ======================================================== */}
      <Dialog open={cashOutModalOpen} onOpenChange={setCashOutModalOpen}>
        <DialogContent className="sm:max-w-[660px] max-h-[88vh] overflow-y-auto overflow-x-visible p-6 pb-8">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 text-rose-600 pr-6">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-600">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <span>Record Cash OUT (- خرچہ / Adaigi)</span>
              </div>
              <Badge variant="outline" className="font-mono text-[11px] bg-rose-50 text-rose-700 border-rose-200">
                SPD Voucher #{selectedBook?.nextVoucherNumber ?? 1} (Auto)
              </Badge>
            </DialogTitle>
            <DialogDescription>
              Recording expense from {selectedBook?.name}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCashOut} className="space-y-4">
            {/* Section 1: Transaction Information (Voucher/Slip # directly under Date, Amount highlighted) */}
            <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2.5">
                  <div>
                    <Label className="text-xs font-bold">Date *</Label>
                    <Input
                      type="date"
                      required
                      value={txFormData.date}
                      onChange={(e) => setTxFormData({ ...txFormData, date: e.target.value })}
                      className="h-9 text-xs mt-1 bg-background"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-bold">Supplier Bill / Slip # (Optional)</Label>
                    <Input
                      placeholder="Pump / shop bill # (separate from SPD Voucher)"
                      value={txFormData.supplierBillNumber}
                      onChange={(e) => setTxFormData({ ...txFormData, supplierBillNumber: e.target.value })}
                      className="h-9 text-xs mt-1 bg-background font-mono"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-bold text-rose-700 dark:text-rose-400">
                    Amount (PKR) *
                  </Label>
                  <Input
                    ref={amountInputRef}
                    type="number"
                    required
                    min="1"
                    step="any"
                    placeholder="Enter expense amount"
                    value={txFormData.amount}
                    onChange={(e) => setTxFormData({ ...txFormData, amount: e.target.value })}
                    className="h-10 text-base font-mono font-black border-rose-300 focus-visible:ring-rose-500 mt-1 bg-background"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1.5">
                    Book Balance: <span className="font-mono font-bold">Rs {(selectedBook?.currentBalance || 0).toLocaleString()}</span> • Auto Voucher: <span className="font-mono font-bold">#{selectedBook?.nextVoucherNumber ?? 1}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Section 2: Category & Payment Mode neatly aligned */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Category *</Label>
                  <button
                    type="button"
                    onClick={() => setAddOptionModal({ open: true, optionType: "cashOutCategory", value: "", saving: false })}
                    className="text-[10px] font-bold text-spd-blue hover:underline"
                  >
                    + Add Category
                  </button>
                </div>
                <HybridCombobox
                  value={txFormData.category}
                  onChange={(val) => setTxFormData({ ...txFormData, category: val })}
                  options={allCashOutCategories.map((c) => ({ value: c, label: c }))}
                  className="mt-1"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Payment Mode</Label>
                  <button
                    type="button"
                    onClick={() => setAddOptionModal({ open: true, optionType: "paymentMode", value: "", saving: false })}
                    className="text-[10px] font-bold text-spd-blue hover:underline"
                  >
                    + Add Mode
                  </button>
                </div>
                <select
                  value={txFormData.paymentMethod}
                  onChange={(e) => setTxFormData({ ...txFormData, paymentMethod: e.target.value })}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1 font-medium"
                >
                  {allPaymentModes.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Section 3: Account Routing & Folder */}
            <div className="p-3.5 bg-amber-50/60 dark:bg-amber-950/20 rounded-xl border border-amber-200/80 dark:border-amber-900/50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600" />
                  <span>Account Routing (Sub-Ledger Sync)</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setStaffModalOpen(true)}
                  className="h-6 px-2 text-[10px] font-bold text-spd-blue hover:bg-blue-50"
                >
                  + Add Staff / Supplier
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-[11px] font-bold">Account / Target Type</Label>
                  <select
                    value={txFormData.targetAccountType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setTxFormData({
                        ...txFormData,
                        targetAccountType: nextType,
                        targetAccountId: "",
                        targetAccountName: "",
                        targetCashBookId: "",
                        party: "",
                        expenseFolder: nextType === "CASH_BOOK_TRANSFER" ? "Internal Transfer" : txFormData.expenseFolder,
                        category: nextType === "CASH_BOOK_TRANSFER" ? "Inter-Cash-Book Transfer" : txFormData.category,
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs mt-1 font-medium"
                  >
                    {LINKED_ACCOUNT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label className="text-[11px] font-bold">Expense Folder (Reports)</Label>
                  <select
                    value={txFormData.expenseFolder}
                    onChange={(e) => setTxFormData({ ...txFormData, expenseFolder: e.target.value })}
                    className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs mt-1 font-medium"
                  >
                    <option value="">-- Auto from Category --</option>
                    {EXPENSE_FOLDERS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Contextual Target Selector */}
              {txFormData.targetAccountType === "DRIVER" && (
                <div>
                  <Label className="text-[11px] font-bold">Select Driver Account *</Label>
                  <select
                    value={txFormData.targetAccountId}
                    onChange={(e) => {
                      const d = drivers.find((x) => x.id === e.target.value);
                      setTxFormData({
                        ...txFormData,
                        targetAccountId: e.target.value,
                        targetAccountName: d?.name || "",
                        driverId: e.target.value,
                        driverName: d?.name || "",
                        party: d?.name || "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                  >
                    <option value="">-- Choose Driver --</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.phone || "Driver"}) {d.ledgerBalance ? `• Bal: Rs ${Number(d.ledgerBalance).toLocaleString()}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {txFormData.targetAccountType === "MARKET_VEHICLE" && (
                <div>
                  <Label className="text-[11px] font-bold">Select Hired Market Vehicle / Truck *</Label>
                  <select
                    value={txFormData.targetAccountId}
                    onChange={(e) => {
                      const mv = marketVehicles.find((x) => x.id === e.target.value || x.vehicleNumber === e.target.value);
                      setTxFormData({
                        ...txFormData,
                        targetAccountId: mv?.id || e.target.value,
                        targetAccountName: mv?.vehicleNumber || "",
                        vehicleNumber: mv?.vehicleNumber || "",
                        party: mv?.brokerName || mv?.ownerName || mv?.vehicleNumber || "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                  >
                    <option value="">-- Choose Market Truck --</option>
                    {marketVehicles.map((mv) => (
                      <option key={mv.id || mv.vehicleNumber} value={mv.id || mv.vehicleNumber}>
                        {mv.vehicleNumber} {mv.brokerName ? `• Broker: ${mv.brokerName}` : ""} (Due: Rs {Number(mv.totalBalanceDue || 0).toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {txFormData.targetAccountType === "BROKER" && (
                <div>
                  <Label className="text-[11px] font-bold">Select / Enter Broker or Agent Name *</Label>
                  <HybridCombobox
                    value={txFormData.targetAccountName || txFormData.party}
                    onChange={(val) => {
                      const mv = marketVehicles.find((x) => String(x.brokerName || "").toLowerCase() === val.toLowerCase());
                      setTxFormData({
                        ...txFormData,
                        targetAccountName: val,
                        targetAccountId: mv?.id || "",
                        party: val,
                      });
                    }}
                    options={Array.from(new Set(marketVehicles.map((m) => m.brokerName).filter(Boolean))).map((b) => ({
                      value: String(b),
                      label: String(b),
                      sublabel: "Broker / Commission Agent",
                    }))}
                    className="mt-1"
                  />
                </div>
              )}

              {txFormData.targetAccountType === "COMPANY_VEHICLE_TRIP" && (
                <div>
                  <Label className="text-[11px] font-bold">Select Company Vehicle *</Label>
                  <select
                    value={txFormData.targetAccountId}
                    onChange={(e) => {
                      const v = vehicles.find((x) => x.id === e.target.value);
                      setTxFormData({
                        ...txFormData,
                        targetAccountId: e.target.value,
                        targetAccountName: v?.vehicleNumber || "",
                        vehicleId: e.target.value,
                        vehicleNumber: v?.vehicleNumber || "",
                        party: v?.vehicleNumber || "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                  >
                    <option value="">-- Choose Company Truck --</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vehicleNumber} ({v.vehicleType || "Company Fleet"})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {txFormData.targetAccountType === "STAFF_EMPLOYEE" && (
                <div>
                  <Label className="text-[11px] font-bold">Select Staff / Employee *</Label>
                  <select
                    value={txFormData.targetAccountId}
                    onChange={(e) => {
                      const st = staffList.find((x) => x.id === e.target.value);
                      setTxFormData({
                        ...txFormData,
                        targetAccountId: e.target.value,
                        targetAccountName: st?.name || "",
                        party: st?.name || "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                  >
                    <option value="">-- Choose Staff Employee --</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.roleOrCategory || "Staff"}) • Bal: Rs {Number(s.currentBalance || 0).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {txFormData.targetAccountType === "SUPPLIER" && (
                <div>
                  <Label className="text-[11px] font-bold">Select Supplier / Vendor (Tyres, Pump, Parts) *</Label>
                  <select
                    value={txFormData.targetAccountId}
                    onChange={(e) => {
                      const sp = suppliers.find((x) => x.id === e.target.value);
                      setTxFormData({
                        ...txFormData,
                        targetAccountId: e.target.value,
                        targetAccountName: sp?.name || "",
                        party: sp?.name || "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                  >
                    <option value="">-- Choose Supplier / Vendor --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.roleOrCategory || "Vendor"}) • Bal: Rs {Number(s.currentBalance || 0).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {txFormData.targetAccountType === "CUSTOMER" && (
                <div>
                  <Label className="text-[11px] font-bold">Select Customer Refund / Adjustment *</Label>
                  <select
                    value={txFormData.targetAccountId}
                    onChange={(e) => {
                      const c = customers.find((x) => x.id === e.target.value);
                      setTxFormData({
                        ...txFormData,
                        targetAccountId: e.target.value,
                        targetAccountName: c ? (c.companyName || c.name) : "",
                        customerId: e.target.value,
                        party: c ? (c.companyName || c.name) : "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                  >
                    <option value="">-- Choose Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName || c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {txFormData.targetAccountType === "CASH_BOOK_TRANSFER" && (
                <div>
                  <Label className="text-[11px] font-bold text-spd-blue">Destination Cashbook (Receives paired Cash IN automatically) *</Label>
                  <select
                    value={txFormData.targetCashBookId}
                    onChange={(e) => {
                      const b = cashBooks.find((x) => x.id === e.target.value);
                      setTxFormData({
                        ...txFormData,
                        targetCashBookId: e.target.value,
                        targetAccountId: e.target.value,
                        targetAccountName: b?.name || "",
                        party: b?.name || "",
                      });
                    }}
                    className="w-full h-9 rounded-md border border-blue-300 bg-background px-3 text-xs mt-1 font-bold"
                  >
                    <option value="">-- Select Destination Cashbook --</option>
                    {cashBooks
                      .filter((b) => b.id !== selectedBook?.id && String(b.status).toUpperCase() !== "ARCHIVED")
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.city}) — Bal: Rs {Number(b.currentBalance || 0).toLocaleString()}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Direct Expense Party/Vendor shown ONLY when no sub-ledger entity was selected */}
              {txFormData.targetAccountType === "NONE" && (
                <div>
                  <Label className="text-[11px] font-bold">Payee / Shop / Vendor Name (Optional Direct Counter Payee)</Label>
                  <Input
                    placeholder="e.g. Pump name, mechanic, utility bill"
                    value={txFormData.party}
                    onChange={(e) => setTxFormData({ ...txFormData, party: e.target.value })}
                    className="h-9 text-xs mt-1 bg-background"
                  />
                </div>
              )}
            </div>

            {/* Section 4: Conditional Transport-Specific Linking */}
            {(() => {
              const isTransportRelevant =
                ["DRIVER", "MARKET_VEHICLE", "BROKER", "COMPANY_VEHICLE_TRIP"].includes(txFormData.targetAccountType) ||
                /diesel|fuel|driver|vehicle|truck|tyre|repair|maintenance|challan|bilty|trip|freight|labour|crane|lifter|delivery|toll|transporter|broker/i.test(
                  txFormData.category || ""
                ) ||
                Boolean(txFormData.challanId || txFormData.vehicleNumber || txFormData.driverName || txFormData.biltyId) ||
                showTransportOverride;

              if (!isTransportRelevant) {
                return txFormData.targetAccountType !== "CASH_BOOK_TRANSFER" ? (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowTransportOverride(true)}
                      className="text-[11px] font-bold text-spd-blue hover:underline flex items-center gap-1"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      + Link Vehicle / Challan / Bilty (Optional)
                    </button>
                  </div>
                ) : null;
              }

              return (
                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <Truck className="w-3.5 h-3.5 text-spd-blue" />
                      <span>Transport &amp; Challan / Bilty Linking</span>
                    </div>
                    {showTransportOverride && (
                      <button
                        type="button"
                        onClick={() => setShowTransportOverride(false)}
                        className="text-[10px] text-muted-foreground hover:text-foreground"
                      >
                        Collapse
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-[11px] font-bold">Vehicle / Truck #</Label>
                      <HybridCombobox
                        value={txFormData.vehicleNumber}
                        onChange={(val) => {
                          const veh = vehicles.find((v) => v.vehicleNumber === val);
                          setTxFormData({
                            ...txFormData,
                            vehicleNumber: val,
                            vehicleId: veh ? veh.id : txFormData.vehicleId,
                          });
                        }}
                        options={vehicles.map((v) => ({
                          value: v.vehicleNumber,
                          label: v.vehicleNumber,
                          sublabel: v.ownerName || "Vehicle",
                        }))}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <Label className="text-[11px] font-bold">Driver</Label>
                      <HybridCombobox
                        value={txFormData.driverName}
                        onChange={(val) => {
                          const d = drivers.find((drv) => drv.name === val);
                          setTxFormData({
                            ...txFormData,
                            driverName: val,
                            driverId: d ? d.id : txFormData.driverId,
                          });
                        }}
                        options={drivers.map((d) => ({
                          value: d.name,
                          label: d.name,
                          sublabel: d.phone || "Driver",
                        }))}
                        className="mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Challan Selection (clears stale Bilty & loads Challan Bilties) */}
                    <div>
                      <Label className="text-[11px] font-bold">Link Challan #</Label>
                      <select
                        value={txFormData.challanId}
                        onChange={(e) => {
                          const cid = e.target.value;
                          const ch = challans.find((c) => c.id === cid);
                          setTxFormData({
                            ...txFormData,
                            challanId: cid,
                            challanNumber: ch ? ch.challanNumber : "",
                            biltyId: "",
                            biltyNumber: "",
                            invoiceId: "",
                            invoiceNumber: "",
                            route: ch ? `${ch.origin} → ${ch.destination}` : "",
                            vehicleNumber: ch && ch.truckNumber ? ch.truckNumber : txFormData.vehicleNumber,
                            driverName: ch && ch.driverName ? ch.driverName : txFormData.driverName,
                          });
                          loadChallanBilties(cid);
                        }}
                        className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs mt-1"
                      >
                        <option value="">-- Select Challan --</option>
                        {challans.slice(0, 50).map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.challanNumber} ({ch.truckNumber || "Truck"} • {ch.origin} → {ch.destination})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Dependent Link Bilty # strictly belonging to selected Challan */}
                    <div>
                      <Label className="text-[11px] font-bold flex items-center justify-between">
                        <span>Link Bilty # (From Selected Challan)</span>
                        {challanBiltiesLoading && <span className="text-[10px] text-spd-blue">Loading...</span>}
                      </Label>
                      {!txFormData.challanId ? (
                        <div className="h-9 mt-1 px-2.5 flex items-center rounded-md border border-dashed border-slate-300 text-[11px] text-muted-foreground bg-white/60 dark:bg-slate-900/40">
                          Select a Challan first to pick its Bilty
                        </div>
                      ) : challanBiltiesError ? (
                        <div className="mt-1 p-2 rounded border border-rose-200 bg-rose-50 text-[11px] text-rose-700">
                          {challanBiltiesError}
                        </div>
                      ) : challanBilties.length === 0 && !challanBiltiesLoading ? (
                        <div className="h-9 mt-1 px-2.5 flex items-center rounded-md border border-amber-200 bg-amber-50/70 text-[11px] text-amber-800">
                          No Bilties linked to Challan #{txFormData.challanNumber}
                        </div>
                      ) : (
                        <select
                          value={txFormData.biltyId}
                          onChange={(e) => {
                            const bid = e.target.value;
                            const blt = challanBilties.find((b) => b.id === bid);
                            setTxFormData({
                              ...txFormData,
                              biltyId: bid,
                              biltyNumber: blt?.biltyNumber || "",
                              invoiceId: blt?.invoiceId || "",
                              invoiceNumber: blt?.invoiceNumber || "",
                            });
                          }}
                          className="w-full h-9 rounded-md border border-blue-300 bg-background px-2.5 text-xs mt-1 font-medium"
                        >
                          <option value="">-- Whole Challan Expense (Or Select Bilty) --</option>
                          {challanBilties.map((b) => (
                            <option key={b.id} value={b.id}>
                              Bilty #{b.biltyNumber} • {b.origin}→{b.destination} {b.invoiceNumber ? `• Bill: ${b.invoiceNumber}` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  <div>
                    <Label className="text-[11px] font-bold">Route</Label>
                    <Input
                      placeholder="e.g. Lahore → Karachi"
                      value={txFormData.route}
                      onChange={(e) => setTxFormData({ ...txFormData, route: e.target.value })}
                      className="h-9 text-xs mt-1 bg-background"
                    />
                  </div>
                </div>
              );
            })()}

            {/* Section 5: Spacious Description & Attachment */}
            <div>
              <Label className="text-xs font-bold">Description / Details</Label>
              <Input
                placeholder="Clear description of expense, quantity, liters, or work done"
                value={txFormData.description}
                onChange={(e) => setTxFormData({ ...txFormData, description: e.target.value })}
                className="h-9 text-xs mt-1"
              />
            </div>

            <VoucherImageAttachment
              value={txFormData.attachment}
              onChange={(val) => setTxFormData({ ...txFormData, attachment: val })}
              label="Attach Voucher / Fuel Slip / Expense Receipt Proof (Optional)"
            />

            {/* Section 6: Save Actions */}
            <DialogFooter className="pt-2 gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCashOutModalOpen(false)}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                Save
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={() => submitCashOut(true)}
                className="bg-slate-900 hover:bg-slate-800 dark:bg-spd-blue dark:hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                Save And Add More
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 3: CREATE NEW CASH BOOK */}
      {/* ======================================================== */}
      <Dialog open={createBookOpen} onOpenChange={setCreateBookOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-spd-blue" />
              <span>Create New Cash Book</span>
            </DialogTitle>
            <DialogDescription>
              Create a dedicated cash ledger for a branch, office, or terminal.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateBook} className="space-y-4">
            <div>
              <Label className="text-xs font-bold">Cash Book Name *</Label>
              <Input
                required
                placeholder="e.g. Lahore Cash Book / Hammad"
                value={newBookData.name}
                onChange={(e) => setNewBookData({ ...newBookData, name: e.target.value })}
                className="h-9 text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">City / Station *</Label>
                <Input
                  required
                  placeholder="e.g. Lahore / Karachi"
                  value={newBookData.city}
                  onChange={(e) => setNewBookData({ ...newBookData, city: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Operator / Manager Name</Label>
                <Input
                  placeholder="e.g. Hammad / Station In-charge"
                  value={newBookData.operatorName}
                  onChange={(e) => setNewBookData({ ...newBookData, operatorName: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">Opening Balance (PKR)</Label>
                <Input
                  type="number"
                  placeholder="0"
                  value={newBookData.openingBalance}
                  onChange={(e) => setNewBookData({ ...newBookData, openingBalance: e.target.value })}
                  className="h-9 text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Station / Office Address</Label>
                <Input
                  placeholder="e.g. Saggian Bypass / Hawksbay"
                  value={newBookData.officeAddress}
                  onChange={(e) => setNewBookData({ ...newBookData, officeAddress: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold">Description / Purpose</Label>
              <Input
                placeholder="e.g. Operational cash book for station day expenses"
                value={newBookData.description}
                onChange={(e) => setNewBookData({ ...newBookData, description: e.target.value })}
                className="h-9 text-xs mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateBookOpen(false)}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-spd-blue hover:bg-spd-blueHover text-white rounded-xl text-xs font-bold"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                Create Book
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 4: DELETE TRANSACTION CONFIRMATION */}
      {/* ======================================================== */}
      <Dialog open={!!deleteTx} onOpenChange={(open) => !open && setDeleteTx(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <AlertTriangle className="w-5 h-5" />
              <span>Delete Cash Transaction</span>
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this entry?
            </DialogDescription>
          </DialogHeader>

          {deleteTx && (
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs space-y-1 font-mono">
              <p className="font-bold text-slate-900 dark:text-white">{deleteTx.description}</p>
              <p className="text-muted-foreground">Voucher: {deleteTx.voucherNumber || deleteTx.id.slice(0, 8)}</p>
              <p className="text-rose-600 font-bold">
                Amount: Rs {(deleteTx.debit > 0 ? deleteTx.debit : deleteTx.credit).toLocaleString()}
              </p>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTx(null)}
              className="rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleDeleteTransaction}
              disabled={deletingTx}
              className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold"
            >
              {deletingTx && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              Yes, Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 5: EDIT CASH BOOK */}
      {/* ======================================================== */}
      <Dialog open={editBookOpen} onOpenChange={setEditBookOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-spd-blue">
              <Pencil className="w-5 h-5" />
              <span>Edit Cash Book Details</span>
            </DialogTitle>
            <DialogDescription>
              Update the name, city, or description for &quot;{selectedBook?.name}&quot;. The Cash Book ID and transaction ledger remain preserved.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdateBookName} className="space-y-4">
            <div>
              <Label className="text-xs font-bold">Cash Book Name *</Label>
              <Input
                required
                value={editingBookData.name}
                onChange={(e) => setEditingBookData({ ...editingBookData, name: e.target.value })}
                className="h-9 text-xs mt-1"
                placeholder="Enter Cash Book Name"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">City / Station *</Label>
                <Input
                  required
                  value={editingBookData.city}
                  onChange={(e) => setEditingBookData({ ...editingBookData, city: e.target.value })}
                  className="h-9 text-xs mt-1"
                  placeholder="e.g. Lahore"
                />
              </div>

              <div>
                <Label className="text-xs font-bold text-muted-foreground">Cash Book ID (Fixed)</Label>
                <Input
                  disabled
                  value={selectedBook?.id || ""}
                  className="h-9 text-xs mt-1 font-mono bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-not-allowed"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold">Description / Purpose</Label>
              <Input
                value={editingBookData.description}
                onChange={(e) => setEditingBookData({ ...editingBookData, description: e.target.value })}
                className="h-9 text-xs mt-1"
                placeholder="Operational purpose or station note"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditBookOpen(false)}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingBookName || !editingBookData.name.trim()}
                className="bg-spd-blue hover:bg-spd-blue/90 text-white rounded-xl text-xs font-bold"
              >
                {savingBookName && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                Save Updated Name
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 6: SAFE ARCHIVE (NON-EMPTY) OR DELETE (EMPTY ONLY) */}
      {/* ======================================================== */}
      <Dialog
        open={deleteBookOpen || archiveBookOpen}
        onOpenChange={(open) => {
          if (archivingBook || deletingBook) return;
          setDeleteBookOpen(open);
          setArchiveBookOpen(open);
          if (!open) {
            setDeleteBookHasTransactions(null);
            setDeleteBookPassword("");
            setDeleteBookPasswordError("");
            setShowDeleteBookPassword(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-[460px] max-h-[90vh] overflow-y-auto">
          {(() => {
            const bookTxCount = Math.max(
              Number(selectedBook?.transactionCount || 0),
              deleteBookHasTransactions ?? 0
            );
            const hasTransactions = bookTxCount > 0;

            return (
              <>
                <DialogHeader>
                  <DialogTitle
                    className={cn(
                      "flex items-center gap-2",
                      hasTransactions ? "text-amber-700 dark:text-amber-400" : "text-rose-600"
                    )}
                  >
                    {hasTransactions ? (
                      <>
                        <Archive className="w-5 h-5 shrink-0" />
                        <span>Archive Cashbook</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-5 h-5 shrink-0" />
                        <span>Permanently Delete Cashbook</span>
                      </>
                    )}
                  </DialogTitle>
                  <DialogDescription>
                    {hasTransactions
                      ? `Permanent deletion is blocked for "${selectedBook?.name}" because it contains recorded financial history.`
                      : `Review details before permanently deleting empty Cashbook "${selectedBook?.name}".`}
                  </DialogDescription>
                </DialogHeader>

                {/* Cashbook Identity & Genuine Transaction Count Summary */}
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="min-w-0">
                    <p className="font-black text-foreground truncate">{selectedBook?.name}</p>
                    <p className="text-[11px] text-muted-foreground">{selectedBook?.city || "Station Register"}</p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "font-mono font-bold shrink-0",
                      hasTransactions
                        ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    )}
                  >
                    {bookTxCount} {bookTxCount === 1 ? "Transaction" : "Transactions"}
                  </Badge>
                </div>

                {hasTransactions ? (
                  <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl text-xs text-amber-900 dark:text-amber-200 space-y-2">
                    <div className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Permanent Deletion Blocked — Historical Audit Protection</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      <strong>&quot;{selectedBook?.name}&quot;</strong> has <strong>{bookTxCount}</strong> recorded financial{" "}
                      {bookTxCount === 1 ? "transaction" : "transactions"}. Permanently deleting it is impossible so audit records stay intact.
                    </p>
                    <p className="text-[11px] leading-relaxed">
                      <strong>Archive Cashbook</strong> removes it from the active Cashbooks list while preserving its opening balance, Cash IN, Cash OUT, transfers, vouchers, linked parties, and financial reports. You can restore it anytime from Archived Cashbooks.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="p-3 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-xl text-xs text-rose-900 dark:text-rose-200 space-y-1">
                      <div className="flex items-center gap-2 font-bold">
                        <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Empty Cashbook — Permanent Removal</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        This Cashbook currently has 0 transactions and can be permanently removed. The server will recheck for transactions and linked records immediately before deletion.
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <Label className="text-xs font-bold text-rose-700 dark:text-rose-400">
                        Enter Deletion Authorization Password *
                      </Label>
                      <div className="relative">
                        <Input
                          type={showDeleteBookPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Enter Deletion Password"
                          value={deleteBookPassword}
                          onChange={(e) => {
                            setDeleteBookPassword(e.target.value);
                            setDeleteBookPasswordError("");
                          }}
                          className="h-9 text-xs pr-10 border-rose-300 focus-visible:ring-rose-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowDeleteBookPassword((v) => !v)}
                          aria-label={showDeleteBookPassword ? "Hide password" : "Show password"}
                          title={showDeleteBookPassword ? "Hide password" : "Show password"}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
                        >
                          {showDeleteBookPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {deleteBookPasswordError && (
                  <p className="text-[11px] text-rose-600 font-bold">{deleteBookPasswordError}</p>
                )}

                <DialogFooter className="pt-2 gap-2 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={archivingBook || deletingBook}
                    onClick={() => {
                      setDeleteBookOpen(false);
                      setArchiveBookOpen(false);
                      setDeleteBookHasTransactions(null);
                      setDeleteBookPassword("");
                      setDeleteBookPasswordError("");
                    }}
                    className="rounded-xl text-xs"
                  >
                    Cancel
                  </Button>

                  {hasTransactions ? (
                    <Button
                      type="button"
                      onClick={handleArchiveBook}
                      disabled={archivingBook}
                      className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold gap-1.5"
                    >
                      {archivingBook && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <Archive className="w-3.5 h-3.5" />
                      Archive Cashbook
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleDeleteBook}
                      disabled={deletingBook || !deleteBookPassword.trim()}
                      className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold"
                    >
                      {deletingBook && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                      Confirm Delete Book
                    </Button>
                  )}
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 7: EYE / VIEW FULL CASHBOOK ENTRY DETAILS */}
      {/* ======================================================== */}
      <Dialog open={!!viewTx} onOpenChange={(open) => !open && setViewTx(null)}>
        <DialogContent className="sm:max-w-[580px] max-h-[88vh] overflow-y-auto">
          {viewTx && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between gap-2 pr-6">
                  <div className="flex items-center gap-2">
                    <Eye className="w-5 h-5 text-spd-blue" />
                    <span>Cashbook Entry #{viewTx.voucherNumber || viewTx.id.slice(0, 8)}</span>
                  </div>
                  <Badge className={viewTx.credit > 0 ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"}>
                    {viewTx.credit > 0 ? "Cash IN (+ آمد)" : "Cash OUT (- خرچہ)"}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  Saved ledger record in {selectedBook?.name}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border text-xs">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-bold">Date</span>
                  <span className="font-mono font-bold">
                    {viewTx.date ? new Date(viewTx.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-bold">Amount</span>
                  <span className={cn("font-mono font-black text-sm", viewTx.credit > 0 ? "text-emerald-600" : "text-rose-600")}>
                    {viewTx.credit > 0 ? `+Rs ${viewTx.credit.toLocaleString()}` : `-Rs ${viewTx.debit.toLocaleString()}`}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-bold">Running Balance</span>
                  <span className="font-mono font-black text-sm">
                    Rs {Number(viewTx.runningBalance ?? viewTx.balance ?? 0).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-bold">SPD Voucher ID</span>
                  <span className="font-mono font-bold">#{viewTx.voucherNumber || viewTx.id.slice(0, 8)}</span>
                </div>
                {viewTx.supplierBillNumber && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Supplier Bill / Slip #</span>
                    <span className="font-mono font-bold text-amber-700">{viewTx.supplierBillNumber}</span>
                  </div>
                )}
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-bold">Payment Mode</span>
                  <span className="font-mono font-bold uppercase">{viewTx.paymentMethod || "CASH"}</span>
                </div>
                {viewTx.category && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Category</span>
                    <span className="font-semibold">{viewTx.category}</span>
                  </div>
                )}
                {viewTx.expenseFolder && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Expense Folder</span>
                    <span className="font-semibold">{viewTx.expenseFolder}</span>
                  </div>
                )}
                {(viewTx.party || viewTx.accountPerson) && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Party / Vendor</span>
                    <span className="font-bold">{viewTx.party || viewTx.accountPerson}</span>
                  </div>
                )}
                {viewTx.targetAccountType && viewTx.targetAccountType !== "NONE" && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Linked Sub-Ledger</span>
                    <span className="font-semibold">{viewTx.targetAccountType} {viewTx.targetAccountName ? `(${viewTx.targetAccountName})` : ""}</span>
                  </div>
                )}
                {viewTx.vehicleNumber && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Vehicle / Truck #</span>
                    <span className="font-mono font-bold">{viewTx.vehicleNumber}</span>
                  </div>
                )}
                {viewTx.driverName && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Driver</span>
                    <span className="font-semibold">{viewTx.driverName}</span>
                  </div>
                )}
                {viewTx.challanNumber && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Challan #</span>
                    <span className="font-mono font-bold">{viewTx.challanNumber}</span>
                  </div>
                )}
                {viewTx.biltyNumber && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Bilty #</span>
                    <span className="font-mono font-bold">{viewTx.biltyNumber}</span>
                  </div>
                )}
                {viewTx.invoiceNumber && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Invoice / Bill #</span>
                    <span className="font-mono font-bold">{viewTx.invoiceNumber}</span>
                  </div>
                )}
                {viewTx.route && (
                  <div className="col-span-2">
                    <span className="text-[10px] text-muted-foreground uppercase block font-bold">Route</span>
                    <span className="font-semibold">{viewTx.route}</span>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl border text-xs space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase block font-bold">Description / Details</span>
                <p className="font-semibold text-foreground">{viewTx.description || "—"}</p>
                {viewTx.notes && (
                  <p className="text-[11px] text-muted-foreground pt-1">Notes: {viewTx.notes}</p>
                )}
              </div>

              {viewTx.attachment && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
                  <div className="flex items-center gap-2 font-bold text-amber-900">
                    <Paperclip className="w-4 h-4 text-amber-600" />
                    <span>Attached Voucher / Receipt Proof</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLightboxImage(viewTx.attachment!)}
                      className="h-7 text-xs"
                    >
                      <Eye className="w-3.5 h-3.5 mr-1" /> Preview
                    </Button>
                    <a
                      href={viewTx.attachment}
                      download={`voucher-${viewTx.voucherNumber || viewTx.id}.jpg`}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-spd-blue text-white text-xs font-bold hover:bg-blue-700"
                    >
                      <Download className="w-3.5 h-3.5" /> Download
                    </a>
                  </div>
                </div>
              )}

              {Array.isArray(viewTx.auditTrail) && viewTx.auditTrail.length > 0 && (
                <div className="p-3 rounded-xl border bg-purple-50/40 dark:bg-purple-950/20 border-purple-200 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-purple-800 dark:text-purple-300">
                    <History className="w-4 h-4" />
                    <span>Edit Audit History ({viewTx.auditTrail.length})</span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {viewTx.auditTrail.map((a, idx) => (
                      <div key={idx} className="p-2 rounded bg-white/80 dark:bg-slate-900 border text-[11px]">
                        <div className="flex items-center justify-between font-bold">
                          <span>By: {a.editedBy}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {new Date(a.editedAt).toLocaleString()}
                          </span>
                        </div>
                        {a.editReason && <p className="text-muted-foreground">Reason: {a.editReason}</p>}
                        <p className="font-mono text-[10px] text-slate-600 mt-0.5">
                          Prev Amt: Rs {Number(a.previous?.amount || 0).toLocaleString()} → New Amt: Rs {Number(a.updated?.amount || 0).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setViewTx(null)}>
                  Close
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const target = viewTx;
                    setViewTx(null);
                    openEditTx(target);
                  }}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit Entry
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 8: PASSWORD-PROTECTED EDIT TRANSACTION */}
      {/* ======================================================== */}
      <Dialog open={!!editTx} onOpenChange={(open) => !open && setEditTx(null)}>
        <DialogContent className="sm:max-w-[580px] max-h-[88vh] overflow-y-auto">
          {editTx && (
            <form onSubmit={handleSaveEditTx} className="space-y-4">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-amber-700">
                  <Pencil className="w-5 h-5" />
                  <span>Edit Transaction #{editTx.voucherNumber || editTx.id.slice(0, 8)}</span>
                </DialogTitle>
                <DialogDescription>
                  Password-authorized ledger edit. Original and updated values are permanently saved in the entry&apos;s audit trail.
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-bold">Date *</Label>
                  <Input
                    type="date"
                    required
                    value={editTxForm.date}
                    onChange={(e) => setEditTxForm({ ...editTxForm, date: e.target.value })}
                    className="h-9 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-bold">Amount (PKR) *</Label>
                  <Input
                    type="number"
                    required
                    min="1"
                    step="any"
                    value={editTxForm.amount}
                    onChange={(e) => setEditTxForm({ ...editTxForm, amount: e.target.value })}
                    className="h-9 text-sm font-mono font-bold mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-bold">Category</Label>
                  <HybridCombobox
                    value={editTxForm.category}
                    onChange={(val) => setEditTxForm({ ...editTxForm, category: val })}
                    options={(editTx.credit > 0 ? allCashInCategories : allCashOutCategories).map((c) => ({
                      value: c,
                      label: c,
                    }))}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-bold">Payment Mode</Label>
                  <select
                    value={editTxForm.paymentMethod}
                    onChange={(e) => setEditTxForm({ ...editTxForm, paymentMethod: e.target.value })}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs mt-1"
                  >
                    {allPaymentModes.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-bold">Supplier Bill / Slip #</Label>
                  <Input
                    value={editTxForm.supplierBillNumber}
                    onChange={(e) => setEditTxForm({ ...editTxForm, supplierBillNumber: e.target.value })}
                    className="h-9 text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-xs font-bold">Party / Vendor</Label>
                  <Input
                    value={editTxForm.party}
                    onChange={(e) => setEditTxForm({ ...editTxForm, party: e.target.value })}
                    className="h-9 text-xs mt-1"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-bold">Description *</Label>
                <Input
                  required
                  value={editTxForm.description}
                  onChange={(e) => setEditTxForm({ ...editTxForm, description: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <Label className="text-[11px] font-bold">Vehicle #</Label>
                  <Input
                    value={editTxForm.vehicleNumber}
                    onChange={(e) => setEditTxForm({ ...editTxForm, vehicleNumber: e.target.value })}
                    className="h-8 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-bold">Driver</Label>
                  <Input
                    value={editTxForm.driverName}
                    onChange={(e) => setEditTxForm({ ...editTxForm, driverName: e.target.value })}
                    className="h-8 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-bold">Challan #</Label>
                  <Input
                    value={editTxForm.challanNumber}
                    onChange={(e) => setEditTxForm({ ...editTxForm, challanNumber: e.target.value })}
                    className="h-8 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-bold">Bilty #</Label>
                  <Input
                    value={editTxForm.biltyNumber}
                    onChange={(e) => setEditTxForm({ ...editTxForm, biltyNumber: e.target.value })}
                    className="h-8 text-xs mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900">
                <div>
                  <Label className="text-xs font-bold">Reason for Edit</Label>
                  <Input
                    placeholder="e.g. Corrected slip amount"
                    value={editTxForm.editReason}
                    onChange={(e) => setEditTxForm({ ...editTxForm, editReason: e.target.value })}
                    className="h-9 text-xs mt-1 bg-background"
                  />
                </div>
                <div>
                  <Label className="text-xs font-bold text-rose-700 dark:text-rose-400">Admin Password *</Label>
                  <div className="relative mt-1">
                    <Input
                      required
                      type={showEditPassword ? "text" : "password"}
                      placeholder="Authorize edit"
                      value={editTxForm.adminPassword}
                      onChange={(e) => {
                        setEditTxForm({ ...editTxForm, adminPassword: e.target.value });
                        setEditTxError("");
                      }}
                      className="h-9 text-xs pr-10 bg-background border-rose-300"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPassword((v) => !v)}
                      aria-label={showEditPassword ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-500 hover:text-slate-800"
                    >
                      {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {editTxError && (
                <p className="text-xs font-bold text-rose-600">{editTxError}</p>
              )}

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => setEditTx(null)} className="rounded-xl text-xs">
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingEditTx}
                  className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold"
                >
                  {savingEditTx && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                  Save Authorized Edit
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 9: ADD CUSTOM CATEGORY OR PAYMENT MODE */}
      {/* ======================================================== */}
      <Dialog
        open={addOptionModal.open}
        onOpenChange={(open) => setAddOptionModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-spd-blue text-base font-black">
              <Plus className="w-4 h-4" />
              <span>
                {addOptionModal.optionType === "paymentMode"
                  ? "Add Custom Payment Mode"
                  : addOptionModal.optionType === "cashInCategory"
                  ? "Add Cash IN Category"
                  : "Add Cash OUT Category"}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Saved permanently for all future Cashbook entries across devices.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddCustomOption} className="space-y-4">
            <div>
              <Label className="text-xs font-bold">
                {addOptionModal.optionType === "paymentMode" ? "Payment Mode Name *" : "Category Name *"}
              </Label>
              <Input
                required
                autoFocus
                placeholder={
                  addOptionModal.optionType === "paymentMode"
                    ? "e.g. MEEZAN BANK / PETROL CARD"
                    : "e.g. Generator Diesel / Weighbridge Slip"
                }
                value={addOptionModal.value}
                onChange={(e) => setAddOptionModal((prev) => ({ ...prev, value: e.target.value }))}
                className="h-9 text-xs mt-1"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOptionModal((prev) => ({ ...prev, open: false }))}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={addOptionModal.saving || !addOptionModal.value.trim()}
                className="bg-spd-blue hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
              >
                {addOptionModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                Save Option
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* LIGHTBOX: VIEW VOUCHER / RECEIPT PROOF IMAGE (NO OVERLAP) */}
      {/* ======================================================== */}
      {lightboxImage && (
        <Dialog open={!!lightboxImage} onOpenChange={() => setLightboxImage(null)}>
          <DialogContent className="max-w-3xl p-4 bg-slate-950 border-slate-800 text-white">
            <DialogHeader className="pr-10">
              <DialogTitle className="text-sm font-bold text-slate-200 flex items-center justify-between gap-3">
                <span>Voucher / Receipt Proof</span>
                <a
                  href={lightboxImage}
                  download="voucher-proof.jpg"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-spd-blue hover:bg-blue-600 text-white text-xs font-bold transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </DialogTitle>
            </DialogHeader>
            <div className="mt-2 flex items-center justify-center max-h-[75vh] overflow-auto rounded-lg bg-black/40 p-2">
              <img
                src={lightboxImage}
                alt="Voucher Receipt Proof"
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ======================================================== */}
      {/* MODAL: PARTY STATEMENT & QUICK ACTIONS */}
      {/* ======================================================== */}
      <Dialog open={!!partyStatementModal} onOpenChange={(open) => !open && setPartyStatementModal(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          {partyStatementModal && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <DialogTitle className="flex items-center gap-2 text-base font-black uppercase text-slate-900 dark:text-white">
                    <Building2 className="w-5 h-5 text-spd-blue shrink-0" />
                    <span>Party Ledger Statement: {partyStatementModal.partyName}</span>
                  </DialogTitle>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleExportPartyExcel(partyStatementModal.partyName)}
                      className="gap-1.5 text-xs font-bold text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Export Excel (.xlsx)</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handlePrintPartyStatement(partyStatementModal.partyName)}
                      className="gap-1.5 text-xs font-bold bg-spd-blue hover:bg-spd-blue/90 text-white"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print / PDF (A4)</span>
                    </Button>
                  </div>
                </div>
                <DialogDescription>
                  Consolidated chronological transaction history and running net balance for{" "}
                  <strong className="text-slate-800 dark:text-slate-200">{partyStatementModal.partyName}</strong>
                </DialogDescription>
              </DialogHeader>

              {/* KPI Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border bg-slate-50 dark:bg-slate-900/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Entries</span>
                  <span className="text-lg font-black text-slate-900 dark:text-white">
                    {partyStatementModal.transactions.length}
                  </span>
                </div>
                <div className="p-3 rounded-lg border bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900">
                  <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 block">Total Received (آمد)</span>
                  <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                    +{formatCurrency(partyStatementModal.totalIn)}
                  </span>
                </div>
                <div className="p-3 rounded-lg border bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900">
                  <span className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400 block">Total Paid (خرچہ)</span>
                  <span className="text-lg font-black text-rose-600 dark:text-rose-400">
                    -{formatCurrency(partyStatementModal.totalOut)}
                  </span>
                </div>
                <div className="p-3 rounded-lg border bg-blue-50/60 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900">
                  <span className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-400 block">Net Balance (بقایا)</span>
                  <span className={cn(
                    "text-lg font-black",
                    partyStatementModal.balance >= 0 ? "text-blue-700 dark:text-blue-300" : "text-rose-600 dark:text-rose-400"
                  )}>
                    {formatCurrency(partyStatementModal.balance)}
                  </span>
                </div>
              </div>

              {/* Itemized Table */}
              <div className="border rounded-lg overflow-hidden max-h-80 overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-100 dark:bg-slate-800 text-[11px]">
                      <TableHead className="w-20 font-bold">Date</TableHead>
                      <TableHead className="w-24 font-bold">Voucher #</TableHead>
                      <TableHead className="font-bold">Description</TableHead>
                      <TableHead className="w-24 font-bold text-right text-emerald-700">Cash IN</TableHead>
                      <TableHead className="w-24 font-bold text-right text-rose-700">Cash OUT</TableHead>
                      <TableHead className="w-24 font-bold text-right font-black">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {partyStatementModal.transactions.map((tx: any, idx: number) => (
                      <TableRow key={tx.id || idx} className="text-xs">
                        <TableCell className="font-mono text-[11px] whitespace-nowrap">
                          {tx.date ? new Date(tx.date).toLocaleDateString("en-GB") : "-"}
                        </TableCell>
                        <TableCell className="font-mono font-bold">
                          {tx.voucherNumber || tx.id?.slice(0, 8)}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">{tx.description || tx.category}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {tx.category} • {tx.paymentMethod || "CASH"}
                            {tx.biltyNumber && ` • Bilty: ${tx.biltyNumber}`}
                            {tx.challanNumber && ` • Challan: ${tx.challanNumber}`}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-emerald-600">
                          {tx.credit > 0 ? `+Rs ${tx.credit.toLocaleString()}` : "-"}
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-rose-600">
                          {tx.debit > 0 ? `-Rs ${tx.debit.toLocaleString()}` : "-"}
                        </TableCell>
                        <TableCell className="text-right font-mono font-black text-slate-900 dark:text-white">
                          Rs {(tx.partyRunningBalance ?? 0).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <DialogFooter className="flex items-center justify-between sm:justify-between pt-2 border-t">
                <span className="text-xs text-muted-foreground">
                  Ledger Period: {partyStatementModal.dateRange}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => setPartyStatementModal(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL: STAFF EMPLOYEES & SUPPLIERS DIRECTORY */}
      <Dialog open={staffModalOpen} onOpenChange={setStaffModalOpen}>
        <DialogContent className="sm:max-w-[680px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-black">
              <Users className="w-5 h-5 text-emerald-600" />
              Office Staff &amp; Vendor / Supplier Accounts
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add employees (munshi, supervisor, office boy) or regular vendors (tyre shop, diesel pump, workshop) so any Cash Book can pay &amp; track their ledgers directly.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveStaffOrSupplier} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <Label className="text-[11px] font-bold">Account Kind</Label>
                <select
                  value={staffForm.kind}
                  onChange={(e) => setStaffForm({ ...staffForm, kind: e.target.value as any })}
                  className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs mt-1 font-bold"
                >
                  <option value="STAFF">Office Staff / Employee</option>
                  <option value="SUPPLIER">Supplier / Shop / Pump</option>
                </select>
              </div>
              <div className="col-span-2">
                <Label className="text-[11px] font-bold">Full Name / Shop Name *</Label>
                <Input
                  required
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-[11px] font-bold">Phone</Label>
                <Input
                  value={staffForm.phone}
                  onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <Label className="text-[11px] font-bold">Role / Category</Label>
                <Input
                  value={staffForm.roleOrCategory}
                  onChange={(e) => setStaffForm({ ...staffForm, roleOrCategory: e.target.value })}
                  placeholder={staffForm.kind === "STAFF" ? "Supervisor / Clerk" : "Tyres / Fuel / Workshop"}
                  className="h-9 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-[11px] font-bold">City</Label>
                <Input
                  value={staffForm.city}
                  onChange={(e) => setStaffForm({ ...staffForm, city: e.target.value })}
                  className="h-9 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-[11px] font-bold">Opening Payable (Rs)</Label>
                <Input
                  type="number"
                  value={staffForm.openingBalance}
                  onChange={(e) => setStaffForm({ ...staffForm, openingBalance: e.target.value })}
                  className="h-9 text-xs mt-1 font-mono"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={savingStaff} className="w-full h-9 text-xs font-bold bg-spd-blue hover:bg-blue-800 text-white rounded-lg">
                  {savingStaff ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Plus className="w-3.5 h-3.5 mr-1" />}
                  Add Account
                </Button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            <div className="border rounded-xl p-3 space-y-2">
              <h4 className="text-xs font-black uppercase text-slate-500">Staff Employees ({staffList.length})</h4>
              {staffList.length === 0 ? (
                <p className="text-xs text-muted-foreground">No staff members added yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {staffList.map((s: any) => (
                    <div key={s.id} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border text-xs flex items-center justify-between">
                      <div>
                        <p className="font-bold">{s.name}</p>
                        <p className="text-[10px] text-muted-foreground">{s.roleOrCategory} • {s.phone || s.city}</p>
                      </div>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                        Rs {Number(s.currentBalance || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border rounded-xl p-3 space-y-2">
              <h4 className="text-xs font-black uppercase text-slate-500">Suppliers / Vendors ({suppliers.length})</h4>
              {suppliers.length === 0 ? (
                <p className="text-xs text-muted-foreground">No suppliers/vendors added yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {suppliers.map((s: any) => (
                    <div key={s.id} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border text-xs flex items-center justify-between">
                      <div>
                        <p className="font-bold">{s.name}</p>
                        <p className="text-[10px] text-muted-foreground">{s.roleOrCategory} • {s.phone || s.city}</p>
                      </div>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                        Rs {Number(s.currentBalance || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
