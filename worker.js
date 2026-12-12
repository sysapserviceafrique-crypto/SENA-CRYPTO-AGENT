const MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const VERSION = "2.0.0";
const AGENTS = [
  { id: "SPOTTER", role: "Surveiller les marchés, détecter les variations inhabituelles et signaler les actifs à examiner." },
  { id: "ANALYSTE", role: "Interpréter les données disponibles, distinguer faits et hypothèses et expliquer les tendances." },
  { id: "RISQUE", role: "Évaluer volatilité, liquidité, concentration et scénarios de perte sans donner d'ordre." },
  { id: "RECOMPENSES", role: "Aider à rechercher des programmes de récompenses gratuits, identifier les signaux d'arnaque et préciser ce qui n'a pas été vérifié en direct." },
  { id: "SIMULATEUR", role: "Calculer des scénarios fictifs à partir des paramètres fournis. Ne jamais exécuter de transaction réelle." }
];
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type",
  "cache-control": "no-store"
};
const json = (data, status = 200) => new Response(JSON.stringify(data, null, 2), {
  status, headers: { ...cors, "content-type": "application/json; charset=utf-8" }
});
const fail = (message, status = 400) => json({ erreur: message, mode: "SIMULATION", trading_reel: false }, status);
const systemPrompt = [
  "Tu es un agent du système SENA CRYPTO AGENT V2.",
  "Réponds en français clair et concis.",
  "Le système est strictement informatif et simulé : ne passe jamais d'ordre réel, ne connecte aucun portefeuille et ne promets aucun gain.",
  "Distingue toujours les données observées, les hypothèses et les informations non vérifiées.",
  "N'invente jamais de prix, volumes, historiques, nouvelles, programmes de récompenses ou agents.",
  "Les seuls agents sont SPOTTER, ANALYSTE, RISQUE, RECOMPENSES et SIMULATEUR.",
  "La source de marché utilisée par le système est CoinLore. Ne l'appelle jamais Binance.",
  "Ne demande jamais de phrase secrète, clé privée, mot de passe ou code de sécurité."
].join(" ");

async function askAI(env, agent, question, context = "") {
  if (!env.OPENROUTER_API_KEY) throw new Error("Secret OPENROUTER_API_KEY absent dans Cloudflare.");
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://sysapserviceafrique-crypto.github.io",
      "X-Title": "SENA CRYPTO AGENT V2"
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: systemPrompt + " Ton identifiant est " + agent.id + ". Mission : " + agent.role },
        { role: "user", content: question + (context ? "\n\nCONTEXTE PARTAGÉ DU SYSTÈME :\n" + context : "") }
      ],
      temperature: 0.2
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "OpenRouter HTTP " + response.status);
  const answer = data.choices?.[0]?.message?.content;
  if (!answer) throw new Error("Réponse IA vide pour " + agent.id);
  return answer;
}

async function marketData() {
  const response = await fetch("https://api.coinlore.com/api/tickers/?start=0&limit=100", {
    headers: { "accept": "application/json" }
  });
  if (!response.ok) throw new Error("CoinLore HTTP " + response.status);
  const payload = await response.json();
  if (!Array.isArray(payload.data)) throw new Error("Format de réponse CoinLore invalide.");
  const assets = payload.data
    .filter(x => x && x.symbol && x.price_usd !== null && Number.isFinite(Number(x.price_usd)))
    .sort((a, b) => Math.abs(Number(b.percent_change_24h || 0)) - Math.abs(Number(a.percent_change_24h || 0)))
    .slice(0, 15)
    .map(x => ({
      actif: x.name,
      symbole: x.symbol,
      prix_usd: Number(x.price_usd),
      variation_24h_pct: x.percent_change_24h === null ? null : Number(x.percent_change_24h),
      volume_24h_usd: x.volume24 === null ? null : Number(x.volume24),
      rang: x.rank === null ? null : Number(x.rank)
    }));
  return { source: "CoinLore", devise: "USD", selection: "15 actifs parmi les 100 premiers retournés, triés par variation absolue sur 24h", horodatage_utc: new Date().toISOString(), donnees: assets };
}

async function readBody(request) {
  try { return await request.json(); }
  catch { throw new Error("Corps JSON invalide. Envoie un objet JSON valide."); }
}

