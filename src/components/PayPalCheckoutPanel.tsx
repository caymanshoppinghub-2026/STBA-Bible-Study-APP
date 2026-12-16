import React, { useEffect, useRef, useState } from "react";
import { ShieldCheck, Lock, RefreshCw, AlertCircle, CreditCard } from "lucide-react";
import { apiFetch } from "../lib/apiFetch";

export interface PayPalCaptureResult {
  success: boolean;
  status: string;
  orderId: string;
  captureId: string;
  amount: string | null;
  currency: string;
  payerEmail: string | null;
  env: "sandbox" | "live";
}

interface PayPalCheckoutPanelProps {
  tier: "scholar" | "leader";
  billingCycle: "monthly" | "annual";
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
let loadedClientId: string | null = null;

function loadPayPalSdk(clientId: string): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser required"));
  if (window.paypal && loadedClientId === clientId) {
    return Promise.resolve(window.paypal);
  }
  if (sdkLoadPromise && loadedClientId === clientId) {
    return sdkLoadPromise;
  }

  loadedClientId = clientId;
  sdkLoadPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById("stba-paypal-sdk");
    if (existing) existing.remove();

    const script = document.createElement("script");
    script.id = "stba-paypal-sdk";
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(
      clientId
    )}&currency=USD&intent=capture&enable-funding=card`;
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
            shape: "rect",
            label: "pay",
            height: 46
          },
          createOrder: async () => {
            setError(null);
            const res = await apiFetch("/api/paypal/create-order", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tier, billingCycle, email })
            });
            const data = await res.json();
            if (!res.ok || !data?.orderId) {
              const msg = data?.error || "Could not start PayPal order.";
              setError(msg);
              onErrorRef.current?.(msg);
              throw new Error(msg);
            }
            return data.orderId;
          },
          onApprove: async (data: { orderID: string }) => {
            setCapturing(true);
            setError(null);
            try {
              const res = await apiFetch("/api/paypal/capture-order", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  orderId: data.orderID,
                  tier,
                  billingCycle
                })
              });
              const captureData = await res.json();
              if (!res.ok || !captureData?.success) {
                throw new Error(captureData?.error || "Payment verification failed.");
              }
              onSuccessRef.current(captureData);
            } catch (err: any) {
              const msg = err?.message || "Payment capture failed.";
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
  }, [tier, billingCycle, email]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
          <CreditCard className="w-4 h-4 text-[#DFC57B]" />
          <span>Pay with PayPal or any Debit / Credit Card (no PayPal account required)</span>
        </div>
        {envMode === "sandbox" && (
          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-[10px] font-bold uppercase tracking-wider">
            Sandbox Test Mode
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {(loading || capturing) && (
        <div className="flex items-center justify-center gap-2.5 py-6 rounded-xl bg-[#061224]/70 border border-white/10 text-slate-300 text-xs font-mono">
          <RefreshCw className="w-4 h-4 animate-spin text-[#DFC57B]" />
          <span>{capturing ? "Verifying payment with PayPal..." : "Loading secure PayPal & Card checkout..."}</span>
        </div>
      )}

      <div
        ref={containerRef}
        className={`rounded-2xl bg-white p-3.5 sm:p-4 shadow-inner transition-opacity ${
          loading || capturing ? "opacity-40 pointer-events-none" : "opacity-100"
        }`}
      />

      <div className="flex items-center justify-center gap-4 text-[11px] text-slate-400 pt-1">
        <span className="inline-flex items-center gap-1">
          <Lock className="w-3.5 h-3.5 text-[#DFC57B]" />
          256-bit TLS Encrypted
        </span>
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          Verified Server Capture
        </span>
      </div>
    </div>
  );
};

export default PayPalCheckoutPanel;
