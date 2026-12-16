import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Finalized Stitch Learn More — Interactive Method & Video Hub page.
 * Renders the self-contained interactive Stitch hub full-viewport and bridges
 * navigation links cleanly back into the STBA React Router.
 */
export const LearnMorePage: React.FC = () => {
  const navigate = useNavigate();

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

  return (
    <div className="w-full min-h-screen bg-[#041336] overflow-hidden">
      <iframe
        src="/learn-more-hub.html"
        title="Study To Be Approved — Learn More Interactive Method & Video Hub"
        className="w-full h-screen border-0 block bg-[#041336]"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
};

export default LearnMorePage;
