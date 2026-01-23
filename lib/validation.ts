import { containsProfanity } from './profanity';

export function sanitizeString(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[<>]/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+=/gi, '')
    .trim();
}

export function sanitizeHtml(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;')
    .trim();
}

export function isValidEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false;
  return email.includes('@') && email.length > 3 && email.length <= 254;
}

export function isValidUsername(username: unknown): boolean {
  if (typeof username !== 'string') return false;
  const sanitized = username.toLowerCase().trim();
  return sanitized.length >= 3 && sanitized.length <= 16 && /^[a-z0-9_]+$/.test(sanitized);
}

export function isValidPassword(password: unknown): boolean {
  if (typeof password !== 'string') return false;
  const commonPasswords = ['password', '123456', 'qwerty', '12345678', 'abc123'];
  return password.length > 4 && !commonPasswords.includes(password.toLowerCase());
}

export function isValidBio(bio: unknown): boolean {
  if (bio === null || bio === undefined || bio === '') return true;
  if (typeof bio !== 'string') return false;
  return bio.length <= 500;
}

export function isValidRating(rating: unknown): boolean {
  if (typeof rating !== 'number') return false;
  return Number.isInteger(rating) && rating >= 1 && rating <= 5;
}

export function isValidStat(stat: unknown): boolean {
  if (stat === null || stat === undefined) return true;
  if (typeof stat !== 'number') return false;
  return Number.isInteger(stat) && stat >= 0 && stat <= 10;
}

export function isValidTimeFormat(time: unknown): boolean {
  if (time === null || time === undefined || time === '') return true;
  if (typeof time !== 'string') return false;
  return /^\d+(h|m|h\+)$/.test(time);
}

export function isValidNarrativePresence(narrative: unknown): boolean {
  if (narrative === null || narrative === undefined || narrative === '') return true;
  if (typeof narrative !== 'string') return false;
  const valid = ['None', 'Environmental', 'Light', 'Story-Rich', 'Unknown'];
  return valid.includes(narrative);
}

export function isValidCombatType(combat: unknown): boolean {
  if (combat === null || combat === undefined || combat === '') return true;
  if (typeof combat !== 'string') return false;
  const valid = ['Turn-Based', 'Real-Time', 'Auto-Battler', 'Unknown'];
  return valid.includes(combat);
}

export function isValidUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidListRating(rating: unknown): boolean {
  if (typeof rating !== 'number') return false;
  return Number.isInteger(rating) && rating >= 1 && rating <= 5;
}

export function isValidVote(vote: unknown): boolean {
  if (typeof vote !== 'number') return false;
  return vote === 1 || vote === -1;
}

export function isValidPlatform(platform: unknown): boolean {
  if (typeof platform !== 'string') return false;
  const valid = ['PC', 'PlayStation', 'Xbox', 'Switch', 'Mobile'];
  return valid.includes(platform);
}

export function isValidPrice(price: unknown): boolean {
  if (typeof price !== 'string') return false;
  return price.length > 0 && price.length <= 20;
}

export function isValidScore(score: unknown): boolean {
  if (typeof score !== 'string') return false;
  return score.length > 0 && score.length <= 20;
}

export function hasProfanity(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return containsProfanity(value);
}

export function sanitizeObject<T extends Record<string, unknown>>(obj: T): T {
  const result = { ...obj };
  for (const key in result) {
    if (typeof result[key] === 'string') {
      result[key] = sanitizeString(result[key]) as T[typeof key];
    }
  }
  return result;
}

export function isValidTitle(title: unknown): boolean {
  if (typeof title !== 'string') return false;
  const sanitized = title.trim();
  return sanitized.length > 0 && sanitized.length <= 200;
}

export function isValidDescription(description: unknown): boolean {
  if (description === null || description === undefined || description === '') return true;
  if (typeof description !== 'string') return false;
  return description.length <= 2000;
}

export function isValidSteamAppId(appId: unknown): boolean {
  if (appId === null || appId === undefined || appId === '') return true;
  if (typeof appId !== 'string') return false;
  return /^\d+$/.test(appId) && appId.length <= 10;
}

export function isValidTagName(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  const sanitized = name.trim();
  return sanitized.length > 0 && sanitized.length <= 50;
}

export function isValidComment(comment: unknown): boolean {
  if (comment === null || comment === undefined || comment === '') return true;
  if (typeof comment !== 'string') return false;
  return comment.length <= 5000;
}