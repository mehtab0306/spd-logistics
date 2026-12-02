"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import {
  Menu,
  X,
  Sun,
  Moon,
  LogIn,
  ShieldCheck,
  UserCheck,
  Truck,
  ChevronDown,
  ArrowRight,
  Search,
  Phone,
  Clock,
  MapPin,
  ExternalLink,
  MessageCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export function PublicNavbar() {
  const { theme, setTheme } = useTheme();
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 15);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Close mobile drawer on route change or ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Prevent background scroll when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileMenuOpen]);

  const navLinks = [
    { name: "Home", href: "/" },
    { name: "About Us", href: "/#about-section" },
    { name: "Services", href: "/#services-section" },
    { name: "Fleet & Network", href: "/#network-section" },
    { name: "Contact", href: "/#contact-section" },
  ];

  return (
    <header className="sticky top-0 w-full z-50 transition-all duration-300">
      {/* 1. TOP CORPORATE TELEMETRY & CONTACT BAR */}
      <div className="w-full bg-[#0A192F] text-slate-300 text-[11px] py-1.5 px-4 sm:px-6 border-b border-slate-800 font-medium">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* Left: Operational Status */}
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="font-extrabold uppercase tracking-wider text-emerald-400 text-[10px]">
                24/7 Motorway Line-Haul
              </span>
            </span>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <span className="text-slate-400 hidden md:inline">
              Karachi Port ⇄ Central Punjab Trunk Express
            </span>
          </div>

          {/* Right: Direct Hotlines */}
          <div className="flex items-center gap-4 text-[11px]">
            <a
              href="tel:03252024433"
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
            >
              <Phone className="w-3 h-3 text-[#DC2626]" />
              <span className="text-slate-400">Dispatch:</span>
              <span className="font-bold text-white font-mono">0325 2024433</span>
            </a>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <a
              href="tel:03002024433"
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors hidden sm:flex"
            >
              <span className="text-slate-400">MD:</span>
              <span className="font-bold text-white font-mono">0300 2024433</span>
            </a>
          </div>
        </div>
      </div>

      {/* 2. MAIN RESPONSIVE CORPORATE NAVIGATION BAR */}
      <nav
        aria-label="Main Navigation"
        className={`w-full transition-all duration-200 border-b ${
          isScrolled
            ? "bg-white/95 dark:bg-[#070E1E]/95 backdrop-blur-md shadow-md border-slate-200 dark:border-slate-800/80 py-2.5"
            : "bg-white dark:bg-[#0A192F] border-slate-200 dark:border-slate-800 py-3"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4">
            {/* BRAND LOGO + TITLE */}
            <div className="flex-shrink-0">
              <Link href="/" className="flex items-center gap-3 group">
                <div className="p-1 bg-white rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
                  <img
                    src="/images/spd-logo.jpg"
                    alt="SPD Logistics Logo"
                    width={150}
                    height={40}
                    style={{
                      height: "38px",
                      width: "auto",
                      maxHeight: "38px",
                      maxWidth: "150px",
                      objectFit: "contain",
                      display: "block",
                    }}
                  />
                </div>
                <div>
                  <span className="text-lg sm:text-xl font-black tracking-tight leading-none block">
                    <span className="text-[#DC2626]">SPD </span>
                    <span className="text-[#0F2042] dark:text-blue-400">LOGISTICS</span>
                  </span>
                  <p className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-extrabold mt-0.5">
                    Super Pak Data &bull; Est. 1996
                  </p>
                </div>
              </Link>
            </div>

            {/* DESKTOP NAVIGATION LINKS (Visible on Large Screens >= 1024px) */}
            <div className="hidden lg:flex items-center gap-6 xl:gap-8">
              {navLinks.map((link) => (
                <Link
                  key={link.name}
                  href={link.href}
                  className="text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#DC2626] dark:hover:text-[#DC2626] transition-colors py-1.5 relative after:absolute after:bottom-0 after:left-0 after:w-0 after:h-[2px] after:bg-[#DC2626] hover:after:w-full after:transition-all after:duration-200"
                >
                  {link.name}
                </Link>
              ))}
            </div>

            {/* DESKTOP ACTION CONTROLS (Track Bilty, Portal Access, Theme Toggle) */}
            <div className="hidden lg:flex items-center gap-3">
              {/* Prominent Track Bilty Action Button */}
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 px-3.5 rounded-lg border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-[#DC2626] hover:text-[#DC2626] font-extrabold text-xs gap-1.5 shadow-sm"
              >
                <Link href="/tracking">
                  <Search className="w-3.5 h-3.5 text-[#DC2626]" />
                  <span>Track Bilty</span>
                </Link>
              </Button>

              {/* Portal Login Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="default"
                    size="sm"
                    className="h-9 bg-[#0F2042] hover:bg-[#0A192F] text-white font-extrabold text-xs px-3.5 rounded-lg shadow gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5 text-blue-300" />
                    <span>Portal Login</span>
                    <ChevronDown className="w-3 h-3 text-slate-300" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-72 p-2 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 z-50"
                >
                  <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      System Access Portals
                    </p>
                  </div>

                  <DropdownMenuItem asChild className="rounded-lg p-2 cursor-pointer">
                    <Link href="/admin-login" className="flex items-center gap-2.5 w-full">
                      <div className="w-7 h-7 rounded-lg bg-red-100 dark:bg-red-950/60 text-[#DC2626] flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-xs text-slate-900 dark:text-white block">
                          Admin Operations
                        </span>
                        <p className="text-[10px] text-slate-500 leading-tight">
                          Bilty, challans, accounting & ledger
                        </p>
                      </div>
                    </Link>
                  </DropdownMenuItem>

                  <DropdownMenuItem asChild className="rounded-lg p-2 cursor-pointer">
                    <Link href="/customer-login" className="flex items-center gap-2.5 w-full">
                      <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-[#1E40AF] flex items-center justify-center shrink-0">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-xs text-slate-900 dark:text-white block">
                          Customer Portal
                        </span>
                        <p className="text-[10px] text-slate-500 leading-tight">
                          Consignment tracking & bilty receipts
                        </p>
                      </div>
                    </Link>
                  </DropdownMenuItem>

                  <DropdownMenuItem asChild className="rounded-lg p-2 cursor-pointer">
                    <Link href="/driver-login" className="flex items-center gap-2.5 w-full">
                      <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
                        <Truck className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-xs text-slate-900 dark:text-white block">
                          Fleet Driver Portal
                        </span>
                        <p className="text-[10px] text-slate-500 leading-tight">
                          Challan delivery & POD updates
                        </p>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Theme Toggle */}
              <button
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                aria-label="Toggle Theme"
                className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-black dark:hover:text-white transition-colors"
              >
                <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              </button>
            </div>

            {/* MOBILE & TABLET CONTROLS (< 1024px) */}
            <div className="flex lg:hidden items-center gap-2">
              <Button
                asChild
                size="sm"
                className="h-8 px-2.5 bg-[#DC2626] hover:bg-red-700 text-white font-extrabold text-[11px] rounded-lg"
              >
                <Link href="/tracking" className="flex items-center gap-1">
                  <Search className="w-3 h-3" />
                  <span>Track</span>
                </Link>
              </Button>

              <button
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                aria-label="Toggle Theme"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <Sun className="h-3.5 w-3.5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute h-3.5 w-3.5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              </button>

              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label="Toggle Navigation Menu"
                className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* 3. MOBILE & TABLET SLIDE-OVER DRAWER */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm lg:hidden animate-in fade-in-0 duration-200"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="fixed inset-y-0 right-0 w-full max-w-xs bg-white dark:bg-[#0A192F] p-6 shadow-2xl flex flex-col justify-between overflow-y-auto border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              {/* Drawer Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/images/spd-logo.jpg"
                    alt="SPD Logistics Logo"
                    width={100}
                    height={28}
                    style={{ height: "28px", width: "auto" }}
                  />
                  <div>
                    <span className="text-sm font-black text-slate-900 dark:text-white block leading-none">
                      SPD LOGISTICS
                    </span>
                    <span className="text-[9px] uppercase font-bold text-slate-500">Est. 1996</span>
                  </div>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                  aria-label="Close Navigation"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Navigation Links */}
              <div className="py-4 space-y-1">
                {navLinks.map((link) => (
                  <Link
                    key={link.name}
                    href={link.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-3 py-2.5 rounded-lg text-sm font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-[#DC2626] transition-colors"
                  >
                    {link.name}
                  </Link>
                ))}
              </div>

              {/* Quick Tracking Search Box */}
              <div className="pt-2 pb-4 border-t border-slate-100 dark:border-slate-800">
                <form
                  action="/tracking"
                  method="GET"
                  onSubmit={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    name="id"
                    placeholder="Bilty No. (e.g. BLT-2026-001)"
                    className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 bg-[#DC2626] text-white rounded-lg text-xs font-bold"
                  >
                    Track
                  </button>
                </form>
              </div>

              {/* System Portals */}
              <div className="pt-2 space-y-1 border-t border-slate-100 dark:border-slate-800">
                <p className="px-3 text-[10px] uppercase font-black text-slate-400 tracking-wider">
                  Portals
                </p>
                <Link
                  href="/admin-login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-[#DC2626]"
                >
                  <ShieldCheck className="w-4 h-4 text-[#DC2626]" />
                  <span>Admin Operations</span>
                </Link>
                <Link
                  href="/customer-login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-blue-500"
                >
                  <UserCheck className="w-4 h-4 text-blue-500" />
                  <span>Customer Portal</span>
                </Link>
                <Link
                  href="/driver-login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-amber-500"
                >
                  <Truck className="w-4 h-4 text-amber-500" />
                  <span>Driver Portal</span>
                </Link>
              </div>
            </div>

            {/* Direct Contact in Mobile Drawer */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <a
                href="tel:03252024433"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-xs font-bold text-slate-900 dark:text-white"
              >
                <Phone className="w-3.5 h-3.5 text-[#DC2626]" />
                <span>Call Dispatch: 0325 2024433</span>
              </a>
              <a
                href="https://wa.me/923252024433?text=Assalam-o-Alaikum%20Hammad%20Sahab,%20I%20am%20contacting%20regarding%20SPD%20Logistics%20services."
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#25D366] text-white text-xs font-extrabold"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Hammad Faisal</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
