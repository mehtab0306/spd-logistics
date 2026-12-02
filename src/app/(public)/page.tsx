"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Truck,
  MapPin,
  Warehouse,
  Shield,
  Building2,
  Send,
  MessageCircle,
  Phone,
  FileText,
  Package,
  Layers,
  Route,
  History,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  ArrowRight,
  Search,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  ChevronDown,
  Navigation,
  Check,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { FleetVideoSection } from "@/components/public/fleet-video-section";
import { FaqFlipCards } from "@/components/public/faq-flip-cards";

// 3 Photorealistic, AI-Cleaned SPD Logistics Hero Visuals (0 generic text, 0 fake branding)
const heroSlides = [
  {
    image: "/images/hero-slide-1.jpg",
    tag: "Commercial Heavy Fleet",
    title: "SPD Heavy Transport Fleet",
    subtitle:
      "High-capacity articulated freight trucks and container trailers operating on Pakistan’s primary motorway corridors.",
    alt: "SPD Heavy Commercial Freight Truck on Motorway at Golden Hour",
  },
  {
    image: "/images/hero-slide-2.jpg",
    tag: "National Infrastructure",
    title: "National Freight & Staging Hub",
    subtitle:
      "Strategic multi-bay distribution terminals and container yards connecting Karachi Port to Punjab industrial centers.",
    alt: "SPD National Logistics Transport Hub and Multi-Bay Terminal at Dusk",
  },
  {
    image: "/images/hero-slide-3.jpg",
    tag: "Warehouse Operations",
    title: "Cargo Staging & Dispatch Operations",
    subtitle:
      "Organized cross-dock staging, direct factory floor pickups, and safe long-haul consignment delivery across Pakistan.",
    alt: "SPD Commercial Cargo Staging and Warehouse Dispatch Operations",
  },
];

// Operational Pillars
const operationalCapabilities = [
  {
    icon: Truck,
    title: "Heavy Commercial Transport",
    desc: "Multi-axle articulated trailers and heavy haulage transport designed for industrial machinery, bulk raw goods, and commercial equipment.",
    accent: "border-l-4 border-l-[#DC2626]",
  },
  {
    icon: Route,
    title: "Intercity Freight Corridors",
    desc: "High-frequency express line-haul routes connecting Karachi Port with Lahore, Faisalabad, Multan, Rawalpindi, and northern markets.",
    accent: "border-l-4 border-l-[#1E40AF]",
  },
  {
    icon: Warehouse,
    title: "Warehouse & Staging Operations",
    desc: "Secure cargo holding, short-term staging, pallet consolidation, and cross-dock operations at dedicated terminals in Karachi and Lahore.",
    accent: "border-l-4 border-l-emerald-500",
  },
  {
    icon: Package,
    title: "Containerized Cargo Haulage",
    desc: "Specialized movement of 20ft and 40ft standard and high-cube shipping containers from port quaysides directly to corporate client factories.",
    accent: "border-l-4 border-l-amber-500",
  },
  {
    icon: FileText,
    title: "Computerized Bilty Tracking",
    desc: "Instant computerized bilty issuance, verified cargo declarations, automated QR codes, and transparent shipment milestone tracking.",
    accent: "border-l-4 border-l-indigo-500",
  },
  {
    icon: ShieldCheck,
    title: "Dedicated Corporate Fleet",
    desc: "Tailored long-term contract logistics and dedicated vehicle placement agreements for high-volume commercial manufacturers and exporters.",
    accent: "border-l-4 border-l-[#0F2042]",
  },
];

// 5-Step Process
const workflowSteps = [
  {
    num: "01",
    title: "Shipment Booking",
    desc: "Book via phone, WhatsApp, or our online quote form. Our dispatch desk analyzes payload requirements and confirms vehicle allocation.",
  },
  {
    num: "02",
    title: "Computerized Bilty",
    desc: "Consignment is checked into the terminal and an official computerized Bilty is generated with unique tracking ID and verified goods details.",
  },
  {
    num: "03",
    title: "Vehicle Loading",
    desc: "Freight is securely palletized and balanced onto commercial line-haul trailers under professional cargo staging supervision.",
  },
  {
    num: "04",
    title: "Motorway Line-Haul",
    desc: "Direct non-stop transit along primary motorway and national highway corridors with 24/7 operational dispatch monitoring.",
  },
  {
    num: "05",
    title: "Delivery & Verified POD",
    desc: "Safe destination arrival, complete unloading, receiver sign-off, and instant digital Proof of Delivery verification.",
  },
];

