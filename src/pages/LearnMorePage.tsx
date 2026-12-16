import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Footer } from "../components/Footer";

/**
 * Finalized Stitch Learn More — Interactive Method & Video Hub page.
 * Renders the self-contained interactive Stitch hub at its full content height
 * (so the whole page scrolls as one) and finishes with the exact same global
 * STBA Footer used on the home page.
 */
export const LearnMorePage: React.FC = () => {
  const navigate = useNavigate();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState<number>(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    const handleMessage = (event: MessageEvent) => {
      if (!event?.data || event.data.type !== "STBA_LEARN_MORE_NAV") return;
      const target = typeof event.data.to === "string" ? event.data.to : "";
      if (!target) return;
      if (target.startsWith("/#")) {
        const hashId = target.slice(2);
        navigate("/");
        setTimeout(() => {
          const el = document.getElementById(hashId);
          if (el) el.scrollIntoView({ behavior: "smooth" });
        }, 180);
      } else {
        navigate(target);
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [navigate]);

  // Keep the iframe sized to its content and keep its fixed header pinned while the page scrolls.
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let observer: ResizeObserver | null = null;

    const measure = () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      // Use the body's own box (not documentElement.scrollHeight, which can never be smaller than the iframe viewport)
      const h = doc.body ? Math.ceil(doc.body.getBoundingClientRect().height) : 0;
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

    const onScroll = () => {
      const top = iframe.getBoundingClientRect().top;
      iframe.contentWindow?.postMessage({ type: "STBA_PARENT_SCROLL", y: -top }, "*");
    };

    iframe.addEventListener("load", onLoad);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    if (iframe.contentDocument?.readyState === "complete") onLoad();

    return () => {
      iframe.removeEventListener("load", onLoad);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);

  return (
    <div className="w-full min-h-screen bg-[#041336]">
      <iframe
        ref={iframeRef}
        src="/learn-more-hub.html"
        title="Study To Be Approved — Learn More Interactive Method & Video Hub"
        scrolling="no"
        className="w-full border-0 block bg-[#041336]"
        style={{ height: frameHeight > 0 ? frameHeight : "100vh" }}
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
      />
      <Footer />
    </div>
  );
};

export default LearnMorePage;
