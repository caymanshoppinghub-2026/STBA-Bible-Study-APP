import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { motion } from "motion/react";
import { Footer } from "../components/Footer";
import { STBA_LOGO_URL } from "../assets/branding";
import { scrollToHubSection } from "../utils/hubScroll";

type NavItem = { label: string; action: () => void };

/**
 * Finalized Stitch Learn More — Interactive Method & Video Hub page.
 * Uses the same sticky, glass-morphic navigation bar as the home page, renders the hub at its
 * full content height (so the whole page scrolls as one), and ends with the global STBA Footer.
 */
export const LearnMorePage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hasAutoScrolledSectionRef = useRef<string | null>(null);
  const [frameHeight, setFrameHeight] = useState<number>(0);
  const [hasScrolled, setHasScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Guided Walkthrough: Section 2 -> Section 7 (hub sections in order)
  const TOUR_STEPS = [
    { id: "study-tracks", section: 2, title: "Active Study Tracks" },
    { id: "passive-vs-active", section: 3, title: "Cognitive Science" },
    { id: "the-method", section: 4, title: "The 4-Pillar Revolution" },
    { id: "forgetting-curve", section: 5, title: "Empirical Retention" },
    { id: "recall-platform", section: 6, title: "Active Drills" },
    { id: "beginner-progression", section: 7, title: "Your Spiritual Ascent" }
  ];
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [activeLabel, setActiveLabel] = useState<string>("Learn More");
  const tourActiveRef = useRef(false);
  tourActiveRef.current = tourIndex !== null;
  const scrollSpyLockUntilRef = useRef<number>(0);

  const goTourStep = (idx: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, idx));
    scrollSpyLockUntilRef.current = Date.now() + 1000;
    setActiveLabel("Walkthrough");
    setTourIndex(clamped);
    scrollToHubSection(TOUR_STEPS[clamped].id);
  };
  const startTour = () => {
    setMenuOpen(false);
    goTourStep(0);
  };

  // Warm the cache for the hub's heavy media so sections don't pop in blank while scrolling
  useEffect(() => {
    const urls = [
      "https://res.cloudinary.com/dx3jgal9b/video/upload/v1787034364/Bible_Study_on_Laptop_4_n6qkuq.mp4"
    ];
    const links: HTMLLinkElement[] = urls.map((href) => {
      const l = document.createElement("link");
      l.rel = "preload";
      l.as = "video";
      l.href = href;
      document.head.appendChild(l);
      return l;
    });
    return () => links.forEach((l) => l.remove());
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    const handleMessage = (event: MessageEvent) => {
      if (!event?.data) return;
      if (event.data.type === "STBA_LEARN_MORE_SCROLL" && typeof event.data.id === "string") {
        scrollToHubSection(event.data.id);
        return;
      }
      if (event.data.type !== "STBA_LEARN_MORE_NAV") return;
      const target = typeof event.data.to === "string" ? event.data.to : "";
      if (!target) return;
      if (target.startsWith("/#")) {
        const hashId = target.slice(2);
        navigate("/");
        setTimeout(() => {
          const el = document.getElementById(hashId);
          if (el) el.scrollIntoView({ behavior: "smooth" });
        }, 250);
      } else {
        navigate(target);
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [navigate]);

  // Keep the iframe sized to its content
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let observer: ResizeObserver | null = null;

    const measure = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;
      const h = Math.ceil(doc.body.getBoundingClientRect().height);
      if (h > 0) setFrameHeight((prev) => (Math.abs(prev - h) > 2 ? h : prev));
    };

    const onLoad = () => {
      measure();
      const doc = iframe.contentDocument;
      if (doc?.body && typeof ResizeObserver !== "undefined") {
        observer?.disconnect();
        observer = new ResizeObserver(measure);
        observer.observe(doc.body);
      }
    };

    iframe.addEventListener("load", onLoad);
    window.addEventListener("resize", measure);
    if (iframe.contentDocument?.readyState === "complete") onLoad();

    return () => {
      iframe.removeEventListener("load", onLoad);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);

  // Auto-scroll to ?section=<id> (e.g., ?section=the-method from Landing Page "Explore the Method")
  // once the iframe has expanded to its full content height
  useEffect(() => {
    if (frameHeight < 1000) return;
    const params = new URLSearchParams(location.search);
    let target = params.get("section");
    if (!target) {
      const hashPart = window.location.hash || "";
      const qIdx = hashPart.indexOf("?");
      if (qIdx >= 0) {
        target = new URLSearchParams(hashPart.slice(qIdx + 1)).get("section");
      }
    }
    if (!target) {
      hasAutoScrolledSectionRef.current = null;
      return;
    }
    if (hasAutoScrolledSectionRef.current === target) return;
    hasAutoScrolledSectionRef.current = target;
    const timer = window.setTimeout(() => {
      scrollToHubSection(target!);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [frameHeight, location.search]);

  // Same glass-morphic scroll behaviour as the home page nav
  useEffect(() => {
    const onScroll = () => setHasScrolled(window.scrollY > 15);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Scroll-spy: the gold nav indicator follows whichever hub section is on screen
  useEffect(() => {
    const SPY: { id: string; label: string }[] = [
      { id: "learn-more", label: "Learn More" },
      { id: "study-engine", label: "Technology" },
      { id: "study-tracks", label: "Walkthrough" },
      { id: "passive-vs-active", label: "Walkthrough" },
      { id: "the-method", label: "Walkthrough" },
      { id: "forgetting-curve", label: "Walkthrough" },
      { id: "recall-platform", label: "Walkthrough" },
      { id: "beginner-progression", label: "Walkthrough" },
      { id: "get-started-banner", label: "Get Started" }
    ];
    let raf = 0;
    const update = () => {
      raf = 0;
      if (Date.now() < scrollSpyLockUntilRef.current) return;
      const frame = iframeRef.current;
      const doc = frame?.contentDocument;
      if (!frame || !doc) return;
      const frameTop = frame.getBoundingClientRect().top;
      const probe = 84 + window.innerHeight * 0.25; // viewport y of the reading line
      let current = "Learn More";
      for (const sec of SPY) {
        const el = doc.getElementById(sec.id);
        if (!el) continue;
        if (frameTop + el.getBoundingClientRect().top <= probe) current = sec.label;
      }
      if (tourActiveRef.current && current === "Get Started") current = "Walkthrough";
      setActiveLabel((prev) => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    const t = window.setInterval(update, 1000); // catches layout shifts as media loads
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.clearInterval(t);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const goHub = (id: string, label: string, offset = 84) => {
    setMenuOpen(false);
    scrollSpyLockUntilRef.current = Date.now() + 1000;
    setActiveLabel(label);
    scrollToHubSection(id, offset);
  };
  const goHomeSection = (id: string) => {
    setMenuOpen(false);
    navigate("/");
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 80);
  };

  const navItems: NavItem[] = [
    { label: "Home", action: () => { setMenuOpen(false); navigate("/"); } },
    {
      label: "Learn More",
      action: () => {
        setMenuOpen(false);
        scrollSpyLockUntilRef.current = Date.now() + 1000;
        setActiveLabel("Learn More");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    { label: "Walkthrough", action: startTour },
    { label: "Pricing", action: () => goHomeSection("pricing") },
    { label: "Technology", action: () => goHub("study-engine", "Technology") },
    { label: "Get Started", action: () => goHub("get-started-banner", "Get Started", 113) }
  ];

  return (
    <div className="relative w-full min-h-screen bg-[#041336] text-stone-100 font-lato antialiased">
      {/* NAVBAR — identical styling/behaviour to the home page */}
      <nav
        className="sticky top-0 z-[9999] border-b transition-all duration-300"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 9999,
          background: hasScrolled ? "rgba(4, 19, 54, 0.65)" : "rgba(4, 19, 54, 0.3)",
          borderColor: hasScrolled ? "rgba(223, 197, 123, 0.15)" : "transparent",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          boxShadow: hasScrolled ? "0 4px 20px rgba(0,0,0,0.35)" : "none"
        }}
      >
        <div
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-4 flex items-center justify-between"
          style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 16px)" }}
        >
          <div
            className="flex items-center space-x-3.5 cursor-pointer group"
            onClick={() => navigate("/")}
          >
            <img
              src={STBA_LOGO_URL}
              alt="Study To Be Approved Seal"
              className="w-10 h-10 object-contain shrink-0 rounded-full border border-[#C9973A]/40 shadow-md"
              referrerPolicy="no-referrer"
            />
            <div className="flex flex-col leading-tight">
              <span
                className="font-serif font-extrabold text-lg sm:text-xl text-[#DFC57B] tracking-[0.05em] transition-colors"
                style={{ textShadow: "0 0 8px rgba(223,197,123,0.55)" }}
              >
                Study To Be Approved™
              </span>
              <span className="text-[10px] uppercase tracking-[0.15em] font-mono text-[#C9973A] font-bold">
                Cognitive Recall Platform
              </span>
            </div>
          </div>

          <div className="hidden lg:flex items-center space-x-1.5 bg-[#08132E]/70 px-2.5 py-1.5 rounded-lg">
            {navItems.map((item) => (
              <a
                key={item.label}
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  item.action();
                }}
                className="relative px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider font-mono transition-colors duration-200 text-stone-300 hover:text-[#DFC57B] select-none rounded-lg"
              >
                {activeLabel === item.label && (
                  <motion.span
                    layoutId="learnMoreActiveNav"
                    className="absolute inset-0 bg-[#DFC57B]/10 border border-[#DFC57B]/30 rounded-lg"
                    transition={{ type: "spring", stiffness: 350, damping: 28 }}
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </a>
            ))}
          </div>

          <div className="hidden sm:flex items-center space-x-4">
            <button
              onClick={() => navigate("/signup")}
              className="stba-signup-trace bg-[#041336]/70 text-stone-100 hover:text-[#DFC57B] text-xs font-mono uppercase font-extrabold tracking-widest px-5 py-2.5 rounded-lg transition-all duration-300 cursor-pointer"
            >
              Sign Up
            </button>
            <button
              onClick={() => navigate("/signin")}
              className="bg-[#C9973A] text-[#041336] text-xs font-mono font-extrabold tracking-widest uppercase px-3.5 py-3 rounded-lg shadow-lg hover:shadow-[#C9973A]/20 hover:bg-[#DFC57B] transition-all cursor-pointer border border-[#C9973A]/20"
            >
              Sign In &rarr;
            </button>
          </div>

          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="lg:hidden text-stone-300 p-2 hover:text-[#C9973A] transition-colors"
            aria-label="Toggle Navigation Menu"
          >
            {menuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {menuOpen && (
          <div className="lg:hidden border-t border-stone-800/80 bg-[#041336] overflow-hidden">
            <div className="px-4 py-6 space-y-4 flex flex-col font-mono text-xs uppercase tracking-wider">
              {navItems.map((item) => (
                <a
                  key={item.label}
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    item.action();
                  }}
                  className={`py-1 transition-colors relative flex items-center ${
                    activeLabel === item.label ? "text-[#DFC57B] font-bold" : "text-stone-300 hover:text-[#DFC57B]"
                  }`}
                >
                  {activeLabel === item.label && <span className="w-1.5 h-1.5 rounded-full bg-[#DFC57B] mr-2" />}
                  {item.label}
                </a>
              ))}
              <div className="pt-4 border-t border-stone-800/60 flex flex-col gap-3">
                <button
                  onClick={() => navigate("/signup")}
                  className="stba-signup-trace w-full text-center bg-[#041336]/70 py-3 rounded-lg text-stone-200 text-xs font-mono font-extrabold tracking-widest uppercase"
                >
                  Sign Up
                </button>
                <button
                  onClick={() => navigate("/signin")}
                  className="w-full text-center bg-[#C9973A] text-[#041336] text-xs font-mono font-extrabold tracking-widest uppercase py-3 rounded-lg"
                >
                  Sign In
                </button>
              </div>
            </div>
          </div>
        )}
      </nav>

      <iframe
        ref={iframeRef}
        src="/learn-more-hub.html?v=20261220-49"
        title="Study To Be Approved — Learn More Interactive Method & Video Hub"
        scrolling="no"
        className="w-full border-0 block bg-[#041336]"
        style={{ height: frameHeight > 0 ? frameHeight : "100vh", marginTop: "-1px" }}
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
      />
      {tourIndex !== null && (
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[10000] w-[calc(100%-24px)] max-w-xl rounded-2xl border border-[#DFC57B]/30 bg-[#08132E]/95 shadow-2xl px-4 py-3 flex items-center justify-between gap-3"
          role="dialog"
          aria-label="Walkthrough"
        >
          <div className="min-w-0">
            <span className="block text-[10px] font-mono uppercase tracking-widest text-[#C9973A] font-bold">
              Walkthrough · Section {TOUR_STEPS[tourIndex].section} of 7
            </span>
            <span className="block text-sm font-serif font-bold text-[#DFC57B] truncate">
              {TOUR_STEPS[tourIndex].title}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => goTourStep(tourIndex - 1)}
              disabled={tourIndex === 0}
              className="px-3 py-2 rounded-lg text-xs font-mono font-bold uppercase text-stone-200 border border-white/10 disabled:opacity-40"
            >
              Back
            </button>
            {tourIndex < TOUR_STEPS.length - 1 ? (
              <button
                onClick={() => goTourStep(tourIndex + 1)}
                className="px-3.5 py-2 rounded-lg text-xs font-mono font-extrabold uppercase bg-[#C9973A] text-[#041336] hover:bg-[#DFC57B]"
              >
                Next
              </button>
            ) : (
              <button
                onClick={() => setTourIndex(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-mono font-extrabold uppercase bg-[#C9973A] text-[#041336] hover:bg-[#DFC57B]"
              >
                Finish
              </button>
            )}
            <button
              onClick={() => setTourIndex(null)}
              aria-label="Exit walkthrough"
              className="p-2 rounded-lg text-stone-300 hover:text-[#DFC57B]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      <Footer />
    </div>
  );
};

export default LearnMorePage;
