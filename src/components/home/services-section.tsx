"use client";

import React from "react";
import Link from "next/link";
import {
  Package,
  Truck,
  FileText,
  MapPin,
  Warehouse,
  Building2,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  MessageCircle,
} from "lucide-react";
import { SPD_SERVICES_LIST, ServiceItem } from "@/lib/services-data";

export function ServicesSection() {
  const getIcon = (name: ServiceItem["iconName"]) => {
    switch (name) {
      case "Package":
        return <Package className="w-6 h-6" />;
      case "Truck":
        return <Truck className="w-6 h-6" />;
      case "FileText":
        return <FileText className="w-6 h-6" />;
      case "MapPin":
        return <MapPin className="w-6 h-6" />;
      case "Warehouse":
        return <Warehouse className="w-6 h-6" />;
      case "Building2":
        return <Building2 className="w-6 h-6" />;
      default:
        return <Truck className="w-6 h-6" />;
    }
  };

  return (
    <section
      id="services-section"
      className="w-full py-20 lg:py-28 bg-slate-50/80 dark:bg-[#0e1422]/80 backdrop-blur-[2px] border-b border-slate-200 dark:border-slate-800 transition-colors duration-300 relative z-10"
    >
      <div className="container px-4 md:px-6 mx-auto">
        {/* Section Header */}
        <div className="reveal-init reveal-blur flex flex-col items-center justify-center space-y-4 text-center mb-16">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-spd-blue/10 dark:bg-spd-blue/20 text-spd-blue border border-spd-blue/20 font-extrabold text-xs uppercase tracking-wider">
            Commercial Transport Capabilities
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-slate-950 dark:text-white">
            Comprehensive Logistics Solutions
          </h2>
          <p className="max-w-[720px] text-slate-600 dark:text-slate-400 text-sm md:text-base font-medium leading-relaxed">
            Engineered for corporate manufacturers, exporters, and wholesale distributors requiring guaranteed line-haul transit, dedicated trailers, and verified milestone accountability.
          </p>
        </div>

        {/* 6 Corporate Service Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl mx-auto">
          {SPD_SERVICES_LIST.map((service, idx) => {
            const isRed = service.colorTheme === "red";
            return (
              <div
                key={service.slug}
                className={`reveal-init reveal-up stagger-${
                  (idx % 6) + 1
                } group flex flex-col justify-between p-7 bg-white dark:bg-[#111827] rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800/90 hover:-translate-y-2 ${
                  isRed
                    ? "hover:border-spd-red/50 dark:hover:border-spd-red/60 hover:shadow-red-500/10"
                    : "hover:border-spd-blue/50 dark:hover:border-spd-blue/60 hover:shadow-blue-500/10"
                } hover:shadow-2xl transition-all duration-300 card-hover-lift text-left relative overflow-hidden`}
              >
                {/* Accent Top Border Bar */}
                <div
                  className={`absolute top-0 inset-x-0 h-1.5 ${
                    isRed ? "bg-spd-red" : "bg-spd-blue"
                  } opacity-0 group-hover:opacity-100 transition-opacity duration-300`}
                />

                <div>
                  <div className="flex items-center justify-between mb-5">
                    <div
                      className={`w-13 h-13 p-3.5 rounded-2xl ${
                        isRed
                          ? "bg-spd-red/10 text-spd-red border border-spd-red/20"
                          : "bg-spd-blue/10 text-spd-blue border border-spd-blue/20"
                      } flex items-center justify-center group-hover:scale-110 transition-transform duration-300`}
                    >
                      {getIcon(service.iconName)}
                    </div>
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full ${
                        isRed
                          ? "bg-spd-red/10 text-spd-red border border-spd-red/20"
                          : "bg-spd-blue/10 text-spd-blue border border-spd-blue/20"
                      }`}
                    >
                      {service.badge}
                    </span>
                  </div>

                  <h3 className="text-xl font-black text-slate-950 dark:text-white mb-2 group-hover:text-spd-red dark:group-hover:text-red-400 transition-colors">
                    {service.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mb-3">
                    {service.subtitle}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-5">
                    {service.shortDesc}
                  </p>

                  {/* Highlights Bullet Tags */}
                  {service.features && service.features.length > 0 && (
                    <div className="space-y-1.5 mb-5 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {service.features.slice(0, 2).map((feat, fIdx) => (
                        <div key={fIdx} className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                          <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isRed ? "text-spd-red" : "text-spd-blue"}`} />
                          <span className="line-clamp-1 font-medium">{feat}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bottom Actions: Service Details Link + Quick WhatsApp Quote */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <Link
                    href={`/services/${service.slug}`}
                    className={`inline-flex items-center gap-1.5 text-xs font-black ${
                      isRed ? "text-spd-red hover:underline" : "text-spd-blue hover:underline"
                    } transition-colors group/link`}
                  >
                    <span>View Specifications</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
                  </Link>

                  <a
                    href={`https://wa.me/923252024433?text=${encodeURIComponent(
                      service.whatsappMessage || `Assalam-o-Alaikum, I want inquiry about ${service.title}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Instant WhatsApp quote for ${service.title}`}
                    className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 transition-colors shrink-0"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default ServicesSection;
