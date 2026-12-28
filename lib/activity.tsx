"use client";

// Session log shown in the ACTIVITY panel (this user's own actions).
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type LogStatus = "ok" | "pending" | "fail" | "info";
export type LogEntry = { id: string; text: string; href?: string; short?: string; tail?: string; status: LogStatus };

type Ctx = {
  logs: LogEntry[];
  add: (e: Omit<LogEntry, "id">) => string;
  patch: (id: string, p: Partial<LogEntry>) => void;
};

const ActivityCtx = createContext<Ctx | null>(null);

export function ActivityProvider({ children }: { children: ReactNode }) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const add = useCallback((e: Omit<LogEntry, "id">) => {
    const id = Math.random().toString(36).slice(2);
    setLogs((l) => [...l, { id, ...e }].slice(-10));
    return id;
  }, []);
  const patch = useCallback((id: string, p: Partial<LogEntry>) => {
    setLogs((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  }, []);
  return <ActivityCtx.Provider value={{ logs, add, patch }}>{children}</ActivityCtx.Provider>;
}

export function useActivity(): Ctx {
  const c = useContext(ActivityCtx);
  if (!c) throw new Error("useActivity outside ActivityProvider");
  return c;
}
