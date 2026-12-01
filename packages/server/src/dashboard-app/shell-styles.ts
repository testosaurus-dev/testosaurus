export const shellStyles = `
select { appearance: none; -webkit-appearance: none; padding: 8px 30px 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M4 6l4 4 4-4' stroke='%23a1a1aa' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 10px center; background-size: 14px; color: var(--text); cursor: pointer; color-scheme: inherit; transition: border-color .12s ease; }
select:hover { border-color: var(--line-strong); }
input[type="text"], input[type="url"], input[type="email"], input[type="number"], input[type="password"], input[type="search"], input[type="date"], input:not([type]) { padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--text); font-size: 13px; font-family: inherit; transition: border-color .12s ease; }
textarea { padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--text); transition: border-color .12s ease; }
input[type="text"]:hover, input[type="url"]:hover, input[type="email"]:hover, input[type="number"]:hover, input[type="password"]:hover, input[type="search"]:hover, input[type="date"]:hover, input:not([type]):hover, textarea:hover { border-color: var(--line-strong); }
option { background: var(--raised); color: var(--text); }
.chip { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; }
.btn-small { padding: 6px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--text); font-size: 12px; cursor: pointer; transition: border-color .12s ease; }
.btn-small:hover { border-color: var(--field-line); }
.btn-small:disabled { opacity: .4; cursor: not-allowed; }
.btn-small.danger { color: var(--text-muted); border-color: var(--line); }
.btn-small.danger:hover { background: var(--danger-soft); border-color: var(--danger-line); }
.btn-link { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 12px; margin-left: 8px; padding: 0; }
.btn-link:hover { text-decoration: underline; color: var(--text); }
.error { color: var(--sev-critical); font-size: 13px; min-height: 18px; }
.success { color: var(--primary); font-size: 13px; min-height: 18px; }
.panel.section-card { padding: 20px; }
.panel.section-card > h3 { font-size: 14px; color: var(--text); font-weight: 600; margin: 0 0 4px; }
.section-desc { font-size: 12px; color: var(--text-faint); margin: 0 0 14px; }
.form-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; }
.form-row:last-of-type { margin-bottom: 0; }
.form-row input { flex: 1; min-width: 170px; width: auto; }
.status-line { display: block; margin-top: 8px; min-height: 0; }
.project-actions { display: flex; gap: 8px; margin-bottom: 8px; }
.toggle-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-muted); margin-bottom: 8px; cursor: pointer; }
.muted { color: var(--text-faint); font-size: 12px; }
.panel { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 16px; position: relative; transition: border-color .12s ease; }
.panel:hover { border-color: var(--line-strong); }
.panel h3 { margin: 0 0 12px; font-size: 14px; color: var(--text-muted); }
.stat-big { font-size: 28px; margin: 0 0 4px; font-weight: 600; }
.resource-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
@media (max-width: 640px) {
  .btn-small { padding: 10px 16px; font-size: 13px; }
  .resource-head { gap: 6px; }
}
.muted-accent { color: var(--primary); font-size: 13px; margin: 4px 0 8px; }
.balance-strip { display: flex; align-items: center; gap: 12px; padding: 8px 20px; font-size: 13px; color: var(--text); background: var(--raised); border-bottom: 1px solid var(--line); }
.balance-strip .balance-strip-icon { flex: 0 0 auto; font-size: 13px; line-height: 1; }
.balance-strip .balance-strip-text { flex: 1; }
.balance-strip.empty { background: var(--danger-soft); }
.btn-small.accent { background: var(--primary); border-color: var(--primary); color: var(--primary-ink); font-weight: 600; }
.btn-small.accent:disabled { opacity: .5; }
.invite-card { max-width: 520px; margin: 48px auto; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); display: flex; flex-direction: column; gap: 12px; }
.invite-card h2 { margin: 0; font-size: 18px; }
.invite-card p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--text-muted); }
.invite-warning { color: var(--text); background: var(--raised); border: 1px solid var(--field-line); border-radius: 6px; padding: 8px 10px; }
.invite-error { color: var(--danger); }
.invite-actions { display: flex; align-items: center; gap: 12px; }
.billing-block { padding: 14px 0; border-bottom: 1px solid var(--line); }
.billing-block:last-of-type { border-bottom: none; padding-bottom: 4px; }
.billing-block h4 { margin: 0 0 8px; font-size: 12px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--text-faint); }
.balance-strip { padding: 9px 32px; font-size: 12px; }
.balance-strip-text { min-width: 0; overflow-wrap: anywhere; }
.btn-small { border-radius: 7px; font-size: 12px; font-weight: 550; padding: 7px 12px; }
.btn-small.primary { background: var(--primary); color: var(--primary-ink); border-color: var(--primary); }
.btn-small.primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.btn-small:disabled { opacity: .55; }
.invite-card { background: var(--surface); }
@media (max-width: 640px) {
  .balance-strip { padding-inline: 16px; flex-wrap: wrap; gap: 6px; }
  .balance-strip .btn-small { padding: 5px 8px; }
  .btn-small { min-height: 36px; padding: 8px 12px; }
  .invite-card { margin: 16px 0; padding: 20px; }
}
`;
