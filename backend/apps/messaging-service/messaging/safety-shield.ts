/**
 * Student-safety shield (spec S6): plain server-side rules, no third-party
 * call and no AI vendor. It never stores or forwards message text; a hit is a
 * rule id on the message (shown to the recipient as a warning) and, for
 * minors, a hold.
 *
 *   payment_ask    "registration fee", "security deposit", "pay ₹", a UPI id...
 *                  -> the recipient sees "Genuine internships never ask you to
 *                     pay. Report this?" (only between people not connected)
 *   off_platform   a phone number, WhatsApp/Telegram link or "move to WhatsApp"
 *                  sent to someone under 18 or of unknown age
 *                  -> HELD: never delivered; the sender is told why
 *   short_link     bit.ly, tinyurl and similar -> shown with a warning
 *
 * This is safety processing, not profiling: nothing is kept per person beyond
 * the throttle counter in MessagingService, and nothing is used for advertising.
 */

export type ShieldRule = 'payment_ask' | 'off_platform' | 'short_link';

export interface ShieldInput {
  body: string;
  /** The two are connected (payment warnings apply to strangers only). */
  connected: boolean;
  /** The recipient is under 18 or of unknown age. */
  recipientMinorOrUnknown: boolean;
}

export interface ShieldResult {
  /** Warnings the recipient sees on the message. */
  flags: ShieldRule[];
  /** Kept from the recipient entirely. */
  held: boolean;
}

const PAYMENT = [
  /\b(registration|processing|training|security|joining|application|onboarding)\s+(fee|fees|deposit|charge|charges)\b/i,
  /\bpay\s*(₹|rs\.?|inr)\s*\d/i,
  /(₹|rs\.?|inr)\s*\d[\d,]*\s*(fee|deposit|to\s+(register|join|confirm))/i,
  /\b[a-z0-9.\-_]{2,}@(ok(sbi|hdfcbank|icici|axis)|ybl|ibl|axl|paytm|upi|apl|fbl|kotak|icici|sbi|hdfc)\b/i, // UPI ids
  /\b(upi|gpay|google\s*pay|phonepe|paytm)\b.{0,30}\b(pay|send|transfer)\b/i,
];

const OFF_PLATFORM = [
  /(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/, // an Indian mobile number
  /\b(wa\.me|chat\.whatsapp\.com|t\.me|telegram\.me)\//i,
  /\b(whats\s?app|telegram|signal|snapchat)\b/i,
];

const SHORT_LINK = /\b(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|cutt\.ly|rb\.gy|shorturl\.at|tiny\.cc)\//i;

export function checkMessage(input: ShieldInput): ShieldResult {
  const flags: ShieldRule[] = [];
  const text = input.body;

  if (!input.connected && PAYMENT.some((re) => re.test(text))) flags.push('payment_ask');
  if (SHORT_LINK.test(text)) flags.push('short_link');

  let held = false;
  if (input.recipientMinorOrUnknown && OFF_PLATFORM.some((re) => re.test(text))) {
    flags.push('off_platform');
    held = true;
  }
  return { flags, held };
}

/** What the sender is told when a message is held. */
export const HELD_NOTICE =
  'This message was not delivered. For the safety of young users, phone numbers and links to other chat apps can’t be sent to them here.';
