"use client";
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useUser } from "@/hooks/useUser";
import { DEFAULT_COIN_PACKS, DEFAULT_PRO_MAX_OFFER, PRO_MAX_PLAN, mergeCoinPacksWithSettings, mergeProMaxWithSettings } from '@/lib/pricing';

const slides = [
  {
    image: "/images/bikini-showcase.jpg",
    width: 960,
    height: 1280,
    titleTop: "AI Photo",
    titleAccent: "Editor",
    subtitle: "Photorealistic Bikini Mode, Face Swap, HD enhancement, and studio edits with exact face, pose, and background preservation.",
    tag: "Smart AI Studio"
  },
  {
    image: "/images/slider-2.webp",
    width: 960,
    height: 1200,
    titleTop: "Mask",
    titleAccent: "Eraser",
    subtitle: "Cleanly remove masks, stickers, or overlays while restoring natural skin tone and lighting in seconds.",
    tag: "True Identity Lock"
  },
  {
    image: "/images/slider-3.webp",
    width: 960,
    height: 960,
    titleTop: "Crystal",
    titleAccent: "8K Clarity",
    subtitle: "High-definition aspect-ratio-true HD Color & Clear output powered by next-gen models.",
    tag: "Ultra HD Output"
  }
];

const studioModes = [
  {
    id: "faceswap",
    icon: "🔄",
    title: "Face Swap",
    cost: "2 Coins",
    badge: "1:1 Match",
    image: "/examples/result_swap.png",
    width: 1024,
    height: 1024,
    desc: "Transfer any source face onto a target scene with seamless skin tone, angle, and lighting.",
    highlights: ["Exact facial identity clone", "Matches target lighting", "Works on portrait & full body"]
  },
  {
    id: "enhance",
    icon: "🌈",
    title: "HD Color & Clear",
    cost: "1 Coin",
    badge: "Ultra HD",
    image: "/images/slider-3.webp",
    width: 960,
    height: 960,
    desc: "Turn blurry, noisy, or dull photos into crystal-clear, sharp, vibrant colorful Ultra-HD shots.",
    highlights: ["Sharp Ultra-HD clarity", "Rich vibrant colors", "100% original scene preserved"]
  },
  {
    id: "remover",
    icon: "🧼",
    title: "Mask Eraser",
    cost: "2 Coins",
    badge: "Clean",
    image: "/images/slider-2.webp",
    width: 960,
    height: 1200,
    desc: "Restore covered faces cleanly by removing masks, stickers, or emoji overlays in one click.",
    highlights: ["Natural facial restoration", "Matches eyes & skin tone", "Clothing & scene untouched"]
  }
];

const faqs = [
  {
    q: "How can I earn free coins?",
    a: "Every user can claim 1 free coin every 24 hours from the Dashboard. You also earn +6 coins immediately every time a friend signs up using your personal invite link."
  },
  {
    q: "Are my uploaded and generated photos private?",
    a: "Yes. Your photos are never displayed in any public gallery or landing page feed. Only you can view and download your creations inside your private Dashboard history."
  },
  {
    q: "How do EasyPaisa and JazzCash payments work?",
    a: "Pick any coin pack on the Pricing or Buy Coins tab, send the amount to the active EasyPaisa or JazzCash account, and upload your payment screenshot. Once approved, coins are added instantly."
  },
  {
    q: "Does Face Swap keep the original lighting and background?",
    a: "Yes. Our pipeline strictly preserves facial features, skin tone, lighting, and the target scene background while seamlessly blending the swapped face."
  }
];

