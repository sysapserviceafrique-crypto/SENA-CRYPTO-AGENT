const MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const VERSION = "2.12.0";
const AGENTS = [
  { id: "SPOTTER", role: "Surveiller les marchés, détecter les variations inhabituelles et signaler les actifs à examiner." },
  { id: "ANALYSTE", role: "Interpréter les données disponibles, distinguer faits et hypothèses et expliquer les tendances." },
  { id: "RISQUE", role: "Évaluer volatilité, liquidité, concentration et scénarios de perte sans donner d'ordre." },
  { id: "RECOMPENSES", role: "Analyser le registre de campagnes vérifiées, contrôler les conditions, les dates, les restrictions géographiques, les dépôts et les frais. Ne jamais prétendre avoir participé ou reçu une récompense sans preuve." },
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


function classifyCampaign(title, platform = "Binance") {
  const text = String(title || "").toLowerCase();
  if (/\b(p2p|trading|trade|spot|futures|margin|volume|transaction|exchange)\b/i.test(text)) {
    return { status: "EXCLUE_TRADING", country: "Côte d'Ivoire : non vérifiée", requirements: "Titre détecté comme lié au trading ou à une transaction. Exclu automatiquement selon la règle sans trading ; conditions complètes à relire avant toute autre conclusion.", deposit: "NON RETENU — trading/transaction détecté" };
  }
  if (/\b(buy crypto|purchase|acheter|achat)\b/i.test(text)) {
    return { status: "EXCLUE_ACHAT", country: "Côte d'Ivoire : non vérifiée", requirements: "Titre détecté comme exigeant un achat de cryptoactifs. Exclu automatiquement selon la règle sans achat.", deposit: "ACHAT DE CRYPTO DÉTECTÉ DANS LE TITRE" };
  }
  if (/\b(deposit|depositing|top.?up|minimum deposit|dépôt|recharge)\b/i.test(text)) {
    return { status: "EXCLUE_DEPOT", country: "Côte d'Ivoire : non vérifiée", requirements: "Titre détecté comme exigeant un dépôt ou une recharge. Exclu automatiquement selon la règle sans dépôt.", deposit: "OUI / DÉPÔT DÉTECTÉ DANS LE TITRE" };
  }
  if (/\b(locked|lock|staking|stake|locked earn|blocage|bloquer)\b/i.test(text)) {
    return { status: "EXCLUE_BLOCAGE", country: "Côte d'Ivoire : non vérifiée", requirements: "Titre détecté comme impliquant un blocage ou du staking. Exclu automatiquement selon la règle sans fonds immobilisés.", deposit: "BLOCAGE DE FONDS DÉTECTÉ DANS LE TITRE" };
  }
  if (/new users only|new user|registered after|created after|newly registered|nouveaux utilisateurs uniquement|nouveau compte/i.test(text)) {
    if (platform === "Binance") return { status: "NON_ELIGIBLE_COMPTE_EXISTANT", country: "Côte d'Ivoire : non vérifiée", requirements: "Offre apparemment réservée aux nouveaux comptes Binance. Le compte Binance de l'utilisateur est déjà existant ; non retenue.", deposit: "AUCUN DÉPÔT CONFIRMÉ — critère nouveau compte" };
    return { status: "A_VERIFIER", country: "Éligibilité liée à l'ancienneté du compte à vérifier", requirements: "Offre apparemment réservée aux nouveaux comptes sur " + platform + ". L'ancienneté du compte de l'utilisateur sur cette plateforme n'est pas connue.", deposit: "AUCUN DÉPÔT CONFIRMÉ — critère nouveau compte à vérifier" };
  }
  return { status: "A_VERIFIER", country: "Côte d'Ivoire : éligibilité à vérifier dans le compte", requirements: "Annonce détectée. Pays admis, date d'inscription, KYC, tâches, stock de récompenses et conditions complètes non encore confirmés.", deposit: "INCONNU — vérifier dépôt, achat, trading ou blocage de fonds" };
}

async function discoverBinanceCampaigns(env) {
  if (!env.DB) throw new Error("Base D1 non connectée.");
  const sources = [
    "https://www.binance.com/en/support/announcement/",
    "https://www.binance.com/en/press",
    "https://t.me/s/binance_announcements",
    "https://announcements.bybit.com/en/",
    "https://www.okx.com/help/section/announcements-latest-announcements",
    "https://www.okx.com/help/section/latest-events"
  ];
  const keywords = /airdrop|learn.?earn|reward|rewards|launchpool|megadrop|campaign|token voucher|word of the day|bonus blitz|giveaway|community rewards|activity|quiz/i;
  const clean = value => value.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const found = new Map();
  const sourceResults = [];
  for (const sourceUrl of sources) {
    try {
      const response = await fetch(sourceUrl, { headers: { "accept": "text/html", "user-agent": "SENA-CRYPTO-AGENT/2.3 campaign-discovery" } });
      if (!response.ok) { sourceResults.push({ source: sourceUrl, statut: "HTTP_" + response.status }); continue; }
      const html = await response.text();
      let analyzed = 0;
      if (sourceUrl.includes("t.me/s/binance_announcements")) {
        // Le titre et les conditions sont dans le corps du post, pas dans le lien "Learn more here".
        const posts = [...html.matchAll(/<div class="tgme_widget_message_wrap[^"]*"[^>]*>[\s\S]*?(?=<div class="tgme_widget_message_wrap|$)/gi)];
        analyzed = posts.length;
        for (const post of posts) {
          const block = post[0];
          const bodyMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
          const messageText = clean(bodyMatch ? bodyMatch[1] : block);
          if (!messageText || !keywords.test(messageText)) continue;
          const links = [...block.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)].map(m => m[1].replace(/&amp;/g, "&").replace(/\\u002F/g, "/"));
          const official = links.find(link => /^https:\/\/www\.binance\.com\/(en\/(press|support\/announcement|square\/post|blog)\/)/i.test(link));
          if (!official) continue;
          const normalized = official.split("?")[0];
          const idPart = normalized.split("/").filter(Boolean).slice(-2).join("-").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0,90);
          const id = "binance-auto-" + (idPart || crypto.randomUUID().slice(0,12));
          found.set(id, { id, title: messageText.slice(0,240), official_url: normalized, source_url: sourceUrl });
        }
      } else {
        const anchors = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
        analyzed = anchors.length;
        for (const match of anchors) {
          const title = clean(match[2]);
          let link = match[1].replace(/\\u002F/g, "/").replace(/&amp;/g, "&");
          if (!title || title.length < 12 || !keywords.test(title)) continue;
          if (link.startsWith("/")) link = new URL(link, sourceUrl).toString();
          let linkUrl;
          try { linkUrl = new URL(link); } catch { continue; }
          const host = linkUrl.hostname.toLowerCase();
          const platform = /(^|\.)bybit\.com$|(^|\.)bybitglobal\.com$/.test(host) ? "Bybit" : /(^|\.)okx\.com$/.test(host) ? "OKX" : /(^|\.)(binance\.com|binance\.bh)$/.test(host) ? "Binance" : null;
          if (!platform || linkUrl.protocol !== "https:") continue;
          const validPath = platform === "Binance" ? /^\/(en\/(press|support\/announcement|square\/post))/i.test(linkUrl.pathname) : platform === "Bybit" ? /\/article\//i.test(linkUrl.pathname) : /\/help\//i.test(linkUrl.pathname);
          if (!validPath) continue;
          if (link.replace(/\/$/, "") === sourceUrl.replace(/\/$/, "")) continue;
          const normalized = link.split("?")[0];
          const idPart = normalized.split("/").filter(Boolean).slice(-2).join("-").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0,90);
          const id = platform.toLowerCase() + "-auto-" + (idPart || crypto.randomUUID().slice(0,12));
          found.set(id, { id, platform, title: title.slice(0,240), official_url: normalized, source_url: sourceUrl });
        }
      }
      sourceResults.push({ source: sourceUrl, statut: "OK", liens_analyses: analyzed });
    } catch (error) {
      sourceResults.push({ source: sourceUrl, statut: "ERREUR", detail: error.message });
    }
  }
  const now = new Date().toISOString();
  let saved = 0;
  const classificationCounts = {};
  for (const item of [...found.values()].slice(0,60)) {
    const classification = classifyCampaign(item.title, item.platform || "Binance");
    classificationCounts[classification.status] = (classificationCounts[classification.status] || 0) + 1;
    await env.DB.prepare("INSERT INTO reward_campaigns (id, platform, title, reward_asset, reward_amount, eligibility_country, start_at, end_at, requirements, deposit_required, fee_notes, status, official_url, source_url, last_verified_at, created_at) VALUES (?, ?, ?, NULL, NULL, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, eligibility_country=excluded.eligibility_country, requirements=excluded.requirements, deposit_required=excluded.deposit_required, status=excluded.status, official_url=excluded.official_url, source_url=excluded.source_url, last_verified_at=excluded.last_verified_at")
      .bind(item.id, item.platform || "Binance", item.title, classification.country, classification.requirements, classification.deposit, "Frais, retrait et durée de validité à vérifier", classification.status, item.official_url, item.source_url, now, now).run();
    saved++;
    const checks = [
      ["country", "Vérifier que la campagne est ouverte aux résidents de Côte d’Ivoire, y compris les campagnes internationales"],
      ["terms", "Lire les conditions complètes et la période"],
      ["zero-cost", "Confirmer zéro dépôt, achat, trading ou blocage de fonds"]
    ];
    for (const [suffix, taskName] of checks) {
      const taskStatus = classification.status === "A_VERIFIER" ? "A_VERIFIER" : "NON_REQUISE";
      await env.DB.prepare("INSERT OR IGNORE INTO reward_tasks (id, campaign_id, task_name, task_type, status, requires_user, official_url, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)")
        .bind(item.id + "-check-" + suffix, item.id, taskName, "VERIFICATION", taskStatus, taskStatus === "A_VERIFIER" ? 1 : 0, item.official_url, now, now).run();
    }
    if (classification.status !== "A_VERIFIER") {
      await env.DB.prepare("UPDATE reward_tasks SET status = 'NON_REQUISE', requires_user = 0, updated_at = ? WHERE campaign_id = ? AND status IN ('A_VERIFIER','EN_ATTENTE')").bind(now, item.id).run();
    }
  }
  return { sources: sourceResults, annonces_pertinentes_detectees: found.size, campagnes_enregistrees_ou_actualisees: saved, classifications_automatiques: classificationCounts, verifie_le: now, statut: "DETECTION_AUTOMATIQUE_A_CONFIRMER", note: "Une annonce détectée ne prouve ni l'éligibilité en Côte d'Ivoire, ni l'absence de dépôt, ni l'ouverture de la campagne. Les offres exigeant achat, trading ou blocage de fonds restent à écarter selon la préférence sans dépôt." };
}



