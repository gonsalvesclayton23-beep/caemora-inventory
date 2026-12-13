import { isVariantCode, VARIANT_BADGE } from '@/lib/variants';

/** PRD-27: a CAE ID; a variant's (CAE-00001-A) is shown in amber so it stands out. */
export function CaeCode({ code, className = '' }: { code: string | null | undefined; className?: string }) {
  if (!code) return <span className={`tabular-nums text-xs text-slate-500 ${className}`}>—</span>;
  return isVariantCode(code)
    ? <span className={`whitespace-nowrap tabular-nums ${VARIANT_BADGE} ${className}`} title="Variant">{code}</span>
    : <span className={`tabular-nums text-xs text-slate-500 ${className}`}>{code}</span>;
}
