
import { createClient } from "@supabase/supabase-js";
import {
  createHmac,
  timingSafeEqual,
  randomBytes,
} from "node:crypto";

const MAX_AUTH_AGE_SECONDS = 60 * 60;

function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== "string" || !initData || initData.length > 10000) {
    throw new Error("Invalid Telegram initialization data.");
  }

  const params = new URLSearchParams(initData);
  const values = {};

  for (const [key, value] of params.entries()) {
    if (Object.hasOwn(values, key)) {
      throw new Error("Invalid Telegram initialization data.");
    }

    values[key] = value;
  }

  const receivedHash = values.hash;

  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    throw new Error("Invalid Telegram signature.");
  }

  const dataCheckString = Object.keys(values)
    .filter((key) => key !== "hash")
    .sort()
    .map((key) => `${key}=${values[key]}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();

  const calculatedHash = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest();

  const providedHash = Buffer.from(receivedHash, "hex");

  if (
    providedHash.length !== calculatedHash.length ||
    !timingSafeEqual(calculatedHash, providedHash)
  ) {
    throw new Error("Telegram signature verification failed.");
  }

  const authDate = Number(values.auth_date);
  const now = Math.floor(Date.now() / 1000);

  if (
    !Number.isSafeInteger(authDate) ||
    authDate > now + 30 ||
    now - authDate > MAX_AUTH_AGE_SECONDS
  ) {
    throw new Error("Telegram session expired. Reopen AYEN LOTTERY.");
  }

  let user;

  try {
    user = JSON.parse(values.user || "null");
  } catch {
    throw new Error("Invalid Telegram user information.");
  }

  if (!user || !Number.isSafeInteger(user.id)) {
    throw new Error("Telegram user information is missing.");
  }

  return user;
}

function createSupabaseClient(key) {
  return createClient(
    process.env.VITE_SUPABASE_URL,
    key,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed.",
    });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const supabaseUrl = process.env.VITE_SUPABASE_URL;

  if (!botToken || !serviceKey || !anonKey || !supabaseUrl) {
    console.error("Telegram authentication environment variables are missing.");

    return res.status(500).json({
      error: "Authentication service is not configured.",
    });
  }

  try {
    const initData = req.body?.initData;
    const telegramUser = verifyTelegramInitData(initData, botToken);

    const telegramId = String(telegramUser.id);
    const email = `tg-${telegramId}@accounts.ayenlottery.com`;

    const admin = createSupabaseClient(serviceKey);

    let profile;
    let profileError;

    const existing = await admin
      .from("profiles")
      .select("id, status")
      .eq("telegram_id", telegramId)
      .maybeSingle();

    profile = existing.data;
    profileError = existing.error;

    if (profileError) {
  console.error("AYEN PROFILE LOOKUP ERROR:", {
    code: profileError.code,
    message: profileError.message,
    details: profileError.details,
    hint: profileError.hint,
  });

  throw new Error("Could not retrieve your account.");
}

    let authUser;

    if (profile) {
      if (profile.status !== "ACTIVE") {
        return res.status(403).json({
          error: "Your AYEN account is not active. Please contact support.",
        });
      }

      const result = await admin.auth.admin.getUserById(profile.id);

      if (result.error || !result.data.user) {
        throw new Error("Your account could not be verified.");
      }

      authUser = result.data.user;
    } else {
      const created = await admin.auth.admin.createUser({
        email,
        password: randomBytes(32).toString("base64url"),
        email_confirm: true,
        user_metadata: {
          telegram_id: telegramId,
        },
      });

      if (created.error || !created.data.user) {
        // A concurrent login may have created this Telegram account.
        const retry = await admin
          .from("profiles")
          .select("id, status")
          .eq("telegram_id", telegramId)
          .maybeSingle();

        if (retry.error || !retry.data) {
          throw new Error("Could not create your AYEN account.");
        }

        if (retry.data.status !== "ACTIVE") {
          return res.status(403).json({
            error: "Your AYEN account is not active. Please contact support.",
          });
        }

        const existingAuth = await admin.auth.admin.getUserById(retry.data.id);

        if (existingAuth.error || !existingAuth.data.user) {
          throw new Error("Your account could not be verified.");
        }

        profile = retry.data;
        authUser = existingAuth.data.user;
      } else {
        authUser = created.data.user;
      }
    }

    const profileUpdate = await admin
      .from("profiles")
      .upsert(
        {
          id: authUser.id,
          telegram_id: telegramId,
          telegram_username: telegramUser.username || null,
          first_name: telegramUser.first_name || null,
          last_name: telegramUser.last_name || null,
          photo_url: telegramUser.photo_url || null,
        },
        { onConflict: "id" }
      );

    if (profileUpdate.error) {
      throw new Error("Could not update your AYEN profile.");
    }

    const link = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: authUser.email,
    });

    if (link.error || !link.data.properties?.hashed_token) {
      throw new Error("Could not create your login session.");
    }

    const publicClient = createSupabaseClient(anonKey);

    const verified = await publicClient.auth.verifyOtp({
      token_hash: link.data.properties.hashed_token,
      type: "magiclink",
    });

    if (verified.error || !verified.data.session) {
      throw new Error("Could not establish your login session.");
    }

    return res.status(200).json({
      success: true,
      session: {
        access_token: verified.data.session.access_token,
        refresh_token: verified.data.session.refresh_token,
      },
    });
  } catch (error) {
    console.error("Telegram authentication failed:", error.message);

    return res.status(401).json({
      error: error.message || "Telegram authentication failed.",
    });
  }
}
