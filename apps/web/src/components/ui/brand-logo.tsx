import React from "react";

interface BrandLogoProps {
  size?: number;
  showText?: boolean;
  textClassName?: string;
}

export function BrandLogo({
  size = 34,
  showText = true,
  textClassName = "text-lg tracking-tight",
}: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 font-semibold text-slate-900">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="AgentSphere logo"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-xl object-cover shadow-xs"
      />
      {showText ? <span className={textClassName}>AgentSphere</span> : null}
    </span>
  );
}
