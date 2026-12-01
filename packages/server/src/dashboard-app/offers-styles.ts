export const offersStyles = `
.operator-offers, .offers-listings {display:grid;gap:20px;min-width:0}
.operator-offers{margin-top:20px}
.offer-form{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
.offer-form label,.offer-review-row label{display:grid;gap:8px;min-width:0;flex:1}
.offer-form label:first-child{flex:2}
.offer-form input, .offer-form textarea, .offer-review-row textarea {width:100%;min-width:0;box-sizing:border-box;min-height:42px;padding:10px 12px;border:1px solid var(--line-strong);border-radius:8px;background:var(--surface);color:var(--text);font:inherit}
.offer-form input:focus-visible, .offer-review-row textarea:focus-visible {outline:2px solid var(--focus);outline-offset:2px}
.offer-highlight{font-size:1.1rem;font-weight:600;line-height:1.5}
.offer-metrics dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin:20px 0 0}
.offer-metrics dt{color:var(--muted);font-size:12px;line-height:1.5}
.offer-metrics dd{font-size:1.5rem;font-weight:600;margin:5px 0 0}
.offer-credit, .offer-review-row {min-width:0;overflow-wrap:anywhere}
.offer-credit p, .operator-offers p {line-height:1.6}
.offer-review-row,.offer-credit-row{padding:18px 0;border-bottom:1px solid var(--line)}
.offer-review-row:last-child,.offer-credit-row:last-child{border-bottom:0}
.offer-review-row label{margin:14px 0}
.offer-credit-history summary{cursor:pointer;padding:8px 0}
.offer-credit .stat-big{margin:16px 0}
.offer-terms p{line-height:1.6}
.offers-personal{display:grid;gap:20px}
@media(max-width:600px){.offer-form{align-items:stretch}.offer-form label,.offer-form label:first-child,.offer-form button{flex-basis:100%}.offer-metrics dl{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.offer-review-row .form-row{flex-wrap:wrap}}
`;
