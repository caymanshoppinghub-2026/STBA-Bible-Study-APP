import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import { isAdminEmail } from "../utils/adminAuth";
import { apiFetch } from "../lib/apiFetch";
import { addNotification } from "../utils/notificationsManager";

interface AdminAlertToast {
  id: string;
  title: string;
  body: string;
  targetUrl: string;
}

export const AdminLiveAlertWatcher: React.FC = () => {
  const { user } = useApp();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isAdmin = isAdminEmail(user?.email);
  const [toast, setToast] = useState<AdminAlertToast | null>(null);
  const lastEvelynKeyRef = useRef<string | null>(null);
  const lastTicketIdRef = useRef<string | null>(null);

  const playPing = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
      setTimeout(() => ctx.close().catch(() => {}), 450);
    } catch {}
  };

  const notifyAdmin = (title: string, body: string, targetUrl: string = "/admin") => {
    playPing();
    setToast({ id: `${Date.now()}`, title, body, targetUrl });
    try {
      addNotification(
        {
          title,
          description: body,
          link: targetUrl,
          linkText: "Open Admin Console",
          category: "system",
        },
        { playSound: false }
      );
    } catch {}
    try {
      if (typeof window !== "undefined" && "Notification" in window) {
        if (Notification.permission === "granted") {
          const n = new Notification(title, { body, icon: "/pwa-192x192.png?v=stba-seal-adaptive-2026" });
          n.onclick = () => {
            window.focus();
            navigate(targetUrl);
          };
        }
      }
    } catch {}
  };

  // Broadcast live Admin Online presence heartbeat while signed in as admin
  useEffect(() => {
    if (!isAdmin) return;
    const pingPresence = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      apiFetch("/api/admin/presence/heartbeat", { method: "POST" }).catch(() => {});
    };
    const markOffline = () => {
      try {
        if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          navigator.sendBeacon("/api/admin/presence/offline");
        }
      } catch {}
    };
    pingPresence();
    const hbTimer = window.setInterval(pingPresence, 20000);
    window.addEventListener("beforeunload", markOffline);
    document.addEventListener("visibilitychange", pingPresence);
    return () => {
      window.clearInterval(hbTimer);
      window.removeEventListener("beforeunload", markOffline);
      document.removeEventListener("visibilitychange", pingPresence);
    };
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    // Skip duplicate polling when already inside /admin (AdminDashboard has its own 3s live stream)
    if (pathname.startsWith("/admin")) return;

    let mounted = true;
    const poll = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const [evRes, tixRes] = await Promise.all([
          apiFetch("/api/admin/evelyn-chats"),
          apiFetch("/api/admin/tickets"),
        ]);
        if (!mounted) return;
        if (evRes.ok) {
          const evData = await evRes.json().catch(() => null);
          const newest = Array.isArray(evData?.chats) ? evData.chats[0] : null;
          const key = newest ? `${newest.id}:${newest.updatedAt}:${newest.messages?.length || 0}` : "";
          if (lastEvelynKeyRef.current === null) {
            lastEvelynKeyRef.current = key;
          } else if (key && key !== lastEvelynKeyRef.current) {
            lastEvelynKeyRef.current = key;
            notifyAdmin(
              "Sister Evelyn Live Chat",
              `${newest.userName} (${newest.userEmail}) is chatting with Sister Evelyn.`,
              "/admin?tab=tickets&filter=Evelyn"
            );
          }
        }
        if (tixRes.ok) {
          const tData = await tixRes.json().catch(() => null);
          const newestTix = Array.isArray(tData?.tickets) ? tData.tickets[0] : null;
          const tId = newestTix ? String(newestTix.id) : "";
          if (lastTicketIdRef.current === null) {
            lastTicketIdRef.current = tId;
          } else if (tId && tId !== lastTicketIdRef.current) {
            lastTicketIdRef.current = tId;
            notifyAdmin(
              `New Support Ticket #${newestTix.id}`,
              `${newestTix.name}: ${newestTix.subject}`,
              "/admin?tab=tickets&filter=Open"
            );
          }
        }
      } catch {}
    };

    poll();
    const timer = window.setInterval(poll, 5000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [isAdmin, pathname]);

  if (!isAdmin || !toast || pathname.startsWith("/admin")) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[960] max-w-xs w-[320px] rounded-2xl bg-[#0B1221]/95 backdrop-blur-md border border-[#C9973A]/80 text-[#F4EFE6] p-4 shadow-2xl">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#C9973A]/20 border border-[#C9973A]/50 flex items-center justify-center text-[#F3CF65] shrink-0">
          <Bell className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#F3CF65]">{toast.title}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss admin alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-slate-200 mt-0.5 leading-snug">{toast.body}</p>
          <button
            type="button"
            onClick={() => {
              const dest = toast.targetUrl || "/admin";
              setToast(null);
              navigate(dest);
            }}
            className="mt-2 px-3 py-1 rounded-lg bg-[#C9973A] hover:bg-[#d8a542] text-[#0B1221] font-bold text-[11px] cursor-pointer"
          >
            Open Admin Console →
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminLiveAlertWatcher;
