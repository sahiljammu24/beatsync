import Link from "next/link";
import type { ReactNode } from "react";

export const LegalPage = ({ title, updated, children }: { title: string; updated: string; children: ReactNode }) => (
  <main className="mx-auto max-w-2xl px-5 py-10 leading-relaxed text-neutral-300 [&_a]:text-primary-400 [&_a]:underline [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-medium [&_h2]:text-white [&_li]:mt-2 [&_p]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
    <Link href="/">PlayTogether</Link>
    <h1 className="mt-6 text-3xl font-semibold text-white">{title}</h1>
    <p className="text-sm text-neutral-400">Last updated: {updated}</p>
    {children}
  </main>
);
