"use client";

import { motion, useReducedMotion } from "framer-motion";

/**
 * The stamp: pressed, not bounced. Scale 1.14 → 1 with a slight rotation and
 * an ink-opacity fade, guarded by prefers-reduced-motion.
 */
export function Stamp({
  label,
  sub,
  tone = "green",
  className = "",
}: {
  label: string;
  sub?: string;
  tone?: "green" | "red";
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ink = tone === "red" ? "border-stamp text-stamp" : "border-green-700 text-green-700";

  return (
    <motion.div
      initial={reduce ? { opacity: 1 } : { scale: 1.14, opacity: 0, rotate: -9 }}
      animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1, rotate: -6 }}
      transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 17, mass: 0.7 }}
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <div className={`relative inline-block border-[3px] px-5 py-2.5 ${ink}`}>
        <span className={`absolute inset-[3px] border ${tone === "red" ? "border-stamp/45" : "border-green-700/45"}`} />
        <span className="block font-serif text-xl font-bold uppercase leading-none tracking-[0.16em]">
          {label}
        </span>
        {sub && (
          <span className={`caption caption-eth mt-1.5 block ${tone === "red" ? "text-stamp/85" : "text-green-700/85"}`}>
            {sub}
          </span>
        )}
      </div>
    </motion.div>
  );
}
