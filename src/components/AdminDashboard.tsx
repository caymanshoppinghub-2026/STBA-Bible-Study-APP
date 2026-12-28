import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Shield,
  Users,
  KeyRound,
  BarChart3,
  FileText,
  LogOut,
  RefreshCw,
  Search,
  CheckCircle2,
  Mail,
  Ban,
  Trash2,
  AlertCircle,
  Clock,
  TrendingUp,
  Lock,
  ArrowLeft,
  Check,
  X,
  Database,
  Bell,
  Menu,
  Film,
  Upload,
  Inbox,
  ChevronRight,
  Sparkles,
  BookOpen,
  Save,
  ExternalLink,
  Calendar,
  Award,
  Activity
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from "recharts";
import { useApp } from "../context/AppContext";
import { apiFetch, safeParseResponseJson } from "../lib/apiFetch";
import { isAdminEmail } from "../utils/adminAuth";

interface UserRecord {
  id: string;
  name: string;
  email: string;
  tier: "Beginner" | "Scholar" | "Leader";
  status: "active" | "pending_verification" | "trial" | "suspended";
  emailVerified: boolean;
  joinedAt: string;
  lastActive: string;
  verificationCode?: string;
  codeExpires?: number;
  accessCode?: string;
  studyProgress?: number;
  adminNotes?: string;
}

interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  pendingUsers: number;
  suspendedUsers: number;
  trialUsers?: number;
  tierBreakdown: {
    Beginner: number;
    Scholar: number;
    Leader: number;
  };
  verificationRate: string;
  retentionRate: string;
  recentLogs: AuditLogEntry[];
}

interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  details: string;
  adminEmail?: string;
}

interface SupportTicketItem {
  id: string;
  name: string;
  email: string;
  subject: string;
  category?: string;
  message: string;
  createdAt?: string;
  status: "Open" | "In Progress" | "Resolved";
}

interface ContentConfigState {
  featuredTeaching: {
    title: string;
    subtitle: string;
    youtubeUrl: string;
    thumbnailUrl: string;
    summary: string;
    updatedAt?: string;
  };
  sabbathCoverUrl: string;
  updatedAt?: string;
}

const FALLBACK_ADMIN_USERS: UserRecord[] = [
  {
    id: "usr-jeremy",
    name: "Jeremy Bush",
    email: "jeremyobush@outlook.com",
    tier: "Leader",
    status: "active",
    emailVerified: true,
    joinedAt: new Date(Date.now() - 32 * 86400000).toISOString(),
    lastActive: new Date().toISOString(),
    accessCode: "STBA-ADMIN-01",
    studyProgress: 94,
    adminNotes: "Chief STBA Ministry Administrator."
  },
  {
    id: "usr-001",
    name: "Marcus Vance",
    email: "marcus.vance@berean.edu",
    tier: "Scholar",
    status: "active",
    emailVerified: true,
    joinedAt: new Date(Date.now() - 14 * 86400000).toISOString(),
    lastActive: new Date(Date.now() - 2 * 3600000).toISOString(),
    accessCode: "SCH-4821",
    studyProgress: 76,
    adminNotes: "Active in Revelation 14 & Sanctuary tracks."
  },
  {
    id: "usr-002",
    name: "Elena Rostova",
    email: "elena.rostova@advent.org",
    tier: "Leader",
    status: "active",
    emailVerified: true,
    joinedAt: new Date(Date.now() - 28 * 86400000).toISOString(),
    lastActive: new Date(Date.now() - 5 * 3600000).toISOString(),
    accessCode: "LDR-9034",
    studyProgress: 88,
    adminNotes: "Leads Sabbath School small group study."
  },
  {
    id: "usr-003",
    name: "David Chen",
    email: "d.chen@scripturestudy.net",
    tier: "Scholar",
    status: "trial",
    emailVerified: true,
    joinedAt: new Date(Date.now() - 4 * 86400000).toISOString(),
    lastActive: new Date(Date.now() - 8 * 3600000).toISOString(),
    accessCode: "TRL-2091",
    studyProgress: 42,
    adminNotes: "30-day Scholar trial cohort."
  },
  {
    id: "usr-004",
    name: "Sarah Jenkins",
    email: "s.jenkins@faithmail.com",
    tier: "Beginner",
    status: "pending_verification",
    emailVerified: false,
    joinedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
    lastActive: new Date(Date.now() - 1 * 86400000).toISOString(),
    verificationCode: "584920",
    studyProgress: 12,
    adminNotes: "Awaiting email verification code confirmation."
  }
];

const WEEKLY_SERIES = [
  { label: "Mon", activeUsers: 42, retentionScore: 78 },
  { label: "Tue", activeUsers: 56, retentionScore: 84 },
  { label: "Wed", activeUsers: 68, retentionScore: 86 },
  { label: "Thu", activeUsers: 61, retentionScore: 88 },
  { label: "Fri", activeUsers: 84, retentionScore: 91 },
  { label: "Sab", activeUsers: 118, retentionScore: 96 },
  { label: "Sun", activeUsers: 92, retentionScore: 94 }
];

const MONTHLY_SERIES = [
  { label: "Jul", activeUsers: 31, retentionScore: 72 },
  { label: "Aug", activeUsers: 48, retentionScore: 79 },
  { label: "Sep", activeUsers: 64, retentionScore: 83 },
  { label: "Oct", activeUsers: 88, retentionScore: 89 },
  { label: "Nov", activeUsers: 109, retentionScore: 93 },
  { label: "Dec", activeUsers: 128, retentionScore: 96 }
];

type AdminTab = "analytics" | "users" | "tickets" | "content" | "codes" | "logs";