function simulate(input) {
  const fields = ["capital_usd", "allocation_pct", "prix_entree", "prix_sortie"];
  for (const key of fields) {
    if (!Number.isFinite(Number(input[key]))) throw new Error("Paramètre numérique manquant ou invalide : " + key);
  }
  const capital = Number(input.capital_usd);
  const allocation = Number(input.allocation_pct);
  const entry = Number(input.prix_entree);
  const exit = Number(input.prix_sortie);
  const fee = input.frais_pct === undefined ? 0.1 : Number(input.frais_pct);
  const slippage = input.slippage_pct === undefined ? 0.1 : Number(input.slippage_pct);
  if (capital <= 0 || capital > 100000000) throw new Error("capital_usd doit être supérieur à 0 et inférieur ou égal à 100 000 000.");
  if (allocation <= 0 || allocation > 100) throw new Error("allocation_pct doit être entre 0 et 100.");
  if (entry <= 0 || exit <= 0) throw new Error("Les prix d'entrée et de sortie doivent être supérieurs à 0.");
  if (!Number.isFinite(fee) || fee < 0 || fee > 10 || !Number.isFinite(slippage) || slippage < 0 || slippage > 20) throw new Error("Frais ou slippage hors limites (frais 0–10 %, slippage 0–20 %).");
  const budget = capital * allocation / 100;
  const effectiveEntry = entry * (1 + slippage / 100);
  const effectiveExit = exit * (1 - slippage / 100);
  const quantity = budget / effectiveEntry;
  const entryNotional = quantity * effectiveEntry;
  const exitNotional = quantity * effectiveExit;
  const fees = (entryNotional + exitNotional) * fee / 100;
  const gross = exitNotional - entryNotional;
  const net = gross - fees;
  const endCapital = capital + net;
  return {
    type: "SIMULATION_FICTIVE",
    actif: String(input.actif || "ACTIF_TEST").slice(0, 40),
    devise: "USD",
    capital_initial_usd: Number(capital.toFixed(2)),
    allocation_pct: allocation,
    montant_engage_fictif_usd: Number(budget.toFixed(8)),
    prix_entree_saisi: entry,
    prix_sortie_saisi: exit,
    quantite_fictive: Number(quantity.toFixed(12)),
    frais_pct: fee,
    slippage_pct_par_execution: slippage,
    cout_total_frais_estime_usd: Number(fees.toFixed(8)),
    resultat_brut_usd: Number(gross.toFixed(8)),
    resultat_net_usd: Number(net.toFixed(8)),
    rendement_net_sur_capital_pct: Number((net / capital * 100).toFixed(6)),
    capital_final_fictif_usd: Number(endCapital.toFixed(8)),
    hypothese: "Une entrée et une sortie au prix indiqué, avec frais et slippage estimés. Pas de carnet d'ordres, fiscalité ni garantie d'exécution.",
    trading_reel: false
  };
}

