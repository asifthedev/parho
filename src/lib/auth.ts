import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { isAdminEmail } from "./admin";
import { checkOrigin, errorResponse } from "./api";
import { prisma } from "./prisma";
import { SIGNUP_CLOSED_MESSAGE, canSignUp } from "./storage";

// Which sign-in methods this server offers (also sent to the sign-in page by /api/status).
export const AUTH_METHODS = {
  google: !!process.env.GOOGLE_CLIENT_ID,
  email: process.env.AUTH_EMAIL_PASSWORD === "true",
};

// Reads BETTER_AUTH_SECRET and BETTER_AUTH_URL from the environment.
// Sign-in methods: Google when GOOGLE_CLIENT_ID is set, email + password when AUTH_EMAIL_PASSWORD=true.
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "mongodb" }),
  emailAndPassword: { enabled: AUTH_METHODS.email, minPasswordLength: 8 },
  socialProviders: AUTH_METHODS.google
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID ?? "",
          clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
          // Always show the account picker, so switching Google accounts is easy.
          prompt: "select_account",
        },
      }
    : {},
  databaseHooks: {
    user: {
      create: {
        // When storage is nearly full, new people can't sign up. Existing users still sign in.
        // The OAuth callback turns this error into ?error=REGISTRATION_CLOSED on the sign-in page.
        before: async (user) => {
          if (!(await canSignUp())) {
            throw new APIError("FORBIDDEN", { code: "REGISTRATION_CLOSED", message: SIGNUP_CLOSED_MESSAGE });
          }
          return { data: user };
        },
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    // Keep the session in a signed cookie for 5 minutes, so most API calls skip the database lookup.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  plugins: [nextCookies()],
});

export { isAdminEmail };

async function sessionFor(req: Request) {
  try {
    checkOrigin(req);
  } catch (err) {
    return errorResponse(err);
  }
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return Response.json({ error: "Please sign in." }, { status: 401 });
  return session;
}

// Returns the signed-in admin's user id, or a 401/403 response to send back as is.
export async function requireAdmin(req: Request): Promise<string | Response> {
  const session = await sessionFor(req);
  if (session instanceof Response) return session;
  if (!isAdminEmail(session.user.email, session.user.emailVerified)) return Response.json({ error: "Admins only." }, { status: 403 });
  return session.user.id;
}

// Returns the signed-in user id, or a 401 response to send back as is.
export async function requireUser(req: Request): Promise<string | Response> {
  const session = await sessionFor(req);
  return session instanceof Response ? session : session.user.id;
}