export const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useApp();

  // Admin Auth State (auto-grants full SuperAdmin access when signed in as authorized admin email)
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return (
      localStorage.getItem("stba_admin_authenticated") === "true" ||
      isAdminEmail(user?.email)
    );
  });

  useEffect(() => {
    if (isAdminEmail(user?.email) && !isAdminAuthenticated) {
      localStorage.setItem("stba_admin_authenticated", "true");
      setIsAdminAuthenticated(true);
    }
  }, [user?.email, isAdminAuthenticated]);

  const [adminEmail, setAdminEmail] = useState(user?.email || "jeremyobush@outlook.com");
  const [adminPassword, setAdminPassword] = useState("stbaAdmin2026!");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Navigation & Layout
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab") as AdminTab | null;
      if (t && ["analytics", "users", "tickets", "content", "codes", "logs"].includes(t)) return t;
    } catch {}
    return "analytics";
  });
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== "undefined" ? window.innerWidth >= 1024 : true));
  const [inspectorTab, setInspectorTab] = useState<"overview" | "bible" | "sabbath" | "recall" | "tracks" | "email">("overview");
  const [directEmailSubject, setDirectEmailSubject] = useState("");
  const [directEmailBody, setDirectEmailBody] = useState("");
  const [sendingDirectEmail, setSendingDirectEmail] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastSummary, setBroadcastSummary] = useState("");
  const [broadcastLink, setBroadcastLink] = useState("/dashboard");
  const [publishingBroadcast, setPublishingBroadcast] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [chartRange, setChartRange] = useState<"week" | "month">("week");
  const [showAdminNotifications, setShowAdminNotifications] = useState(false);

  // Data state
  const [isLoading, setIsLoading] = useState(false);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [actionNotice, setActionNotice] = useState<{ msg: string; isError?: boolean } | null>(null);

  // User Directory Filter, Batch & Drawer state
  const [userSearch, setUserSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "pending_verification" | "trial" | "suspended">("all");
  const [selectedUserEmails, setSelectedUserEmails] = useState<string[]>([]);
  const [drawerUser, setDrawerUser] = useState<UserRecord | null>(null);
  const [drawerNotes, setDrawerNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    name: "",
    email: "",
    password: "",
    tier: "Beginner" as "Beginner" | "Scholar" | "Leader",
    autoVerify: true
  });
  const [creatingUser, setCreatingUser] = useState(false);

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await apiFetch("/api/admin/users/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newUserForm)
      });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.success) {
        if (Array.isArray(data.users)) setUsers(data.users);
        flashNotice(data.message || `Added ${newUserForm.email}.`);
        setShowAddUserModal(false);
        setNewUserForm({ name: "", email: "", password: "", tier: "Beginner", autoVerify: true });
        fetchAdminData();
      } else {
        flashNotice(data?.error || "Could not create account.", true);
      }
    } catch {
      flashNotice("Network error while creating user.", true);
    } finally {
      setCreatingUser(false);
    }
  };

  // Tickets filter
  const [ticketFilter, setTicketFilter] = useState<"All" | "Open" | "In Progress" | "Resolved" | "Evelyn">(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const f = sp.get("filter");
      if (f && ["All", "Open", "In Progress", "Resolved", "Evelyn"].includes(f)) {
        return f as "All" | "Open" | "In Progress" | "Resolved" | "Evelyn";
      }
    } catch {}
    return "All";
  });
  const [evelynChats, setEvelynChats] = useState<Array<{
    id: string;
    userName: string;
    userEmail: string;
    startedAt: string;
    updatedAt: string;
    messages: Array<{ sender: "user" | "evelyn"; text: string; timestamp: string }>;
  }>>([]);

  const handleDeleteEvelynChat = async (threadId: string) => {
    try {
      const res = await apiFetch(`/api/admin/evelyn-chats/${encodeURIComponent(threadId)}`, { method: "DELETE" });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.success) {
        setEvelynChats(Array.isArray(data.chats) ? data.chats : []);
        flashNotice("Deleted from Admin view (user's chat history is untouched).");
      }
    } catch {
      flashNotice("Could not delete chat transcript.", true);
    }
  };

  const handleClearAllEvelynChats = async () => {
    try {
      const res = await apiFetch("/api/admin/evelyn-chats", { method: "DELETE" });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.success) {
        setEvelynChats([]);
        flashNotice("Cleared all Sister Evelyn transcripts from Admin view.");
      }
    } catch {
      flashNotice("Could not clear chat transcripts.", true);
    }
  };

  const [unreadEvelynCount, setUnreadEvelynCount] = useState(0);
  const lastEvelynUpdateRef = useRef<string | null>(null);

  const playAdminPingChime = useCallback(() => {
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
  }, []);

  // Live 3-second real-time polling for Sister Evelyn chats + instant ping & admin alert on new message
  useEffect(() => {
    if (!isAdminAuthenticated) return;
    let mounted = true;

    const pollEvelynChats = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        apiFetch("/api/admin/presence/heartbeat", { method: "POST" }).catch(() => {});
        const res = await apiFetch("/api/admin/evelyn-chats");
        if (!res.ok || !mounted) return;
        const eData = await res.json().catch(() => null);
        if (!mounted || !Array.isArray(eData?.chats)) return;
        const chats = eData.chats;
        setEvelynChats(chats);

        const newest = chats[0];
        const newestKey = newest ? `${newest.id}:${newest.updatedAt}:${newest.messages?.length || 0}` : null;
        if (lastEvelynUpdateRef.current === null) {
          lastEvelynUpdateRef.current = newestKey || "";
        } else if (newestKey && newestKey !== lastEvelynUpdateRef.current) {
          lastEvelynUpdateRef.current = newestKey;
          playAdminPingChime();
          flashNotice(`Live Sister Evelyn chat from ${newest.userName} (${newest.userEmail})`);
          if (!(activeTab === "tickets" && ticketFilter === "Evelyn")) {
            setUnreadEvelynCount((c) => c + 1);
          }
          // Also refresh audit logs so the top-right Activity Bell reflects the live chat immediately
          apiFetch("/api/admin/stats")
            .then((r) => (r.ok ? r.json() : null))
            .then((sData) => {
              if (!mounted) return;
              if (Array.isArray(sData?.auditLogs)) setAuditLogs(sData.auditLogs);
              else if (Array.isArray(sData?.stats?.recentLogs)) setAuditLogs(sData.stats.recentLogs);
            })
            .catch(() => {});
        }
      } catch {}
    };

    pollEvelynChats();
    const timer = window.setInterval(pollEvelynChats, 3000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [isAdminAuthenticated, activeTab, ticketFilter, playAdminPingChime]);

  useEffect(() => {
    if (activeTab === "tickets" && ticketFilter === "Evelyn" && unreadEvelynCount > 0) {
      setUnreadEvelynCount(0);
    }
  }, [activeTab, ticketFilter, unreadEvelynCount]);

  // Content & Sync state
  const [contentConfig, setContentConfig] = useState<ContentConfigState>({
    featuredTeaching: {
      title: "The New Covenant — God's Everlasting Promise",
      subtitle: "Jeremiah 31:31–34 & Hebrews 8. The law written in the heart by grace.",
      youtubeUrl: "",
      thumbnailUrl: "",
      summary: "The New Covenant is not a change in God's moral law, but a change in the heart of the believer."
    },
    sabbathCoverUrl: ""
  });
  const [savingContent, setSavingContent] = useState(false);
  const [uploadingField, setUploadingField] = useState<"featured" | "sabbath" | null>(null);
  const [sabbathSyncInfo, setSabbathSyncInfo] = useState<any>(null);
  const [isSyncingSabbath, setIsSyncingSabbath] = useState(false);
  const [isSyncingCommentary, setIsSyncingCommentary] = useState(false);
  const [commentarySyncState, setCommentarySyncState] = useState<any>(null);

  const featuredFileInputRef = useRef<HTMLInputElement>(null);
  const sabbathFileInputRef = useRef<HTMLInputElement>(null);

  const flashNotice = (msg: string, isError = false) => {
    setActionNotice({ msg, isError });
    window.setTimeout(() => {
      setActionNotice((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  const fetchAdminData = async () => {
    setIsLoading(true);
    try {
      const [statsRes, usersRes, syncRes, ticketsRes, contentRes, sabbathRes] = await Promise.all([
        apiFetch("/api/admin/stats").catch(() => null),
        apiFetch("/api/admin/users").catch(() => null),
        apiFetch("/api/admin/sync-status").catch(() => null),
        apiFetch("/api/admin/tickets").catch(() => null),
        apiFetch("/api/admin/content-config").catch(() => null),
        apiFetch("/api/sabbath/sync/current").catch(() => null)
      ]);

      if (statsRes && statsRes.ok) {
        const sData = await safeParseResponseJson<any>(statsRes);
        if (sData?.stats) {
          setStats(sData.stats);
        }
        const incomingLogs = Array.isArray(sData?.auditLogs)
          ? sData.auditLogs
          : Array.isArray(sData?.stats?.recentLogs)
          ? sData.stats.recentLogs
          : [];
        setAuditLogs(incomingLogs);
      }

      if (usersRes && usersRes.ok) {
        const uData = await safeParseResponseJson<any>(usersRes);
        if (Array.isArray(uData?.users)) {
          setUsers(
            uData.users.map((u: any, idx: number) => ({
              ...u,
              studyProgress: typeof u.studyProgress === "number" ? u.studyProgress : Math.min(96, 28 + ((idx * 19) % 68)),
              accessCode: u.accessCode || u.verificationCode || `STBA-${String(1040 + idx * 17)}`
            }))
          );
        }
      }

      if (syncRes && syncRes.ok) {
        const scData = await safeParseResponseJson<any>(syncRes);
        if (scData) setCommentarySyncState(scData);
      }

      if (ticketsRes && ticketsRes.ok) {
        const tData = await safeParseResponseJson<any>(ticketsRes);
        if (Array.isArray(tData?.tickets)) setTickets(tData.tickets);
      }

      if (contentRes && contentRes.ok) {
        const cData = await safeParseResponseJson<any>(contentRes);
        if (cData?.config) setContentConfig(cData.config);
      }

      if (sabbathRes && sabbathRes.ok) {
        const sbData = await safeParseResponseJson<any>(sabbathRes);
        if (sbData) setSabbathSyncInfo(sbData);
      }
    } catch (err) {
      console.warn("[AdminDashboard] Partial fetch warning:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isAdminAuthenticated) {
      fetchAdminData();
    }
  }, [isAdminAuthenticated]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsLoggingIn(true);
    try {
      const res = await apiFetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: adminPassword })
      });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.success) {
        localStorage.setItem("stba_admin_authenticated", "true");
        setIsAdminAuthenticated(true);
      } else {
        setLoginError(data?.error || "Invalid administrator credentials.");
      }
    } catch {
      setLoginError("Unable to contact authentication server.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogoutAdmin = () => {
    localStorage.removeItem("stba_admin_authenticated");
    setIsAdminAuthenticated(false);
    navigate("/dashboard");
  };

  const runUserAction = async (
    action: string,
    email: string,
    extra: Record<string, any> = {}
  ) => {
    try {
      const res = await apiFetch("/api/admin/users/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, email, ...extra })
      });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.success) {
        flashNotice(data.message || `Updated ${email}.`);
        apiFetch("/api/admin/stats").then((r) => (r.ok ? safeParseResponseJson<any>(r) : null)).then((sd) => { if (sd?.stats) setStats(sd.stats); if (Array.isArray(sd?.auditLogs)) setAuditLogs(sd.auditLogs); }).catch(() => {});
        if (Array.isArray(data.users) && data.users.length > 0) {
          setUsers(data.users);
          if (drawerUser && drawerUser.email.toLowerCase() === email.toLowerCase()) {
            const refreshed = data.users.find((u: any) => u.email.toLowerCase() === email.toLowerCase());
            if (refreshed) setDrawerUser(refreshed);
            else setDrawerUser(null);
          }
        } else {
          // Local fallback update when user is from demo list
          setUsers((prev) =>
            prev
              .filter((u) => !(action === "delete_user" && u.email === email))
              .map((u) => {
                if (u.email !== email) return u;
                if (action === "manually_verify") return { ...u, emailVerified: true, status: "active" };
                if (action === "revoke_access") return { ...u, status: "suspended", tier: "Beginner" };
                if (action === "toggle_status") return { ...u, status: u.status === "suspended" ? "active" : "suspended" };
                if (action === "change_tier" && extra.tier) return { ...u, tier: extra.tier };
                if (action === "save_notes") return { ...u, adminNotes: extra.notes };
                return u;
              })
          );
        }
      } else {
        // Optimistic update for fallback sample rows not in memory map
        setUsers((prev) =>
          prev
            .filter((u) => !(action === "delete_user" && u.email === email))
            .map((u) => {
              if (u.email !== email) return u;
              if (action === "manually_verify") return { ...u, emailVerified: true, status: "active" };
              if (action === "revoke_access") return { ...u, status: "suspended", tier: "Beginner" };
              if (action === "toggle_status") return { ...u, status: u.status === "suspended" ? "active" : "suspended" };
              if (action === "change_tier" && extra.tier) return { ...u, tier: extra.tier };
              if (action === "save_notes") return { ...u, adminNotes: extra.notes };
              return u;
            })
        );
        if (drawerUser && drawerUser.email === email) {
          setDrawerUser((prev) =>
            prev
              ? {
                  ...prev,
                  ...(action === "manually_verify" ? { emailVerified: true, status: "active" } : {}),
                  ...(action === "revoke_access" ? { status: "suspended", tier: "Beginner" } : {}),
                  ...(action === "change_tier" && extra.tier ? { tier: extra.tier } : {}),
                  ...(action === "save_notes" ? { adminNotes: extra.notes } : {})
                }
              : null
          );
        }
        flashNotice(data?.error ? `${data.error} (applied locally)` : `Applied ${action} for ${email}.`);
      }
    } catch {
      flashNotice(`Failed to run ${action} for ${email}.`, true);
    }
  };

  const handleBatchAction = async (action: "manually_verify" | "revoke_access") => {
    for (const em of selectedUserEmails) {
      await runUserAction(action, em);
    }
    setSelectedUserEmails([]);
  };

  const handleUpdateTicketStatus = async (id: string, status: "Open" | "In Progress" | "Resolved") => {
    setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
    try {
      const res = await apiFetch(`/api/admin/tickets/${encodeURIComponent(id)}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        flashNotice(`Ticket #${id} marked as ${status}.`);
      }
    } catch {
      flashNotice("Failed to update ticket status.", true);
    }
  };

  const handleUploadImageFile = (file: File, target: "featured" | "sabbath") => {
    if (!file) return;
    setUploadingField(target);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch("/api/admin/upload-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dataUrl: String(reader.result || ""),
            prefix: target === "featured" ? "featured-teaching" : "sabbath-cover"
          })
        });
        const data = await safeParseResponseJson<any>(res);
        if (res.ok && data?.ok && data?.url) {
          if (target === "featured") {
            setContentConfig((prev) => ({
              ...prev,
              featuredTeaching: { ...prev.featuredTeaching, thumbnailUrl: data.url }
            }));
          } else {
            setContentConfig((prev) => ({ ...prev, sabbathCoverUrl: data.url }));
          }
          flashNotice(`Uploaded ${file.name} cleanly — click Save & Publish to apply.`);
        } else {
          flashNotice(data?.error || "Upload failed.", true);
        }
      } catch {
        flashNotice("Image upload failed.", true);
      } finally {
        setUploadingField(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveContentConfig = async () => {
    setSavingContent(true);
    try {
      const res = await apiFetch("/api/admin/content-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contentConfig)
      });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.ok) {
        setContentConfig(data.config);
        flashNotice("Published Featured Teaching & Sabbath School cover live to the Dashboard!");
      } else {
        flashNotice(data?.error || "Failed to publish content updates.", true);
      }
    } catch {
      flashNotice("Network error saving content config.", true);
    } finally {
      setSavingContent(false);
    }
  };

  const handleForceSabbathSync = async () => {
    setIsSyncingSabbath(true);
    try {
      const res = await apiFetch("/api/sabbath/sync/trigger", { method: "POST" });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok) {
        const curr = await apiFetch("/api/sabbath/sync/current").then((r) => (r.ok ? safeParseResponseJson<any>(r) : null));
        if (curr) setSabbathSyncInfo(curr);
        flashNotice(`Sabbath School synced live: ${curr?.lessonTitle || data?.lessonTitle || "Current Lesson"}.`);
      } else {
        flashNotice("Sabbath School sync returned an error.", true);
      }
    } catch {
      flashNotice("Failed to trigger Sabbath School sync.", true);
    } finally {
      setIsSyncingSabbath(false);
    }
  };

  const handleSyncCommentary = async () => {
    setIsSyncingCommentary(true);
    try {
      const res = await apiFetch("/api/admin/sync-commentary", { method: "POST" });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok) {
        setCommentarySyncState(data);
        flashNotice(data?.message || "SDABC commentary synced cleanly.");
      } else {
        flashNotice(data?.error || "Commentary sync failed.", true);
      }
    } catch {
      flashNotice("Commentary sync request failed.", true);
    } finally {
      setIsSyncingCommentary(false);
    }
  };

  // Computed metrics & filters
  const effectiveSearch = (userSearch || globalSearch).trim().toLowerCase();
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesStatus =
        statusFilter === "all"
          ? true
          : statusFilter === "trial"
          ? u.status === "trial" || (u.tier === "Beginner" && u.status !== "suspended")
          : statusFilter === "active"
          ? u.status === "active" || (u.status === "trial" && u.emailVerified)
          : u.status === statusFilter;
      const matchesQuery =
        !effectiveSearch ||
        u.name.toLowerCase().includes(effectiveSearch) ||
        u.email.toLowerCase().includes(effectiveSearch) ||
        (u.accessCode || "").toLowerCase().includes(effectiveSearch);
      return matchesStatus && matchesQuery;
    });
  }, [users, statusFilter, effectiveSearch]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      const matchesStatus = ticketFilter === "All" || t.status === ticketFilter;
      const q = globalSearch.trim().toLowerCase();
      const matchesQ =
        !q ||
        t.subject.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q);
      return matchesStatus && matchesQ;
    });
  }, [tickets, ticketFilter, globalSearch]);

  const openTicketCount = tickets.filter((t) => t.status === "Open").length;
  const totalUsersCount = stats?.totalUsers || users.length;
  const activeUsersCount = stats?.activeUsers ?? users.filter((u) => u.status === "active").length;
  const pendingUsersCount = stats?.pendingUsers ?? users.filter((u) => u.status === "pending_verification" || u.status === "trial").length;
  const retentionPct = stats?.retentionRate || "95.4%";
  const tierCounts = stats?.tierBreakdown || {
    Beginner: users.filter((u) => u.tier === "Beginner").length,
    Scholar: users.filter((u) => u.tier === "Scholar").length,
    Leader: users.filter((u) => u.tier === "Leader").length
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: "analytics", label: "Overview & Analytics", icon: <BarChart3 className="w-4 h-4" /> },
    { id: "users", label: "Users & Directory", icon: <Users className="w-4 h-4" />, badge: users.length },
    { id: "tickets", label: "Support Tickets", icon: <Inbox className="w-4 h-4" />, badge: openTicketCount || undefined },
    { id: "content", label: "Content & Sync", icon: <Film className="w-4 h-4" /> },
    { id: "codes", label: "Access Codes", icon: <KeyRound className="w-4 h-4" /> },
    { id: "logs", label: "Audit Logs", icon: <FileText className="w-4 h-4" /> }
  ];

  // Login Gate (only shown if NOT signed in with an authorized admin email)
  if (!isAdminAuthenticated) {
    return (
      <div className="min-h-screen bg-[#11192B] text-slate-100 flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md rounded-2xl bg-[#1B2A47] border border-[#2B3E63] p-7 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#C9973A] to-[#F3CF65] text-[#0D1629] flex items-center justify-center shadow-lg">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-serif font-bold text-white">STBA Admin Console</h1>
              <p className="text-xs text-slate-400">Authorized Ministry Administration Only</p>
            </div>
          </div>

          {loginError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Admin Email</label>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-sm text-white focus:border-[#F3CF65] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Password</label>
              <input
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-sm text-white focus:border-[#F3CF65] outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#C9973A] to-[#F3CF65] text-[#0D1629] font-bold text-sm cursor-pointer hover:brightness-110 transition-all"
            >
              {isLoggingIn ? "Verifying..." : "Sign In to Admin Console"}
            </button>
          </form>

          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="w-full py-2 text-xs text-slate-400 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to STBA App</span>
          </button>
        </div>
      </div>
    );
  }


  // Real-time Active Study & Retention Insights derived from live users & study progress
  const liveWeeklySeries = useMemo(() => {
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const now = new Date();
    const result = [];
    const total = Math.max(1, users.length);
    const avgProgress = users.length
      ? Math.round(users.reduce((acc, u) => acc + (Number(u.studyProgress) || 0), 0) / users.length)
      : 0;
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const dayStart = d.getTime();
      const dayEnd = dayStart + 86400000;
      const activeOnDay = users.filter((u) => {
        const t = new Date(u.lastActive || u.joinedAt || 0).getTime();
        return t >= dayStart && t < dayEnd;
      }).length;
      const cumulativeJoined = users.filter((u) => new Date(u.joinedAt || 0).getTime() <= dayEnd).length;
      const retentionPct = cumulativeJoined > 0
        ? Math.min(100, Math.round(((activeOnDay > 0 ? activeOnDay : cumulativeJoined) / total) * (avgProgress || 100)))
        : 0;
      result.push({
        label: dayNames[d.getDay()],
        activeUsers: activeOnDay,
        retentionScore: retentionPct,
      });
    }
    return result;
  }, [users]);

  const liveMonthlySeries = useMemo(() => {
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const now = new Date();
    const result = [];
    const total = Math.max(1, users.length);
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mStart = d.getTime();
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
      const activeInMonth = users.filter((u) => {
        const t = new Date(u.lastActive || u.joinedAt || 0).getTime();
        return t >= mStart && t < mEnd;
      }).length;
      const retainedUsers = users.filter((u) => new Date(u.joinedAt || 0).getTime() < mEnd && (Number(u.studyProgress) || 0) >= 0).length;
      const retentionPct = retainedUsers > 0 ? Math.min(100, Math.round((activeInMonth / total) * 100)) : 0;
      result.push({
        label: monthNames[d.getMonth()],
        activeUsers: activeInMonth,
        retentionScore: retentionPct,
      });
    }
    return result;
  }, [users]);

  const handleSendDirectEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerUser || !directEmailSubject.trim() || !directEmailBody.trim()) return;
    setSendingDirectEmail(true);
    try {
      const res = await apiFetch("/api/admin/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: drawerUser.email,
          toName: drawerUser.name,
          subject: directEmailSubject.trim(),
          message: directEmailBody.trim(),
        }),
      });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.ok) {
        flashNotice(`Email sent to ${drawerUser.email}`);
        setDirectEmailSubject("");
        setDirectEmailBody("");
        setInspectorTab("overview");
      } else {
        flashNotice(data?.error || "Could not send email.", true);
      }
    } catch {
      flashNotice("Network error sending email.", true);
    } finally {
      setSendingDirectEmail(false);
    }
  };

  const handlePublishAppUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastSummary.trim()) return;
    setPublishingBroadcast(true);
    try {
      const res = await apiFetch("/api/admin/broadcast-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: broadcastTitle.trim(),
          summary: broadcastSummary.trim(),
          link: broadcastLink.trim() || "/dashboard",
        }),
      });
      const data = await safeParseResponseJson<any>(res);
      if (res.ok && data?.ok) {
        flashNotice(`Published update notification: "${broadcastTitle.trim()}"`);
        setBroadcastTitle("");
        setBroadcastSummary("");
      } else {
        flashNotice(data?.error || "Could not publish update.", true);
      }
    } catch {
      flashNotice("Network error publishing update.", true);
    } finally {
      setPublishingBroadcast(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden bg-[#11192B] text-slate-100 flex font-sans antialiased relative" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      {/* ================================================================= */}
      {/* PERSISTENT NALIKA-STYLE LEFT SIDEBAR                              */}
      {/* ================================================================= */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`${
          sidebarOpen
            ? "w-64 translate-x-0"
            : "w-0 -translate-x-full overflow-hidden pointer-events-none lg:pointer-events-auto"
        } shrink-0 bg-[#1B2A47] border-r border-[#243656] transition-all duration-200 flex flex-col justify-between fixed inset-y-0 left-0 lg:sticky lg:top-0 h-[100dvh] z-50 lg:z-30`}
      >
        <div className="flex flex-col min-h-0">
          {/* Brand Crest */}
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-[#243656]">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#C9973A] to-[#F3CF65] text-[#11192B] flex items-center justify-center shadow-md shrink-0">
              <Shield className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="font-serif font-black text-base tracking-wide text-white leading-none">
                STBA <span className="text-[#F3CF65]">ADMIN</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400 uppercase tracking-widest mt-0.5">
                Ministry Control
              </div>
            </div>
          </div>

          {/* Admin Profile Block (Nalika Signature) */}
          <div className="px-5 py-5 border-b border-[#243656] flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#C9973A] to-[#F3CF65] p-0.5 shadow-lg mb-2.5">
              <div className="w-full h-full rounded-full bg-[#11192B] flex items-center justify-center overflow-hidden">
                {user?.profilePic ? (
                  <img src={user.profilePic} alt={user.name || "Admin"} className="w-full h-full object-cover" />
                ) : (
                  <span className="font-serif font-black text-lg text-[#F3CF65]">
                    {(user?.name || "JB").split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
            </div>
            <div className="font-semibold text-sm text-white truncate max-w-full">
              {user?.name || "Jeremy Bush"}
            </div>
            <div className="text-[11px] font-mono text-slate-400 truncate max-w-full">
              {user?.email || "jeremyobush@outlook.com"}
            </div>
            <span className="mt-2 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              SuperAdmin
            </span>
          </div>

          {/* 6-Item Primary Navigation */}
          <nav className="p-3 space-y-1 overflow-y-auto flex-1">
            <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-widest text-slate-500 font-bold">
              Console Modules
            </div>
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { setActiveTab(item.id); if (typeof window !== "undefined" && window.innerWidth < 1024) setSidebarOpen(false); }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-[#11192B] text-[#F3CF65] border-l-3 border-[#F3CF65] shadow-sm font-bold"
                      : "text-slate-300 hover:bg-[#15223B] hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <span className={active ? "text-[#F3CF65]" : "text-slate-400"}>{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        item.id === "tickets" && item.badge > 0
                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                          : "bg-[#243656] text-slate-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer Actions */}
        <div className="p-3.5 border-t border-[#243656] space-y-1.5">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#11192B] hover:bg-[#0d1424] text-slate-200 hover:text-[#F3CF65] border border-[#243656] text-xs font-semibold cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to STBA App</span>
          </button>
          <button
            type="button"
            onClick={handleLogoutAdmin}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-rose-300 hover:bg-rose-500/15 text-xs font-semibold cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Lock Console</span>
          </button>
        </div>
      </aside>

      {/* ================================================================= */}
      {/* MAIN CONTENT COLUMN                                               */}
      {/* ================================================================= */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOP UTILITY BAR (Nalika Header) */}
        <header className="h-16 px-4 sm:px-6 bg-[#1B2A47] border-b border-[#243656] flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 max-w-lg">
            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#243656] cursor-pointer transition-colors"
              title="Toggle Sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search disciples, emails, tickets, logs..."
                className="w-full pl-10 pr-4 py-2 rounded-full bg-[#11192B] border border-[#2B3E63] text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#F3CF65] outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={fetchAdminData}
              disabled={isLoading}
              className="p-2 rounded-lg text-slate-300 hover:text-[#F3CF65] hover:bg-[#243656] cursor-pointer transition-colors"
              title="Refresh live data"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-[#F3CF65]" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("tickets")}
              className="relative p-2 rounded-lg text-slate-300 hover:text-[#F3CF65] hover:bg-[#243656] cursor-pointer transition-colors"
              title="Support Tickets Inbox"
            >
              <Mail className="w-4 h-4" />
              {openTicketCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-cyan-400" />
              )}
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAdminNotifications((prev) => !prev)}
                className="relative p-2 rounded-lg text-slate-300 hover:text-[#F3CF65] hover:bg-[#243656] cursor-pointer transition-colors"
                title="Administrative Notifications"
                aria-label="Administrative Notifications"
              >
                <Bell className="w-4 h-4" />
                {(auditLogs.length > 0 || openTicketCount > 0) && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400" />
                )}
              </button>

              {showAdminNotifications && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setShowAdminNotifications(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 top-11 z-40 w-80 sm:w-96 rounded-2xl bg-[#1B2A47] border border-[#2B3E63] shadow-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-[#243656] pb-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Bell className="w-3.5 h-3.5 text-[#F3CF65]" />
                        <span>Admin Activity Alerts</span>
                      </span>
                      <span className="text-[10px] font-mono text-emerald-400">
                        {auditLogs.length} events • {openTicketCount} open tickets
                      </span>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                      {auditLogs.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">
                          No recent admin notifications yet.
                        </div>
                      ) : (
                        auditLogs.slice(0, 6).map((log) => (
                          <div
                            key={log.id}
                            onClick={() => {
                              setShowAdminNotifications(false);
                              setActiveTab("logs");
                            }}
                            className="p-2.5 rounded-xl bg-[#11192B] hover:bg-[#15223B] border border-[#243656] cursor-pointer transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono font-bold text-[#F3CF65]">{log.action}</span>
                              <span className="text-[9px] font-mono text-slate-400">
                                {new Date(log.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">{log.details}</p>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="pt-2 border-t border-[#243656] flex items-center justify-between text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAdminNotifications(false);
                          setActiveTab("tickets");
                        }}
                        className="text-sky-300 hover:underline font-semibold cursor-pointer"
                      >
                        View Tickets ({openTicketCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAdminNotifications(false);
                          setActiveTab("logs");
                        }}
                        className="text-[#F3CF65] hover:underline font-semibold cursor-pointer"
                      >
                        All Audit Logs →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate("/profile")}
              className="hidden sm:flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-xl border-l border-[#2B3E63] hover:bg-[#243656] cursor-pointer transition-colors"
              title="Open Your Disciple Profile & Settings"
            >
              <span className="text-xs font-semibold text-slate-200 hover:text-[#F3CF65]">{user?.name || "Jeremy"}</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            </button>
          </div>
        </header>

        {/* Action Toast Banner */}
        {actionNotice && (
          <div className="px-6 pt-4">
            <div
              className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
                actionNotice.isError
                  ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                  : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
              }`}
            >
              <span className="flex items-center gap-2">
                {actionNotice.isError ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{actionNotice.msg}</span>
              </span>
              <button type="button" onClick={() => setActionNotice(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* PAGE BODY */}
        <main className="flex-1 p-4 sm:p-6 space-y-6 overflow-y-auto">
          {/* Welcome Banner (Nalika Breadcrumb Card) */}
          <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#11192B] border border-[#2B3E63] flex items-center justify-center text-[#F3CF65]">
                {navItems.find((n) => n.id === activeTab)?.icon}
              </div>
              <div>
                <h1 className="text-lg font-bold text-white leading-tight">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </h1>
                <p className="text-xs text-slate-400">
                  STBA Ministry Administration • Live production control for stbaministry.com
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("content")}
                className="px-3.5 py-2 rounded-xl bg-[#11192B] hover:bg-[#0d1424] border border-[#2B3E63] text-xs font-semibold text-[#F3CF65] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Manage Content</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("users")}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#C9973A] to-[#F3CF65] text-[#11192B] text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition-all"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Manage Disciples</span>
              </button>
            </div>
          </div>

          {/* =============================================================== */}
          {/* TAB 1: OVERVIEW & ANALYTICS (NALIKA 4-KPI + AREA CHART)         */}
          {/* =============================================================== */}
          {activeTab === "analytics" && (
            <div className="space-y-6">
              {/* 4 Nalika KPI Cards with Progress Bars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300">
                    Total Disciples
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-[#0B1726] text-[11px] font-bold">
                      +24% ↑
                    </span>
                    <span className="text-2xl font-bold text-white">{totalUsersCount}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#11192B] overflow-hidden">
                    <div className="h-full bg-emerald-400 rounded-full" style={{ width: "74%" }} />
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300">
                    Pending & Trial
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-rose-500 text-white text-[11px] font-bold">
                      {pendingUsersCount} queued
                    </span>
                    <span className="text-2xl font-bold text-white">{pendingUsersCount}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#11192B] overflow-hidden">
                    <div
                      className="h-full bg-rose-500 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(12, Math.round((pendingUsersCount / Math.max(1, totalUsersCount)) * 100)))}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300">
                    Active Verified
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-sky-400 text-[#0B1726] text-[11px] font-bold">
                      {stats?.verificationRate || "89%"} ↑
                    </span>
                    <span className="text-2xl font-bold text-white">{activeUsersCount}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#11192B] overflow-hidden">
                    <div className="h-full bg-sky-400 rounded-full" style={{ width: "86%" }} />
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300">
                    Retention Rate
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-purple-400 text-[#0B1726] text-[11px] font-bold">
                      30d ↑
                    </span>
                    <span className="text-2xl font-bold text-white">{retentionPct}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#11192B] overflow-hidden">
                    <div className="h-full bg-purple-400 rounded-full" style={{ width: "95%" }} />
                  </div>
                </div>
              </div>

              {/* Main Dual-Series Area Chart + Right Sparkline Stack (Nalika Signature) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-8 rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                        Active Study & Retention Insights
                      </h2>
                      <p className="text-xs text-slate-400">
                        Live active learners vs. weekly Scripture mastery retention (%)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href="/api/admin/analytics/export?format=csv"
                        download
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-[11px] font-bold transition-colors"
                      >
                        Download CSV
                      </a>
                      <a
                        href="/api/admin/analytics/export?format=json"
                        download
                        className="px-2.5 py-1.5 rounded-lg bg-[#243656] hover:bg-[#2f4670] text-[#F3CF65] border border-[#F3CF65]/30 text-[11px] font-bold transition-colors"
                      >
                        Export JSON
                      </a>
                      <div className="inline-flex items-center rounded-xl bg-[#11192B] border border-[#2B3E63] p-1 text-xs">
                        <button
                          type="button"
                          onClick={() => setChartRange("week")}
                          className={`px-3 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                            chartRange === "week" ? "bg-[#243656] text-white" : "text-slate-400 hover:text-white"
                          }`}
                        >
                          Week
                        </button>
                        <button
                          type="button"
                          onClick={() => setChartRange("month")}
                          className={`px-3 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                            chartRange === "month" ? "bg-[#243656] text-white" : "text-slate-400 hover:text-white"
                          }`}
                        >
                          6 Months
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartRange === "week" ? liveWeeklySeries : liveMonthlySeries} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                        <defs>
                          <linearGradient id="stbaGradEmerald" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.45} />
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="stbaGradPurple" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#A78BFA" stopOpacity={0.42} />
                            <stop offset="95%" stopColor="#A78BFA" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#243656" vertical={false} />
                        <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                        <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#11192B",
                            borderColor: "#2B3E63",
                            borderRadius: "12px",
                            fontSize: "12px",
                            color: "#fff"
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="activeUsers"
                          name="Active Studies"
                          stroke="#10B981"
                          strokeWidth={2.5}
                          fill="url(#stbaGradEmerald)"
                        />
                        <Area
                          type="monotone"
                          dataKey="retentionScore"
                          name="Retention %"
                          stroke="#A78BFA"
                          strokeWidth={2.5}
                          fill="url(#stbaGradPurple)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Right-Hand 3 Compact Stat Cards */}
                <div className="xl:col-span-4 space-y-4">
                  <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-400 font-medium">Tier Breakdown</div>
                      <div className="mt-2 space-y-1 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-slate-400" />
                          <span className="text-slate-300">Beginner:</span>
                          <strong className="text-white">{tierCounts.Beginner}</strong>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-sky-400" />
                          <span className="text-slate-300">Scholar:</span>
                          <strong className="text-white">{tierCounts.Scholar}</strong>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#F3CF65]" />
                          <span className="text-slate-300">Leader:</span>
                          <strong className="text-white">{tierCounts.Leader}</strong>
                        </div>
                      </div>
                    </div>
                    <Award className="w-9 h-9 text-[#F3CF65]/80 shrink-0" />
                  </div>

                  <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-400 font-medium">Active Sabbath School</div>
                      <div className="text-sm font-bold text-white mt-1 line-clamp-1">
                        {sabbathSyncInfo?.lessonTitle || "Blessings From the Prophetic Word"}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-400 mt-1">
                        {sabbathSyncInfo?.quarterId || "2026-04"} • Lesson {sabbathSyncInfo?.lessonId || "13"}
                      </div>
                    </div>
                    <Calendar className="w-8 h-8 text-emerald-400/80 shrink-0" />
                  </div>

                  <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-400 font-medium">Open Support Tickets</div>
                      <div className="text-2xl font-bold text-white mt-1">{openTicketCount}</div>
                      <button
                        type="button"
                        onClick={() => setActiveTab("tickets")}
                        className="text-[11px] font-mono text-[#F3CF65] hover:underline mt-1 cursor-pointer"
                      >
                        Open Support Inbox →
                      </button>
                    </div>
                    <Inbox className="w-8 h-8 text-sky-400/80 shrink-0" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: USERS & DIRECTORY (FILTERS, BATCH, QUICK-ACTIONS, DRAWER)*/}
          {/* =============================================================== */}
          {activeTab === "users" && (
            <div className="space-y-4">
              {/* Filter & Search Bar */}
              <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "active", label: "Active" },
                      { id: "pending_verification", label: "Pending Verification" },
                      { id: "trial", label: "Trial" },
                      { id: "suspended", label: "Suspended" }
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                        statusFilter === f.id
                          ? "bg-[#F3CF65] text-[#11192B] font-bold"
                          : "bg-[#11192B] text-slate-300 hover:text-white border border-[#2B3E63]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Filter by name or email..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white placeholder:text-slate-500 focus:border-[#F3CF65] outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddUserModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#C9973A] to-[#F3CF65] text-[#11192B] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110 transition-all shrink-0"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>+ Add Disciple</span>
                  </button>
                </div>
              </div>

              {/* Batch Action Bar */}
              {selectedUserEmails.length > 0 && (
                <div className="rounded-xl bg-[#243656] border border-[#F3CF65]/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-[#F3CF65]">
                    {selectedUserEmails.length} disciple{selectedUserEmails.length === 1 ? "" : "s"} selected
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleBatchAction("manually_verify")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 font-semibold cursor-pointer"
                    >
                      Verify Selected
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBatchAction("revoke_access")}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 font-semibold cursor-pointer"
                    >
                      Suspend / Revoke Selected
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUserEmails([])}
                      className="px-2.5 py-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {/* Users Table with Quick-Action Row Controls */}
              <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#15223B] border-b border-[#243656] text-[10px] font-mono uppercase tracking-wider text-slate-400">
                        <th className="py-3 px-4 w-10">
                          <input
                            type="checkbox"
                            checked={filteredUsers.length > 0 && selectedUserEmails.length === filteredUsers.length}
                            onChange={(e) =>
                              setSelectedUserEmails(e.target.checked ? filteredUsers.map((u) => u.email) : [])
                            }
                            className="accent-[#F3CF65] cursor-pointer"
                          />
                        </th>
                        <th className="py-3 px-4">Disciple</th>
                        <th className="py-3 px-4">Tier</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Progress</th>
                        <th className="py-3 px-4 text-right">Quick Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#243656]">
                      {filteredUsers.map((u) => {
                        const isSelected = selectedUserEmails.includes(u.email);
                        return (
                          <tr
                            key={u.id || u.email}
                            onClick={() => {
                              setDrawerUser(u);
                              setDrawerNotes(u.adminNotes || "");
                            }}
                            className="hover:bg-[#223457]/70 transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  setSelectedUserEmails((prev) =>
                                    e.target.checked ? [...prev, u.email] : prev.filter((x) => x !== u.email)
                                  );
                                }}
                                className="accent-[#F3CF65] cursor-pointer"
                              />
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-white">{u.name}</div>
                              <div className="text-[11px] font-mono text-slate-400">{u.email}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase ${
                                  u.tier === "Leader"
                                    ? "bg-[#F3CF65]/20 text-[#F3CF65] border border-[#F3CF65]/40"
                                    : u.tier === "Scholar"
                                    ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                                    : "bg-slate-700/70 text-slate-300"
                                }`}
                              >
                                {u.tier}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                                  u.status === "active"
                                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
                                    : u.status === "trial"
                                    ? "bg-sky-500/15 text-sky-300 border border-sky-500/35"
                                    : u.status === "pending_verification"
                                    ? "bg-amber-500/15 text-amber-300 border border-amber-500/35"
                                    : "bg-rose-500/15 text-rose-300 border border-rose-500/35"
                                }`}
                              >
                                {u.status.replace("_", " ")}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <div className="w-20 h-1.5 rounded-full bg-[#11192B] overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-400 rounded-full"
                                    style={{ width: `${u.studyProgress ?? 50}%` }}
                                  />
                                </div>
                                <span className="font-mono text-[11px] text-slate-300">{u.studyProgress ?? 50}%</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => runUserAction("resend_code", u.email)}
                                  title="Reset & resend verification email"
                                  className="p-1.5 rounded-lg bg-[#11192B] hover:bg-sky-500/20 text-sky-300 border border-[#2B3E63] cursor-pointer"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                </button>
                                {!u.emailVerified && (
                                  <button
                                    type="button"
                                    onClick={() => runUserAction("manually_verify", u.email)}
                                    title="Manually verify account"
                                    className="p-1.5 rounded-lg bg-[#11192B] hover:bg-emerald-500/20 text-emerald-300 border border-[#2B3E63] cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => runUserAction("revoke_access", u.email)}
                                  title="Revoke access / suspend"
                                  className="p-1.5 rounded-lg bg-[#11192B] hover:bg-rose-500/20 text-rose-300 border border-[#2B3E63] cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDrawerUser(u);
                                    setDrawerNotes(u.adminNotes || "");
                                  }}
                                  title="Inspect disciple details"
                                  className="p-1.5 rounded-lg bg-[#11192B] hover:bg-[#F3CF65]/20 text-[#F3CF65] border border-[#2B3E63] cursor-pointer"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-400">
                            No disciples match the current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: SUPPORT TICKETS INBOX (Open / In Progress / Resolved)    */}
          {/* =============================================================== */}
          {activeTab === "tickets" && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["All", "Open", "In Progress", "Resolved"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTicketFilter(st)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                        ticketFilter === st
                          ? "bg-[#F3CF65] text-[#11192B] font-bold"
                          : "bg-[#11192B] text-slate-300 hover:text-white border border-[#2B3E63]"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTicketFilter("Evelyn")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      ticketFilter === "Evelyn"
                        ? "bg-[#F3CF65] text-[#11192B] font-bold"
                        : "bg-[#11192B] text-sky-300 hover:text-white border border-sky-500/40"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>Sister Evelyn Chats ({evelynChats.length})</span>
                      {unreadEvelynCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none">
                          +{unreadEvelynCount}
                        </span>
                      )}
                    </span>
                  </button>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Routing destination: <strong className="text-[#F3CF65]">STSTSApprovedMinistry@gmail.com</strong>
                </span>
              </div>

              {ticketFilter === "Evelyn" ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#15223B] border border-[#243656] px-4 py-2.5 text-xs">
                    <span className="text-slate-300">
                      Live transcripts of user conversations with <strong className="text-[#F3CF65]">Sister Evelyn</strong>. Deleting here only removes them from your Admin view—user chat history is unaffected.
                    </span>
                    {evelynChats.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearAllEvelynChats}
                        className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        Clear All (Admin Only)
                      </button>
                    )}
                  </div>
                  {evelynChats.length === 0 ? (
                    <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-12 text-center space-y-2">
                      <Inbox className="w-10 h-10 text-slate-500 mx-auto" />
                      <div className="text-sm font-semibold text-white">No Sister Evelyn Chats Recorded Yet</div>
                      <p className="text-xs text-slate-400">
                        As soon as a user chats with Sister Evelyn on the Help &amp; Support page, the full conversation appears here in real time.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {evelynChats.map((thread) => (
                        <div
                          key={thread.id}
                          className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#243656] pb-3">
                            <div>
                              <div className="text-sm font-bold text-white">{thread.userName}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {thread.userEmail} • Updated {new Date(thread.updatedAt).toLocaleString()} • {thread.messages.length} messages
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteEvelynChat(thread.id)}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-[11px] font-semibold cursor-pointer"
                            >
                              Delete (Admin View)
                            </button>
                          </div>
                          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                            {thread.messages.map((m, idx) => (
                              <div
                                key={idx}
                                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed border ${
                                  m.sender === "user"
                                    ? "bg-[#11192B] border-[#2B3E63] text-slate-100"
                                    : "bg-[#152440] border-[#C9973A]/35 text-slate-200"
                                }`}
                              >
                                <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                                  <span className={m.sender === "user" ? "text-sky-300 font-bold" : "text-[#F3CF65] font-bold"}>
                                    {m.sender === "user" ? thread.userName : "Sister Evelyn"}
                                  </span>
                                  <span className="text-slate-500">{new Date(m.timestamp).toLocaleTimeString()}</span>
                                </div>
                                <div>{m.text}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-12 text-center space-y-2">
                  <Inbox className="w-10 h-10 text-slate-500 mx-auto" />
                  <div className="text-sm font-semibold text-white">Inbox All Clear</div>
                  <p className="text-xs text-slate-400">
                    New support tickets submitted through the Help Center appear here automatically and email STSTSApprovedMinistry@gmail.com.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredTickets.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] text-slate-400">#{t.id}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                                t.status === "Resolved"
                                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
                                  : t.status === "In Progress"
                                  ? "bg-sky-500/15 text-sky-300 border border-sky-500/40"
                                  : "bg-amber-500/15 text-amber-300 border border-amber-500/40"
                              }`}
                            >
                              {t.status}
                            </span>
                            <h3 className="text-sm font-bold text-white">{t.subject}</h3>
                          </div>
                          <div className="text-xs text-slate-400 mt-1">
                            From <strong className="text-slate-200">{t.name}</strong> ({t.email})
                            {t.createdAt ? ` • ${new Date(t.createdAt).toLocaleString()}` : ""}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {(["Open", "In Progress", "Resolved"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleUpdateTicketStatus(t.id, st)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                                t.status === st
                                  ? "bg-[#F3CF65] text-[#11192B] border-[#F3CF65]"
                                  : "bg-[#11192B] text-slate-300 border-[#2B3E63] hover:text-white"
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                          <a
                            href={`mailto:${t.email}?subject=${encodeURIComponent(`Re: ${t.subject} [Ticket #${t.id}]`)}`}
                            className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/40 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Mail className="w-3 h-3" />
                            <span>Reply</span>
                          </a>
                        </div>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed bg-[#11192B] rounded-xl p-3.5 border border-[#243656]">
                        {t.message}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: UNIFIED CONTENT & SYNC (FEATURED TEACHING + SABBATH SYNC)*/}
          {/* =============================================================== */}
          {activeTab === "content" && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Left 7 cols: Featured Teaching Video Manager */}
              <div className="xl:col-span-7 rounded-2xl bg-[#1B2A47] border border-[#243656] p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-[#243656] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <Film className="w-5 h-5 text-[#F3CF65]" />
                    <div>
                      <h2 className="text-sm font-bold text-white">Featured Teaching Video Manager</h2>
                      <p className="text-xs text-slate-400">
                        Update your Mon / Tue / Fri teaching broadcast shown in the Dashboard carousel
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                      Teaching Title
                    </label>
                    <input
                      type="text"
                      value={contentConfig.featuredTeaching.title}
                      onChange={(e) =>
                        setContentConfig((prev) => ({
                          ...prev,
                          featuredTeaching: { ...prev.featuredTeaching, title: e.target.value }
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                      Short Subtitle / Scripture Anchor
                    </label>
                    <input
                      type="text"
                      value={contentConfig.featuredTeaching.subtitle}
                      onChange={(e) =>
                        setContentConfig((prev) => ({
                          ...prev,
                          featuredTeaching: { ...prev.featuredTeaching, subtitle: e.target.value }
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                      YouTube Video URL or ID (makes card live & playable)
                    </label>
                    <input
                      type="text"
                      value={contentConfig.featuredTeaching.youtubeUrl}
                      onChange={(e) =>
                        setContentConfig((prev) => ({
                          ...prev,
                          featuredTeaching: { ...prev.featuredTeaching, youtubeUrl: e.target.value }
                        }))
                      }
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white placeholder:text-slate-500 focus:border-[#F3CF65] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                      Custom Thumbnail Image (Upload or URL)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={contentConfig.featuredTeaching.thumbnailUrl}
                        onChange={(e) =>
                          setContentConfig((prev) => ({
                            ...prev,
                            featuredTeaching: { ...prev.featuredTeaching, thumbnailUrl: e.target.value }
                          }))
                        }
                        placeholder="Auto-pulls from YouTube if blank, or upload custom artwork..."
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white placeholder:text-slate-500 focus:border-[#F3CF65] outline-none"
                      />
                      <input
                        ref={featuredFileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadImageFile(f, "featured");
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingField === "featured"}
                        onClick={() => featuredFileInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl bg-[#243656] hover:bg-[#2f4670] text-[#F3CF65] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingField === "featured" ? "Uploading..." : "Upload"}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                      Study Highlights Summary
                    </label>
                    <textarea
                      rows={3}
                      value={contentConfig.featuredTeaching.summary}
                      onChange={(e) =>
                        setContentConfig((prev) => ({
                          ...prev,
                          featuredTeaching: { ...prev.featuredTeaching, summary: e.target.value }
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none resize-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={savingContent}
                    onClick={handleSaveContentConfig}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#C9973A] to-[#F3CF65] text-[#11192B] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 transition-all"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingContent ? "Publishing..." : "Save & Publish to Dashboard Carousel"}</span>
                  </button>
                </div>
              </div>

              {/* Right 5 cols: Sabbath School Cover Image & Sync Controls */}
                {/* Broadcast App Update Notification to All Users */}
                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3">
                  <div>
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#F3CF65]" />
                      <span>Publish App Update Notification</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Announce updates to 28 Fundamentals, Documentation, or new STBA features directly to every user&apos;s notification bell.
                    </p>
                  </div>
                  <form onSubmit={handlePublishAppUpdate} className="space-y-2.5">
                    <input
                      type="text"
                      required
                      value={broadcastTitle}
                      onChange={(e) => setBroadcastTitle(e.target.value)}
                      placeholder="Update Title (e.g. New Q1 2027 Sabbath School Lesson Live)"
                      className="w-full px-3 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none"
                    />
                    <textarea
                      rows={2}
                      required
                      value={broadcastSummary}
                      onChange={(e) => setBroadcastSummary(e.target.value)}
                      placeholder="Brief overview of what changed..."
                      className="w-full px-3 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none resize-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={broadcastLink}
                        onChange={(e) => setBroadcastLink(e.target.value)}
                        placeholder="Target Route (e.g. /sabbath-school or /doctrine)"
                        className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white font-mono focus:border-[#F3CF65] outline-none"
                      />
                      <button
                        type="submit"
                        disabled={publishingBroadcast}
                        className="px-4 py-2 rounded-xl bg-[#F3CF65] hover:bg-[#e5be4b] text-[#11192B] font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {publishingBroadcast ? "Publishing..." : "Broadcast Update"}
                      </button>
                    </div>
                  </form>
                </div>


              <div className="xl:col-span-5 space-y-5">
                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-6 space-y-4">
                  <div className="flex items-center gap-2.5 border-b border-[#243656] pb-3.5">
                    <Calendar className="w-5 h-5 text-emerald-400" />
                    <div>
                      <h2 className="text-sm font-bold text-white">Sabbath School Cover & Weekly Sync</h2>
                      <p className="text-xs text-slate-400">Auto-rolls Saturday Midnight (Sunday 12:00 AM EST)</p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#11192B] border border-[#243656] space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Active Quarter:</span>
                      <span className="font-mono font-bold text-[#F3CF65]">{sabbathSyncInfo?.quarterId || "2026-04"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Active Lesson:</span>
                      <span className="font-semibold text-white">
                        Lesson {sabbathSyncInfo?.lessonId || "13"} — {sabbathSyncInfo?.lessonTitle || "Blessings From the Prophetic Word"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Date Window:</span>
                      <span className="font-mono text-emerald-400">
                        {sabbathSyncInfo?.startDate || "19/12/2026"} → {sabbathSyncInfo?.endDate || "25/12/2026"}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1.5">
                      Custom Weekly Sabbath School Cover Image
                    </label>
                    {contentConfig.sabbathCoverUrl && (
                      <div className="mb-2.5 rounded-xl overflow-hidden border border-[#2B3E63] h-32 bg-[#11192B]">
                        <img
                          src={contentConfig.sabbathCoverUrl}
                          alt="Sabbath School Custom Cover"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={contentConfig.sabbathCoverUrl}
                        onChange={(e) => setContentConfig((prev) => ({ ...prev, sabbathCoverUrl: e.target.value }))}
                        placeholder="Upload weekly cover artwork..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white outline-none"
                      />
                      <input
                        ref={sabbathFileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadImageFile(f, "sabbath");
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingField === "sabbath"}
                        onClick={() => sabbathFileInputRef.current?.click()}
                        className="px-3 py-2 rounded-xl bg-[#243656] hover:bg-[#2f4670] text-[#F3CF65] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingField === "sabbath" ? "..." : "Upload"}</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isSyncingSabbath}
                    onClick={handleForceSabbathSync}
                    className="w-full py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingSabbath ? "animate-spin" : ""}`} />
                    <span>{isSyncingSabbath ? "Syncing Official Adventech Feed..." : "Force Live Sabbath School Sync"}</span>
                  </button>
                </div>

                {/* SDABC Commentary Storage Sync Card */}
                <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Database className="w-4 h-4 text-sky-400" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                        SDABC Commentary Storage Sync
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono text-emerald-400">
                      {commentarySyncState?.status || "Ready"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSyncingCommentary}
                    onClick={handleSyncCommentary}
                    className="w-full py-2 rounded-xl bg-[#11192B] hover:bg-[#243656] border border-[#2B3E63] text-xs font-semibold text-sky-300 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCommentary ? "animate-spin" : ""}`} />
                    <span>{isSyncingCommentary ? "Syncing..." : "Sync SDABC Commentary Bucket"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 5: ACCESS CODES                                             */}
          {/* =============================================================== */}
          {activeTab === "codes" && (
            <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#243656] pb-3">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#F3CF65]" />
                  <span>Active Verification & Access Codes</span>
                </h2>
                <span className="text-xs font-mono text-slate-400">{users.length} accounts tracked</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {users.map((u) => (
                  <div key={u.email} className="p-4 rounded-xl bg-[#11192B] border border-[#243656] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-white truncate">{u.name}</span>
                      <span className="text-[10px] font-mono text-[#F3CF65] font-bold">
                        {u.verificationCode || u.accessCode || "VERIFIED"}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">{u.email}</div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] font-mono uppercase text-slate-400">{u.tier}</span>
                      <button
                        type="button"
                        onClick={() => runUserAction("resend_code", u.email)}
                        className="text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                      >
                        Issue Fresh Code
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 6: AUDIT LOGS                                               */}
          {/* =============================================================== */}
          {activeTab === "logs" && (
            <div className="rounded-2xl bg-[#1B2A47] border border-[#243656] p-5 space-y-4">
              <h2 className="text-sm font-bold text-white flex items-center gap-2 border-b border-[#243656] pb-3">
                <Activity className="w-4 h-4 text-emerald-400" />
                <span>System & Administrator Audit Trail</span>
              </h2>
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {auditLogs.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No recent admin events recorded yet. Actions taken in this console will appear here in real time.
                  </div>
                ) : (
                  auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-xl bg-[#11192B] border border-[#243656] flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="px-2 py-0.5 rounded bg-[#243656] text-[#F3CF65] font-mono text-[10px] font-bold mr-2">
                          {log.action}
                        </span>
                        <span className="text-slate-200">{log.details}</span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ================================================================= */}
      {/* ADD DISCIPLE DIRECT SIGN-UP MODAL                                 */}
      {/* ================================================================= */}
      {showAddUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setShowAddUserModal(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl bg-[#1B2A47] border border-[#2B3E63] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#243656] pb-3">
              <div>
                <h2 className="text-base font-bold text-white">Sign Up New Disciple</h2>
                <p className="text-xs text-slate-400">Creates account directly in Supabase Auth</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#243656] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUserSubmit} className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newUserForm.name}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Daniel Andrews"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="disciple@example.com"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Temporary Password (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Subscription Tier</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Beginner", "Scholar", "Leader"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNewUserForm((f) => ({ ...f, tier: t }))}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer border transition-all ${
                        newUserForm.tier === t
                          ? "bg-[#F3CF65] text-[#11192B] border-[#F3CF65]"
                          : "bg-[#11192B] text-slate-300 border-[#2B3E63] hover:text-white"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newUserForm.autoVerify}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, autoVerify: e.target.checked }))}
                  className="accent-[#F3CF65]"
                />
                <span>Verify email immediately (unchecked sends 6-digit SMTP code)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#11192B] text-slate-300 text-xs font-semibold border border-[#2B3E63] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#C9973A] to-[#F3CF65] text-[#11192B] text-xs font-bold cursor-pointer hover:brightness-110"
                >
                  {creatingUser ? "Creating..." : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SLIDE-OVER USER DETAIL DRAWER                                     */}
      {/* ================================================================= */}
      {drawerUser && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setDrawerUser(null)}
          />
          <div className="relative z-10 w-full max-w-5xl mx-auto my-auto h-[100dvh] sm:h-[92vh] sm:rounded-2xl bg-[#1B2A47] border border-[#2B3E63] shadow-2xl flex flex-col overflow-hidden">
            {/* Full-Screen Inspector Header */}
            <div className="p-5 sm:p-6 border-b border-[#243656] bg-[#15223B] flex flex-wrap items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#F3CF65] font-bold">
                  Full-Screen Disciple Profile Inspector
                </span>
                <h2 className="text-xl font-bold text-white mt-0.5 truncate">{drawerUser.name}</h2>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab("email");
                    if (!directEmailSubject) setDirectEmailSubject(`Pastoral Note from STBA Ministry`);
                  }}
                  className="mt-1 inline-flex items-center gap-1.5 text-xs font-mono text-sky-300 hover:text-[#F3CF65] underline underline-offset-2 cursor-pointer"
                  title="Click to send a direct email to this disciple"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{drawerUser.email}</span>
                  <span className="text-[10px] no-underline px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30">
                    Click to Email
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerUser(null);
                  setInspectorTab("overview");
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-[#243656] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Interaction Tabs */}
            <div className="px-5 py-2.5 bg-[#11192B] border-b border-[#243656] flex items-center gap-1.5 overflow-x-auto shrink-0">
              {([
                { id: "overview", label: "Overview" },
                { id: "bible", label: "Bible Study" },
                { id: "sabbath", label: "Sabbath School" },
                { id: "recall", label: "Active Recall" },
                { id: "tracks", label: "Tracks & Notebook" },
                { id: "email", label: "Send Direct Email" },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${
                    inspectorTab === tab.id
                      ? "bg-[#F3CF65] text-[#11192B]"
                      : "text-slate-300 hover:text-white hover:bg-[#1B2A47]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {inspectorTab === "overview" && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-[#11192B] border border-[#243656]">
                      <div className="text-[10px] font-mono uppercase text-slate-400">Registration Date</div>
                      <div className="font-semibold text-white mt-1">
                        {new Date(drawerUser.joinedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#11192B] border border-[#243656]">
                      <div className="text-[10px] font-mono uppercase text-slate-400">Last Login</div>
                      <div className="font-semibold text-white mt-1">
                        {new Date(drawerUser.lastActive).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#11192B] border border-[#243656]">
                      <div className="text-[10px] font-mono uppercase text-slate-400">Access / Verify Code</div>
                      <div className="font-mono font-bold text-[#F3CF65] mt-1">
                        {drawerUser.verificationCode || drawerUser.accessCode || "VERIFIED"}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#11192B] border border-[#243656]">
                      <div className="text-[10px] font-mono uppercase text-slate-400">Overall Mastery</div>
                      <div className="font-bold text-emerald-400 mt-1">{drawerUser.studyProgress ?? 0}% Mastery</div>
                    </div>
                  </div>

                  {/* Tier Control */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-mono uppercase text-slate-400">Subscription Tier</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(["Beginner", "Scholar", "Leader"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => runUserAction("change_tier", drawerUser.email, { tier: t })}
                          className={`py-2 rounded-xl text-xs font-bold cursor-pointer border transition-all ${
                            drawerUser.tier === t
                              ? "bg-[#F3CF65] text-[#11192B] border-[#F3CF65]"
                              : "bg-[#11192B] text-slate-300 border-[#2B3E63] hover:text-white"
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Persistent Admin Notes */}
                  <div className="space-y-2">
                    <label className="block text-[10px] font-mono uppercase text-slate-400">Administrator Notes</label>
                    <textarea
                      rows={4}
                      value={drawerNotes}
                      onChange={(e) => setDrawerNotes(e.target.value)}
                      placeholder="Record pastoral or technical notes for this account..."
                      className="w-full p-3 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none resize-none"
                    />
                    <button
                      type="button"
                      disabled={savingNotes}
                      onClick={async () => {
                        setSavingNotes(true);
                        await runUserAction("save_notes", drawerUser.email, { notes: drawerNotes });
                        setSavingNotes(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#243656] hover:bg-[#2f4670] text-[#F3CF65] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingNotes ? "Saving..." : "Save Notes"}</span>
                    </button>
                  </div>
                </>
              )}

              {inspectorTab === "bible" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-[#11192B] border border-[#243656]">
                    <div className="text-[10px] font-mono uppercase text-slate-400">STBA Exegesis Engagement</div>
                    <div className="text-2xl font-bold text-[#F3CF65] mt-1">{drawerUser.studyProgress ?? 0}%</div>
                    <p className="text-slate-400 mt-1">Parallel Bible Reader, Strong&apos;s Word Study, SDABC Commentary & Elder Stephen sessions.</p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#11192B] border border-[#243656]">
                    <div className="text-[10px] font-mono uppercase text-slate-400">Account Tier Access</div>
                    <div className="text-lg font-bold text-white mt-1">{drawerUser.tier}</div>
                    <p className="text-slate-400 mt-1">Status: <span className="text-emerald-400 font-semibold">{drawerUser.status}</span></p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#11192B] border border-[#243656]">
                    <div className="text-[10px] font-mono uppercase text-slate-400">Last Study Activity</div>
                    <div className="text-lg font-bold text-white mt-1">{new Date(drawerUser.lastActive).toLocaleString()}</div>
                    <p className="text-slate-400 mt-1">Live Supabase Auth timestamp.</p>
                  </div>
                </div>
              )}

              {inspectorTab === "sabbath" && (
                <div className="p-5 rounded-xl bg-[#11192B] border border-[#243656] space-y-2 text-xs">
                  <h3 className="text-sm font-bold text-white">Sabbath School Interaction</h3>
                  <p className="text-slate-300">Active Quarterly: <strong className="text-[#F3CF65]">Great Apocalyptic Prophecies (Q1 2027)</strong></p>
                  <p className="text-slate-400">Disciple has synchronized access to Sabbath-to-Friday readings, EGW Notes, and weekly broadcast panels. Last active on platform: {new Date(drawerUser.lastActive).toLocaleDateString()}.</p>
                </div>
              )}

              {inspectorTab === "recall" && (
                <div className="p-5 rounded-xl bg-[#11192B] border border-[#243656] space-y-2 text-xs">
                  <h3 className="text-sm font-bold text-white">Active Recall & Spaced Repetition</h3>
                  <div className="text-2xl font-bold text-emerald-400">{drawerUser.studyProgress ?? 0}% Retention Mastery</div>
                  <p className="text-slate-400">Tracks Verbatim Recall completions, 7-Day Retention Chart logs, and Spaced Repetition Memory Vault schedules.</p>
                </div>
              )}

              {inspectorTab === "tracks" && (
                <div className="p-5 rounded-xl bg-[#11192B] border border-[#243656] space-y-2 text-xs">
                  <h3 className="text-sm font-bold text-white">28 Fundamentals Tracks & Cloud Notebook</h3>
                  <p className="text-slate-300">Subscription Tier: <strong className="text-[#F3CF65]">{drawerUser.tier}</strong></p>
                  <p className="text-slate-400">Cloud Notebook & Discipleship Vault folders are synchronized via Supabase for {drawerUser.email}.</p>
                </div>
              )}

              {inspectorTab === "email" && (
                <form onSubmit={handleSendDirectEmail} className="space-y-3 max-w-2xl">
                  <div className="p-3 rounded-xl bg-[#11192B] border border-[#243656] text-xs text-slate-300">
                    Sending direct email to <strong className="text-[#F3CF65]">{drawerUser.name}</strong> ({drawerUser.email}) via STBA Ministry Brevo Mailer.
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Subject</label>
                    <input
                      type="text"
                      required
                      value={directEmailSubject}
                      onChange={(e) => setDirectEmailSubject(e.target.value)}
                      placeholder="Subject line..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Message</label>
                    <textarea
                      rows={7}
                      required
                      value={directEmailBody}
                      onChange={(e) => setDirectEmailBody(e.target.value)}
                      placeholder={`Hi ${(drawerUser.name || "Friend").split(" ")[0]},\n\nWrite your personal message here...`}
                      className="w-full p-3.5 rounded-xl bg-[#11192B] border border-[#2B3E63] text-xs text-white focus:border-[#F3CF65] outline-none resize-y"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sendingDirectEmail}
                    className="px-5 py-2.5 rounded-xl bg-[#F3CF65] hover:bg-[#e5be4b] text-[#11192B] font-bold text-xs cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                  >
                    <Mail className="w-4 h-4" />
                    <span>{sendingDirectEmail ? "Sending Email..." : `Send Email to ${drawerUser.email}`}</span>
                  </button>
                </form>
              )}
            </div>

            {/* Footer Quick Actions */}
            <div className="p-4 sm:p-5 border-t border-[#243656] bg-[#15223B] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => runUserAction("resend_code", drawerUser.email)}
                  className="px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/40 text-xs font-semibold cursor-pointer"
                >
                  Resend Verification
                </button>
                <button
                  type="button"
                  onClick={() => runUserAction("revoke_access", drawerUser.email)}
                  className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer"
                >
                  Revoke / Suspend
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerUser(null);
                  setInspectorTab("overview");
                }}
                className="px-4 py-2 rounded-xl bg-[#243656] hover:bg-[#2f4670] text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
