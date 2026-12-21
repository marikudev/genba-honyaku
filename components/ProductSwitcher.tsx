"use client";

import Link from "next/link";
import { useState } from "react";

import { ja } from "@/lib/i18n/ja";
import type { ProductId } from "@/lib/models";

// Product switcher: the current product's name opens a menu
// of the three products, so the operator can move between
// them from a product screen — the product screens had no
// navigation of their own, and the only way across was back
// through the product home. The menu carries no marks: the
// title itself already says which product the operator is
// on, so every entry is a plain link.
//
// The default "bar" variant is the existing top-bar title
// used by Kyouiku and the session screens; it must not
// change while Chourei moves first. The "sidebar" variant is
// the compact white-palette dropdown that sits beside the
// Genba wordmark in the Chourei sidebar header (Tahap C1).
// The product order is 朝礼・教育・面談 everywhere — Malik
// corrected this on 2026-12-17; an earlier sidebar-only
// order (朝礼・面談・教育) was wrong and is gone.
// Menu entries carry the Workspace suffix (Malik
// 2026-12-18): 朝礼 Workspace, 教育 Workspace, 面談
// Workspace. The button itself keeps the short name so
// the sidebar header fits at 320px.

const PRODUCTS: ReadonlyArray<{
  id: ProductId;
  name: string;
  href: string;
}> = [
  { id: "chourei", name: ja.appTitle, href: "/chourei" },
  { id: "kyouiku", name: ja.kyouikuName, href: "/kyouiku" },
  { id: "mendan", name: ja.mendanName, href: "/mendan" },
];

export function ProductSwitcher({
  current,
  variant = "bar",
}: {
  current: ProductId;
  variant?: "bar" | "sidebar";
}) {
  const [open, setOpen] = useState(false);
  const currentName = PRODUCTS.find(
    (product) => product.id === current,
  )?.name;
  const sidebar = variant === "sidebar";
  return (
    <div
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
        }
      }}
    >
      {/* Hidden prefetch links: menu items render only on
          open, too late for Link prefetch; these warm the
          other workspaces while idle (Malik 2026-12-20). */}
      <span aria-hidden="true" className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0">
        {PRODUCTS.filter((product) => product.id !== current).map(
          (product) => (
            <Link key={product.id} href={product.href} tabIndex={-1} prefetch>
              {product.name}
            </Link>
          ),
        )}
      </span>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
        }}
        className={
          sidebar
            ? "flex min-h-10 items-center rounded-sm bg-white px-3 text-sm font-medium whitespace-nowrap text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
            : "flex min-h-10 items-center rounded px-1 text-lg font-extrabold whitespace-nowrap text-ink hover:bg-paper"
        }
      >
        {currentName}
        {sidebar ? (
          <svg
            viewBox="0 0 24 24"
            className="ml-2 h-4 w-4 shrink-0"
            aria-hidden="true"
          >
            <path
              d="M6 9l6 6 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
      </button>
      {open ? (
        <>
          {/* Click-away backdrop, the same close pattern the
              download menu uses. */}
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => {
              setOpen(false);
            }}
          />
          <div
            role="menu"
            className={
              sidebar
                ? "absolute top-full left-0 z-20 mt-1 w-44 rounded-md bg-white py-1 shadow-[0_8px_24px_rgb(89_89_89/0.12),0_0_0_1px_#ECECEC]"
                : "absolute top-full left-0 z-20 mt-1 w-44 rounded-xl border border-mist bg-white py-1 shadow-lg"
            }
          >
            {PRODUCTS.map((product) => (
              <Link
                key={product.id}
                role="menuitem"
                href={product.href}
                className={
                  sidebar
                    ? "block px-3 py-2 text-sm whitespace-nowrap text-[#6B6B6B] hover:bg-[#F6F6F6]"
                    : "block px-3 py-2 text-sm whitespace-nowrap text-ink hover:bg-paper"
                }
              >
                {product.name} Workspace
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
