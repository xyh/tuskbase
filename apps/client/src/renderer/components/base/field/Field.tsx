import type { ReactNode } from 'react';
export function Field({ label, children, labelClassName }: { label: ReactNode; children: ReactNode; labelClassName?: string }) {
    return (
        <label className="flex min-w-0 flex-col gap-1.5 text-xs text-muted">
            <span className={labelClassName}>{label}</span>
            {children}
        </label>
    );
}
