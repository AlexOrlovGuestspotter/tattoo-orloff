import { env } from "cloudflare:workers";
import {
  allowAttempt, artistWithPassword, consumeChallenge, createChallenge, dummyChallenge,
  ensureClient, isLocalAuthRequest, issueSession, makeSessionCookie, normalizeEmail,
  readSessionToken, recoverArtist, revokeSession, safeReturn, validEmail,
} from "../orloff-auth";

export const dynamic = "force-dynamic";

const noCache = {
  "Cache-Control": "private, no-store, no-transform",
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  // Chrome must retain Origin for the same-site HTML form POST.
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};
const passwordPattern = "(?=[^A-Z]*[A-Z][^A-Z]*$)(?=(?:[^a-z]*[a-z]){2})(?=.*[0-9])[A-Za-z0-9]{8}";
const passwordHint = "Use exactly 8 characters, with one uppercase letter, at least two lowercase letters and a number. Use only letters and numbers.";
const minute = 60_000;
const error = "That code or password could not be verified. Try again or request a new code.";

function escape(value: string) {
  const entities: Record<string, string> = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
  return value.replace(/[&<>"']/g, character => entities[character]);
}

function screen(mode: string, next: string, message = "", challenge = "") {
  const artist = mode === "artist" || mode.startsWith("recover");
  const email = '<label>Email <input type="email" name="email" autocomplete="username" maxlength="254" required></label>';
  const code = '<label>Email code <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required></label>';
  const password = '<label>Password <input type="password" name="password" autocomplete="current-password" maxlength="128" required></label>';
  const newPassword = `<label>New password <input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="8" pattern="${passwordPattern}" aria-describedby="password-hint" required></label><p id="password-hint">${passwordHint}</p>`;
  const fields = mode === "artist" ? email + password : mode === "verify" ? code :
    mode === "recover-verify" ? code + newPassword : mode === "signout" ? "" : email;
  const label = mode === "signout" ? "Sign out" : mode === "artist" ? "Sign in" :
    mode === "recover-verify" ? "Set password and sign in" : mode === "verify" ? "Verify and sign in" : "Send a code";
  const title = mode === "signout" ? "Sign out" : artist ? "Artist Workspace" : "Sign in to Tattoo Orloff";
  const target = encodeURIComponent(next);
  const alternate = mode === "artist" ? `<p><a href="/signin?mode=recover&amp;return_to=${target}">Set or reset your password</a></p>` :
    mode === "signout" ? "" : mode === "client" ? '<p><a href="/signin?mode=artist&amp;return_to=%2F%3Fstudio%3D1">Artist sign-in</a></p>' :
    `<p><a href="/signin?mode=${artist ? "artist" : "client"}&amp;return_to=${target}">${artist ? "Artist sign-in" : "Use a different email or request a new code"}</a></p>`;

  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/orloff-signin.css"><main><a href="/">Tattoo Orloff</a><h1>${title}</h1>` +
    (message ? `<p role="status">${escape(message)}</p>` : "") +
    `<form method="post" action="/signin"><input type="hidden" name="mode" value="${escape(mode)}"><input type="hidden" name="return_to" value="${escape(next)}"><input type="hidden" name="challenge" value="${escape(challenge)}">${fields}<button>${label}</button></form>${alternate}</main>`,
    { headers: { ...noCache, "Content-Type": "text/html; charset=utf-8" } },
  );
}

async function readForm(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded" || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new URLSearchParams(text + decoder.decode());
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function sendCode(email: string, code: string, id: string, recovery: boolean) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": "orloff-auth/" + id,
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM, to: [email],
      subject: recovery ? "Artist Workspace password reset" : "Your Tattoo Orloff sign-in code",
      text: `Your Tattoo Orloff code is ${code}. It expires in 15 minutes. If you did not request this code, you can ignore this email.`,
    }),
  });
  return response.ok;
}

