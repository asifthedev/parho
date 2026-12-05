import { errorResponse } from "@/lib/api";
import { AUTH_METHODS } from "@/lib/auth";
import { canSignUp, developerContact } from "@/lib/storage";

// Public: whether new people can sign up right now and which sign-in methods exist, for the sign-in page.
export async function GET() {
  try {
    return Response.json({ signupOpen: await canSignUp(), contact: developerContact(), auth: AUTH_METHODS }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (err) {
    return errorResponse(err);
  }
}
