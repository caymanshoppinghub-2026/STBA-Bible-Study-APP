import React, { useEffect, useRef, useState } from "react";
import { ShieldCheck, Lock, RefreshCw, AlertCircle, CreditCard } from "lucide-react";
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
  const sdkKey = `${clientId}:card-fields`;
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
    )}&components=buttons,card-fields&currency=USD&intent=capture&enable-funding=card`;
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
  fullName = "",
  email = "",
  onSuccess,
  onError
}) => {
  const buttonsRef = useRef<HTMLDivElement>(null);
  const numberRef = useRef<HTMLDivElement>(null);
  const expiryRef = useRef<HTMLDivElement>(null);
  const cvvRef = useRef<HTMLDivElement>(null);
  const cardFieldsInstanceRef = useRef<any>(null);

  const [loading, setLoading] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [cardFieldsEligible, setCardFieldsEligible] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const fullNameRef = useRef(fullName);
  const emailRef = useRef(email);
  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;
  fullNameRef.current = fullName;
  emailRef.current = email;

  const tierLabel = tier === "leader" ? "Leader Tier" : "Scholar Tier";
  const priceLabel =
    tier === "leader"
      ? billingCycle === "annual"
        ? "$139.00 / yr"
        : "$14.99 / mo"
      : billingCycle === "annual"
        ? "$79.00 / yr"
        : "$7.99 / mo";

  const createOrderOnServer = async () => {
    setError(null);
    const res = await apiFetch("/api/paypal/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tier,
        billingCycle,
        fullName: fullNameRef.current.trim(),
        email: emailRef.current.trim()
      })
    });
    const data = await res.json();
    if (!res.ok || !data?.orderId) {
      const msg = data?.error || "Could not create PayPal order.";
      setError(msg);
      onErrorRef.current?.(msg);
      throw new Error(msg);
    }
    return data.orderId;
  };

  const captureOrderOnServer = async (orderId: string) => {
    setCapturing(true);
    setError(null);
    try {
      const res = await apiFetch("/api/paypal/capture-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, tier, billingCycle })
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
  };

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      setLoading(true);
      setError(null);
      setCardFieldsEligible(false);
      cardFieldsInstanceRef.current = null;

      try {
        const cfgRes = await apiFetch("/api/paypal/config");
        const cfg = await cfgRes.json();
        if (!cfgRes.ok || !cfg?.enabled || !cfg?.clientId) {
          throw new Error("PayPal checkout is not configured yet.");
        }
        if (cancelled) return;

        const paypal = await loadPayPalSdk(cfg.clientId);
        if (cancelled) return;

        // 1. Try mounting inline PayPal Hosted CardFields (zero popup for Credit/Debit Cards)
        if (paypal.CardFields) {
          const cf = paypal.CardFields({
            createOrder: createOrderOnServer,
            onApprove: async (data: { orderID: string }) => {
              await captureOrderOnServer(data.orderID);
            },
            onError: (err: any) => {
              const msg = err?.message || "Please check your card details and try again.";
              setError(msg);
              onErrorRef.current?.(msg);
            },
            style: {
              input: {
                "font-size": "14px",
                "font-family": "Lato, sans-serif",
                color: "#F5F5F4",
                padding: "10px 12px"
              },
              ".invalid": {
                color: "#FDA4AF"
              }
            }
          });

          if (cf.isEligible && cf.isEligible()) {
            setCardFieldsEligible(true);
            cardFieldsInstanceRef.current = cf;
            if (numberRef.current) {
              numberRef.current.innerHTML = "";
              await cf.NumberField().render(numberRef.current);
            }
            if (expiryRef.current) {
              expiryRef.current.innerHTML = "";
              await cf.ExpiryField().render(expiryRef.current);
            }
            if (cvvRef.current) {
              cvvRef.current.innerHTML = "";
              await cf.CVVField().render(cvvRef.current);
            }
          }
        }

        // 2. Render PayPal Button (or PayPal + Card fallback if CardFields is not yet enabled on account)
        if (buttonsRef.current) {
          buttonsRef.current.innerHTML = "";
          const buttons = paypal.Buttons({
            style: {
              layout: "vertical",
              color: "gold",
              shape: "pill",
              label: "pay",
              height: 44
            },
            createOrder: createOrderOnServer,
            onApprove: async (data: { orderID: string }) => {
              await captureOrderOnServer(data.orderID);
            },
            onCancel: () => {
              setError("Checkout cancelled. You can complete payment whenever you're ready.");
            },
            onError: (err: any) => {
              const msg = err?.message || "PayPal checkout encountered an error. Please retry.";
              setError(msg);
              onErrorRef.current?.(msg);
            }
          });
          if (!buttons.isEligible || buttons.isEligible()) {
            await buttons.render(buttonsRef.current);
          }
        }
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
  }, [tier, billingCycle]);

  const handleInlineCardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardFieldsInstanceRef.current || capturing) return;
    setError(null);
    setCapturing(true);
    try {
      await cardFieldsInstanceRef.current.submit({
        cardholderName: fullNameRef.current.trim() || undefined
      });
    } catch (err: any) {
      setCapturing(false);
      const msg = err?.message || "Please verify your card number, expiration, and CVV.";
      setError(msg);
      onErrorRef.current?.(msg);
    }
  };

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
              </div>
              <p className="text-xs text-blue-200/80 truncate">
                {tierLabel} • {billingCycle === "annual" ? "Annual Plan" : "Monthly Plan"}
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

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs sm:text-sm">
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {(loading || capturing) && (
          <div className="flex items-center justify-center gap-2.5 py-4 rounded-xl bg-[#041336]/80 border border-[#C9973A]/25 text-blue-100 text-xs">
            <RefreshCw className="w-4 h-4 animate-spin text-[#DFC57B]" />
            <span>
              {capturing
                ? "Completing your purchase securely..."
                : "Loading encrypted inline checkout..."}
            </span>
          </div>
        )}

        {/* Inline Hosted Credit / Debit Card Fields (Zero Popup!) */}
        <form
          onSubmit={handleInlineCardSubmit}
          className={cardFieldsEligible ? "space-y-3" : "hidden"}
        >
          <div className="flex items-center gap-2 text-xs text-[#DFC57B] font-semibold">
            <CreditCard className="w-4 h-4" />
            <span>Credit or Debit Card (Inline — No Popup)</span>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-200/80 mb-1">
              Card Number
            </label>
            <div
              ref={numberRef}
              className="min-h-[44px] rounded-xl bg-[#041336] border border-[#C9973A]/40 focus-within:border-[#F3CF65] overflow-hidden"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-200/80 mb-1">
                Expiration (MM/YY)
              </label>
              <div
                ref={expiryRef}
                className="min-h-[44px] rounded-xl bg-[#041336] border border-[#C9973A]/40 focus-within:border-[#F3CF65] overflow-hidden"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-200/80 mb-1">
                CVV
              </label>
              <div
                ref={cvvRef}
                className="min-h-[44px] rounded-xl bg-[#041336] border border-[#C9973A]/40 focus-within:border-[#F3CF65] overflow-hidden"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || capturing}
            className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#C9973A] via-[#DFC57B] to-[#C9973A] text-[#041336] font-extrabold text-sm uppercase tracking-wider shadow-[0_10px_28px_rgba(201,151,58,0.35)] hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
          >
            {capturing ? "Processing Purchase..." : `Purchase & Activate (${priceLabel})`}
          </button>

          <div className="flex items-center gap-3 py-1">
            <div className="h-px flex-1 bg-[#C9973A]/20" />
            <span className="text-[10px] uppercase tracking-widest text-blue-200/60 font-bold">
              Or Express Checkout
            </span>
            <div className="h-px flex-1 bg-[#C9973A]/20" />
          </div>
        </form>

        {/* PayPal Express / Fallback Button Container */}
        <div
          ref={buttonsRef}
          className={`rounded-xl bg-[#041336]/90 border border-[#C9973A]/30 p-3 shadow-inner transition-opacity ${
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
            Verified Server Checkout
          </span>
        </div>
      </div>
    </div>
  );
};

export default PayPalCheckoutPanel;
