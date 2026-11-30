"use client";

import Link from "next/link";
import { useState } from "react";

import { ja } from "@/lib/i18n/ja";
import type { ProductId } from "@/lib/models";

// Product switcher: the current product's name at the left
// end of the context bar opens a menu of the three products,
// so the operator can move between them from a product
// screen — the product screens had no navigation of their
// own, and the only way across was back through the product
// home. The menu carries no marks: the title itself already
// says which product the operator is on, so every entry is
// a plain link.

const PRODUCTS: ReadonlyArray<{
  id: ProductId;
  name: string;
  href: string;
}> = [
  { id: "chourei", name: ja.appTitle, href: "/chourei" },
  { id: "kyouiku", name: ja.kyouikuName, href: "/kyouiku" },
  { id: "mendan", name: ja.mendanName, href: "/mendan" },
];

export function ProductSwitcher({ current }: { current: ProductId }) {
  const [open, setOpen] = useState(false);
  const currentName = PRODUCTS.find(
    (product) => product.id === current,
  )?.name;
  return (
    <div
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
        }}
        className="flex min-h-9 items-center rounded px-1 text-lg font-extrabold whitespace-nowrap text-ink hover:bg-paper"
      >
        {currentName}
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
            className="absolute left-0 top-full z-20 mt-1 w-40 rounded-xl border border-mist bg-white py-1 shadow-lg"
          >
            {PRODUCTS.map((product) => (
              <Link
                key={product.id}
                role="menuitem"
                href={product.href}
                className="block px-3 py-2 text-sm text-ink hover:bg-paper"
              >
                {product.name}
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
