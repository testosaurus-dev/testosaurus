import { escapeHtml } from './email-template';

const PAGE_STYLE = `
body{margin:0;background:#fbfbf7;color:#2e352f;font:16px/1.6 Inter,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:520px;margin:0 auto;padding:48px 20px}
.wordmark{font-size:26px;font-weight:760;letter-spacing:-.05em;color:#0b0f0c}.wordmark span{color:#137a45}
h1{font-size:22px;line-height:1.3;color:#0b0f0c;margin:28px 0 12px}
p{margin:0 0 16px}
form{margin:0 0 12px}
button{font:inherit;font-weight:600;cursor:pointer;border-radius:4px;padding:12px 20px;border:1px solid #0b0f0c;background:#0b0f0c;color:#fbfbf7}
button.quiet{background:#fff;color:#0b0f0c}
button:focus-visible{outline:3px solid #137a45;outline-offset:2px}
.note{font-size:14px;color:#586155}
`;

function shell(title: string, content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<div class="wordmark">testosaurus<span>.</span></div>
${content}
</main>
</body>
</html>`;
}

export function stopChoicePage(input: { action: string; appName: string; alreadyStopped: boolean }): string {
  const action = escapeHtml(input.action);
  const app = escapeHtml(input.appName);
  const note = input.alreadyStopped ? '<p class="note">You already stopped emails about this report.</p>' : '';
  return shell('Stop emails', `<h1>Emails about your report to ${app}</h1>
<p>Choose what you want to stop.</p>
${note}
<form method="post" action="${action}"><input type="hidden" name="scope" value="report"><button type="submit">Stop emails about this report</button></form>
<form method="post" action="${action}"><input type="hidden" name="scope" value="all"><button type="submit" class="quiet">Never email me through Testosaurus</button></form>`);
}

export function stopDonePage(scope: 'report' | 'all'): string {
  const message = scope === 'all' ? 'Done. Testosaurus won’t email this address again.' : 'Done. You won’t get more emails about this report.';
  return shell('Done', `<h1>${escapeHtml(message)}</h1>`);
}

export function stopInvalidPage(): string {
  return shell('Link not valid', '<h1>This link is no longer valid.</h1><p>The emails about this report may already have been stopped and removed.</p>');
}

export function stopChoiceMissingPage(): string {
  return shell('Choose what to stop', '<h1>Choose what to stop.</h1><p>Go back to the link in your email and pick one of the two buttons.</p>');
}
