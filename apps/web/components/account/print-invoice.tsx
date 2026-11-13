"use client";
export function PrintInvoice() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-md bg-primary px-5 py-3 text-sm font-semibold text-white print:hidden"
    >
      Print invoice
    </button>
  );
}
