/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useRef } from "react";

/**
 * Zero-asset Web Audio API synthesizer + gentle haptic pulses for the
 * 3D Voice Cube Recall prism rotations and hands-free voice triggers.
 */
export function useCardSoundEffects() {
  const ctxRef = useRef<AudioContext | null>(null);

  const getCtx = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    try {
      if (!ctxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) ctxRef.current = new AudioCtx();
      }
      if (ctxRef.current && ctxRef.current.state === "suspended") {
        ctxRef.current.resume().catch(() => {});
      }
      return ctxRef.current;
    } catch {
      return null;
    }
  }, []);

  const triggerHaptic = useCallback((durationMs = 12) => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(durationMs);
      }
    } catch {}
  }, []);

  /** Soft crystalline prism turn sound + 12ms haptic pulse on swipe/rotation start */
  const playCubeTurn = useCallback(
    (axis: "x" | "y" = "y", direction: 1 | -1 = 1) => {
      triggerHaptic(12);
      const ctx = getCtx();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        const overGain = ctx.createGain();

        const baseFreq = axis === "y" ? (direction > 0 ? 392 : 349.23) : direction > 0 ? 440 : 329.63;
        const endFreq = baseFreq * (direction > 0 ? 1.24 : 0.88);

        osc.type = "sine";
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.14);

        overtone.type = "triangle";
        overtone.frequency.setValueAtTime(baseFreq * 2, now);
        overtone.frequency.exponentialRampToValueAtTime(endFreq * 2, now + 0.14);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.26, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

        overGain.gain.setValueAtTime(0.0001, now);
        overGain.gain.linearRampToValueAtTime(0.11, now + 0.012);
        overGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

        osc.connect(gain);
        overtone.connect(overGain);
        gain.connect(ctx.destination);
        overGain.connect(ctx.destination);

        osc.start(now);
        overtone.start(now);
        osc.stop(now + 0.2);
        overtone.stop(now + 0.18);
      } catch {}
    },
    [getCtx, triggerHaptic]
  );

  /** Warm ascending chime when Voice Cube Recall listening starts */
  const playVoiceStart = useCallback(() => {
    triggerHaptic(12);
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [523.25, 659.25].forEach((freq, i) => {
        const t = now + i * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.28, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.25);
      });
    } catch {}
  }, [getCtx, triggerHaptic]);

  /** Gentle descending confirmation tone when Voice Cube Recall stops */
  const playVoiceStop = useCallback(() => {
    triggerHaptic(10);
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [659.25, 493.88].forEach((freq, i) => {
        const t = now + i * 0.06;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.24, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.23);
      });
    } catch {}
  }, [getCtx, triggerHaptic]);

  return {
    playCubeTurn,
    playVoiceStart,
    playVoiceStop,
    triggerHaptic,
  };
}
