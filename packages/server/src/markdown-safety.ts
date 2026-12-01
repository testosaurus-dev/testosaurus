const ZERO_WIDTH_JOINER = '\u200d';

export function clean(value: string): string {
  return value
    .replace(/\u001b\][\s\S]*?(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
    .trim();
}

export function fenced(value: string): string {
  const text = clean(value);
  const fence = '`'.repeat(Math.max(3, ...Array.from(text.matchAll(/`+/g), (match) => match[0].length + 1)));
  return `${fence}text
${text}
${fence}`;
}

export function neutralize(value: string): string {
  return value
    .replace(/<(?=[A-Za-z/!?])/g, `<${ZERO_WIDTH_JOINER}`)
    .replace(/&(?=#?[A-Za-z0-9]+;)/g, `&${ZERO_WIDTH_JOINER}`)
    .replace(/@(?=[A-Za-z0-9_])/g, `@${ZERO_WIDTH_JOINER}`)
    .replace(/#(?=\d)/g, `#${ZERO_WIDTH_JOINER}`)
    .replace(/(\/(?:issues|pull)\/|\bGH-)(?=\d)/gi, `$1${ZERO_WIDTH_JOINER}`)
    .replace(/\](?=[([:])/g, `]${ZERO_WIDTH_JOINER}`);
}

const COMMON_TLDS = 'com|net|org|edu|gov|mil|int|info|biz|io|dev|app|co|xyz|top|site|online|store|shop|club|live|link|click|cloud|tech|page|ai|uk|de|fr|nl|ru|cn|jp|br|au|ca|es|se|fi|dk|pl|ch|eu|tv|ws|tk|ga|cf|gq|vip|work|life|world|today|space|website|email|support|help|pro|mobi|asia';
const PATH_ONLY_TLDS = 'in|it|at|be|no|me|us|is|to|by|my|so|do|as|am|id|la|im';
const HOST_END = '(?![A-Za-z0-9-]|\\.[A-Za-z0-9])';
const PATH = '[/?#][^\\s<>"\'`]*';
const BARE_HOST = `(?<![A-Za-z0-9@.-])(?:[A-Za-z0-9-]+\\.)+(?:(?:${COMMON_TLDS})${HOST_END}(?:${PATH})?|(?:${PATH_ONLY_TLDS})${HOST_END}${PATH})`;
const LINK_OR_ADDRESS = new RegExp(`\\b(?:https?:\\/\\/|www\\.)[^\\s<>"'\`]+|(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+|${BARE_HOST}`, 'gi');
const LINK_PREFIX = /^(?:https?:\/\/|www\.)/i;
const ADDRESS_PREFIX = /^[A-Za-z0-9._%+-]+@/;

function defangHost(authorityAndRest: string): string {
  const hostEnd = authorityAndRest.search(/[/?#]/);
  const authority = hostEnd === -1 ? authorityAndRest : authorityAndRest.slice(0, hostEnd);
  return authority.replaceAll('.', '[.]') + (hostEnd === -1 ? '' : authorityAndRest.slice(hostEnd));
}

export function defangVisitorText(value: string): string {
  return value.replace(LINK_OR_ADDRESS, (match) => {
    if (!LINK_PREFIX.test(match)) {
      if (!ADDRESS_PREFIX.test(match)) return defangHost(match);
      const at = match.lastIndexOf('@');
      return match.slice(0, at + 1) + match.slice(at + 1).replaceAll('.', '[.]');
    }
    const schemeEnd = match.indexOf('://');
    if (schemeEnd === -1) return defangHost(match);
    const scheme = match.slice(0, schemeEnd + 3).replace(/^http/i, 'hxxp');
    return scheme + defangHost(match.slice(schemeEnd + 3));
  });
}

const LINE_BREAKING_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const INVISIBLE_CHARACTERS = /[\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

export function singleLine(value: string, max = Number.POSITIVE_INFINITY): string {
  const line = value.replace(INVISIBLE_CHARACTERS, '').replace(LINE_BREAKING_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();
  const characters = [...line];
  return characters.length > max ? `${characters.slice(0, max - 1).join('').trimEnd()}\u2026` : line;
}

export function neutralizeInlineMarkdown(value: string): string {
  return neutralize(defangVisitorText(clean(value)))
    .replace(/[<>]/g, '\\$&')
    .replace(/!\[/g, '!\\[')
    .replace(/^([ \t]*)#/gm, '$1\\#')
    .replace(/`{3,}|~{3,}/g, (run) => Array.from(run).join(ZERO_WIDTH_JOINER));
}
