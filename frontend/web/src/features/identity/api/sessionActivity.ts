import { API_BASE_URL } from "@/shared/api-client/client";

/**
 * Tells the server the person did something (M2-6-16A).
 *
 * The server measures the idle timeout against REAL user action, so a browser
 * that only polls would be signed out after an hour even while someone is
 * reading. This is the explicit "I am still here" call.
 *
 * It is a POST with no body and no answer of its own: 204 means "recorded".
 * A failure is not worth reporting - the next real request counts as activity
 * anyway, and the caller only uses this to keep the idle window honest.
 */
export async function reportSessionActivity(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/session/activity`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    return response.ok;
  } catch {
    return false;
  }
}
