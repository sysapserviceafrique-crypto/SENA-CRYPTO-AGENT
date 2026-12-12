const MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const AGENTS = [
  { id: "SPOTTER", role: "Surveillance du marché crypto et détection des mouvements." },
  { id: "ANALYSTE", role: "Analyse des tendances et explication des données." },
  { id: "RISQUE", role: "Évaluation des risques, volatilité et prudence." },
  { id: "RECOMPENSES", role: "Recherche d'opportunités de récompenses gratuites et détection des arnaques." },
  { id: "SIMULATEUR", role: "Simulation fictive de scénarios, sans transaction réelle." }
];

const json = (data, status = 200) => new Response(JSON.stringify(data, null, 2), {
  status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" }
});

async function askAI(env, prompt) {
  if (!env.OPENROUTER_API_KEY) throw new Error("Secret OPENROUTER_API_KEY manquant dans Cloudflare.");
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://sysapserviceafrique-crypto.github.io",
      "X-Title": "SENA CRYPTO AGENT"
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: "Tu es l'assistant du projet SENA CRYPTO AGENT. Réponds en français simple. Tu fais de l'information et de la simulation uniquement. Ne passe jamais d'ordre, ne promets aucun bénéfice et distingue toujours simulation et argent réel. Signale les risques et les arnaques. Les seuls agents existants sont SPOTTER, ANALYSTE, RISQUE, RECOMPENSES et SIMULATEUR : n'invente jamais d'autres agents ni de prochaines étapes faisant appel à des agents inexistants. Si la source des données est CoinLore, nomme CoinLore et jamais Binance. Ne présente pas une donnée absente comme vérifiée." },
        { role: "user", content: prompt }
      ],
      temperature: 0.3
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Erreur OpenRouter (" + response.status + ")");
  return data.choices?.[0]?.message?.content || "Aucune réponse du modèle.";
}

async function marketData() {
  // Source publique alternative à Binance : CoinLore (données en USD).
  // Attribution de la source conservée dans la réponse API.
  const response = await fetch("https://api.coinlore.com/api/v2/tickers/?start=0&limit=100", {
    headers: { "accept": "application/json" }
  });
  if (!response.ok) throw new Error("CoinLore HTTP " + response.status);
  const payload = await response.json();
  if (!Array.isArray(payload.data)) throw new Error("Réponse CoinLore invalide.");
  return payload.data
    .filter(x => x && x.symbol && x.price_usd !== null)
    .sort((a, b) => Math.abs(Number(b.percent_change_24h || 0)) - Math.abs(Number(a.percent_change_24h || 0)))
    .slice(0, 15)
    .map(x => ({
      actif: x.name,
      symbole: x.symbol,
      prix_usd: x.price_usd,
      variation_24h_pct: x.percent_change_24h,
      volume_24h_usd: x.volume_24h_usd ?? x.volume24 ?? null,
      rang: x.rank
    }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET,POST,OPTIONS",
        "access-control-allow-headers": "content-type"
      }});
    }
    try {
      if (path === "/") return json({
        projet: "SENA CRYPTO AGENT",
        statut: "ACTIF",
        description: "Surveillance crypto avec 5 agents IA, récompenses gratuites et simulation.",
        agents: AGENTS.map(a => a.id),
        mode: "SIMULATION",
        trading_reel: false
      });
      if (path === "/status") return json({
        statut: "SYSTEME ACTIF",
        cle_openrouter: env.OPENROUTER_API_KEY ? "CONFIGUREE" : "MANQUANTE",
        modele: MODEL,
        agents: AGENTS.map(a => a.id),
        mode: "SIMULATION",
        trading_reel: false
      });
      if (path === "/agents") return json({ agents: AGENTS, mode: "SIMULATION", trading_reel: false });
      if (path === "/market" || path === "/spotter" || path === "/market-test") {
        const market = await marketData();
        return json({ source: "CoinLore", donnees: market, avertissement: "Données indicatives, pas un conseil financier." });
      }
      if (path === "/test") {
        const answer = await askAI(env, "Présente-toi en deux phrases et confirme que tu fonctionnes pour SENA CRYPTO AGENT en mode simulation uniquement.");
        return json({ connexion: "REUSSIE", modele: MODEL, reponse_ia: answer, trading_reel: false });
      }
      if (path.startsWith("/agent/")) {
        const id = path.split("/")[2]?.toUpperCase();
        const agent = AGENTS.find(a => a.id === id);
        if (!agent) return json({ erreur: "Agent inconnu", agents: AGENTS.map(a => a.id) }, 404);
        let body = {};
        if (request.method === "POST") body = await request.json().catch(() => ({}));
        const question = body.question || url.searchParams.get("question") || "Fais un point général et explique tes limites.";
        let context = "";
        if (id === "SPOTTER" || id === "ANALYSTE" || id === "RISQUE") {
          try { context = "\nDonnées CoinLore récentes (prix en USD, échantillon des 15 actifs les plus volatils): " + JSON.stringify(await marketData()); }
          catch (e) { context = "\nDonnées de marché indisponibles: " + e.message; }
        }
        const answer = await askAI(env, "Agent: " + agent.id + ". Mission: " + agent.role + "\nQuestion: " + question + context);
        return json({ agent: id, reponse: answer, mode: "SIMULATION", trading_reel: false });
      }
      return json({ erreur: "Route inconnue", routes: ["/", "/status", "/agents", "/test", "/market", "/spotter", "/agent/SPOTTER", "/agent/ANALYSTE", "/agent/RISQUE", "/agent/RECOMPENSES", "/agent/SIMULATEUR"] }, 404);
    } catch (e) {
      return json({ erreur: e.message || "Erreur interne", trading_reel: false }, 500);
    }
  }
};