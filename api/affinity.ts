import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function cosine(a: number[], b: number[]) {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return dot / (Math.sqrt(aa) * Math.sqrt(bb));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Metodo non consentito." });
  const auth = req.headers.authorization ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || !supabaseUrl || !supabaseKey) return res.status(401).json({ error: "Autenticazione richiesta." });

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return res.status(401).json({ error: "Sessione non valida." });

  const clue = String(req.body?.clue ?? "").trim().slice(0, 280);
  const secret = String(req.body?.secret ?? "").trim().slice(0, 80);
  if (!clue || !secret) return res.status(400).json({ error: "Indizio o parola segreta mancanti." });

  const gatewayToken = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!gatewayToken) return res.status(503).json({ error: "Servizio di affinità non ancora configurato." });

  try {
    const response = await fetch("https://ai-gateway.vercel.sh/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${gatewayToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "alibaba/qwen3-embedding-0.6b",
        input: [
          `Instruct: Rappresenta il significato della parola o frase per confronti semantici. Query: ${clue}`,
          `Instruct: Rappresenta il significato della parola o frase per confronti semantici. Document: ${secret}`
        ],
        encoding_format: "float"
      })
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("AI Gateway embeddings error", response.status, detail.slice(0, 500));
      return res.status(502).json({ error: "Il servizio semantico non ha risposto correttamente." });
    }
    const payload = await response.json();
    const vectors = (payload.data ?? []).sort((a: any, b: any) => a.index - b.index).map((x: any) => x.embedding as number[]);
    if (vectors.length !== 2 || !vectors[0]?.length || vectors[0].length !== vectors[1]?.length) {
      return res.status(502).json({ error: "Risposta semantica non valida." });
    }
    const similarity = cosine(vectors[0], vectors[1]);
    // Convert cosine similarity into a readable affinity scale; 0.25 is unrelated,
    // while 0.88+ represents a very close semantic match.
    const affinity = Math.max(0, Math.min(100, Math.round(((similarity - 0.25) / 0.63) * 100)));
    return res.status(200).json({ affinity, unlocked: affinity >= 95 });
  } catch (e) {
    console.error("Affinity service failed", e);
    return res.status(502).json({ error: "Non è stato possibile calcolare l'affinità." });
  }
}
