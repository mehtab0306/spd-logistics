import React from "react";
import Link from "next/link";
import {
  Mail,
  Phone,
  MapPin,
  ShieldCheck,
  Truck,
  ArrowRight,
  ExternalLink,
  MessageCircle,
  Clock,
  Building2,
} from "lucide-react";

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="w-full bg-[#070E1E] text-slate-300 border-t border-slate-800 relative z-20">
      {/* Top Accent Gradient Line */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#DC2626] via-[#1E40AF] to-emerald-500"></div>

      <div className="max-w-7xl mx-auto px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
          {/* Column 1: Brand & Identity (4 Cols) */}
          <div className="lg:col-span-4 space-y-4">
            <Link href="/" className="inline-flex items-center gap-3 group">
              <div className="p-1.5 bg-white rounded-xl shadow-md border border-slate-700">
                <img
                  src="/images/spd-logo.jpg"
                  alt="SPD Logistics Logo"
                  width={150}
                  height={42}
                  style={{
                    height: "40px",
                    width: "auto",
                    maxHeight: "40px",
                    maxWidth: "150px",
                    objectFit: "contain",
                    display: "block",
                  }}
                />
              </div>
              <div>
                <span className="text-xl font-black tracking-tight leading-none block text-white">
                  <span className="text-[#DC2626]">SPD </span>
                  <span className="text-blue-400">LOGISTICS</span>
                </span>
                <p className="text-[10px] text-slate-400 font-extrabold tracking-wider uppercase mt-1">
                  Super Pak Data &bull; Est. 1996
                </p>
              </div>
            </Link>

            <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
              Super Pak Data Goods Transport Co. is a premier Pakistani commercial freight organization providing dedicated line-haul transport, containerized trucking, and bilateral warehouse logistics between Karachi Port and Punjab since 1996.
            </p>

            <div className="pt-2 flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
                Commercial Transport Reg. 1996
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-emerald-400">
                24/7 Motorway Line-Haul
              </span>
            </div>
          </div>

          {/* Column 2: Quick Links (2 Cols) */}
          <div className="lg:col-span-2 space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-white">Quick Navigation</p>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/" className="hover:text-white transition-colors">
                  Home Overview
                </Link>
              </li>
              <li>
                <Link href="/#about-section" className="hover:text-white transition-colors">
                  About SPD
                </Link>
              </li>
              <li>
                <Link href="/#services-section" className="hover:text-white transition-colors">
                  Commercial Services
                </Link>
              </li>
              <li>
                <Link href="/#network-section" className="hover:text-white transition-colors">
                  Fleet &amp; Terminals
                </Link>
              </li>
              <li>
                <Link href="/tracking" className="hover:text-[#DC2626] font-bold transition-colors">
                  Track Bilty Online
                </Link>
              </li>
              <li>
                <Link href="/#contact-section" className="hover:text-white transition-colors">
                  Request Freight Quote
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Logistics Capabilities (3 Cols) */}
          <div className="lg:col-span-3 space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-white">Freight Solutions</p>
            <ul className="space-y-2 text-xs">
              <li className="flex items-center gap-2">
                <Truck className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                <span>Full Truckload (FTL) Freight</span>
              </li>
              <li className="flex items-center gap-2">
                <Truck className="w-3.5 h-3.5 text-[#1E40AF] shrink-0" />
                <span>Karachi ⇄ Punjab Line-Haul</span>
              </li>
              <li className="flex items-center gap-2">
                <Building2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Warehouse Cross-Docking</span>
              </li>
              <li className="flex items-center gap-2">
                <Truck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>20ft &amp; 40ft Container Haulage</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>Computerized Bilty &amp; Invoicing</span>
              </li>
            </ul>
          </div>

          {/* Column 4: Verified Terminals & Contact (3 Cols) */}
          <div className="lg:col-span-3 space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-white">Verified Terminals</p>
            <div className="space-y-3 text-xs">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white text-[11px]">Karachi Terminal (Port Hub):</p>
                  <p className="text-slate-400 text-[11px] leading-tight mt-0.5">
                    Plot No 9, Gate No 1, Street No 4, Truck Stand, Hawksbay Road, Karachi.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white text-[11px]">Lahore Terminal (Punjab Hub):</p>
                  <p className="text-slate-400 text-[11px] leading-tight mt-0.5">
                    Main Bhati Gate Goods Transport Terminal, Circular Road, Lahore.
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="flex items-center gap-2 text-[11px]">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <a
                    href="mailto:superpakdatawale@gmail.com"
                    className="text-slate-300 hover:text-white font-mono transition-colors"
                  >
                    superpakdatawale@gmail.com
                  </a>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-slate-300 font-mono">0325 2024433 &bull; 0300 2024433</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Credits & Copyright */}
        <div className="mt-12 pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            &copy; {currentYear} SPD Logistics — Super Pak Data Goods Transport Co. All rights reserved.
          </p>
          <p className="text-[11px]">
            Designed &amp; Developed by{" "}
            <a
              href="https://wa.me/923252875985"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#DC2626] hover:underline"
            >
              Mehtab (+92 325 2875985)
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
