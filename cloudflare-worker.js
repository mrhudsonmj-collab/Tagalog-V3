// Tagalog Trainer v3 — Cloudflare Worker for Natural Voice
//
// Required Worker secrets / variables:
//   OPENAI_API_KEY  (secret)
//   APP_TOKEN       (secret; choose a long random value)
//   ALLOWED_ORIGIN  (plain variable, e.g. https://YOURNAME.github.io)
//
// Route used by the app:
//   POST https://YOUR-WORKER.workers.dev/speak
//
// The browser never sees OPENAI_API_KEY.

const ALLOWED_VOICES = new Set([
  "alloy","ash","ballad","coral","echo","fable","nova","onyx",
  "sage","shimmer","verse","marin","cedar"
]);

function cors(origin, allowedOrigin) {
  return {
    "Access-Control-Allow-Origin": origin === allowedOrigin ? origin : allowedOrigin,
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Tagalog-Token",
    "Access-Control-Max-Age": "86400",
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = (env.ALLOWED_ORIGIN || "").replace(/\/$/, "");

    if (!allowedOrigin) {
      return new Response(JSON.stringify({error:"ALLOWED_ORIGIN is not configured"}), {
        status: 500, headers: {"Content-Type":"application/json"}
      });
    }

    if (request.method === "OPTIONS") {
      if (origin !== allowedOrigin) return new Response(null, {status: 403});
      return new Response(null, {status: 204, headers: cors(origin, allowedOrigin)});
    }

    if (url.pathname !== "/speak" || request.method !== "POST") {
      return new Response("Not found", {status: 404});
    }

    if (origin !== allowedOrigin) {
      return new Response(JSON.stringify({error:"Origin not allowed"}), {
        status: 403, headers: {"Content-Type":"application/json", ...cors(origin, allowedOrigin)}
      });
    }

    if (!env.APP_TOKEN || request.headers.get("X-Tagalog-Token") !== env.APP_TOKEN) {
      return new Response(JSON.stringify({error:"Invalid app token"}), {
        status: 401, headers: {"Content-Type":"application/json", ...cors(origin, allowedOrigin)}
      });
    }

    if (!env.OPENAI_API_KEY) {
      return new Response(JSON.stringify({error:"OPENAI_API_KEY is not configured"}), {
        status: 500, headers: {"Content-Type":"application/json", ...cors(origin, allowedOrigin)}
      });
    }

    let body;
    try { body = await request.json(); }
    catch {
      return new Response(JSON.stringify({error:"Invalid JSON"}), {
        status: 400, headers: {"Content-Type":"application/json", ...cors(origin, allowedOrigin)}
      });
    }

    const text = String(body.text || "").trim();
    const voice = ALLOWED_VOICES.has(body.voice) ? body.voice : "marin";
    const speed = Math.max(0.5, Math.min(1.25, Number(body.speed) || 0.85));

    if (!text || text.length > 240) {
      return new Response(JSON.stringify({error:"Phrase must be between 1 and 240 characters"}), {
        status: 400, headers: {"Content-Type":"application/json", ...cors(origin, allowedOrigin)}
      });
    }

    const ai = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice,
        input: text,
        response_format: "mp3",
        speed,
        instructions:
          "Speak only the supplied Tagalog phrase. Use natural, conversational Filipino/Tagalog pronunciation and intonation, as a native speaker would. " +
          "Make it clear for a language learner but not robotic or exaggerated. Do not translate, explain, repeat, or add any words."
      })
    });

    if (!ai.ok) {
      const detail = await ai.text();
      console.error("OpenAI TTS error:", ai.status, detail.slice(0, 500));
      return new Response(JSON.stringify({error:`Voice generation failed (${ai.status})`}), {
        status: 502, headers: {"Content-Type":"application/json", ...cors(origin, allowedOrigin)}
      });
    }

    return new Response(ai.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=86400",
        ...cors(origin, allowedOrigin)
      }
    });
  }
};
