// Admins are listed by email in ADMIN_EMAILS (comma separated). Only verified emails (Google sign-in) count,
// unless ADMIN_ALLOW_UNVERIFIED=true: for a private self-hosted copy that uses email + password sign-in.
export function isAdminEmail(
  email: string,
  verified = true,
  list = process.env.ADMIN_EMAILS ?? "",
  allowUnverified = process.env.ADMIN_ALLOW_UNVERIFIED === "true",
) {
  if ((!verified && !allowUnverified) || !email) return false;
  const admins = list.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return admins.includes(email.trim().toLowerCase());
}