function Reveal({ children, className = "", delay = 0 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.unobserve(el);
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export default function Home() {
  const { user, isLoading } = useUser();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [activeModeId, setActiveModeId] = useState("faceswap");
  const [openFaq, setOpenFaq] = useState(0);
  const [coinPacks, setCoinPacks] = useState(DEFAULT_COIN_PACKS);
  const [proMaxPlan, setProMaxPlan] = useState(PRO_MAX_PLAN);
  const [proMaxOfferActive, setProMaxOfferActive] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawRef = params.get('ref');
    const ref = rawRef ? rawRef.trim().toUpperCase() : '';
    if (ref) {
      document.cookie = `referral_code=${ref}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
    }

    fetch('/api/settings')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          const pr = data.settings.find(s => s.key === 'pricing');
          if (pr?.value) {
            setCoinPacks(mergeCoinPacksWithSettings(pr.value));
            setProMaxPlan(mergeProMaxWithSettings(pr.value));
          }
          const proMaxOffer = data.proMaxOffer || data.settings.find(s => s.key === 'pro_max_offer')?.value || DEFAULT_PRO_MAX_OFFER;
          const offset = data.serverTime ? Date.parse(data.serverTime) - Date.now() : 0;
          const validOffset = Number.isFinite(offset) ? offset : 0;
          const pmEndMs = proMaxOffer?.endsAt ? Date.parse(proMaxOffer.endsAt) : 0;
          setProMaxOfferActive(Boolean(proMaxOffer?.enabled !== false && Number.isFinite(pmEndMs) && pmEndMs > Date.now() + validOffset));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [isPaused]);

  const activeSlide = slides[currentSlide];
  const activeMode = studioModes.find((m) => m.id === activeModeId) || studioModes[0];
  const primaryHref = !isLoading && user ? "/dashboard" : "/signup";

  return (
    <div className="flex flex-col items-center bg-white min-h-screen overflow-x-hidden">
      {/* Hero Section */}
      <section
        className="w-full min-h-[90vh] md:min-h-screen relative overflow-hidden bg-white flex items-center pt-24 pb-24"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {/* Smooth Cross-fade Backdrop */}
        <div className="absolute inset-0 z-0">
          {slides.map((slide, index) => (
            <div
              key={slide.image}
              className={`absolute inset-0 transition-opacity duration-1000 ease-out will-change-[opacity] ${
                index === currentSlide ? "opacity-100" : "opacity-0"
              }`}
            >
              <img
                src={slide.image}
                alt={`${slide.titleTop} ${slide.titleAccent}`}
                width={slide.width}
                height={slide.height}
                loading={index === 0 ? "eager" : "lazy"}
                fetchPriority={index === 0 ? "high" : undefined}
                decoding={index === 0 ? "sync" : "async"}
                className={`w-full h-full object-cover transition-transform duration-[6500ms] ease-out ${
                  index === currentSlide ? "scale-105" : "scale-100"
                }`}
              />
              <div className="absolute inset-0 bg-gradient-to-b from-white/75 via-white/60 to-white pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-r from-white/85 via-white/45 to-transparent pointer-events-none" />
            </div>
          ))}
        </div>

        {/* Split Hero Content */}
        <div className="relative z-20 max-w-7xl mx-auto w-full px-4 sm:px-6 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 min-w-0 text-center lg:text-left flex flex-col items-center lg:items-start animate-fade-in-up">
            <div className="inline-flex items-center gap-2.5 px-4 py-1.5 bg-blue-600/95 backdrop-blur-md text-white text-[10px] font-black tracking-[0.28em] uppercase rounded-full mb-6 border border-white/30 shadow-lg shadow-blue-600/20">
              <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />
              <span>{activeSlide.tag}</span>
            </div>

            <p className="text-xs sm:text-sm font-black tracking-[0.2em] uppercase text-blue-700 mb-3">
              XIP AI — Premium AI Photo Studio
            </p>

            <h1 className="text-[clamp(2rem,7vw,4.5rem)] font-black tracking-tight text-blue-950 mb-5 leading-[1.06] drop-shadow-sm max-w-full break-words">
              AI Photo Editor,{" "}
              <span className="text-gradient italic font-semibold">Face Swap &amp; HD Photo Enhancer</span>
            </h1>

            <p className="text-base sm:text-lg md:text-xl text-blue-950/75 font-medium tracking-tight max-w-xl mb-6 leading-relaxed">
              {activeSlide.subtitle}
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 mb-8">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 bg-blue-50/95 backdrop-blur-sm border border-blue-100 px-3.5 py-1.5 rounded-full">
                🎁 1 Free Coin Every 24h
              </span>
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-green-700 bg-green-50/95 backdrop-blur-sm border border-green-100 px-3.5 py-1.5 rounded-full">
                🤝 +6 Coins Per Signup Invite
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3.5 w-full sm:w-auto">
              <Link
                href={primaryHref}
                className="px-9 py-4 bg-blue-600 text-white rounded-2xl text-base font-bold hover:bg-blue-700 transition-all duration-300 shadow-[0_18px_36px_rgba(37,99,235,0.25)] hover:-translate-y-0.5 active:scale-[0.98] text-center group"
              >
                {!isLoading && user ? "Enter AI Studio" : "Get Started Free"}{" "}
                <span className="inline-block transition-transform duration-300 group-hover:translate-x-1.5">→</span>
              </Link>
              <Link
                href="/pricing"
                className="px-9 py-4 bg-white/90 backdrop-blur-md border border-blue-200 text-blue-950 rounded-2xl text-base font-bold hover:bg-blue-50 hover:border-blue-300 transition-all duration-300 hover:-translate-y-0.5 text-center"
              >
                View Coin Packs
              </Link>
            </div>
          </div>

          {/* Right Live Studio Preview Card */}
          <div className="lg:col-span-5 hidden md:block">
            <div className="bg-white/85 backdrop-blur-xl rounded-[2.5rem] p-4 border border-white shadow-2xl shadow-blue-950/10 space-y-4">
              <div className="relative aspect-[4/3] rounded-[2rem] overflow-hidden bg-blue-50">
                <img
                  src={activeSlide.image}
                  alt="XIP AI Studio Preview"
                  width={activeSlide.width}
                  height={activeSlide.height}
                  loading={currentSlide === 0 ? "eager" : "lazy"}
                  className="w-full h-full object-cover object-top transition-all duration-700 ease-out"
                />
                <div className="absolute top-3.5 left-3.5 px-3 py-1 bg-white/90 backdrop-blur-md rounded-full text-[9px] font-black uppercase tracking-widest text-blue-950 shadow-sm">
                  🔒 Private Studio Engine
                </div>
                <div className="absolute bottom-3.5 inset-x-3.5 p-3.5 bg-white/90 backdrop-blur-md rounded-2xl border border-white flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-blue-500">Dual Engine Failover</p>
                    <p className="text-xs font-black text-blue-950">Agnes 2.5 Flash + FLUX.2</p>
                  </div>
                  <span className="px-2.5 py-1 bg-green-50 text-green-700 rounded-lg text-[9px] font-black uppercase tracking-widest border border-green-100">
                    Online
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 px-1">
                {slides.map((s, idx) => (
                  <button
                    key={s.image}
                    type="button"
                    onClick={() => setCurrentSlide(idx)}
                    className={`p-2.5 rounded-xl text-left border transition-all duration-300 ${
                      idx === currentSlide
                        ? "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20"
                        : "bg-blue-50/60 text-blue-950 border-blue-100/60 hover:bg-blue-50"
                    }`}
                  >
                    <p className={`text-[9px] font-black uppercase tracking-wider ${idx === currentSlide ? "text-blue-100" : "text-blue-500"}`}>
                      0{idx + 1}
                    </p>
                    <p className="text-[11px] font-bold truncate mt-0.5">{s.tag}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Slider Indicators */}
        <div className="md:hidden absolute bottom-14 left-1/2 -translate-x-1/2 flex gap-2.5 z-30">
          {slides.map((slide, index) => (
            <button
              key={slide.image}
              type="button"
              aria-label={`Show slide ${index + 1}`}
              onClick={() => setCurrentSlide(index)}
              className={`h-2 rounded-full transition-all duration-500 ${
                index === currentSlide ? "w-10 bg-blue-600 shadow-sm" : "w-2.5 bg-blue-200"
              }`}
            />
          ))}
        </div>
      </section>

      {/* Trust Stats */}
      <section className="w-full max-w-6xl mx-auto px-4 sm:px-6 -mt-10 md:-mt-14 relative z-30">
        <Reveal>
          <div className="grid grid-cols-2 md:grid-cols-4 text-center bg-white/95 backdrop-blur-xl rounded-[2rem] md:rounded-[2.5rem] p-3 md:p-4 border border-blue-100 shadow-xl shadow-blue-950/[0.05] divide-y md:divide-y-0 md:divide-x divide-blue-50">
            <div className="p-5 md:p-6">
              <div className="text-2xl md:text-4xl font-black text-blue-950 tracking-tight">50k+</div>
              <div className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mt-1.5">Creations</div>
            </div>
            <div className="p-5 md:p-6">
              <div className="text-2xl md:text-4xl font-black text-blue-600 tracking-tight">0.8s</div>
              <div className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mt-1.5">Fast Processing</div>
            </div>
            <div className="p-5 md:p-6">
              <div className="text-2xl md:text-4xl font-black text-blue-950 tracking-tight">99%</div>
              <div className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mt-1.5">Face Precision</div>
            </div>
            <div className="p-5 md:p-6">
              <div className="text-2xl md:text-4xl font-black text-blue-600 tracking-tight">100%</div>
              <div className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mt-1.5">Private History</div>
            </div>
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>
      </section>

      {/* Interactive Studio Modes Explorer */}
      <section className="w-full py-20 md:py-28 px-4 sm:px-6 max-w-7xl mx-auto">
        <Reveal>
          <div className="text-center mb-12 md:mb-16 space-y-3">
            <span className="inline-block px-3.5 py-1 bg-blue-50 text-blue-600 rounded-full text-[10px] font-black tracking-widest uppercase border border-blue-100">
              Interactive Studio
            </span>
            <h2 className="text-3xl md:text-6xl font-black text-blue-950 tracking-tighter">
              Pick Your <span className="text-blue-600">Transformation</span>
            </h2>
            <p className="text-blue-900/55 font-medium max-w-xl mx-auto text-sm md:text-base">
              Tap any mode below to see how it works before opening the studio.
            </p>
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>

        <Reveal delay={100}>
          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
            {/* Mode Selector List */}
            <div className="lg:col-span-6 grid sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
              {studioModes.map((mode) => {
                const isSelected = mode.id === activeModeId;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setActiveModeId(mode.id)}
                    className={`w-full text-left p-5 md:p-6 rounded-[1.75rem] border transition-all duration-300 flex items-center justify-between gap-4 ${
                      isSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-xl shadow-blue-600/20 scale-[1.01]"
                        : "bg-white text-blue-950 border-blue-100 hover:border-blue-300 hover:bg-blue-50/40"
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 ${isSelected ? "bg-white/15" : "bg-blue-50"}`}>
                        {mode.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-base md:text-lg font-black tracking-tight">{mode.title}</h3>
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${isSelected ? "bg-white/20 text-white" : "bg-blue-50 text-blue-600"}`}>
                            {mode.badge}
                          </span>
                        </div>
                        <p className={`text-xs font-medium mt-1 leading-relaxed ${isSelected ? "text-blue-100" : "text-blue-900/60"}`}>
                          {mode.desc}
                        </p>
                      </div>
                    </div>
                    <span className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest shrink-0 ${
                      isSelected ? "bg-white text-blue-600" : "bg-blue-50 text-blue-700"
                    }`}>
                      {mode.cost}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Mode Detail Panel */}
            <div className="lg:col-span-6 bg-blue-50/50 border border-blue-100 rounded-[2.5rem] p-6 md:p-8 flex flex-col justify-between gap-6">
              <div className="grid sm:grid-cols-2 gap-6 items-center">
                <div className="aspect-[4/5] rounded-[1.75rem] overflow-hidden border-2 border-white shadow-lg bg-white">
                  <img
                    src={activeMode.image}
                    alt={activeMode.title}
                    width={activeMode.width}
                    height={activeMode.height}
                    loading="lazy"
                    className="w-full h-full object-cover object-top transition-all duration-500"
                  />
                </div>
                <div className="space-y-5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 bg-white border border-blue-100 rounded-full text-[10px] font-black uppercase tracking-widest text-blue-600">
                    <span>{activeMode.icon}</span> {activeMode.cost}
                  </div>
                  <h3 className="text-2xl md:text-3xl font-black text-blue-950 tracking-tight">{activeMode.title}</h3>
                  <p className="text-sm text-blue-900/70 font-medium leading-relaxed">{activeMode.desc}</p>
                  <ul className="space-y-2.5">
                    {activeMode.highlights.map((item) => (
                      <li key={item} className="flex items-center gap-2.5 text-xs font-bold text-blue-950">
                        <span className="w-5 h-5 rounded-full bg-green-100 text-green-700 flex items-center justify-center text-[10px] shrink-0">✓</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-blue-100">
                <p className="text-[11px] font-bold text-blue-900/50">
                  Private processing — results stay only in your account.
                </p>
                <Link
                  href={primaryHref}
                  className="w-full sm:w-auto px-7 py-3.5 bg-blue-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20 text-center"
                >
                  Open {activeMode.title} →
                </Link>
              </div>
            </div>
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>
      </section>

      {/* Workflow Section */}
      <section className="w-full py-16 md:py-24 px-4 sm:px-6 max-w-7xl mx-auto">
        <Reveal>
          <div className="grid lg:grid-cols-2 gap-12 md:gap-20 items-center">
            <div className="space-y-6 md:space-y-8">
              <div className="inline-block px-3.5 py-1 bg-blue-50 text-blue-600 rounded-full text-[10px] font-black tracking-widest uppercase border border-blue-100">
                How It Works
              </div>
              <h2 className="text-4xl md:text-6xl font-black text-blue-950 tracking-tighter leading-tight">
                Simple. Fast. <br /><span className="text-blue-600 italic">Breathtaking.</span>
              </h2>
              <div className="space-y-4 pt-2">
                {[
                  {
                    step: "1",
                    title: "Upload Your Photo",
                    desc: "Choose any clear portrait or full-body photo directly from your device."
                  },
                  {
                    step: "2",
                    title: "Choose Mode & Style",
                    desc: "Pick Face Swap, HD Color & Clear, or Mask Eraser with optional custom styling inside the studio."
                  },
                  {
                    step: "3",
                    title: "Download in HD",
                    desc: "Get crisp, aspect-ratio-true results in seconds and save them privately."
                  }
                ].map((item, idx) => (
                  <div
                    key={item.step}
                    className="flex gap-5 p-4 rounded-2xl hover:bg-blue-50/50 transition-colors duration-300"
                  >
                    <div
                      className={`w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center font-black text-lg ${
                        idx === 0
                          ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
                          : "bg-white border-2 border-blue-100 text-blue-600"
                      }`}
                    >
                      {item.step}
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-blue-950 mb-1">{item.title}</h3>
                      <p className="text-blue-900/60 leading-relaxed font-medium text-sm md:text-base">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative">
              <div className="absolute -inset-4 bg-blue-100/50 rounded-[3rem] blur-2xl -z-10" />
              <div className="glass p-2.5 md:p-3 rounded-[2.5rem] md:rounded-[3rem] border-white shadow-2xl relative overflow-hidden group">
                <img
                  src="/images/bikini-showcase.jpg"
                  width={960}
                  height={1280}
                  loading="lazy"
                  className="w-full rounded-[2rem] md:rounded-[2.5rem] transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  alt="XIP AI Studio Showcase"
                />
                <div className="absolute bottom-6 left-6 right-6 p-4 md:p-5 glass border-white/40 rounded-2xl animate-float">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white text-sm shadow-md">✨</div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wider text-blue-950">Smart Identity Lock</p>
                        <p className="text-[11px] font-semibold text-blue-900/60">Lighting &amp; proportions matched</p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-[9px] font-black uppercase tracking-widest border border-green-100">
                      Active
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>
      </section>

      {/* Bento Features */}
      <section className="w-full py-20 md:py-28 px-4 sm:px-6 bg-blue-50/40 border-y border-blue-50">
        <div className="max-w-7xl mx-auto">
          <Reveal>
            <div className="text-center mb-14 md:mb-16 space-y-3">
              <h2 className="text-4xl md:text-6xl font-black text-blue-950 tracking-tighter">
                Built for <span className="text-blue-600">Speed &amp; Privacy</span>
              </h2>
              <p className="text-blue-900/50 font-bold uppercase tracking-[0.2em] text-[10px] md:text-xs">
                Smooth studio experience on mobile and desktop
              </p>
            </div>
          </Reveal>

          <Reveal delay={100}>
            <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-5 md:gap-6 auto-rows-[minmax(220px,auto)]">
              <div className="sm:col-span-2 glass rounded-[2.25rem] p-8 md:p-10 flex flex-col justify-between border-white shadow-lg hover:shadow-xl transition-all duration-300 overflow-hidden relative group">
                <div className="absolute -top-10 -right-10 w-44 h-44 bg-blue-600/5 rounded-full blur-2xl group-hover:bg-blue-600/10 transition-colors duration-500" />
                <div className="flex items-center gap-3">
                  <img src="/examples/source_face.png" alt="Face example" width={48} height={48} loading="lazy" className="w-12 h-12 rounded-2xl object-cover border-2 border-white shadow" />
                  <span className="text-blue-400 font-black">+</span>
                  <img src="/examples/target_body.png" alt="Target example" width={48} height={48} loading="lazy" className="w-12 h-12 rounded-2xl object-cover border-2 border-white shadow" />
                  <span className="text-blue-600 font-black">→</span>
                  <img src="/examples/result_swap.png" alt="Swap result" width={56} height={56} loading="lazy" className="w-14 h-14 rounded-2xl object-cover border-2 border-blue-500 shadow-md" />
                </div>
                <div className="space-y-2 mt-6 relative z-10">
                  <h3 className="text-2xl md:text-3xl font-black text-blue-950 tracking-tight">1:1 Face Swap &amp; Identity Lock</h3>
                  <p className="text-blue-900/60 leading-relaxed max-w-md text-sm md:text-base">
                    Preserve natural skin texture, lighting, and facial likeness across every edit without distortion.
                  </p>
                </div>
              </div>

              <div className="rounded-[2.25rem] p-8 flex flex-col justify-between shadow-lg bg-blue-600 text-white hover:-translate-y-1 transition-all duration-300">
                <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center text-2xl">⚡</div>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-black">Multi-Engine Speed</h3>
                  <p className="text-white/80 text-sm font-medium">Automatic failover keeps generation fast &amp; reliable.</p>
                </div>
              </div>

              <div className="glass rounded-[2.25rem] p-8 flex flex-col justify-between border-white shadow-lg hover:-translate-y-1 transition-all duration-300">
                <div className="w-11 h-11 rounded-2xl bg-blue-50 flex items-center justify-center text-2xl">🔒</div>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-black text-blue-950">Private Gallery</h3>
                  <p className="text-blue-900/60 text-sm font-medium">Your creations stay private inside your own account history.</p>
                </div>
              </div>

              <div className="glass rounded-[2.25rem] p-8 md:p-10 flex flex-col justify-between gap-6 border-white shadow-lg sm:col-span-2 relative overflow-hidden">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-blue-500">Visual Fidelity</p>
                    <h3 className="text-2xl md:text-3xl font-black text-blue-950 mt-1">Aspect-Ratio True Output</h3>
                  </div>
                  <span className="px-3 py-1 bg-blue-50 text-blue-600 rounded-full text-[10px] font-black uppercase tracking-widest">HD</span>
                </div>
                <div className="flex items-end gap-2.5 h-20">
                  {[55, 78, 92, 68, 95, 74, 86].map((height, i) => (
                    <div key={i} className="flex-1 h-full bg-blue-100/70 rounded-xl overflow-hidden flex items-end">
                      <div
                        className="w-full bg-gradient-to-t from-blue-600 to-blue-400 rounded-xl animate-wave-bar"
                        style={{ height: `${height}%`, animationDelay: `${i * 0.18}s` }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2 glass rounded-[2.25rem] p-8 md:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between border-white shadow-lg gap-6 hover:-translate-y-1 transition-all duration-300">
                <div className="space-y-2.5">
                  <span className="inline-block px-3 py-1 bg-green-50 text-green-700 rounded-full text-[10px] font-black uppercase tracking-widest border border-green-100">
                    Free Coins
                  </span>
                  <h3 className="text-2xl md:text-3xl font-black text-blue-950 tracking-tight">Invite Friends &amp; Earn +6 Coins</h3>
                  <p className="text-blue-900/60 max-w-sm text-sm md:text-base">
                    Share your referral link and earn 6 coins instantly every time a friend signs up.
                  </p>
                </div>
                <Link
                  href={user ? "/dashboard?tab=referral" : "/signup"}
                  className="px-6 py-3.5 bg-blue-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-blue-700 transition-all shrink-0 shadow-lg shadow-blue-600/20"
                >
                  Invite Now →
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Live Coin Packs Preview */}
      <section className="w-full py-20 md:py-28 px-4 sm:px-6 max-w-7xl mx-auto">
        <Reveal>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="space-y-3">
              <span className="inline-block px-3.5 py-1 bg-blue-50 text-blue-600 rounded-full text-[10px] font-black tracking-widest uppercase border border-blue-100">
                Coin Packs
              </span>
              <h2 className="text-3xl md:text-5xl font-black text-blue-950 tracking-tighter">
                Simple <span className="text-blue-600">PKR Pricing</span>
              </h2>
              <p className="text-blue-900/55 font-medium text-sm md:text-base">
                Pay smoothly with EasyPaisa or JazzCash. Starter Pack begins at Rs {coinPacks[0]?.price || 50}.
              </p>
            </div>
            <Link
              href="/pricing"
              className="text-xs font-black uppercase tracking-widest text-blue-600 hover:text-blue-700 transition-colors shrink-0"
            >
              Compare All Packs →
            </Link>
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>

        <Reveal delay={100}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {coinPacks.map((pack) => {
              const isHighlighted = pack.id === '9_coins';
              return (
                <Link
                  key={pack.id}
                  href="/pricing"
                  className={`p-7 rounded-[2rem] border transition-all duration-300 hover:-translate-y-1.5 flex flex-col justify-between gap-6 ${
                    isHighlighted
                      ? "bg-blue-600 text-white border-blue-500 shadow-xl shadow-blue-600/20"
                      : "bg-white text-blue-950 border-blue-100 shadow-sm hover:shadow-xl hover:border-blue-300"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl ${isHighlighted ? "bg-white/15" : "bg-blue-50"}`}>
                      {pack.icon}
                    </div>
                    <div className="text-right">
                      <h3 className={`text-xs font-black uppercase tracking-widest ${isHighlighted ? "text-blue-100" : "text-blue-700"}`}>
                        {pack.name.replace(/\s*Pack$/i, '')}
                      </h3>
                      {pack.originalPrice && (
                        <span className="text-[10px] line-through opacity-60 font-bold block">Rs {pack.originalPrice}</span>
                      )}
                      <p className="text-2xl font-black tracking-tight">Rs {pack.price}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-xl font-black tracking-tight">{pack.coins} Coins</p>
                    <p className={`text-xs font-medium mt-1 ${isHighlighted ? "text-blue-100" : "text-blue-900/55"}`}>
                      {pack.description}
                    </p>
                  </div>
                  <div className={`py-3 rounded-xl text-center text-[10px] font-black uppercase tracking-widest ${
                    isHighlighted ? "bg-white text-blue-600" : "bg-blue-50 text-blue-600"
                  }`}>
                    Select Pack →
                  </div>
                </Link>
              );
            })}
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>
      </section>

      {/* Smooth FAQ Accordion */}
      <section className="w-full pt-12 pb-24 md:py-20 px-4 sm:px-6 max-w-4xl mx-auto">
        <Reveal>
          <div className="text-center mb-10 space-y-2">
            <span className="inline-block px-3.5 py-1 bg-blue-50 text-blue-600 rounded-full text-[10px] font-black tracking-widest uppercase border border-blue-100">
              FAQ
            </span>
            <h2 className="text-3xl md:text-5xl font-black text-blue-950 tracking-tighter">
              Quick <span className="text-blue-600">Answers</span>
            </h2>
          </div>

          <div className="space-y-3">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className={`rounded-2xl border transition-all duration-300 ${
                    isOpen ? "bg-blue-50/40 border-blue-200 shadow-sm" : "bg-white border-blue-100 hover:border-blue-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full px-6 py-5 flex items-center justify-between gap-4 text-left"
                  >
                    <span className="text-sm md:text-base font-black text-blue-950">{item.q}</span>
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black transition-transform duration-300 shrink-0 ${
                      isOpen ? "bg-blue-600 text-white rotate-45" : "bg-blue-50 text-blue-600"
                    }`}>
                      +
                    </span>
                  </button>
                  <div
                    className={`grid transition-all duration-300 ease-out ${
                      isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <p className="px-6 pb-5 text-sm text-blue-900/70 font-medium leading-relaxed">
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>
      </section>

      {/* Bottom CTA Banner */}
      <section className="w-full pt-8 pb-28 md:py-24 px-4 sm:px-6">
        <Reveal>
          <div className="max-w-5xl mx-auto bg-gradient-to-br from-blue-600 to-blue-700 rounded-[2.5rem] md:rounded-[3rem] p-10 md:p-16 text-center text-white shadow-2xl shadow-blue-600/20 relative overflow-hidden">
            <div className="absolute -top-24 -right-24 w-64 h-64 bg-white/10 rounded-full blur-3xl pointer-events-none" />
            <div className="relative z-10 space-y-6 max-w-2xl mx-auto">
              <span className="inline-block px-4 py-1.5 bg-white/15 rounded-full text-[10px] font-black uppercase tracking-[0.25em]">
                Ready to Create?
              </span>
              <h2 className="text-3xl md:text-5xl font-black tracking-tighter leading-tight">
                Start Creating With XIP AI Today
              </h2>
              <p className="text-blue-50/85 text-sm md:text-base font-medium">
                Claim your daily free coin, invite friends for +6 coins per signup, or pick a coin pack starting at Rs {coinPacks[0]?.price || 50}.
              </p>
              <div className="flex flex-col sm:flex-row justify-center gap-4 pt-2">
                <Link
                  href={primaryHref}
                  className="px-9 py-4 bg-white text-blue-600 rounded-2xl text-sm font-black uppercase tracking-widest hover:bg-blue-50 transition-all shadow-lg"
                >
                  {!isLoading && user ? "Open Studio →" : "Create Free Account →"}
                </Link>
                <Link
                  href="/pricing"
                  className="px-9 py-4 bg-white/15 border border-white/25 text-white rounded-2xl text-sm font-black uppercase tracking-widest hover:bg-white/25 transition-all"
                >
                  See Coin Packs
                </Link>
              </div>
            </div>
          </div>

          {proMaxOfferActive && (
            <Link
              href="/pricing"
              className="mt-8 block rounded-[2.25rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-7 sm:p-10 border border-amber-400/30 shadow-2xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                    🔥 {proMaxPlan.badge}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                  </h3>
                  <p className="text-blue-100/80 text-sm font-medium leading-relaxed">
                    {proMaxPlan.description}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4">
                  <div className="lg:text-right">
                    {proMaxPlan.originalPrice && (
                      <span className="text-xs line-through text-white/45 font-bold block">Rs {proMaxPlan.originalPrice.toLocaleString()}</span>
                    )}
                    <p className="text-3xl font-black tracking-tight">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200">/ 1 Month</span></p>
                  </div>
                  <span className="px-6 py-3.5 bg-amber-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg">
                    Get Pro Max →
                  </span>
                </div>
              </div>
            </Link>
          )}
        </Reveal>
      </section>
    </div>
  );
}
