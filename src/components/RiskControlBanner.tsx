import React from "react";
import { AlertTriangle, LogIn, ShieldAlert, X } from "lucide-react";
import type { AlertState } from "../types/api";

interface RiskControlBannerProps {
  alert: AlertState | undefined;
  onRelogin: () => void;
  onDismiss: () => void;
}

export const RiskControlBanner: React.FC<RiskControlBannerProps> = ({
  alert,
  onRelogin,
  onDismiss,
}) => {
  if (!alert || alert.kind === "none" || !alert.message) return null;

  const isRisk = alert.kind === "risk_control";
  return (
    <div
      className={`px-5 py-2.5 flex items-center justify-between gap-3 text-xs border-b ${
        isRisk
          ? "bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200"
          : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200"
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isRisk ? (
          <ShieldAlert className="w-4 h-4 shrink-0" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0" />
        )}
        <span className="truncate font-medium">{alert.message}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onRelogin}
          className="px-2.5 py-1 rounded-lg bg-xhs-500 hover:bg-xhs-600 text-white font-medium flex items-center gap-1"
        >
          <LogIn className="w-3.5 h-3.5" /> 重新扫码登录
        </button>
        <button onClick={onDismiss} className="p-1 rounded hover:bg-black/10">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
