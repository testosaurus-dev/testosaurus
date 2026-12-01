export const accessStyles = `
.beta-directory{display:grid;gap:20px;margin-top:20px}
.beta-invite-form,.beta-inline-fields{display:flex;gap:12px;align-items:end;flex-wrap:wrap}
.beta-invite-form label{flex:1;min-width:180px}
.beta-invite-form label,.beta-action-fields label{display:grid;gap:8px}
.beta-invite-form input,.beta-action-fields input,.beta-invite-result input{width:100%;box-sizing:border-box;min-width:0;min-height:42px;padding:10px 12px;border:1px solid var(--line-strong);border-radius:8px;background:var(--surface);color:var(--text);font:inherit}
.beta-invite-form input:focus-visible,.beta-action-fields input:focus-visible,.beta-invite-result input:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.beta-invite-result:empty{display:none}
.beta-invite-result{margin-top:18px;overflow-wrap:anywhere}
.beta-invite-result .form-row{margin-top:12px}
.beta-directory-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.beta-directory-row b,.beta-account b{overflow-wrap:anywhere}
.beta-account{padding:20px 0;border-bottom:1px solid var(--line)}
.beta-account:last-child,.beta-directory-row:last-child{border-bottom:0}
.beta-account-actions summary{cursor:pointer;padding:8px 0}
.beta-action-fields{display:grid;gap:14px;max-width:540px;padding:12px 0}
.beta-inline-fields label{flex:1;min-width:130px}
@media(max-width:600px){.beta-invite-form{align-items:stretch}.beta-invite-form label,.beta-invite-form button{flex-basis:100%}.beta-directory-row{align-items:start}}
`;
