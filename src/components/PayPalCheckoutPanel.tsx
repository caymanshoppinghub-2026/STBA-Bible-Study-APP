import React, { useEffect, useRef, useState } from "react";
import { ShieldCheck, Lock, RefreshCw, AlertCircle, CreditCard, Sparkles } from "lucide-react";
import { apiFetch } from "../lib/apiFetch";
import { STBA_LOGO_URL } from "../assets/branding";

export interface PayPalCaptureResult {
  success: boolean;
  status: string;
  orderId: string;
  captureId: string;
  subscriptionId?: string;
  amount: string | null;
  currency: string;
  payerEmail: string | null;
  env: "sandbox" | "live";
}

interface PayPalCheckoutPanelProps {
  tier: "scholar" | "leader";
  billingCycle: "monthly" | "annual";
  fullName?: string;
  email?: string;
  onSuccess: (result: PayPalCaptureResult) => void;
  onError?: (message: string) => void;
}

declare global {
  interface Window {
    paypal?: any;
  }
}

let sdkLoadPromise: Promise<any> | null = null;
let loadedSdkKey: string | null = null;

function loadPayPalSdk(clientId: string): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser required"));
  const sdkKey = `${clientId}:subscription`;
  if (window.paypal && loadedSdkKey === sdkKey) {
    return Promise.resolve(window.paypal);
  }
  if (sdkLoadPromise && loadedSdkKey === sdkKey) {
    return sdkLoadPromise;
  }

  loadedSdkKey = sdkKey;
  sdkLoadPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById("stba-paypal-sdk");
    if (existing) existing.remove();

    const script = document.createElement("script");
    script.id = "stba-paypal-sdk";
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(
      clientId
    )}&currency=USD&vault=true&intent=subscription&enable-funding=card`;
    script.async = true;
    script.onload = () => {
      if (window.paypal) resolve(window.paypal);
      else reject(new Error("PayPal SDK failed to initialize."));
    };
    script.onerror = () => {
      sdkLoadPromise = null;
      reject(new Error("Unable to load PayPal Checkout SDK. Check your internet connection."));
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

export const PayPalCheckoutPanel: React.FC<PayPalCheckoutPanelProps> = ({
  tier,
  billingCycle,
  fullName,
  email,
  onSuccess,
  onError
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [envMode, setEnvMode] = useState<"sandbox" | "live">("sandbox");

  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;

  const tierLabel = tier === "leader" ? "Leader Tier" : "Scholar Tier";
  const priceLabel =
    tier === "leader"
      ? billingCycle === "annual"
        ? "$139.00 / yr"
        : "$14.99 / mo"
      : billingCycle === "annual"
        ? "$79.00 / yr"
        : "$7.99 / mo";

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        const cfgRes = await apiFetch("/api/paypal/config");
        const cfg = await cfgRes.json();
        if (!cfgRes.ok || !cfg?.enabled || !cfg?.clientId) {
          throw new Error("PayPal checkout is not configured yet.");
        }
        if (cancelled) return;
        setEnvMode(cfg.env === "live" ? "live" : "sandbox");

        const paypal = await loadPayPalSdk(cfg.clientId);
        if (cancelled || !containerRef.current) return;

        containerRef.current.innerHTML = "";
        const buttons = paypal.Buttons({
          style: {
            layout: "vertical",
            color: "gold",
            shape: "pill",
            label: "subscribe",
            height: 46
          },
          createSubscription: async (_data: any, actions: any) => {
            setError(null);
            const res = await apiFetch("/api/paypal/create-subscription", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tier, billingCycle, fullName, email })
            });
            const data = await res.json();
            if (!res.ok || !data?.planId) {
              const msg = data?.error || "Could not prepare PayPal subscription.";
              setError(msg);
              onErrorRef.current?.(msg);
              throw new Error(msg);
            }
            const subPayload: Record<string, any> = {
              plan_id: data.planId,
              application_context: {
                brand_name: "Study To Be Approved™",
                locale: "en-US",
                shipping_preference: "NO_SHIPPING",
                user_action: "SUBSCRIBE_NOW"
              }
            };
            if (data.subscriber && (data.subscriber.email_address || data.subscriber.name)) {
              subPayload.subscriber = data.subscriber;
            }
            return actions.subscription.create(subPayload);
          },
          onApprove: async (data: { subscriptionID?: string; orderID?: string }) => {
            setCapturing(true);
            setError(null);
            try {
              const subscriptionId = data.subscriptionID || data.orderID;
              const res = await apiFetch("/api/paypal/activate-subscription", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  subscriptionId,
                  tier,
                  billingCycle
                })
              });
              const captureData = await res.json();
              if (!res.ok || !captureData?.success) {
                throw new Error(captureData?.error || "Subscription verification failed.");
              }
              onSuccessRef.current(captureData);
            } catch (err: any) {
              const msg = err?.message || "Subscription activation failed.";
              setError(msg);
              onErrorRef.current?.(msg);
            } finally {
              setCapturing(false);
            }
          },
          onCancel: () => {
            setError("Checkout cancelled. Select PayPal or Debit/Credit Card below whenever you're ready.");
          },
          onError: (err: any) => {
            const msg = err?.message || "PayPal checkout encountered an error. Please retry.";
            setError(msg);
            onErrorRef.current?.(msg);
          }
        });

        if (buttons.isEligible && !buttons.isEligible()) {
          throw new Error("PayPal buttons are not eligible in this browser context.");
        }
        await buttons.render(containerRef.current);
      } catch (err: any) {
        if (!cancelled) {
          const msg = err?.message || "Unable to load PayPal checkout.";
          setError(msg);
          onErrorRef.current?.(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [tier, billingCycle, fullName, email]);

  return (
    <div
      className="relative rounded-2xl overflow-hidden border border-[#C9973A]/45 bg-gradient-to-br from-[#041336] via-[#081A44] to-[#05102B] shadow-[0_18px_45px_rgba(0,0,0,0.55)] font-lato text-stone-100"
      style={{ fontFamily: "'Lato', sans-serif" }}
    >
      {/* Top Gold Accent Bar */}
      <div className="h-1 w-full bg-gradient-to-r from-[#C9973A] via-[#F3CF65] to-[#C9973A]" />

      <div className="p-4 sm:p-5 space-y-4">
        {/* Branded Header with STBA Logo + Plan Summary */}
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#C9973A]/20">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={STBA_LOGO_URL}
              alt="Study To Be Approved™"
              className="w-10 h-10 rounded-full object-contain border border-[#DFC57B]/60 shadow-[0_0_14px_rgba(201,151,58,0.35)] shrink-0 bg-[#041336]"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm sm:text-base font-bold text-[#DFC57B] truncate">
                  Study To Be Approved™
                </span>
                {envMode === "sandbox" && (
                  <span className="px-2 py-0.5 rounded-full bg-[#C9973A]/15 border border-[#DFC57B]/40 text-[#F3CF65] text-[9px] font-bold uppercase tracking-wider shrink-0">
                    Sandbox
                  </span>
                )}
              </div>
              <p className="text-xs text-blue-200/80 truncate">
                {tierLabel} • {billingCycle === "annual" ? "Yearly Recurring" : "Monthly Recurring"}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="text-base sm:text-lg font-extrabold text-[#F3CF65] block leading-tight">
              {priceLabel}
            </span>
            <span className="text-[10px] text-blue-200/70">Cancel anytime</span>
          </div>
        </div>

        {/* Pre-filled Scholar Info Pill */}
        {(fullName || email) && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#041336]/80 border border-blue-400/20 text-xs text-blue-100">
            <span className="inline-flex items-center gap-1.5 text-[#DFC57B] font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Pre-filled for:
            </span>
            <span className="text-stone-200 truncate">
              {[fullName, email].filter(Boolean).join(" • ")}
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-blue-100/90">
          <CreditCard className="w-4 h-4 text-[#DFC57B] shrink-0" />
          <span>Pay securely with PayPal or any Debit / Credit Card (no PayPal account needed)</span>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs sm:text-sm">
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {(loading || capturing) && (
          <div className="flex items-center justify-center gap-2.5 py-5 rounded-xl bg-[#041336]/80 border border-[#C9973A]/25 text-blue-100 text-xs">
            <RefreshCw className="w-4 h-4 animate-spin text-[#DFC57B]" />
            <span>
              {capturing
                ? "Activating your recurring subscription with PayPal..."
                : "Loading secure PayPal & Card checkout..."}
            </span>
          </div>
        )}

        {/* Native Dark Blue & Gold Button Frame */}
        <div
          ref={containerRef}
          className={`rounded-xl bg-[#041336]/90 border border-[#C9973A]/30 p-3 sm:p-4 shadow-inner transition-opacity ${
            loading || capturing ? "opacity-40 pointer-events-none" : "opacity-100"
          }`}
        />

        <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-blue-200/75 pt-0.5">
          <span className="inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5 text-[#DFC57B]" />
            256-bit TLS Encrypted
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Verified Recurring Plan
          </span>
        </div>
      </div>
    </div>
  );
};

export default PayPalCheckoutPanel;