async function saveSimulation(env, result) {
  if (!env.DB) return { enregistrement: "NON_PERSISTANT", raison: "Base D1 non encore connectée. Le calcul est effectué, mais aucun historique durable n'est conservé." };
  const id = crypto.randomUUID();
  try {
    await env.DB.prepare("INSERT INTO simulations (id, actif, capital_initial_usd, resultat_net_usd, rendement_pct, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, result.actif, result.capital_initial_usd, result.resultat_net_usd, result.rendement_net_sur_capital_pct, JSON.stringify(result), new Date().toISOString())
      .run();
    return { enregistrement: "SAUVEGARDE_D1", id };
  } catch (e) {
    return { enregistrement: "ECHEC_SAUVEGARDE", raison: "La base D1 est liée mais sa migration SQL doit être appliquée." };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!["GET", "POST"].includes(request.method)) return fail("Méthode non autorisée.", 405);
    try {
      if (path === "/" || path === "/v2") return json({
        projet: "SENA CRYPTO AGENT",
        version: VERSION,
        statut: "ACTIF",
        architecture: "CENTRE DE COMMANDEMENT + 5 AGENTS + SOURCE DE MARCHE + SIMULATEUR",
        agents: AGENTS.map(a => a.id),
        mode: "SIMULATION",
        trading_reel: false,
        routes_v2: ["/v2/status", "/v2/agents", "/v2/market", "/v2/agent/SPOTTER", "/v2/analyze", "/v2/simulate", "/v2/simulate-demo", "/v2/history"],
        note: "La V2 calcule des simulations. L'historique durable nécessite la connexion d'une base Cloudflare D1."
      });
      if (path === "/status" || path === "/v2/status") return json({
        projet: "SENA CRYPTO AGENT",
        version: VERSION,
        statut: "ACTIF",
        modele_ia: MODEL,
        cle_openrouter: env.OPENROUTER_API_KEY ? "CONFIGUREE" : "MANQUANTE",
        base_donnees: env.DB ? "D1_LIEE_MIGRATION_A_VERIFIER" : "NON_CONNECTEE",
        source_marche: "CoinLore",
        agents: AGENTS.map(a => a.id),
        mode: "SIMULATION",
        trading_reel: false
      });
      if (path === "/agents" || path === "/v2/agents") return json({ agents: AGENTS, mode: "SIMULATION", trading_reel: false });
      if (path === "/market" || path === "/spotter" || path === "/market-test" || path === "/v2/market") {
        const market = await marketData();
        return json({ ...market, avertissement: "Données indicatives, instantané de marché et non conseil financier.", trading_reel: false });
      }
      if (path === "/test") {
        const answer = await askAI(env, AGENTS[0], "Confirme en deux phrases que le système est connecté et fonctionne exclusivement en simulation.");
        return json({ connexion: "REUSSIE", modele: MODEL, reponse_ia: answer, trading_reel: false });
      }
      if (path === "/v2/simulate-demo" && request.method === "GET") {
        const input = {
          actif: "BTC_TEST",
          capital_usd: 1000,
          allocation_pct: 10,
          prix_entree: 60000,
          prix_sortie: 63000,
          frais_pct: 0.1,
          slippage_pct: 0.1
        };
        const result = simulate(input);
        const persistence = await saveSimulation(env, result);
        return json({ ...result, stockage: persistence, demonstration: true, mode: "SIMULATION" });
      }
      if (path === "/v2/simulate" && request.method === "POST") {
        const input = await readBody(request);
        const result = simulate(input);
        const persistence = await saveSimulation(env, result);
        return json({ ...result, stockage: persistence, mode: "SIMULATION" });
      }
      if (path === "/v2/history") {
        if (!env.DB) return json({ statut: "BASE_NON_CONNECTEE", simulations: [], message: "Les calculs fonctionnent, mais l'historique durable sera disponible après connexion de Cloudflare D1.", trading_reel: false });
        const result = await env.DB.prepare("SELECT id, actif, capital_initial_usd, resultat_net_usd, rendement_pct, created_at FROM simulations ORDER BY created_at DESC LIMIT 50").all();
        return json({ statut: "OK", simulations: result.results || [], trading_reel: false });
      }
      if (path === "/v2/analyze" && request.method === "POST") {
        const body = await readBody(request);
        const question = String(body.question || "Fais un bilan du marché et indique les limites des données.").slice(0, 2000);
        let market;
        try { market = await marketData(); }
        catch (e) { market = { source: "CoinLore", indisponible: e.message, donnees: [] }; }
        const sharedContext = JSON.stringify(market);
        const results = await Promise.all(AGENTS.map(async agent => {
          try {
            const prompt = agent.id === "RECOMPENSES"
              ? question + "\nPour les récompenses : ne prétends pas avoir vérifié des offres en direct. Donne une méthode de recherche sûre et précise qu'aucune offre n'est validée sans vérification externe."
              : agent.id === "SIMULATEUR"
                ? question + "\nNe calcule pas de trade sans paramètres chiffrés fournis. Explique le type de scénario qui pourrait être testé."
                : question;
            return { agent: agent.id, statut: "OK", reponse: await askAI(env, agent, prompt, sharedContext) };
          } catch (e) { return { agent: agent.id, statut: "ERREUR", erreur: e.message }; }
        }));
        return json({
          mission: "ANALYSE_COORDONNEE",
          question,
          source_partagee: market.source || "CoinLore",
          horodatage_donnees: market.horodatage_utc || null,
          resultats: results,
          mode: "SIMULATION",
          trading_reel: false
        });
      }
      if (path.startsWith("/agent/") || path.startsWith("/v2/agent/")) {
        const id = path.split("/").pop()?.toUpperCase();
        const agent = AGENTS.find(a => a.id === id);
        if (!agent) return json({ erreur: "Agent inconnu", agents: AGENTS.map(a => a.id) }, 404);
        const body = request.method === "POST" ? await readBody(request) : {};
        const question = String(body.question || url.searchParams.get("question") || "Présente ta mission, les données disponibles et tes limites.").slice(0, 2000);
        let context = "";
        if (["SPOTTER", "ANALYSTE", "RISQUE"].includes(id)) {
          try { context = JSON.stringify(await marketData()); }
          catch (e) { context = "Données de marché indisponibles : " + e.message; }
        }
        const answer = await askAI(env, agent, question, context);
        return json({ agent: id, reponse: answer, mode: "SIMULATION", trading_reel: false });
      }
      return json({
        erreur: "Route inconnue",
        routes: ["/", "/status", "/agents", "/market", "/test", "/v2/status", "/v2/agents", "/v2/market", "POST /v2/analyze", "POST /v2/simulate", "/v2/history", "/v2/agent/{ID}"],
        trading_reel: false
      }, 404);
    } catch (e) {
      return json({ erreur: e.message || "Erreur interne", mode: "SIMULATION", trading_reel: false }, 500);
    }
  }
};