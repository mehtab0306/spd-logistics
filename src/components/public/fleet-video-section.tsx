"use client";

import React from "react";
import { Truck, ShieldCheck, Route, Radio } from "lucide-react";

export function FleetVideoSection() {
  return (
    <section
      id="fleet-video-section"
      className="w-full py-20 lg:py-28 bg-slate-900 text-white relative overflow-hidden border-b border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#DC2626]/20 text-[#DC2626] border border-[#DC2626]/30 font-extrabold text-xs uppercase tracking-wider mb-3">
            <Radio className="w-3.5 h-3.5 animate-pulse text-[#DC2626]" />
            Commercial Fleet In Motion
          </div>
          <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
            Highway Freight Operations
          </h2>
          <p className="text-slate-300 text-sm sm:text-base mt-3 max-w-2xl mx-auto leading-relaxed">
            Real-time commercial freight transit across Pakistan&apos;s primary motorway trunk corridors, connecting maritime seaports with northern industrial hubs.
          </p>
        </div>

        {/* Video Player Showcase Frame with Guaranteed Fallback */}
        <div
          className="relative rounded-2xl overflow-hidden border-2 border-slate-700 shadow-2xl bg-black aspect-video max-w-5xl mx-auto group bg-cover bg-center"
          style={{ backgroundImage: "url('/images/hero-slide-1.jpg')" }}
        >
          {/* Background Autoplay Video (Local /spd.mp4 - Preserved) */}
          <video
            id="fleet-showcase-video"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            poster="/images/hero-slide-1.jpg"
            className="w-full h-full object-cover absolute inset-0 z-0 pointer-events-none"
          >
            <source src="/spd.mp4" type="video/mp4" />
          </video>

          {/* Subtle Contrast Vignette */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/50 pointer-events-none z-[1]" />

          {/* Top Status HUD Bar */}
          <div className="absolute top-4 sm:top-6 left-4 sm:left-6 right-4 sm:right-6 flex items-center justify-between pointer-events-none z-10">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-black/80 backdrop-blur-md border border-white/20 text-xs font-bold text-white shadow-lg">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span>LIVE TRANSIT: MOTORWAY M-5 TRUNK</span>
            </div>

            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/80 backdrop-blur-md border border-white/20 text-xs font-mono font-bold text-slate-200 shadow-lg">
              <Route className="w-3.5 h-3.5 text-blue-400" />
              <span>Karachi Port ➔ Lahore Hub</span>
            </div>
          </div>

          {/* Bottom Telemetry Bar */}
          <div className="absolute bottom-4 sm:bottom-6 left-4 sm:left-6 right-4 sm:right-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pointer-events-none z-10 text-white">
            <div>
              <p className="text-xs uppercase font-extrabold tracking-wider text-slate-300">
                Heavy Commercial Fleet
              </p>
              <h3 className="text-base sm:text-lg font-black text-white">
                Super Pak Data Goods Transport Co.
              </h3>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono font-bold">
              <span className="px-2.5 py-1 rounded bg-[#DC2626] text-white">
                GPS Monitored
              </span>
              <span className="px-2.5 py-1 rounded bg-slate-800/90 text-slate-200 border border-slate-700">
                24/7 Operations
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
