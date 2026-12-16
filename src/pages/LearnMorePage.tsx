import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { Footer } from "../components/Footer";
import { STBA_LOGO_URL } from "../assets/branding";
import { scrollToHubSection } from "../utils/hubScroll";

type NavItem = { label: string; action: () => void; active?: boolean };

/**
 * Finalized Stitch Learn More — Interactive Method & Video Hub page.
 * Uses the same sticky, glass-morphic navigation bar as the home page, renders the hub at its
 * full content height (so the whole page scrolls as one), and ends with the global STBA Footer.
 */
export const LearnMorePage: React.FC = () => {
  const navigate = useNavigate();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState<number>(0);
  const [hasScrolled, setHasScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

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

  // Same glass-morphic scroll behaviour as the home page nav
  useEffect(() => {
    const onScroll = () => setHasScrolled(window.scrollY > 15);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const goHub = (id: string) => {
    setMenuOpen(false);
    scrollToHubSection(id);
  };
  const goHomeSection = (id: string) => {
    setMenuOpen(false);
    navigate("/");
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 300);
  };

  const navItems: NavItem[] = [
    { label: "Home", action: () => { setMenuOpen(false); navigate("/"); } },
    { label: "Learn More", active: true, action: () => { setMenuOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); } },
    { label: "Walkthrough", action: () => goHub("study-engine") },
    { label: "Pricing", action: () => goHomeSection("pricing") },
    { label: "Technology", action: () => goHub("the-method") },
    { label: "Get Started", action: () => goHub("beginner-progression") }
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
                {item.active && (
                  <span className="absolute inset-0 bg-[#DFC57B]/10 border border-[#DFC57B]/30 rounded-lg" />
                )}
                <span className="relative z-10">{item.label}</span>
              </a>
            ))}
          </div>

          <div className="hidden sm:flex items-center space-x-4">
            <button
              onClick={() => navigate("/signup")}
              className="bg-transparent text-stone-100 hover:text-[#DFC57B] text-xs font-mono uppercase font-extrabold tracking-widest px-5 py-2.5 rounded-lg transition-all duration-300 hover:shadow-[0_0_12px_rgba(223,197,123,0.6)] cursor-pointer border border-transparent hover:border-[#DFC57B]/60"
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
                    item.active ? "text-[#DFC57B] font-bold" : "text-stone-300 hover:text-[#DFC57B]"
                  }`}
                >
                  {item.active && <span className="w-1.5 h-1.5 rounded-full bg-[#DFC57B] mr-2" />}
                  {item.label}
                </a>
              ))}
              <div className="pt-4 border-t border-stone-800/60 flex flex-col gap-3">
                <button
                  onClick={() => navigate("/signup")}
                  className="w-full text-center border border-[#DFC57B] py-3 rounded-lg text-stone-200 text-xs font-mono font-extrabold tracking-widest uppercase"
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
        src="/learn-more-hub.html"
        title="Study To Be Approved — Learn More Interactive Method & Video Hub"
        scrolling="no"
        className="w-full border-0 block bg-[#041336]"
        style={{ height: frameHeight > 0 ? frameHeight : "100vh", marginTop: "-1px" }}
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
      />
      <Footer />
    </div>
  );
};

export default LearnMorePage;
