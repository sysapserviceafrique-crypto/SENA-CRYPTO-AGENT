# SENA CRYPTO AGENT V2

Système d'information crypto en français avec cinq agents coordonnés, données publiques et simulation fictive uniquement.

## Sécurité et limites

- Aucun ordre d'achat ou de vente réel.
- Aucun portefeuille connecté et aucune clé privée demandée.
- Les calculs du simulateur sont fictifs.
- Les données de marché viennent de CoinLore et peuvent être retardées ou incomplètes.
- Les réponses IA ne remplacent pas une vérification indépendante.
- La recherche RECOMPENSES n'est pas un flux d'offres vérifiées en direct : chaque programme doit être contrôlé sur son site officiel.

## Agents

- SPOTTER : mouvements et variations du marché.
- ANALYSTE : interprétation des données.
- RISQUE : volatilité, liquidité et limites.
- RECOMPENSES : méthode de recherche et détection des arnaques.
- SIMULATEUR : calcul de scénarios fictifs.

## Routes

- `GET /` : présentation.
- `GET /status` : état de la configuration.
- `GET /agents` : liste des agents.
- `GET /market` : données publiques CoinLore.
- `GET /agent/{ID}` : test individuel d'un agent.
- `POST /v2/analyze` : demande coordonnée aux cinq agents.
- `POST /v2/simulate` : calcul d'une simulation fictive.
- `GET /v2/history` : historique si D1 est connecté.

## Exemple de simulation

Envoyer un POST JSON à `/v2/simulate` :

```json
{
  "actif": "BTC",
  "capital_usd": 1000,
  "allocation_pct": 10,
  "prix_entree": 60000,
  "prix_sortie": 63000,
  "frais_pct": 0.1,
  "slippage_pct": 0.1
}
```

Le résultat indique le gain ou la perte fictive après frais et slippage estimés. Aucun ordre n'est envoyé.

## Exemple d'analyse coordonnée

Envoyer un POST JSON à `/v2/analyze` :

```json
{
  "question": "Analyse les mouvements importants du marché et explique les principaux risques."
}
```

Les cinq agents reçoivent le même instantané CoinLore pour limiter les incohérences entre leurs analyses.

## Configuration

- Cloudflare Worker : `wrangler.toml`.
- Secret requis : `OPENROUTER_API_KEY` dans les secrets Cloudflare.
- Modèle : `nvidia/nemotron-3-ultra-550b-a55b:free`.
- Source de marché : API publique CoinLore.
- Le Worker fonctionne sans base de données, mais l'historique durable demande une base Cloudflare D1.

## Activer l'historique D1

Le schéma SQL est dans `migrations/0001_init.sql`.

Pour activer la conservation durable :
1. Créer une base D1 Cloudflare nommée `sena-crypto-agent-db`.
2. Ajouter dans `wrangler.toml` un binding nommé `DB` avec le vrai `database_id` fourni par Cloudflare.
3. Appliquer la migration `migrations/0001_init.sql`.
4. Redéployer le Worker.

Tant que D1 n'est pas relié, `POST /v2/simulate` calcule le résultat mais précise que l'historique n'est pas conservé.

## Déploiement

Le dépôt est relié à Cloudflare Workers Builds sur la branche `main`. Chaque commit peut déclencher un déploiement automatique. Vérifier le statut du dernier déploiement dans Cloudflare avant de tester les routes V2.
