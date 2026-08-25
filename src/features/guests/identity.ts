const COOKIE_NAME = "eventgo_invite_guest";
const HEADER_NAME = "x-eventgo-guest-id";
const GUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

function readGuestHeader(request: Request): string | null {
  const value = request.headers.get(HEADER_NAME);
  return value && GUEST_ID_PATTERN.test(value) ? value : null;
}

function readGuestCookie(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...valueParts] = part.trim().split("=");
    if (name !== COOKIE_NAME) continue;
    const value = valueParts.join("=");
    if (GUEST_ID_PATTERN.test(value)) return value;
  }
  return null;
}

function defaultGuestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function resolveGuestIdentity(
  request: Request,
  createId: () => string = defaultGuestId,
): { guestId: string; setCookie: string | null } {
  const headerGuestId = readGuestHeader(request);
  if (headerGuestId) return { guestId: headerGuestId, setCookie: null };

  const cookieGuestId = readGuestCookie(request.headers.get("cookie"));
  if (cookieGuestId) return { guestId: cookieGuestId, setCookie: null };

  const guestId = createId();
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return {
    guestId,
    setCookie: `${COOKIE_NAME}=${guestId}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`,
  };
}

export function buildRsvpRequestPath(slug: string, invitationToken?: string): string {
  const path = `/api/events/${slug}/rsvp`;
  return invitationToken ? `${path}?invite=${encodeURIComponent(invitationToken)}` : path;
}
