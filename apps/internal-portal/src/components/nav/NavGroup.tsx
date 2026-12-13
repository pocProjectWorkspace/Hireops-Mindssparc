"use client";

import { useEffect, useState } from "react";

import { cn } from "@/components/ui/cn";
import { useModuleFilter } from "@/components/TenantModulesProvider";
import { useCapabilities } from "@/components/CapabilitiesProvider";
import { navItemVisible, type NavItem, type PortalNavKey } from "./AppShell";

/**
 * Sidebar nav group (moved out of AppShell for C1-F10). A client component so
 * it can read the tenant's module entitlements from TenantModulesProvider and
 * the member's capabilities from CapabilitiesProvider (C2-F1), and drop items
 * whose module is switched off or that the member may not use — AppShell itself stays a server
 * component with plain props. A group left with no visible items renders
 * nothing (heading included).
 */
function NavItemLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
        active
          ? "bg-sidebar-active font-medium text-sidebar-active-fg"
          : "font-normal text-sidebar-fg-muted hover:bg-sidebar-elevated hover:text-sidebar-fg",
      )}
    >
      {active ? (
        <span
          aria-hidden
          className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-sidebar-accent"
        />
      ) : null}
      <span className={cn("shrink-0", active ? "text-sidebar-accent" : "text-current opacity-80")}>
        {item.icon}
      </span>
      {item.label}
    </a>
  );
}

/** Groups open by default; everything else starts collapsed until opened. */
const DEFAULT_OPEN_GROUPS = new Set(["Recruiting", "Requisitions", "Interview panel"]);

export function NavGroup({
  heading,
  items,
  active,
}: {
  heading?: string;
  items: NavItem[];
  active?: PortalNavKey;
}) {
  const moduleEnabled = useModuleFilter();
  // C2-F1: the member's capabilities decide what shows (no admin bypass).
  const held = useCapabilities();
  const visible = items.filter((item) => moduleEnabled(item.module) && navItemVisible(item, held));
  const containsActive = visible.some((i) => i.key === active);
  // Solenis feedback — an admin sees every group, which was overwhelming. Each
  // headed group collapses; only the everyday groups (and the one holding the
  // current page) start open, and each person's choice is remembered.
  const storageKey = heading ? `hireops.nav.open.${heading}` : null;
  const defaultOpen = !heading || DEFAULT_OPEN_GROUPS.has(heading) || containsActive;
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (!storageKey) return;
    const saved = window.localStorage.getItem(storageKey);
    if (saved !== null) setOpen(saved === "1" || containsActive);
  }, [storageKey, containsActive]);
  if (visible.length === 0) return null;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (storageKey) window.localStorage.setItem(storageKey, next ? "1" : "0");
  };
  return (
    <div className="px-3">
      {heading ? (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex w-full items-center justify-between rounded px-3 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-wider text-sidebar-fg-muted hover:text-sidebar-fg"
        >
          <span>{heading}</span>
          <span aria-hidden className={cn("transition-transform", open ? "rotate-90" : "")}>
            ›
          </span>
        </button>
      ) : null}
      {open ? (
        <nav className="flex flex-col gap-0.5">
          {visible.map((item) => (
            <NavItemLink key={item.key} item={item} active={active === item.key} />
          ))}
        </nav>
      ) : null}
    </div>
  );
}