// FAQs
const faqs = [
  {
    q: "How do I book commercial freight with SPD Logistics?",
    a: "You can book directly by calling our 24/7 dispatch desk at 0325 2024433 / 0300 2024433, messaging on WhatsApp, or completing the online freight quote form on this website. Our team will immediately verify vehicle availability and confirm placement.",
  },
  {
    q: "How can I track my Bilty online?",
    a: "Enter your official Bilty number (e.g., BLT-2026-001) in the tracking search box on our homepage or visit /tracking. You will see real-time status from terminal intake to in-transit milestones and final delivery.",
  },
  {
    q: "Which cities and routes does SPD Logistics serve?",
    a: "We operate continuous commercial trunk routes connecting Karachi Port to central Punjab and northern trade hubs, including Lahore, Faisalabad, Multan, Gujranwala, Sialkot, Sheikhupura, Rawalpindi/Islamabad, and Peshawar.",
  },
  {
    q: "Where are your verified warehouse terminals located?",
    a: "Our Karachi terminal is located at Plot No 9, Gate No 1, Street No 4, Truck Stand, Hawksbay Road, Karachi. Our Lahore regional hub is situated at Main Bhati Gate Goods Transport Terminal, Circular Road, Lahore.",
  },
  {
    q: "What types of commercial cargo do you handle?",
    a: "We transport full truckloads of industrial raw materials, manufactured textiles, consumer goods, machinery, 20ft/40ft shipping containers, chemicals, packaging materials, and general wholesale commodities.",
  },
  {
    q: "Do you offer contract logistics for corporate manufacturers?",
    a: "Yes. SPD Logistics provides dedicated fleet placement, fixed-rate monthly line-haul contracts, and structured billing accounts for established corporate enterprises and industrial factories across Pakistan.",
  },
];

