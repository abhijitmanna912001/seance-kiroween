export const SESSION_COOKIE_NAME = "seance_session"

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
} as const
