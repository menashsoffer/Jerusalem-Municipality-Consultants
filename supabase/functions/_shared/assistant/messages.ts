export const MODEL = 'claude-haiku-5-5';
export const MAX_TOKENS = 1024;
export const MAX_QUESTION_LENGTH = 1000;

export const ROLE_LINE = 'תפקיד המשתמש: מנהל מערכת (admin)';

export function userMessage(question: string): string {
  return `${ROLE_LINE}\n\n${question}`;
}

export const QUOTA_STATUS: Readonly<Record<string, number>> = {
  role: 403,
  daily_limit: 429,
  monthly_cap: 429,
};

export const QUOTA_MESSAGES: Readonly<Record<string, string>> = {
  role: 'העוזר זמין כרגע למנהלי מערכת בלבד',
  daily_limit: 'הגעת למכסת השאלות היומית, אפשר לנסות שוב מחר',
  monthly_cap: 'מכסת השימוש החודשית של העוזר נוצלה, אפשר לנסות שוב בחודש הבא',
};

export const BAD_REQUEST = 'הבקשה אינה תקינה: יש לשלוח שאלה באורך של 1 עד 1,000 תווים';
export const SIGN_IN = 'נדרשת התחברות';
export const UNAVAILABLE = 'העוזר אינו זמין כרגע, נסו שוב בעוד רגע';
export const SYSTEM_FAULT = 'אירעה תקלה במערכת, נסו שוב מאוחר יותר';