export default function HomePage() {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Contact Form State
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactOrigin, setContactOrigin] = useState("");
  const [contactDestination, setContactDestination] = useState("");
  const [contactMsg, setContactMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);

  // Auto-rotate hero slides every 7 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % heroSlides.length);
    }, 7000);
    return () => clearInterval(timer);
  }, []);

  const nextSlide = () => setCurrentSlide((prev) => (prev + 1) % heroSlides.length);
  const prevSlide = () => setCurrentSlide((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);

  // Contact form submission
  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim()) {
      toast.error("Please enter your name and phone number.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: contactName,
          phone: contactPhone,
          email: contactEmail || "Not Provided",
          origin: contactOrigin || "Not Specified",
          destination: contactDestination || "Not Specified",
          cargoDetails: contactMsg || "General commercial transport inquiry",
          message: contactMsg || "Direct quote request from website form",
        }),
      });

      if (res.ok) {
        setFormSubmitted(true);
        toast.success("Thank you! Your commercial freight inquiry has been submitted successfully.");
        setContactName("");
        setContactPhone("");
        setContactEmail("");
        setContactOrigin("");
        setContactDestination("");
        setContactMsg("");
      } else {
        toast.error("Unable to submit right now. Please call or WhatsApp us directly at 0325 2024433.");
      }
    } catch {
      toast.error("Network error. Please call our dispatch desk directly at 0325 2024433.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      {/* ========================================================================= */}
      {/* 1. HERO SECTION (Complete Re-Engineering: Visible Photography, Real Brand)*/}
      {/* ========================================================================= */}
      <section
        className="relative w-full min-h-[620px] lg:min-h-[720px] xl:min-h-[760px] flex items-center justify-center overflow-hidden bg-[#0A192F] text-white border-b border-slate-800"
        style={{ backgroundColor: "#0A192F", color: "#ffffff" }}
      >
        {/* Background Photography Slideshow (Clean, Realistic, Bright) */}
        <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none z-0">
          {heroSlides.map((slide, idx) => (
            <div
              key={idx}
              className={`absolute inset-0 w-full h-full transition-opacity duration-1000 ease-in-out ${
                currentSlide === idx ? "opacity-100 z-[1]" : "opacity-0 z-0"
              }`}
            >
              <img
                src={slide.image}
                alt={slide.alt}
                width={1920}
                height={1080}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                className="w-full h-full object-cover"
              />
            </div>
          ))}

          {/* Carefully Balanced Contrast Gradients — Kept light so trucks & sky remain fully visible */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F] via-[#0A192F]/45 to-[#0A192F]/65 pointer-events-none z-[2]" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0A192F]/80 via-transparent to-[#0A192F]/60 pointer-events-none z-[2]" />
        </div>

        {/* Hero Manual Navigation Arrows */}
        <button
          onClick={prevSlide}
          aria-label="Previous Slide"
          className="hidden md:flex absolute left-4 lg:left-8 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/50 hover:bg-[#DC2626] text-white border border-white/20 items-center justify-center transition-all duration-200"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          onClick={nextSlide}
          aria-label="Next Slide"
          className="hidden md:flex absolute right-4 lg:right-8 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/50 hover:bg-[#1E40AF] text-white border border-white/20 items-center justify-center transition-all duration-200"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Main Hero Content (Editorial Style) */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 relative z-10 text-center flex flex-col items-center">
          {/* Actual SPD Logo in Clean Badge */}
          <div className="mb-5 inline-block p-2 bg-white rounded-2xl shadow-xl border border-white/40">
            <img
              src="/images/spd-logo.jpg"
              alt="SPD Logistics Official Logo"
              width={160}
              height={55}
              style={{
                height: "52px",
                width: "auto",
                maxHeight: "52px",
                maxWidth: "170px",
                objectFit: "contain",
                display: "block",
              }}
            />
          </div>

          {/* Establishment Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#DC2626]/20 text-red-200 font-extrabold text-xs uppercase tracking-widest border border-[#DC2626]/40 mb-4 shadow">
            <span className="w-2 h-2 rounded-full bg-[#DC2626] animate-ping" />
            Super Pak Data Goods Transport Co. &bull; Est. 1996
          </div>

          {/* Main Headline */}
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-4 text-white max-w-4xl">
            POWERING PAKISTAN&apos;S <br className="hidden sm:block" />
            <span className="text-[#DC2626]">FREIGHT MOVEMENT</span>
          </h1>

          {/* Supporting Text */}
          <p className="max-w-2xl text-sm sm:text-base md:text-lg text-slate-200 font-medium leading-relaxed mb-6">
            Reliable Heavy Commercial Transport, Nationwide Freight Operations and Professional Logistics Solutions — Connecting Businesses Across Pakistan Since 1996.
          </p>

          {/* Prominent Bilty Tracking Search Bar */}
          <div className="w-full max-w-lg mb-8">
            <form
              action="/tracking"
              method="GET"
              autoComplete="off"
              className="flex flex-col sm:flex-row gap-2 p-1.5 rounded-xl bg-slate-900/90 border-2 border-slate-600 shadow-2xl backdrop-blur-md"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input
                  name="id"
                  autoComplete="off"
                  className="bg-transparent border-0 pl-10 text-white placeholder:text-slate-400 h-11 text-xs sm:text-sm font-semibold focus-visible:ring-0 focus-visible:ring-offset-0"
                  placeholder=""
                  required
                />
              </div>
              <Button
                type="submit"
                className="bg-[#DC2626] hover:bg-red-700 text-white font-black h-11 px-6 rounded-lg shadow flex items-center justify-center gap-2"
              >
                <span>Track Bilty</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </form>
          </div>

          {/* Dual Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3.5 w-full sm:w-auto mb-8">
            <Button
              asChild
              size="lg"
              className="bg-[#DC2626] hover:bg-red-700 text-white font-extrabold text-sm h-12 px-7 rounded-xl shadow-lg flex items-center justify-center gap-2"
            >
              <Link href="#contact-section">
                <span>Request a Freight Quote</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>

            <Button
              asChild
              size="lg"
              variant="outline"
              className="bg-slate-900/80 hover:bg-slate-800 text-white border-2 border-slate-500 hover:border-white font-extrabold text-sm h-12 px-7 rounded-xl shadow flex items-center justify-center gap-2"
            >
              <Link href="#services-section">
                <span>Explore Services</span>
                <Truck className="w-4 h-4 text-blue-400" />
              </Link>
            </Button>
          </div>

          {/* Slide Indicator Tabs (Clickable) */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full max-w-2xl pt-4 border-t border-slate-700/80">
            {heroSlides.map((slide, sIdx) => {
              const isActive = currentSlide === sIdx;
              return (
                <button
                  key={sIdx}
                  onClick={() => setCurrentSlide(sIdx)}
                  className={`text-left p-2 rounded-lg transition-all border ${
                    isActive
                      ? "bg-slate-900/95 border-[#DC2626] text-white"
                      : "bg-slate-950/40 border-slate-800 text-slate-400 hover:text-white"
                  }`}
                >
                  <p className="text-[10px] uppercase font-bold text-slate-400 truncate">
                    0{sIdx + 1}. {slide.tag}
                  </p>
                  <p className="text-xs font-black truncate">{slide.title}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2. OPERATIONAL HIGHLIGHTS / VERIFIED NUMERICAL COUNTERS                     */}
      {/* ========================================================================= */}
      <section className="w-full bg-[#070E1E] text-white py-10 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div className="p-4 border-r border-slate-800/80 last:border-0">
              <p className="text-3xl sm:text-4xl font-black text-[#DC2626] font-mono">1996</p>
              <p className="text-xs uppercase font-extrabold text-slate-400 mt-1">Established In Pakistan</p>
              <p className="text-[11px] text-slate-500 mt-0.5">28+ Years Industry Excellence</p>
            </div>

            <div className="p-4 border-r border-slate-800/80 last:border-0">
              <p className="text-3xl sm:text-4xl font-black text-blue-400 font-mono">10,000+</p>
              <p className="text-xs uppercase font-extrabold text-slate-400 mt-1">Monthly Consignments</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Commercial Goods Delivered</p>
            </div>

            <div className="p-4 border-r border-slate-800/80 last:border-0">
              <p className="text-3xl sm:text-4xl font-black text-emerald-400 font-mono">100%</p>
              <p className="text-xs uppercase font-extrabold text-slate-400 mt-1">Motorway Trunk Coverage</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Karachi ⇄ Punjab ⇄ KPK</p>
            </div>

            <div className="p-4">
              <p className="text-3xl sm:text-4xl font-black text-amber-400 font-mono">24/7</p>
              <p className="text-xs uppercase font-extrabold text-slate-400 mt-1">Operational Dispatch</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Direct Management Accountability</p>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 3. SECTION A: COMPANY INTRODUCTION (Split Corporate Layout)               */}
      {/* ========================================================================= */}
      <section id="about-section" className="w-full py-20 lg:py-28 bg-white dark:bg-[#0B1426] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Column: Narrative (7 Cols) */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 dark:bg-blue-950/70 text-[#1E40AF] dark:text-blue-400 font-extrabold text-xs uppercase tracking-wider border border-blue-200 dark:border-blue-900">
                Company Heritage &bull; Established 1996
              </div>

              <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-slate-950 dark:text-white leading-[1.15]">
                A Trusted Pillar of Pakistan&apos;s Commercial Freight Network
              </h2>

              <p className="text-slate-600 dark:text-slate-300 text-sm sm:text-base leading-relaxed">
                Founded in 1996 by <strong>Faisal Hussain Bhatti</strong>, <strong>Super Pak Data Goods Transport Co. (SPD Logistics)</strong> began with a clear purpose: to bridge southern maritime ports with central Punjab&apos;s manufacturing heartland through reliable, disciplined heavy commercial transportation.
              </p>

              <p className="text-slate-600 dark:text-slate-300 text-sm sm:text-base leading-relaxed">
                Over nearly three decades, SPD Logistics has earned the enduring trust of national textile mills, industrial factories, import-export houses, and wholesale distributors. We combine heavy vehicle line-haul capacity with computerized bilty documentation, clear cargo valuation, and 24/7 dispatch accountability.
              </p>

              {/* 3 Strategic Key Strengths */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="w-8 h-8 rounded-lg bg-[#DC2626]/10 text-[#DC2626] flex items-center justify-center mb-2">
                    <Truck className="w-4 h-4" />
                  </div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white mb-1">Direct Line-Haul</h3>
                  <p className="text-xs text-slate-500 leading-snug">
                    Seamless express freight connecting Karachi Port with central Punjab.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="w-8 h-8 rounded-lg bg-[#1E40AF]/10 text-[#1E40AF] flex items-center justify-center mb-2">
                    <History className="w-4 h-4" />
                  </div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white mb-1">28+ Years Proven</h3>
                  <p className="text-xs text-slate-500 leading-snug">
                    Uninterrupted operational experience across all national motorways.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-2">
                    <FileText className="w-4 h-4" />
                  </div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white mb-1">Digital Bilty</h3>
                  <p className="text-xs text-slate-500 leading-snug">
                    Computerized invoices, instant bilty receipts, and QR milestone tracking.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column: Editorial Highlight Card (5 Cols) */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl bg-gradient-to-br from-[#0A192F] to-[#0F2042] text-white p-8 shadow-2xl border border-slate-700 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-48 h-48 bg-[#DC2626]/20 rounded-full blur-2xl pointer-events-none" />

                <div className="relative z-10 space-y-6">
                  <div className="flex items-center justify-between pb-4 border-b border-slate-700">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Company Overview</p>
                      <h4 className="text-xl font-black text-white">Super Pak Data</h4>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-[#DC2626] text-white text-xs font-black">
                      Est. 1996
                    </span>
                  </div>

                  <div className="space-y-4 text-xs">
                    <div className="flex items-start gap-3">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white block">Karachi Terminal (Hawksbay Road):</strong>
                        <span className="text-slate-300">Plot No 9, Gate No 1, Street No 4, Truck Stand. Direct port staging &amp; dispatch.</span>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white block">Lahore Terminal (Punjab Hub):</strong>
                        <span className="text-slate-300">Main Bhati Gate Goods Transport Terminal, Circular Road, Lahore.</span>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white block">Commercial Fleets:</strong>
                        <span className="text-slate-300">Articulated 22-wheelers, 10-wheelers, 40ft container carriers, and dedicated trailers.</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-700 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase font-bold">24/7 Dispatch Desk</p>
                      <p className="text-base font-black text-white font-mono">0325 2024433</p>
                    </div>
                    <Button
                      asChild
                      size="sm"
                      className="bg-[#DC2626] hover:bg-red-700 text-white font-black rounded-lg"
                    >
                      <Link href="#contact-section">Book Now</Link>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 4. SECTION B: COMPANY CAPABILITIES (6-Grid Enterprise Presentation)        */}
      {/* ========================================================================= */}
      <section className="w-full py-20 lg:py-28 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DC2626]/10 text-[#DC2626] font-extrabold text-xs uppercase tracking-wider border border-[#DC2626]/20 mb-3">
              Operational Strengths
            </div>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-950 dark:text-white">
              Core Logistics Capabilities
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3">
              Proven freight handling and transport infrastructure engineered to support Pakistan&apos;s leading manufacturers, distributors, and trading houses.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {operationalCapabilities.map((cap, cIdx) => {
              const IconComp = cap.icon;
              return (
                <div
                  key={cIdx}
                  className={`p-7 rounded-2xl bg-white dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-all ${cap.accent}`}
                >
                  <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mb-4 text-[#DC2626]">
                    <IconComp className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">{cap.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{cap.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 5. SECTION C: PRESERVED HIGHWAY FREIGHT OPERATIONS VIDEO (/spd.mp4)        */}
      {/* ========================================================================= */}
      <FleetVideoSection />

      {/* ========================================================================= */}
      {/* 6. SECTION D: FLEET & VEHICLE ASSETS SHOWCASE                              */}
      {/* ========================================================================= */}
      <section id="network-section" className="w-full py-20 lg:py-28 bg-white dark:bg-[#0B1426] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 dark:bg-blue-950/70 text-[#1E40AF] dark:text-blue-400 font-extrabold text-xs uppercase tracking-wider border border-blue-200 dark:border-blue-900 mb-3">
              Commercial Fleet Profile
            </div>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-950 dark:text-white">
              Engineered Fleet Transport
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3">
              Heavy-duty transport assets maintained to rigorous commercial road safety standards for continuous intercity line-haul.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="rounded-2xl overflow-hidden bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
              <div className="h-44 bg-slate-900 overflow-hidden relative">
                <img
                  src="/images/hero-slide-1.jpg"
                  alt="22-Wheeler Long Haul Trailer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-[#DC2626] text-white text-[10px] font-black uppercase">
                  Long-Haul
                </span>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">22-Wheeler Articulated Trailers</h4>
                  <p className="text-xs text-slate-500 mt-1">High-payload capacity (up to 45 tons) for industrial commodities, metals, and bulk export cargo.</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-[11px] font-mono text-slate-400">
                  <span>Trunk Routes: M-5 / N-5</span>
                  <span className="font-bold text-emerald-500">Available</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
              <div className="h-44 bg-slate-900 overflow-hidden relative">
                <img
                  src="/images/hero-slide-2.jpg"
                  alt="10-Wheeler Freight Truck"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-[#1E40AF] text-white text-[10px] font-black uppercase">
                  Intercity
                </span>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">10-Wheeler Freight Trucks</h4>
                  <p className="text-xs text-slate-500 mt-1">Standard commercial workhorses optimized for general merchandise, FMCG inventory, and textiles.</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-[11px] font-mono text-slate-400">
                  <span>Payload: 15–20 Tons</span>
                  <span className="font-bold text-emerald-500">Available</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
              <div className="h-44 bg-slate-900 overflow-hidden relative">
                <img
                  src="/images/hero-slide-3.jpg"
                  alt="Container Carrier"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black uppercase">
                  Port Logistics
                </span>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">40ft / 20ft Container Haulers</h4>
                  <p className="text-xs text-slate-500 mt-1">Secured flatbed skeletal trailers for standardized shipping containers from Karachi Port wharfs.</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-[11px] font-mono text-slate-400">
                  <span>Seaport to Mill</span>
                  <span className="font-bold text-emerald-500">Available</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
              <div className="h-44 bg-slate-900 overflow-hidden relative">
                <img
                  src="/images/fleet-card-4.jpg"
                  alt="Dedicated Corporate Fleet Allocation"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-black uppercase">
                  Contract Fleet
                </span>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">Dedicated Corporate Allocation</h4>
                  <p className="text-xs text-slate-500 mt-1">Contractually assigned line-haul trailers providing guaranteed loading schedules for corporate clients.</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-[11px] font-mono text-slate-400">
                  <span>Custom Agreements</span>
                  <span className="font-bold text-blue-400">Inquire</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 7. SECTION E: LEADERSHIP SECTION (Authentic Portraits & Real Numbers)      */}
      {/* ========================================================================= */}
      <section className="w-full py-20 lg:py-28 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DC2626]/10 text-[#DC2626] font-extrabold text-xs uppercase tracking-wider border border-[#DC2626]/20 mb-3">
              Executive Leadership
            </div>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-950 dark:text-white">
              Owned &amp; Managed By
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3">
              Direct executive involvement ensuring dependable vehicle placement, transparent billing, and client accountability.
            </p>
          </div>

          <div className="mx-auto grid max-w-5xl gap-8 sm:grid-cols-2 items-stretch">
            {/* Person 1: Faisal Hussain Bhatti (Founder / CEO) */}
            <div className="flex flex-col bg-slate-50 dark:bg-slate-900 rounded-3xl border-2 border-[#1E40AF]/30 overflow-hidden shadow-xl">
              <div className="relative w-full h-[380px] sm:h-[440px] bg-gradient-to-b from-slate-900 via-slate-950 to-black overflow-hidden flex items-center justify-center">
                <img
                  src="/images/faisal-hussain-bhatti.jpg"
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover blur-md opacity-25 scale-110 pointer-events-none"
                />
                <img
                  src="/images/faisal-hussain-bhatti.jpg"
                  alt="Faisal Hussain Bhatti — Founder & CEO"
                  className="relative z-10 w-full h-full object-contain p-3"
                />
                <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-black/90 via-black/40 to-transparent z-20 pointer-events-none" />
                <div className="absolute bottom-4 left-5 right-5 z-30 text-white">
                  <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#1E40AF] text-white inline-block mb-1.5 shadow">
                    Founder / CEO
                  </span>
                  <h3 className="text-2xl font-black text-white leading-tight">Faisal Hussain Bhatti</h3>
                </div>
              </div>

              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-5">
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider font-extrabold mb-1">Founding Vision (Est. 1996)</p>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 leading-relaxed">
                    Founder and Chief Executive Officer who established Super Pak Data Goods Transport Co. in 1996, building foundational commercial freight corridors between Sindh and Punjab.
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">Direct Phone:</span>
                    <a href="tel:03002024433" className="font-mono font-black text-sm text-[#1E40AF] dark:text-blue-400 hover:underline">
                      0300 2024433
                    </a>
                  </div>
                  <a
                    href="tel:03002024433"
                    className="w-full py-3 px-4 rounded-xl bg-[#1E40AF] hover:bg-blue-800 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow transition-all"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Call Faisal Hussain (0300 2024433)</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Person 2: Hammad Faisal Bhatti (Owner / Managing Director) */}
            <div className="flex flex-col bg-slate-50 dark:bg-slate-900 rounded-3xl border-2 border-[#DC2626]/30 overflow-hidden shadow-xl">
              <div className="relative w-full h-[380px] sm:h-[440px] bg-gradient-to-b from-slate-900 via-slate-950 to-black overflow-hidden flex items-center justify-center">
                <img
                  src="/images/hammad-faisal-bhatti.jpg"
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover blur-md opacity-25 scale-110 pointer-events-none"
                />
                <img
                  src="/images/hammad-faisal-bhatti.jpg"
                  alt="Hammad Faisal Bhatti — Owner & Managing Director"
                  className="relative z-10 w-full h-full object-contain p-3"
                />
                <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-black/90 via-black/40 to-transparent z-20 pointer-events-none" />
                <div className="absolute bottom-4 left-5 right-5 z-30 text-white">
                  <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#DC2626] text-white inline-block mb-1.5 shadow">
                    Owner / Managing Director
                  </span>
                  <h3 className="text-2xl font-black text-white leading-tight">Hammad Faisal Bhatti</h3>
                </div>
              </div>

              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-5">
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider font-extrabold mb-1">Executive Management</p>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 leading-relaxed">
                    Managing Director directing nationwide line-haul movements, commercial vehicle allocation, bilateral warehouse terminals, and corporate enterprise freight partnerships.
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">Direct Hotline:</span>
                    <a href="tel:03252024433" className="font-mono font-black text-sm text-[#DC2626] hover:underline">
                      0325 2024433
                    </a>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href="tel:03252024433"
                      className="w-full py-3 px-3 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow transition-all"
                    >
                      <Phone className="w-4 h-4" />
                      <span>Call (0325 2024433)</span>
                    </a>
                    <a
                      href="https://wa.me/923252024433?text=Assalam-o-Alaikum%20Hammad%20Sahab,%20I%20am%20contacting%20regarding%20SPD%20Logistics%20services."
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3 px-3 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow transition-all"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>WhatsApp (0325 2024433)</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 8. SECTION F: SERVICES SECTION (Enterprise Image-Led Capabilities)         */}
      {/* ========================================================================= */}
      <section id="services-section" className="w-full py-20 lg:py-28 bg-white dark:bg-[#0B1426] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 dark:bg-blue-950/70 text-[#1E40AF] dark:text-blue-400 font-extrabold text-xs uppercase tracking-wider border border-blue-200 dark:border-blue-900 mb-3">
              Commercial Transport Capabilities
            </div>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-950 dark:text-white">
              Freight Solutions &amp; Services
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3">
              Engineered for corporate manufacturers, exporters, and wholesale distributors requiring guaranteed transit timelines and verified milestone accountability.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Service 1 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#DC2626]/10 text-[#DC2626] flex items-center justify-center mb-4">
                  <Truck className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">Full Truckload (FTL) Freight</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Dedicated point-to-point commercial vehicle placement with zero intermediate handling, ensuring maximum cargo security and shortest transit duration.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">22-Wheeler / 10-Wheeler</span>
                <Link href="#contact-section" className="text-xs font-black text-[#DC2626] hover:underline flex items-center gap-1">
                  Book FTL &rarr;
                </Link>
              </div>
            </div>

            {/* Service 2 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#1E40AF]/10 text-[#1E40AF] flex items-center justify-center mb-4">
                  <Route className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">Karachi ⇄ Punjab Line-Haul</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Continuous express highway freight connecting Karachi Port terminals with Lahore, Faisalabad, Multan, and northern trade markets.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">Express 24–48h Transit</span>
                <Link href="#contact-section" className="text-xs font-black text-[#1E40AF] dark:text-blue-400 hover:underline flex items-center gap-1">
                  Inquire Route &rarr;
                </Link>
              </div>
            </div>

            {/* Service 3 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-4">
                  <Package className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">Container Port Transportation</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Specialized container transport from Karachi Port and Port Qasim wharfs directly to inland factories and bonded storage facilities.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">20ft &bull; 40ft High-Cube</span>
                <Link href="#contact-section" className="text-xs font-black text-emerald-600 hover:underline flex items-center gap-1">
                  Port Dispatch &rarr;
                </Link>
              </div>
            </div>

            {/* Service 4 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center mb-4">
                  <Warehouse className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">Warehouse &amp; Staging</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Secure short-term cargo holding, cross-dock transfer, pallet handling, and staging at our dedicated Karachi and Lahore terminals.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">Dual Hub Operations</span>
                <Link href="#contact-section" className="text-xs font-black text-amber-600 hover:underline flex items-center gap-1">
                  Storage Staging &rarr;
                </Link>
              </div>
            </div>

            {/* Service 5 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center mb-4">
                  <FileText className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">Computerized Bilty Booking</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Official computerized consignment notes with transparent cargo declarations, automated rate calculation, QR verification, and digital receipts.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">100% Computerized</span>
                <Link href="/tracking" className="text-xs font-black text-indigo-600 hover:underline flex items-center gap-1">
                  Track Bilty &rarr;
                </Link>
              </div>
            </div>

            {/* Service 6 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#0F2042]/10 text-[#0F2042] dark:text-blue-300 flex items-center justify-center mb-4">
                  <Building2 className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">Dedicated Corporate Logistics</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Tailored contract transport agreements for corporate clients with scheduled vehicle placement, agreed freight rates, and monthly statement billing.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">Enterprise Contracts</span>
                <Link href="#contact-section" className="text-xs font-black text-[#0F2042] dark:text-blue-400 hover:underline flex items-center gap-1">
                  Partner With Us &rarr;
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 9. SECTION G: KARACHI & LAHORE WAREHOUSE NETWORK (Dual Verified Hubs)     */}
      {/* ========================================================================= */}
      <section id="map-section" className="w-full py-20 lg:py-28 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DC2626]/10 text-[#DC2626] font-extrabold text-xs uppercase tracking-wider border border-[#DC2626]/20 mb-3">
              Terminal Infrastructure
            </div>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-950 dark:text-white">
              Karachi &amp; Lahore Warehouse Network
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3">
              Strategic cargo distribution and staging terminals positioned directly at Pakistan&apos;s primary commercial freight junctions.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* 1. Karachi Hub */}
            <div className="p-8 rounded-2xl bg-white dark:bg-[#0F1C33] border-2 border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="px-3 py-1 rounded-full bg-[#DC2626]/10 text-[#DC2626] text-xs font-black uppercase">
                    Maritime Port Terminal
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-500 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                    24/7 Active Dispatch
                  </span>
                </div>

                <h3 className="text-2xl font-black text-slate-900 dark:text-white">
                  Karachi Port Terminal Hub
                </h3>

                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <MapPin className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <p className="font-semibold leading-relaxed">
                    Plot No 9, Gate No 1, Street No 4, Truck Stand, Hawksbay Road, Karachi, Pakistan.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400 space-y-1.5 border border-slate-100 dark:border-slate-800">
                  <p>&bull; Direct access to Karachi Port, West Wharf, and Port Qasim corridors.</p>
                  <p>&bull; 12 dedicated loading bays for simultaneous articulated trailer dispatch.</p>
                  <p>&bull; 24/7 on-site security, weighing assistance, and computerized bilty counters.</p>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Terminal Hotline</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white text-sm">0325 2024433</span>
                </div>

                <a
                  href="https://maps.app.goo.gl/GMiBWWiCET8apVMr7?g_st=ic"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white font-extrabold text-xs transition-colors shadow"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Open in Google Maps</span>
                </a>
              </div>
            </div>

            {/* 2. Lahore Hub */}
            <div className="p-8 rounded-2xl bg-white dark:bg-[#0F1C33] border-2 border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="px-3 py-1 rounded-full bg-[#1E40AF]/10 text-[#1E40AF] text-xs font-black uppercase">
                    Central Punjab Terminal
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-500 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                    24/7 Active Operations
                  </span>
                </div>

                <h3 className="text-2xl font-black text-slate-900 dark:text-white">
                  Lahore Freight &amp; Staging Terminal
                </h3>

                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <MapPin className="w-4 h-4 text-[#1E40AF] shrink-0 mt-0.5" />
                  <p className="font-semibold leading-relaxed">
                    Main Bhati Gate Goods Transport Terminal, Circular Road, Lahore, Pakistan.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400 space-y-1.5 border border-slate-100 dark:border-slate-800">
                  <p>&bull; Central freight consolidation hub serving Lahore, Sheikhupura, and Gujranwala.</p>
                  <p>&bull; 8 unloading bays with forklift staging and cross-dock distribution.</p>
                  <p>&bull; Direct connectivity to Motorway M-2 / M-3 / M-5 freight interchanges.</p>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Terminal Inquiries</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white text-sm">0300 2024433</span>
                </div>

                <a
                  href="tel:03002024433"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2042] hover:bg-[#0A192F] text-white font-extrabold text-xs transition-colors shadow"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Lahore Terminal</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 10. SECTION H: HOW OUR TRANSPORT PROCESS WORKS                             */}
      {/* ========================================================================= */}
      <section className="w-full py-20 lg:py-28 bg-white dark:bg-[#0B1426] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 dark:bg-blue-950/70 text-[#1E40AF] dark:text-blue-400 font-extrabold text-xs uppercase tracking-wider border border-blue-200 dark:border-blue-900 mb-3">
              Systematic Workflow
            </div>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-950 dark:text-white">
              How Our Transport Process Works
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3">
              From consignment intake to final destination delivery, every milestone is managed with disciplined accountability.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            {workflowSteps.map((step, sIdx) => (
              <div
                key={sIdx}
                className="p-5 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 flex flex-col justify-between"
              >
                <div>
                  <span className="text-2xl font-black text-[#DC2626] font-mono block mb-2">
                    {step.num}
                  </span>
                  <h4 className="font-black text-sm text-slate-900 dark:text-white mb-2">
                    {step.title}
                  </h4>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 11. SECTION I: FREQUENTLY ASKED QUESTIONS (Interactive 3D Flip Cards)     */}
      {/* ========================================================================= */}
      <FaqFlipCards />

      {/* ========================================================================= */}
      {/* 12. SECTION J: CONTACT & FREIGHT QUOTE FORM                                */}
      {/* ========================================================================= */}
      <section id="contact-section" className="w-full py-20 lg:py-28 bg-white dark:bg-[#0B1426] text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            {/* Left Column: Direct Inquiries & Details (5 Cols) */}
            <div className="lg:col-span-5 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DC2626]/10 text-[#DC2626] font-extrabold text-xs uppercase tracking-wider border border-[#DC2626]/20">
                Get In Touch
              </div>

              <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-950 dark:text-white">
                Request a Commercial Freight Quote
              </h2>

              <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
                Connect directly with our 24/7 commercial dispatch operations. We provide rapid vehicle allocation, guaranteed line-haul schedules, and transparent computerized billing.
              </p>

              <div className="space-y-4 pt-2 text-xs sm:text-sm">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#DC2626]/10 text-[#DC2626] flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-bold">24/7 Dispatch Hotline</p>
                    <a href="tel:03252024433" className="font-mono font-black text-sm text-[#DC2626] hover:underline">
                      0325 2024433
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#1E40AF]/10 text-[#1E40AF] flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-bold">Managing Director Office</p>
                    <a href="tel:03002024433" className="font-mono font-black text-sm text-[#1E40AF] dark:text-blue-400 hover:underline">
                      0300 2024433
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-bold">Official Company Email</p>
                    <a href="mailto:superpakdatawale@gmail.com" className="font-mono font-bold text-xs text-slate-800 dark:text-slate-200 hover:underline">
                      superpakdatawale@gmail.com
                    </a>
                  </div>
                </div>
              </div>

              {/* Direct WhatsApp Action Box */}
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
                <div>
                  <p className="font-black text-xs text-emerald-800 dark:text-emerald-300">Fast Booking via WhatsApp</p>
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">Chat directly with Hammad Faisal Bhatti</p>
                </div>
                <a
                  href="https://wa.me/923252024433?text=Assalam-o-Alaikum%20Hammad%20Sahab,%20I%20am%20contacting%20regarding%20SPD%20Logistics%20services."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-lg bg-[#25D366] text-white text-xs font-black shadow hover:bg-[#20ba5a] transition-all"
                >
                  WhatsApp
                </a>
              </div>
            </div>

            {/* Right Column: Quote Submission Form (7 Cols) */}
            <div className="lg:col-span-7">
              <div className="p-6 sm:p-8 rounded-2xl bg-slate-50 dark:bg-[#0F1C33] border border-slate-200 dark:border-slate-800 shadow-md">
                <form onSubmit={handleContactSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                        Your Full Name *
                      </label>
                      <Input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder=""
                        className="h-11 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus-visible:ring-1 focus-visible:ring-spd-red"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                        Phone / WhatsApp *
                      </label>
                      <Input
                        type="tel"
                        required
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder=""
                        className="h-11 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus-visible:ring-1 focus-visible:ring-spd-red"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                        Origin Station
                      </label>
                      <Input
                        type="text"
                        value={contactOrigin}
                        onChange={(e) => setContactOrigin(e.target.value)}
                        placeholder=""
                        className="h-11 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus-visible:ring-1 focus-visible:ring-spd-red"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                        Destination Station
                      </label>
                      <Input
                        type="text"
                        value={contactDestination}
                        onChange={(e) => setContactDestination(e.target.value)}
                        placeholder=""
                        className="h-11 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus-visible:ring-1 focus-visible:ring-spd-red"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                      Email Address (Optional)
                    </label>
                    <Input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder=""
                      className="h-11 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus-visible:ring-1 focus-visible:ring-spd-red"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                      Cargo Description &amp; Payload Weight
                    </label>
                    <Textarea
                      rows={3}
                      value={contactMsg}
                      onChange={(e) => setContactMsg(e.target.value)}
                      placeholder=""
                      className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium resize-none focus-visible:ring-1 focus-visible:ring-spd-red"
                    />
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full sm:w-auto bg-[#DC2626] hover:bg-red-700 text-white font-black h-11 px-7 rounded-lg shadow flex items-center justify-center gap-2"
                    >
                      <Send className="w-4 h-4" />
                      <span>{isSubmitting ? "Submitting Request..." : "Submit Freight Request"}</span>
                    </Button>
                  </div>

                  {formSubmitted && (
                    <div className="mt-3 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Your inquiry has been submitted successfully to superpakdatawale@gmail.com. Our dispatch desk will contact you shortly.</span>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 13. SECTION K: FINAL CALL TO ACTION (Distinct Closing Frame)               */}
      {/* ========================================================================= */}
      <section className="w-full py-16 bg-[#070E1E] text-white relative overflow-hidden border-t border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-white font-black text-xs uppercase tracking-widest border border-white/20">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Pakistan&apos;s Trusted Commercial Transport Partner
          </div>

          <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-white">
            READY TO MOVE YOUR FREIGHT WITH SPD LOGISTICS?
          </h2>

          <p className="max-w-2xl mx-auto text-slate-300 text-xs sm:text-sm md:text-base font-medium leading-relaxed">
            Super Pak Data Goods Transport Co. &bull; Guaranteed fleet availability, computerized bilty records, and 24/7 dedicated line-haul operations since 1996.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button
              asChild
              size="lg"
              className="bg-[#DC2626] hover:bg-red-700 text-white font-black h-11 px-7 rounded-lg shadow-xl"
            >
              <Link href="#contact-section">Request a Freight Quote</Link>
            </Button>

            <Button
              asChild
              size="lg"
              variant="outline"
              className="bg-white/10 hover:bg-white/20 text-white border-white/30 font-black h-11 px-7 rounded-lg"
            >
              <a href="tel:03252024433">Call 24/7 Dispatch Hotline</a>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
