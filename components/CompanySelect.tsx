/**
 * UI-08: a company is always chosen from a list of the companies, shown by name (Caemora Ltd, Goenche Ltd, ARC UK G Ltd…),
 * never typed. `all` adds a first "All companies" choice (filters); `choose` a "Choose…" one (forms that need a company).
 */
export function CompanySelect({ companies, name = 'company', defaultValue = '', all, choose, className = '', required, disabled, label = 'Company' }: {
  companies: { code: string; name: string }[]; name?: string; defaultValue?: string; all?: string; choose?: string;
  className?: string; required?: boolean; disabled?: boolean; label?: string;
}) {
  return (
    <select name={name} defaultValue={defaultValue} className={`input ${className}`} required={required} disabled={disabled} aria-label={label}>
      {all != null && <option value="">{all}</option>}
      {choose != null && <option value="">{choose}</option>}
      {companies.map((c) => <option key={c.code} value={c.code}>{companyOption(c)}</option>)}
    </select>
  );
}

/** UI-08: how a company reads in every list: its name (the code only when it has no name). */
export const companyOption = (c: { code: string; name?: string | null }) => c.name?.trim() || c.code;