export function GET(request: Request) {
  const url = new URL(request.url);
  const requested = url.searchParams.get("mode") ?? "";
  const mode = ["artist", "recover", "signout"].includes(requested) ? requested : "client";
  if(mode==='client')return Response.redirect(new URL('/?track=',url.origin),303);
  return screen(mode, safeReturn(url.searchParams.get("return_to")));
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const local = isLocalAuthRequest(url, env.ORLOFF_DEPLOYMENT);
  if ((!local && url.protocol !== "https:") || request.headers.get("origin") !== url.origin) {
    return new Response("Forbidden", { status: 403, headers: noCache });
  }
  const db = env.DB;
  const secret = env.AUTH_CODE_SECRET;
  const artist = normalizeEmail(env.ARTIST_EMAIL ?? "");
  if (!env.ORLOFF_DEPLOYMENT || !db) {
    return new Response("Sign-in is unavailable.", { status: 503, headers: noCache });
  }
  const form = await readForm(request);
  if (!form) return new Response("Invalid form", { status: 400, headers: noCache });
  const mode = form.get("mode");
  if(mode==='client'||mode==='verify')return new Response('Use your order number and email to open your project.',{status:400,headers:noCache});
  const next = safeReturn(form.get("return_to"));
  const redirect = (token: string) => new Response(null, {
    status: 303,
    headers: { ...noCache, Location: next, "Set-Cookie": makeSessionCookie(token, url, env.ORLOFF_DEPLOYMENT) },
  });
  if (mode === "signout") {
    const token = readSessionToken(request.headers.get("cookie"), local);
    if (token) await revokeSession(db, token);
    return redirect("");
  }
  if (!secret || secret.length < 32 || !validEmail(artist)) {
    return new Response("Sign-in is unavailable.", { status: 503, headers: noCache });
  }
  try {
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    if (mode === "client" || mode === "recover") {
      const email = normalizeEmail(form.get("email") ?? "");
      if (!validEmail(email)) return screen(mode, next, "Enter a valid email.");
      const recovery = mode === "recover";
      const nextMode = recovery ? "recover-verify" : "verify";
      const generic = "If this address can sign in here, a code will arrive by email. Check your spam folder too.";
      const ipAllowed = await allowAttempt(db, secret, "send:ip:" + ip, 12, 15 * minute);
      const emailAllowed = ipAllowed && await allowAttempt(db, secret, "send:email:" + email, 3, 15 * minute);
      if (!emailAllowed || recovery !== (email === artist)) return screen(nextMode, next, generic, dummyChallenge());
      if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return screen(mode, next, "Email sign-in is temporarily unavailable.");
      const { id, code } = await createChallenge(db, secret, email, recovery ? "recovery" : "client");
      await sendCode(email, code, id, recovery);
      return screen(nextMode, next, generic, id);
    }
    const password = form.get("password") ?? "";
    if (mode === "artist") {
      const email = normalizeEmail(form.get("email") ?? "");
      if (!await allowAttempt(db, secret, "password:ip:" + ip, 8, 15 * minute) ||
          email !== artist || !await allowAttempt(db, secret, "password:artist", 15, 15 * minute) ||
          !password || password.length > 128) return screen(mode, next, error);
      const account = await artistWithPassword(db, email, password);
      return account ? redirect(await issueSession(db, account)) : screen(mode, next, error);
    }
    if (mode === "verify" || mode === "recover-verify") {
      const recovery = mode === "recover-verify";
      const id = form.get("challenge") ?? "";
      if (recovery && (password.length !== 8 || !new RegExp("^" + passwordPattern + "$").test(password))) return screen(mode, next, passwordHint, id);
      if (!await allowAttempt(db, secret, "verify:ip:" + ip, 25, 15 * minute)) return screen(mode, next, error, id);
      const email = await consumeChallenge(db, secret, id, form.get("code") ?? "", recovery ? "recovery" : "client");
      if (!email || recovery !== (email === artist)) return screen(mode, next, error, id);
      const account = recovery ? await recoverArtist(db, email, password) : await ensureClient(db, email);
      return account ? redirect(await issueSession(db, account)) : screen(mode, next, error, id);
    }
  } catch {
    return new Response("Sign-in is temporarily unavailable.", { status: 503, headers: noCache });
  }
  return new Response("Invalid form", { status: 400, headers: noCache });
}
