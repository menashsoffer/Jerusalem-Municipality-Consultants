// Follow-up suggestions are sent as the user's own words, so none may read as the bot asking.
const FOLLOW_UP = /^(?:»|>>)\s*(.+)$/gmu;

/** The bot offers ("רוצה ש...", "האם להציג", "להציג ...?") or speaks of itself ("שאבדוק"). */
const BOT_VOICE = [
  /^(?:האם )?(?:רוצה|רוצים|תרצה|תרצו)(?=\s)/u,
  /^(?:האם )?ל(?!איזה|אילו|מה|מי)[א-ת]{3,}.*\?$/u,
  /(?:^|\s)שא(?:בדוק|ציג|כין|חפש|פתח|ראה|סביר)(?![א-ת])/u,
];

export function followUps(answer: string): string[] {
  return [...answer.matchAll(FOLLOW_UP)].map((match) => (match[1] ?? '').trim());
}

export function inBotVoice(suggestion: string): boolean {
  return BOT_VOICE.some((pattern) => pattern.test(suggestion));
}

export function voiceReport(suggestions: readonly string[]): string {
  const wrong = suggestions.filter(inBotVoice);
  const lines = suggestions.map((text) => `${inBotVoice(text) ? '✗' : '✓'} ${text}`);
  const total = String(suggestions.length);
  return ['', `הצעות המשך: ${total}, מהן בלשון הבוט: ${String(wrong.length)}`, ...lines].join('\n');
}
