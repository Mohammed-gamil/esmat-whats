'use client';

import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';

export const SPRING_PRIMARY = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 28,
  mass: 0.8,
};

export const SPRING_ACCORDION = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 30,
  mass: 1,
};

/**
 * Geometric Quart pixel-grid emblem with signature #1D63FF blue squares.
 */
export function QuartLogoMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="3" width="6" height="6" rx="1.2" fill="currentColor" />
      <rect x="11" y="3" width="4" height="4" rx="1" fill="#1D63FF" />
      <rect x="17" y="3" width="4" height="4" rx="1" fill="#1D63FF" fillOpacity="0.45" />
      <rect x="3" y="11" width="6" height="6" rx="1.2" fill="currentColor" fillOpacity="0.85" />
      <rect x="11" y="11" width="6" height="6" rx="1.2" fill="currentColor" />
      <rect x="17" y="17" width="4" height="4" rx="1" fill="#1D63FF" />
    </svg>
  );
}

/**
 * Subtle 3-pixel #1D63FF corner accent used inside active nav pill and primary CTA.
 */
export function QuartPixelAccent({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-grid grid-cols-2 gap-[2px] shrink-0 ${className}`} aria-hidden="true">
      <span className="w-[3px] h-[3px] rounded-[0.5px] bg-[#1D63FF]" />
      <span className="w-[3px] h-[3px] rounded-[0.5px] bg-[#1D63FF] opacity-60" />
      <span className="w-[3px] h-[3px] rounded-[0.5px] bg-transparent" />
      <span className="w-[3px] h-[3px] rounded-[0.5px] bg-[#1D63FF]" />
    </span>
  );
}

/**
 * Smooth spring-driven accordion container respecting prefers-reduced-motion.
 */
export function SmoothAccordion({
  open,
  children,
  className = '',
}: {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return open ? <div className={className}>{children}</div> : null;
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={SPRING_ACCORDION}
          className={`overflow-hidden ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
