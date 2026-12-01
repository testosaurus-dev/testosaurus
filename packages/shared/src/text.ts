const HIDDEN_CHARACTERS = /[\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2060}-\u{2064}\u{2066}-\u{2069}\u{FE00}-\u{FE0F}\u{FEFF}\u{180E}]/gu;
const HIDDEN_CHARACTER = /^[\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2060}-\u{2064}\u{2066}-\u{2069}\u{FE00}-\u{FE0F}\u{FEFF}\u{180E}]$/u;
const EMOJI = /^\p{Emoji}$/u;
const KEYCAP_BASE = /^[0-9#*]$/;
const EMOJI_BEFORE_JOINER = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}]$/u;
const PICTOGRAPH = /^\p{Extended_Pictographic}$/u;
const LETTER_OR_MARK = /^[\p{L}\p{M}]$/u;
const LATIN = /^\p{Script=Latin}$/u;
const RIGHT_TO_LEFT = /^[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]$/u;

const ZERO_WIDTH_NON_JOINER = '\u{200C}';
const ZERO_WIDTH_JOINER = '\u{200D}';
const LEFT_TO_RIGHT_MARK = '\u{200E}';
const RIGHT_TO_LEFT_MARK = '\u{200F}';
const TEXT_PRESENTATION_SELECTOR = '\u{FE0E}';
const EMOJI_PRESENTATION_SELECTOR = '\u{FE0F}';
const COMBINING_KEYCAP = '\u{20E3}';

function codePointBefore(text: string, offset: number): string {
  const last = text.charCodeAt(offset - 1);
  const first = text.charCodeAt(offset - 2);
  const pair = last >= 0xdc00 && last <= 0xdfff && first >= 0xd800 && first <= 0xdbff;
  return offset <= 0 ? '' : text.slice(pair ? offset - 2 : offset - 1, offset);
}

function codePointAfter(text: string, offset: number): string {
  const point = text.codePointAt(offset);
  return point === undefined ? '' : String.fromCodePoint(point);
}

function selectsEmojiPresentation(text: string, offset: number): boolean {
  const base = codePointBefore(text, offset);
  if (KEYCAP_BASE.test(base)) return codePointAfter(text, offset + 1) === COMBINING_KEYCAP;
  return EMOJI.test(base);
}

function endsWithEmoji(text: string, offset: number): boolean {
  const before = codePointBefore(text, offset);
  if (before === EMOJI_PRESENTATION_SELECTOR) return selectsEmojiPresentation(text, offset - before.length);
  return EMOJI_BEFORE_JOINER.test(before);
}

function isJoiningLetter(character: string): boolean {
  return LETTER_OR_MARK.test(character) && !LATIN.test(character) && !HIDDEN_CHARACTER.test(character);
}

function joinsLetters(before: string, after: string): boolean {
  return isJoiningLetter(before) && isJoiningLetter(after);
}

function marksRightToLeft(before: string, after: string): boolean {
  return !HIDDEN_CHARACTER.test(before) && !HIDDEN_CHARACTER.test(after) && (RIGHT_TO_LEFT.test(before) || RIGHT_TO_LEFT.test(after));
}

function isLegitimate(character: string, offset: number, text: string): boolean {
  const before = codePointBefore(text, offset);
  const after = codePointAfter(text, offset + character.length);
  switch (character) {
    case ZERO_WIDTH_JOINER:
      return (endsWithEmoji(text, offset) && PICTOGRAPH.test(after)) || joinsLetters(before, after);
    case ZERO_WIDTH_NON_JOINER:
      return joinsLetters(before, after);
    case LEFT_TO_RIGHT_MARK:
    case RIGHT_TO_LEFT_MARK:
      return marksRightToLeft(before, after);
    case TEXT_PRESENTATION_SELECTOR:
    case EMOJI_PRESENTATION_SELECTOR:
      return selectsEmojiPresentation(text, offset);
    default:
      return false;
  }
}

function codePointMarker(character: string): string {
  return `[U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}]`;
}

export function revealInvisibleCharacters(text: string): string {
  return text.replace(HIDDEN_CHARACTERS, (character: string, offset: number) => (
    isLegitimate(character, offset, text) ? character : codePointMarker(character)
  ));
}
