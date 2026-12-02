"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PrintableChallan } from "@/components/challan/printable-challan";
import { getStoredChallans, getStoredBilties } from "@/lib/local-persistence";
import { Loader2 } from "lucide-react";

export default function SingleChallanPrintPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params?.id === "string" ? decodeURIComponent(params.id) : "";

  const [challan, setChallan] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadChallan() {
      if (!id) {
        setLoading(false);
        return;
      }

      let found: any = null;
      try {
        const res = await fetch(`/api/admin/challan?id=${encodeURIComponent(id)}`);
        const data = await res.json();
        if (res.ok && data.success && (data.data || data.challan)) {
          found = data.data || data.challan;
        }
      } catch (err) {
        console.error("Failed fetching challan from API:", err);
      }

      if (!found) {
        const stored = getStoredChallans();
        found = stored.find(
          (c: any) =>
            String(c.id).toLowerCase() === id.toLowerCase() ||
            String(c.challanNumber || "").toLowerCase() === id.toLowerCase()
        );
      }

      if (!found) {
        found = {
          id,
          challanNumber: id,
          dispatchDate: new Date().toISOString(),
          origin: "",
          destination: "",
          truckNumber: "Pending",
          driverName: "Pending",
          status: "IN_TRANSIT",
          hiringMode: "COMPANY_FLEET",
          consignments: [],
        };
      }

      setChallan(found);
      setLoading(false);
    }

    loadChallan();
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-spd-red" />
        <p className="text-xs font-semibold text-slate-500">Preparing Isolated A4 Dispatch Manifest...</p>
      </div>
    );
  }

  return <PrintableChallan challan={challan} isFullPage={true} />;
}