async function reviewPendingCampaigns(env) {
  if (!env.DB) throw new Error("Base D1 non connectée.");
  const pending = await env.DB.prepare(
    "SELECT id, title, official_url FROM reward_campaigns WHERE status = 'A_VERIFIER' AND (requirements IS NULL OR requirements NOT LIKE '%Preuve relevée :%') ORDER BY last_verified_at DESC LIMIT 8"
  ).all();
  const reviewed = [];
  for (const campaign of pending.results || []) {
    const now = new Date().toISOString();
    try {
      const u = new URL(campaign.official_url);
      if (u.protocol !== "https:" || !/(^|\.)(binance\.com|binance\.bh|bybit\.com|bybitglobal\.com|okx\.com)$/i.test(u.hostname)) {
        throw new Error("Domaine officiel de plateforme non autorisé.");
      }
      const response = await fetch(u.toString(), {
        headers: { "accept": "text/html", "user-agent": "SENA-CRYPTO-AGENT/2.8 campaign-review" },
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error("Page officielle HTTP " + response.status);
      const html = await response.text();
      const pageText = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;|&#160;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&#x27;/gi, "'")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 14000);
      if (pageText.length < 250) throw new Error("Contenu officiel trop court pour vérifier les conditions.");
      const agent = AGENTS.find(x => x.id === "RECOMPENSES");
      const prompt = [
        "Analyse cette annonce officielle pour une personne résidant en Côte d'Ivoire, mais recherche les campagnes à portée MONDIALE : ne limite jamais la recherche aux campagnes ivoiriennes. Une campagne mondiale ou ouverte à plusieurs pays peut être retenue même si elle est annoncée depuis l’Europe, l’Asie ou une autre région, à condition que les résidents de Côte d’Ivoire puissent légalement participer. Une campagne réservée aux résidents/citoyens d’un pays ou territoire précis (ex. résidents de l’UE uniquement) n’est pas admissible si l’utilisateur n’y réside pas.",
        "Réponds UNIQUEMENT par un objet JSON valide, sans markdown, avec les champs :",
        '{"status":"ELIGIBLE_SANS_DEPOT|EXCLUE_TRADING|EXCLUE_ACHAT|EXCLUE_DEPOT|EXCLUE_BLOCAGE|NON_ELIGIBLE_COMPTE_EXISTANT|A_VERIFIER","country":"OUVERTE_INTERNATIONAL|COTE_IVOIRE_ADMISE|REFUSEE|RESTREINTE_AUTRE_PAYS|INCONNUE","deposit":"NON|OUI|INCONNU","trading":"NON|OUI|INCONNU","purchase":"NON|OUI|INCONNU","locking":"NON|OUI|INCONNU","kyc":"OUI|NON|INCONNU","human_action":"OUI|NON|INCONNU","reason":"explication française courte","evidence":"court extrait exact de la page ou INSUFFISANT"}',
        "Règles : accepte les campagnes explicitement mondiales ou ouvertes à plusieurs pays, même si elles sont annoncées depuis l’Europe ou ailleurs, si aucun texte ne réserve la participation à une résidence/citoyenneté étrangère et si les résidents de Côte d’Ivoire ne sont pas exclus. Si une résidence étrangère précise est obligatoire (ex. UE uniquement), classe RESTREINTE_AUTRE_PAYS et exclue pour cet utilisateur. Ne suppose jamais qu’une campagne est mondiale si le texte est ambigu : toute inconnue implique A_VERIFIER. Exclure toute campagne exigeant dépôt, achat, trading, frais ou blocage de fonds. Ne considère jamais un quiz ou une tâche comme déjà effectué. N'invente aucun fait.",
        "Titre : " + campaign.title,
        "URL : " + campaign.official_url,
        "CONTENU OFFICIEL : " + pageText
      ].join("\n");
      const raw = await askAI(env, agent, prompt);
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("Réponse d'analyse non structurée.");
      const result = JSON.parse(match[0]);
      const allowed = ["ELIGIBLE_SANS_DEPOT","EXCLUE_TRADING","EXCLUE_ACHAT","EXCLUE_DEPOT","EXCLUE_BLOCAGE","EXCLUE_GEO","NON_ELIGIBLE_COMPTE_EXISTANT","A_VERIFIER"];
      const status = allowed.includes(result.status) ? result.status : "A_VERIFIER";
      const country = ["OUVERTE_INTERNATIONAL","COTE_IVOIRE_ADMISE","REFUSEE","RESTREINTE_AUTRE_PAYS","INCONNUE"].includes(result.country) ? result.country : "INCONNUE";
      const unknown = country === "INCONNUE" || result.deposit === "INCONNU" || result.trading === "INCONNU" || result.purchase === "INCONNU" || result.locking === "INCONNU";
      const safeStatus = status === "ELIGIBLE_SANS_DEPOT" && !unknown && (country === "OUVERTE_INTERNATIONAL" || country === "COTE_IVOIRE_ADMISE") &&
        result.deposit === "NON" && result.trading === "NON" && result.purchase === "NON" && result.locking === "NON"
        ? "ELIGIBLE_SANS_DEPOT" : (country === "RESTREINTE_AUTRE_PAYS" || country === "REFUSEE" ? "EXCLUE_GEO" : status.startsWith("EXCLUE_") || status === "NON_ELIGIBLE_COMPTE_EXISTANT" ? status : "A_VERIFIER");
      const reason = String(result.reason || "Conditions à vérifier").slice(0, 900);
      const evidence = String(result.evidence || "INSUFFISANT").slice(0, 500);
      const requirements = reason + " · Preuve relevée : " + evidence;
      const deposit = "Dépôt: " + (result.deposit || "INCONNU") + " ; trading: " + (result.trading || "INCONNU") + " ; achat: " + (result.purchase || "INCONNU") + " ; blocage: " + (result.locking || "INCONNU");
      await env.DB.prepare("UPDATE reward_campaigns SET status = ?, eligibility_country = ?, requirements = ?, deposit_required = ?, fee_notes = ?, last_verified_at = ? WHERE id = ?")
        .bind(safeStatus, country === "OUVERTE_INTERNATIONAL" ? "Campagne ouverte à l’international selon le texte officiel" : country === "COTE_IVOIRE_ADMISE" ? "Côte d’Ivoire admise selon le texte officiel" : country === "REFUSEE" ? "Côte d’Ivoire exclue par le texte officiel" : country === "RESTREINTE_AUTRE_PAYS" ? "Réservée à un autre pays/région — non admissible" : "Portée géographique non confirmée", requirements, deposit, "Analyse IA du texte officiel ; vérifier toute ambiguïté avant participation.", now, campaign.id).run();
      const checks = [
        ["country", "Vérifier l’ouverture internationale et l’éligibilité du résident ivoirien", (country === "OUVERTE_INTERNATIONAL" || country === "COTE_IVOIRE_ADMISE") ? "CONFIRME" : country === "RESTREINTE_AUTRE_PAYS" || country === "REFUSEE" ? "EXCLU" : "A_VERIFIER"],
        ["costs", "Vérifier zéro dépôt, achat, trading et blocage", safeStatus === "ELIGIBLE_SANS_DEPOT" ? "CONFIRME" : safeStatus.startsWith("EXCLUE_") ? "EXCLU" : "A_VERIFIER"],
        ["participation", "Participation sur le compte personnel", result.human_action === "NON" ? "A_VERIFIER" : "ACTION_HUMAINE_REQUISE"]
      ];
      for (const [suffix, name, taskStatus] of checks) {
        await env.DB.prepare("INSERT OR REPLACE INTO reward_tasks (id, campaign_id, task_name, task_type, status, requires_user, official_url, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM reward_tasks WHERE id = ?), ?), ?)")
          .bind(campaign.id + "-review-" + suffix, campaign.id, name, "VERIFICATION", taskStatus, 1, campaign.official_url, JSON.stringify({ evidence, reason, country, status: safeStatus }), campaign.id + "-review-" + suffix, now, now).run();
      }
      reviewed.push({ campaign_id: campaign.id, status: safeStatus, country, preuve: evidence });
    } catch (error) {
      const reason = ("Échec de vérification automatique : " + String(error.message || error)).slice(0, 900);
      await env.DB.prepare("UPDATE reward_campaigns SET requirements = ?, fee_notes = ?, last_verified_at = ? WHERE id = ?")
        .bind(reason, "Nouvel essai prévu au prochain cycle automatique ; aucune éligibilité confirmée.", now, campaign.id).run().catch(() => {});
      reviewed.push({ campaign_id: campaign.id, status: "A_VERIFIER", erreur: error.message });
    }
  }
  return { campagnes_analysees: reviewed.length, resultats: reviewed, limite: "L'analyse automatique ne réalise pas les actions sur un compte Binance connecté. CAPTCHA, quiz interactifs, consentement, KYC et signatures restent des étapes personnelles." };
}

function isEvmAddress(value) { return /^0x[a-fA-F0-9]{40}$/.test(String(value || "")); }
function isBitcoinAddress(value) { return /^(bc1[ac-hj-np-z02-9]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(String(value || "")); }
async function walletSnapshot(env) {
  const addresses = {
    evm: String(env.WALLET_EVM_ADDRESS || "").trim(),
    bitcoin: String(env.WALLET_BTC_ADDRESS || "").trim()
  };
  const evmValid = isEvmAddress(addresses.evm);
  const btcValid = isBitcoinAddress(addresses.bitcoin);
  if (!evmValid && !btcValid) {
    return {
      statut: "NON_CONFIGURE",
      horodatage_utc: new Date().toISOString(),
      adresses: {},
      soldes: [],
      jetons: { reseaux: [], total_jetons_detectes: 0 },
      securite: "Aucune adresse de portefeuille n'est configurée. Aucun portefeuille tiers ou exemple n'est surveillé.",
      suivi: "Pour activer le suivi, configurer uniquement une adresse publique que l'utilisateur contrôle dans WALLET_EVM_ADDRESS et/ou WALLET_BTC_ADDRESS. Ne jamais fournir de clé privée ou phrase de récupération."
    };
  }
  const jobs = [];
  if (evmValid) {
    jobs.push(
      rpcBalance("Ethereum", ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com", "https://public.1rpc.io/eth", "https://eth.drpc.org", "https://mainnet.gateway.tenderly.co"], addresses.evm),
      rpcBalance("BNB Smart Chain", ["https://bsc-dataseed.binance.org", "https://bsc-rpc.publicnode.com", "https://public.1rpc.io/bnb"], addresses.evm),
      rpcBalance("Polygon", ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org", "https://public.1rpc.io/matic", "https://polygon.llamarpc.com"], addresses.evm),
      rpcBalance("Arbitrum One", ["https://arbitrum-one-rpc.publicnode.com", "https://arbitrum.llamarpc.com", "https://public.1rpc.io/arbitrum", "https://arb1.arbitrum.io/rpc"], addresses.evm)
    );
  }
  if (btcValid) {
    jobs.push((async () => {
      try {
        const response = await fetch("https://mempool.space/api/address/" + encodeURIComponent(addresses.bitcoin), { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const data = await response.json();
        const funded = Number(data.chain_stats?.funded_txo_sum || 0);
        const spent = Number(data.chain_stats?.spent_txo_sum || 0);
        const memFunded = Number(data.mempool_stats?.funded_txo_sum || 0);
        const memSpent = Number(data.mempool_stats?.spent_txo_sum || 0);
        return { reseau: "Bitcoin", actif: "BTC", solde: (funded - spent + memFunded - memSpent) / 1e8, statut: "OK", confirmations: "Solde confirmé + mempool" };
      } catch (error) { return { reseau: "Bitcoin", actif: "BTC", statut: "INDISPONIBLE", detail: error.message }; }
    })());
  }
  const balances = await Promise.all(jobs);
  const now = new Date().toISOString();
  for (const item of balances) {
    if (item.statut !== "OK" || !env.DB) continue;
    try {
      const walletAddress = item.reseau === "Bitcoin" ? addresses.bitcoin : addresses.evm;
      const previous = await env.DB.prepare("SELECT balance FROM wallet_snapshots WHERE network = ? AND wallet_address = ? ORDER BY checked_at DESC LIMIT 1").bind(item.reseau, walletAddress).all();
      if (previous.results && previous.results.length) {
        const before = Number(previous.results[0].balance);
        const delta = item.solde - before;
        item.variation_depuis_controle_precedent = delta;
        item.evolution = delta > 0.0000000001 ? "AUGMENTATION_DE_SOLDE" : delta < -0.0000000001 ? "DIMINUTION_DE_SOLDE" : "STABLE";
      } else {
        item.evolution = "PREMIER_RELEVE";
      }
      await env.DB.prepare("INSERT INTO wallet_snapshots (network, asset, balance, checked_at, wallet_address) VALUES (?, ?, ?, ?, ?)").bind(item.reseau, item.actif, item.solde, now, walletAddress).run();
    } catch (error) {
      item.suivi_historique = "NON_ENREGISTRE";
    }
  }
  const tokenSnapshot = evmValid
    ? await walletTokenSnapshot(env, addresses.evm)
    : { horodatage_utc: now, reseaux: [], total_jetons_detectes: 0, note: "Aucune adresse EVM configurée." };
  return {
    statut: "LECTURE_SEULE",
    horodatage_utc: now,
    jetons: tokenSnapshot,
    adresses: { ...(evmValid ? { EVM: addresses.evm } : {}), ...(btcValid ? { Bitcoin: addresses.bitcoin } : {}) },
    soldes: balances,
    securite: "Aucune clé privée, phrase de récupération, signature ou transaction utilisée. Seules les adresses publiques configurées sont consultées.",
    suivi: env.DB ? "Les soldes sont comparés au dernier relevé. Une hausse n'est pas une preuve de récompense : il faut identifier la transaction." : "Historique non disponible."
  };
}


const TOKEN_NETWORKS = [
  {
    reseau: "Ethereum",
    rpc: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com", "https://public.1rpc.io/eth", "https://eth.drpc.org", "https://mainnet.gateway.tenderly.co"],
    tokens: [
      { symbole: "USDT", nom: "Tether USD", contrat: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
      { symbole: "USDC", nom: "USD Coin", contrat: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      { symbole: "DAI", nom: "Dai Stablecoin", contrat: "0x6B175474E89094C44Da98b954EedeAC495271d0F", decimals: 18 }
    ]
  },
  {
    reseau: "BNB Smart Chain",
    rpc: ["https://bsc-dataseed.binance.org", "https://bsc-rpc.publicnode.com", "https://public.1rpc.io/bnb"],
    tokens: [
      { symbole: "USDT", nom: "Tether USD (BEP-20)", contrat: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 },
      { symbole: "USDC", nom: "USD Coin (BEP-20)", contrat: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 }
    ]
  },
  {
    reseau: "Polygon",
    rpc: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org", "https://public.1rpc.io/matic", "https://polygon.llamarpc.com"],
    tokens: [
      { symbole: "USDT", nom: "Tether USD (Polygon)", contrat: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimals: 6 },
      { symbole: "USDC", nom: "USD Coin (Polygon)", contrat: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6 },
      { symbole: "USDC.e", nom: "Bridged USDC (Polygon)", contrat: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", decimals: 6 }
    ]
  },
  {
    reseau: "Arbitrum One",
    rpc: ["https://arbitrum-one-rpc.publicnode.com", "https://arbitrum.llamarpc.com", "https://public.1rpc.io/arbitrum", "https://arb1.arbitrum.io/rpc"],
    tokens: [
      { symbole: "USDT", nom: "Tether USD (Arbitrum)", contrat: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
      { symbole: "USDC", nom: "USD Coin (Arbitrum)", contrat: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 }
    ]
  }
];
async function rpcTokenBalance(endpoints, tokenAddress, walletAddress) {
  const paddedWallet = walletAddress.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const callData = "0x70a08231" + paddedWallet;
  const errors = [];
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: tokenAddress, data: callData }, "latest"] }),
        signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const payload = await response.json();
      if (payload.error) throw new Error(payload.error.message || "Erreur RPC");
      if (typeof payload.result !== "string" || !/^0x[0-9a-f]*$/i.test(payload.result)) throw new Error("Réponse RPC invalide");
      return BigInt(payload.result || "0x0");
    } catch (error) { errors.push(error.message); }
  }
  throw new Error(errors.slice(0, 2).join(" ; ") || "RPC indisponible");
}
async function walletTokenSnapshot(env, address) {
  if (!isEvmAddress(address)) return { horodatage_utc: new Date().toISOString(), reseaux: [], total_jetons_detectes: 0, note: "Adresse EVM publique non configurée ou invalide." };
  const checkedAt = new Date().toISOString();
  const results = await Promise.all(TOKEN_NETWORKS.map(async network => {
    const tokens = [];
    const errors = [];
    let rpcAvailable = false;
    for (const token of network.tokens) {
      try {
        const raw = await rpcTokenBalance(network.rpc, token.contrat, address);
        rpcAvailable = true;
        const amount = Number(raw) / Math.pow(10, token.decimals);
        if (!Number.isFinite(amount) || amount <= 0) continue;
        const item = {
          reseau: network.reseau, symbole: token.symbole, nom: token.nom,
          contrat: token.contrat, solde: amount, valeur_usd: null,
          verifie: true, source: "RPC direct · contrat de jeton connu"
        };
        tokens.push(item);
        if (env.DB) {
          await env.DB.prepare("INSERT INTO wallet_token_snapshots (network, token_contract, token_symbol, token_name, balance, usd_value, source, checked_at, wallet_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(item.reseau, item.contrat.toLowerCase(), item.symbole, item.nom, String(item.solde), null, "RPC direct", checkedAt, address.toLowerCase()).run();
        }
      } catch (error) { errors.push(token.symbole + ": " + error.message); }
    }
    const status = rpcAvailable || errors.length < network.tokens.length ? "OK" : "INDISPONIBLE";
    return {
      reseau: network.reseau, statut: status, nombre_jetons: tokens.length,
      jetons: tokens,
      source: "RPC public · lecture eth_call",
      detail: status === "INDISPONIBLE" ? errors.slice(0, 2).join(" ; ") : (tokens.length ? "Contrats connus vérifiés sur la blockchain." : "Aucun solde positif parmi les contrats surveillés. Les autres jetons ne sont pas inclus.")
    };
  }));
  return {
    horodatage_utc: checkedAt, reseaux: results,
    total_jetons_detectes: results.reduce((n, x) => n + x.jetons.length, 0),
    note: "Lecture publique uniquement. Surveillance ciblée des contrats USDT, USDC, USDC.e et DAI indiqués. Les autres ERC-20/BEP-20, NFT et réseaux non listés peuvent manquer. Les noms et contrats sont une liste de surveillance, pas une garantie de valeur."
  };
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

const DASHBOARD_HTML = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#071b16"><meta name="description" content="Suivi des campagnes de récompenses et du portefeuille SENA CRYPTO AGENT."><link rel="manifest" href="/manifest.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><title>SENA CRYPTO AGENT</title>
<style>
:root{color-scheme:dark;--bg:#071b16;--panel:#102820;--line:#24483b;--green:#31d18a;--muted:#a8c2b5;--orange:#f3a64b}
*{box-sizing:border-box}body{margin:0;background:linear-gradient(160deg,#071b16,#0b211b 55%,#102d22);color:#f4fff9;font:15px system-ui,Arial,sans-serif}header{padding:24px 18px 18px;border-bottom:1px solid var(--line);background:#071b16}main{max-width:1050px;margin:auto;padding:18px}h1{font-size:25px;margin:0 0 6px;letter-spacing:.3px}h2{font-size:18px;margin:0 0 14px}p{color:var(--muted);line-height:1.5}.sub{margin:0}.pill{display:inline-block;border:1px solid #267451;color:var(--green);padding:5px 10px;border-radius:30px;font-size:12px;margin:12px 5px 0 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:13px;margin:16px 0}.card{background:linear-gradient(145deg,#102820,#0d211b);border:1px solid var(--line);border-radius:15px;padding:16px;min-width:0}.muted{color:var(--muted)}.agent{border-left:3px solid var(--green)}.agent b{display:block;margin-bottom:5px}.stat{font-size:23px;font-weight:700;margin:5px 0}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}button{background:var(--green);color:#052015;border:0;border-radius:10px;padding:11px 15px;font-weight:700;cursor:pointer}button.secondary{background:#203f32;color:#eafff3;border:1px solid #37614e}button:disabled{opacity:.5}input{width:100%;background:#071b16;color:#fff;border:1px solid #355748;border-radius:9px;padding:11px;margin:5px 0 12px}label{font-size:13px;color:var(--muted)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#06150f;border:1px solid var(--line);padding:12px;border-radius:10px;color:#d9f7e8;max-height:420px;overflow:auto}.notice{border-left:3px solid var(--orange);padding:10px 13px;background:#2b2417;border-radius:8px;color:#f6d8a8;font-size:13px}footer{text-align:center;color:var(--muted);padding:25px;font-size:12px}
</style></head><body>
<header><h1>SENA CRYPTO AGENT</h1><p class="sub">Centre de commande · Version ${VERSION} · Recherche et vérification automatiques</p><span class="pill" id="status">Connexion en cours…</span><span class="pill">5 agents IA</span><span class="pill">Trading réel désactivé</span></header>
<main>
<div class="notice">Ce tableau de bord fournit des informations et des calculs fictifs. Il ne passe aucun ordre et ne garantit aucun gain. Les données de marché peuvent être retardées ou indisponibles.</div>
<section class="grid">
<div class="card"><div class="muted">État du système</div><div class="stat" id="system">Vérification…</div><div class="muted" id="model">—</div></div>
<div class="card"><div class="muted">Source de marché</div><div class="stat">CoinLore</div><div class="muted" id="market-time">En attente de données</div></div>
<div class="card"><div class="muted">Historique</div><div class="stat" id="history-count">—</div><div class="muted">Simulations enregistrées dans D1</div></div>
</section>
<h2>Derniers cycles automatiques</h2><section class="card"><div class="row"><button class="secondary" id="refresh-runs">Actualiser les exécutions</button></div><div id="agent-runs" class="muted">Lecture des dernières exécutions…</div></section>
<h2>Les cinq agents</h2><section class="grid">
<div class="card agent"><b>SPOTTER</b><span class="muted">Repère les variations et actifs à surveiller.</span></div>
<div class="card agent"><b>ANALYSTE</b><span class="muted">Interprète les données et explique les tendances.</span></div>
<div class="card agent"><b>RISQUE</b><span class="muted">Évalue volatilité, liquidité et scénarios de perte.</span></div>
<div class="card agent"><b>RECOMPENSES</b><span class="muted">Aide à repérer les récompenses gratuites et les arnaques.</span></div>
<div class="card agent"><b>SIMULATEUR</b><span class="muted">Teste des scénarios fictifs, sans transaction réelle.</span></div>
</section>
<section class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2>Campagnes de récompenses</h2><div class="row"><button class="secondary" id="refresh-rewards">Actualiser</button></div></div><p>Recherche automatique toutes les six heures. Utilise « Actualiser » pour consulter les dernières données enregistrées. Les actions de compte personnel restent sous ton contrôle.</p><div id="rewards-list" class="muted">Chargement…</div><h3>Vérifications à effectuer</h3><p>Ces contrôles ne sont pas des participations : ils servent à écarter les offres non éligibles ou payantes.</p><div id="reward-tasks" class="muted">Chargement des contrôles…</div></section>
<section class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2>Portefeuille · Suivi en lecture seule</h2><div class="row"><button class="secondary" id="copy-wallet">Copier le résultat</button><button class="secondary" id="refresh-wallet">Actualiser les soldes</button></div></div><p>Adresses publiques confirmées. Aucun accès aux clés privées, aucune signature et aucun retrait. Le dernier résultat reste affiché jusqu’à la prochaine actualisation.</p><div id="wallet-list" class="muted">Chargement…</div><h3>Jetons détectés (USDT, USDC et autres)</h3><div id="wallet-token-list" class="muted">Lecture des jetons…</div><pre id="wallet-meta">Lecture des réseaux compatibles…</pre></section>
<section class="card"><div class="row" style="justify-content:space-between"><h2>Marché crypto</h2><button class="secondary" id="refresh-market">Actualiser</button></div><div id="market-list" class="muted">Chargement des données…</div></section>
<section class="card" style="margin-top:14px"><h2>Simulateur fictif</h2><div class="grid">
<div><label>Actif</label><input id="asset" value="BTC_TEST"></div><div><label>Capital fictif (USD)</label><input id="capital" type="number" value="1000" min="1"></div>
<div><label>Allocation (%)</label><input id="allocation" type="number" value="10" min="0.01" max="100" step="0.01"></div><div><label>Prix d'entrée (USD)</label><input id="entry" type="number" value="60000" min="0.000001"></div>
<div><label>Prix de sortie (USD)</label><input id="exit" type="number" value="63000" min="0.000001"></div><div><label>Frais (%)</label><input id="fees" type="number" value="0.1" min="0" max="10" step="0.01"></div>
</div><button id="simulate">Calculer la simulation</button><pre id="simulation-result">Aucun calcul lancé.</pre></section>
<section class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2>Historique des simulations</h2><button class="secondary" id="refresh-history">Actualiser</button></div><div id="history-list" class="muted">Chargement…</div></section>
</main><footer>SENA CRYPTO AGENT · Suivi public en lecture seule · Mode simulation · Aucune transaction réelle</footer>
<script>
const $=id=>document.getElementById(id);
async function api(path,options={}){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);try{const r=await fetch(path,{...options,signal:controller.signal});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.erreur||"Erreur HTTP "+r.status);return d}catch(e){if(e.name==="AbortError")throw new Error("Délai dépassé : le serveur ne répond pas. Réessaie.");throw e}finally{clearTimeout(timer)}}
function money(v){return Number(v).toLocaleString("fr-FR",{maximumFractionDigits:6})}
async function loadAgentRuns(){const box=$("agent-runs");box.textContent="Chargement…";try{const d=await api("/v2/agent-runs");box.textContent="";if(!d.executions.length){box.textContent="Aucun cycle enregistré pour le moment.";return}for(const x of d.executions){const row=document.createElement("div");row.className="card";row.style.margin="8px 0";const title=document.createElement("b");title.textContent=x.run_type+" · "+x.status;const time=document.createElement("p");time.textContent="Début : "+new Date(x.started_at).toLocaleString("fr-FR")+" · Fin : "+new Date(x.finished_at).toLocaleString("fr-FR");const summary=document.createElement("p");const disc=x.details.discovery||{};const rev=x.details.review||{};summary.textContent="Annonces enregistrées : "+(disc.campagnes_enregistrees_ou_actualisees??"n/d")+" · Campagnes analysées : "+(rev.campagnes_analysees??"n/d")+(disc.erreur?" · Détection : "+disc.erreur:"")+(rev.erreur?" · Analyse : "+rev.erreur:"");row.append(title,time,summary);box.append(row)}}catch(e){box.textContent="Historique des cycles indisponible : "+e.message}}
async function loadStatus(){try{const d=await api("/v2/status");$("status").textContent="Système actif";$("system").textContent=d.statut;$("model").textContent=d.modele_ia+" · D1 : "+d.base_donnees}catch(e){$("status").textContent="Connexion à vérifier";$("system").textContent=e.message}}
async function loadWallet(){const box=$("wallet-list");box.textContent="Lecture des soldes…";try{const d=await api("/v2/wallet");if(d.statut==="NON_CONFIGURE"){box.textContent="Suivi désactivé : aucune adresse publique personnelle n’est configurée."; $("wallet-token-list").textContent="Aucun portefeuille configuré."; $("wallet-meta").textContent=JSON.stringify({statut:d.statut,securite:d.securite,suivi:d.suivi},null,2);return;}box.innerHTML="<div class='grid'>"+d.soldes.map(x=>"<div class='card'><b>"+x.reseau+" · "+(x.actif||"—")+"</b><div class='stat'>"+(x.statut==="OK"?Number(x.solde).toLocaleString("fr-FR",{maximumFractionDigits:8})+" "+x.actif:"Indisponible")+"</div><span class='muted'>"+x.statut+(x.evolution?" · "+x.evolution:"")+(x.variation_depuis_controle_precedent!==undefined?" · Δ "+Number(x.variation_depuis_controle_precedent).toLocaleString("fr-FR",{maximumFractionDigits:8}):"")+(x.detail?" · "+x.detail:"")+"</span></div>").join("")+"</div>";const tokenBox=$("wallet-token-list");tokenBox.textContent="";let tokenCount=0;for(const network of (d.jetons?.reseaux||[])){const heading=document.createElement("h4");heading.textContent=network.reseau+" · "+network.statut;tokenBox.append(heading);if(network.statut!=="OK"){const err=document.createElement("p");err.textContent=network.detail||"Données indisponibles";tokenBox.append(err);continue}for(const token of network.jetons||[]){tokenCount++;const row=document.createElement("div");row.className="row";row.style.cssText="justify-content:space-between;border-bottom:1px solid #24483b;padding:8px 0";const name=document.createElement("span");name.textContent=token.symbole+" · "+token.nom+(token.verifie?" ✓":"");const amount=document.createElement("span");amount.textContent=Number(token.solde).toLocaleString("fr-FR",{maximumFractionDigits:8})+(token.valeur_usd!==null?" · $"+Number(token.valeur_usd).toLocaleString("fr-FR",{maximumFractionDigits:2}):"");row.append(name,amount);tokenBox.append(row)}}if(!tokenCount){tokenBox.append(document.createTextNode("Aucun jeton positif détecté sur les explorateurs consultés."))}const report={statut:d.statut,mise_a_jour:new Date(d.horodatage_utc).toLocaleString("fr-FR"),securite:d.securite,suivi:d.suivi,adresses:d.adresses,soldes:d.soldes,jetons:d.jetons};$("wallet-meta").textContent=JSON.stringify(report,null,2)}catch(e){box.textContent="Suivi indisponible : "+e.message;$("wallet-meta").textContent="Erreur de lecture : "+e.message}}
async function loadMarket(){const box=$("market-list");box.textContent="Chargement…";try{const d=await api("/v2/market");$("market-time").textContent="Données reçues : "+new Date(d.horodatage_utc).toLocaleString("fr-FR");box.innerHTML="<div class='grid'>"+d.donnees.map(a=>"<div class='card'><b>"+a.symbole+" · "+a.actif+"</b><div class='stat'>$"+money(a.prix_usd)+"</div><span class='muted'>24 h : "+(a.variation_24h_pct===null?"n/d":a.variation_24h_pct+" %")+"</span></div>").join("")+"</div>"}catch(e){box.textContent="Données indisponibles : "+e.message}}
async function loadRewards(){const box=$("rewards-list");box.textContent="Chargement…";try{const d=await api("/v2/rewards");box.textContent="";if(!d.campagnes||!d.campagnes.length){box.textContent="Aucune campagne enregistrée.";return}for(const x of d.campagnes){const card=document.createElement("div");card.className="card";card.style.margin="10px 0";const title=document.createElement("b");title.textContent=x.platform+" · "+x.title;const status=document.createElement("div");status.className="pill";status.textContent=x.status;const reward=document.createElement("p");reward.textContent="Récompense annoncée : "+(x.reward_amount||"à confirmer")+" "+(x.reward_asset||"");const eligibility=document.createElement("p");eligibility.textContent="Éligibilité : "+x.eligibility_country;const req=document.createElement("p");req.textContent="Conditions : "+x.requirements;const costs=document.createElement("p");costs.textContent="Dépôt : "+x.deposit_required+" · Frais : "+(x.fee_notes||"à vérifier");const link=document.createElement("a");link.href=x.official_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Consulter l’annonce officielle";link.style.color="#31d18a";const verified=document.createElement("small");verified.className="muted";verified.textContent="Dernière vérification du registre : "+x.last_verified_at;card.append(title,status,reward,eligibility,req,costs,link,document.createElement("br"),verified);box.append(card)}}catch(e){box.textContent="Campagnes indisponibles : "+e.message}}
async function loadRewardTasks(){const box=$("reward-tasks");box.textContent="Chargement…";try{const d=await api("/v2/reward-center");box.textContent="";const summary=document.createElement("p");summary.textContent=d.resume.campagnes+" campagne(s) · "+d.resume.controles_a_verifier+" contrôle(s) à vérifier · "+d.resume.recompenses_recues+" récompense(s) confirmée(s)";box.append(summary);if(!d.taches.length){const empty=document.createElement("p");empty.textContent="Aucun contrôle en attente. Le prochain cycle automatique vérifiera les nouvelles annonces.";box.append(empty);return}for(const t of d.taches){const row=document.createElement("div");row.className="card";row.style.margin="8px 0";const name=document.createElement("b");name.textContent=t.platform+" · "+t.campaign_title;const task=document.createElement("p");task.textContent=t.task_name+" — "+t.status;const link=document.createElement("a");link.href=t.official_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Ouvrir la source officielle";link.style.color="#31d18a";row.append(name,task,link);box.append(row)}}catch(e){box.textContent="Suivi des contrôles indisponible : "+e.message}}
async function loadHistory(){try{const d=await api("/v2/history");$("history-count").textContent=d.simulations.length;$("history-list").innerHTML=d.simulations.length?d.simulations.map(s=>"<div class='row' style='justify-content:space-between;border-bottom:1px solid #24483b;padding:9px 0'><span><b>"+s.actif+"</b><br><small class='muted'>"+new Date(s.created_at).toLocaleString("fr-FR")+"</small></span><span>"+money(s.resultat_net_usd)+" USD<br><small class='muted'>"+s.rendement_pct+" %</small></span></div>").join(""):"Aucune simulation enregistrée."}catch(e){$("history-list").textContent=e.message}}
$("refresh-market").onclick=loadMarket;$("refresh-history").onclick=loadHistory;$("refresh-wallet").onclick=loadWallet;$("copy-wallet").onclick=async()=>{const text=$("wallet-meta").textContent;if(!text||text==="Lecture des réseaux compatibles…"){alert("Attends la fin de la lecture des soldes.");return}try{await navigator.clipboard.writeText(text);$("copy-wallet").textContent="Copié !"}catch(e){const range=document.createRange();range.selectNodeContents($("wallet-meta"));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);$("wallet-meta").scrollIntoView({behavior:"smooth",block:"center"});alert("Résultat sélectionné. Fais Copier dans le menu du téléphone.")}};
$("simulate").onclick=async()=>{const b=$("simulate");b.disabled=true;$("simulation-result").textContent="Calcul en cours…";try{const d=await api("/v2/simulate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({actif:$("asset").value,capital_usd:Number($("capital").value),allocation_pct:Number($("allocation").value),prix_entree:Number($("entry").value),prix_sortie:Number($("exit").value),frais_pct:Number($("fees").value),slippage_pct:0.1})});$("simulation-result").textContent=JSON.stringify(d,null,2);loadHistory()}catch(e){$("simulation-result").textContent="Erreur : "+e.message}finally{b.disabled=false}};
$("refresh-rewards").onclick=()=>{loadRewards();loadRewardTasks()};$("refresh-runs").onclick=loadAgentRuns;

loadStatus();loadMarket();loadHistory();loadRewards();loadRewardTasks();loadAgentRuns();loadWallet();if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));}
</script></body></html>`;

async function saveAgentRun(env, run) {
  if (!env.DB) return;
  await env.DB.prepare("INSERT INTO agent_runs (id, run_type, status, details_json, started_at, finished_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), run.run_type, run.status, JSON.stringify(run.details || {}), run.started_at, run.finished_at).run();
  await env.DB.prepare("DELETE FROM agent_runs WHERE id NOT IN (SELECT id FROM agent_runs ORDER BY finished_at DESC LIMIT 40)").run();
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      const startedAt = new Date().toISOString();
      const details = {};
      let failures = 0;
      try { details.discovery = await discoverBinanceCampaigns(env); }
      catch (error) { failures++; details.discovery = { erreur: String(error.message || error) }; }
      try { details.review = await reviewPendingCampaigns(env); }
      catch (error) { failures++; details.review = { erreur: String(error.message || error) }; }
      const finishedAt = new Date().toISOString();
      const sourceFailures = (details.discovery?.sources || []).some(source => source.statut !== "OK");
      const reviewFailures = (details.review?.resultats || []).some(result => Boolean(result.erreur));
      const noCampaignsFound = details.discovery?.annonces_pertinentes_detectees === 0;
      const partial = failures > 0 || sourceFailures || reviewFailures || noCampaignsFound;
      const status = failures === 2 ? "ECHEC" : partial ? "PARTIEL" : "TERMINE";
      try { await saveAgentRun(env, { run_type: "CYCLE_RECOMPENSES", status, details, started_at: startedAt, finished_at: finishedAt }); }
      catch (error) { console.error(JSON.stringify({ mission: "ENREGISTREMENT_CYCLE", erreur: error.message, horodatage: finishedAt })); }
      console.log(JSON.stringify({ mission: "CYCLE_RECOMPENSES", status, details, started_at: startedAt, finished_at: finishedAt }));
    })().catch(error => console.error(JSON.stringify({ mission: "CYCLE_RECOMPENSES", erreur: error.message, horodatage: new Date().toISOString() }))));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    // Les routes qui consomment l’IA ou lancent une recherche manuelle restent fermées au public. Le cron interne continue de fonctionner.
    if (path === "/test" || path === "/v2/analyze" || path === "/v2/discover" || path === "/v2/review" || path.startsWith("/agent/") || path.startsWith("/v2/agent/")) {
      return fail("Cette action est réservée au fonctionnement interne du système. La recherche automatique continue selon le calendrier.", 403);
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!["GET", "POST"].includes(request.method)) return fail("Méthode non autorisée.", 405);
    try {
      if (path === "/icon.svg") return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#071b16"/><path d="M256 65 430 160v192L256 447 82 352V160z" fill="none" stroke="#31d18a" stroke-width="28"/><path d="M160 330V182h39l114 91V182h39v148h-38l-115-92v92z" fill="#f4fff9"/></svg>',{headers:{"content-type":"image/svg+xml","cache-control":"public, max-age=86400"}});
      if (path === "/manifest.webmanifest") return new Response(JSON.stringify({name:"SENA CRYPTO AGENT",short_name:"SENA CRYPTO",description:"Suivi des campagnes gratuites et des récompenses confirmées.",start_url:"/dashboard",scope:"/",display:"standalone",background_color:"#071b16",theme_color:"#071b16",lang:"fr",icons:[{src:"/icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any maskable"}]}), {headers:{"content-type":"application/manifest+json; charset=utf-8","cache-control":"public, max-age=3600"}});
      if (path === "/sw.js") return new Response('const CACHE="sena-crypto-agent-v1";self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(["/dashboard","/manifest.webmanifest"]))));self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))));self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==location.origin||u.pathname.startsWith("/v2/"))return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request).then(r=>r||caches.match("/dashboard"))));});',{headers:{"content-type":"application/javascript; charset=utf-8","cache-control":"no-cache","service-worker-allowed":"/"}});
      if (path === "/dashboard") return new Response(DASHBOARD_HTML, { headers: { ...cors, "content-type": "text/html; charset=utf-8" } });
      if (path === "/" || path === "/v2") return json({
        projet: "SENA CRYPTO AGENT",
        version: VERSION,
        statut: "ACTIF",
        architecture: "CENTRE DE COMMANDEMENT + 5 AGENTS + SOURCE DE MARCHE + SIMULATEUR",
        agents: AGENTS.map(a => a.id),
        mode: "SIMULATION",
        trading_reel: false,
        routes_v2: ["/v2/status", "/v2/agents", "/v2/market", "/v2/simulate", "/v2/simulate-demo", "/v2/history", "/v2/rewards", "/v2/reward-center", "/v2/agent-runs", "/v2/wallet"],
        note: "Le suivi des campagnes et des cycles automatiques est enregistré dans Cloudflare D1. Les transactions réelles restent désactivées."
      });
      if (path === "/status" || path === "/v2/status") return json({
        projet: "SENA CRYPTO AGENT",
        version: VERSION,
        statut: "ACTIF",
        modele_ia: MODEL,
        cle_openrouter: env.OPENROUTER_API_KEY ? "CONFIGUREE" : "MANQUANTE",
        base_donnees: env.DB ? "D1_CONNECTEE" : "NON_CONNECTEE",
        source_marche: "CoinLore",
        agents: AGENTS.map(a => a.id),
        mode: "SIMULATION",
        trading_reel: false,
        surveillance: "Cron automatique toutes les 6 heures",
        suivi_cycles: "/v2/agent-runs"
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
      if (path === "/v2/discover" && request.method === "POST") {
        const result = await discoverBinanceCampaigns(env);
        return json({ mission: "RECHERCHE_CAMPAGNES", ...result });
      }
      if (path === "/v2/review" && request.method === "POST") {
        return json({ mission: "ANALYSE_CONDITIONS_OFFICIELLES", ...(await reviewPendingCampaigns(env)) });
      }
      if (path === "/v2/wallet" && request.method === "GET") {
        const snapshot = await walletSnapshot(env);
        return json(snapshot);
      }
      if (path === "/v2/reward-center" && request.method === "GET") {
        if (!env.DB) return json({ statut: "BASE_NON_CONNECTEE", resume: { campagnes: 0, controles_a_verifier: 0, recompenses_recues: 0 }, taches: [], evenements: [] });
        const [campaigns, tasks, events] = await Promise.all([
          env.DB.prepare("SELECT id, platform, title, status, official_url, last_verified_at FROM reward_campaigns ORDER BY last_verified_at DESC LIMIT 100").all(),
          env.DB.prepare("SELECT t.id, t.campaign_id, t.task_name, t.task_type, t.status, t.requires_user, t.official_url, t.updated_at, c.platform, c.title AS campaign_title FROM reward_tasks t LEFT JOIN reward_campaigns c ON c.id = t.campaign_id ORDER BY t.updated_at DESC LIMIT 200").all(),
          env.DB.prepare("SELECT id, campaign_id, event_type, asset, amount, tx_hash, status, recorded_at FROM reward_events ORDER BY recorded_at DESC LIMIT 50").all()
        ]);
        const campaignRows = campaigns.results || [];
        const taskRows = tasks.results || [];
        const eventRows = events.results || [];
        return json({
          statut: "OK",
          resume: {
            campagnes: campaignRows.length,
            controles_a_verifier: taskRows.filter(x => x.status === "A_VERIFIER" || x.status === "EN_ATTENTE").length,
            recompenses_recues: eventRows.filter(x => x.status === "CONFIRMEE" && x.event_type === "RECOMPENSE_RECUE").length
          },
          campagnes: campaignRows,
          taches: taskRows,
          evenements: eventRows,
          note: "Les contrôles A_VERIFIER ne sont pas des tâches accomplies. Une récompense n'est comptée comme reçue qu'avec un événement confirmé et une preuve vérifiable."
        });
      }
      if (path === "/v2/agent-runs" && request.method === "GET") {
        const result = await env.DB.prepare("SELECT id, run_type, status, details_json, started_at, finished_at FROM agent_runs ORDER BY finished_at DESC LIMIT 10").all();
        return json({ executions: (result.results || []).map(x => ({ ...x, details: JSON.parse(x.details_json || "{}") })) });
      }
      if (path === "/v2/rewards" && request.method === "GET") {
        if (!env.DB) return json({ statut: "BASE_NON_CONNECTEE", campagnes: [], message: "La base D1 n'est pas liée." });
        const result = await env.DB.prepare("SELECT id, platform, title, reward_asset, reward_amount, eligibility_country, start_at, end_at, requirements, deposit_required, fee_notes, status, official_url, source_url, last_verified_at FROM reward_campaigns ORDER BY last_verified_at DESC LIMIT 100").all();
        return json({
          statut: "OK",
          pays_cible: "International — utilisateur résident en Côte d’Ivoire",
          campagnes: result.results || [],
          note: "Recherche internationale : campagnes mondiales et multi-pays acceptées si le résident ivoirien est éligible. Les campagnes réservées à la résidence/citoyenneté d’un autre pays sont exclues. A_VERIFIER ne confirme jamais l’éligibilité."
        });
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