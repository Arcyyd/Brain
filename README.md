# Brain — Roue vocale

Organisateur en forme de roue : on parle, et ce qu'on dit se range au bon endroit
(rendez-vous, rappels, journal, cycle, rituels, idées), dans le passé, le présent ou le futur.

C'est la version **autonome** (hors Claude) du prototype « Roue vocale » fait en artefact.

## Ce que fait cette première version (V0)

- **La roue** des mois et des jours, en 3D holographique, avec 4 lentilles : Agenda, Cycle, Rituels, Atelier.
- **Le bouton micro** (au-dessus du +) : on parle, puis on appuie sur « Arrêter ».
- **Les cartes de confirmation** : chaque chose comprise devient une carte (lentille, type, date, heure),
  qu'on corrige ou qu'on écarte avant de faire « Ranger ». Rien n'est rangé sans validation.
- **Deux façons de comprendre les phrases** :
  1. **Claude** (via l'API, si la clé est configurée) : comprend les phrases naturelles et plusieurs choses à la fois.
  2. **Mots-clés** (secours gratuit) : « demain », « hier », « lundi prochain », « le 28 », « 14 h », « rappelle-moi »…

## Limites connues

- **Données stockées dans le navigateur** (localStorage) : rien n'est partagé, et changer de téléphone = repartir de zéro.
  → Étape suivante : Supabase + connexion Google (déjà décidé pour La Maisonnée).
- **Dictée** : marche sur Chrome, Edge et Android. Pas sur Firefox, peu fiable sur iPhone (on peut toujours écrire).
- **Habitudes** (« tous les matins ») : notées à une seule date, pas encore répétées automatiquement.
- **La fonction d'analyse est ouverte** : quelqu'un qui connaît l'adresse pourrait l'utiliser (et donc ta clé).
  → À protéger avec la connexion Supabase avant de partager le lien.

## Mettre en ligne sur Netlify

1. Sur netlify.com : **Add new site → Import an existing project → GitHub → brain**.
2. Laisser les réglages par défaut (le fichier `netlify.toml` dit déjà quoi faire), puis **Deploy**.
3. Pour activer l'analyse par Claude : **Site configuration → Environment variables → Add a variable**
   - Nom : `ANTHROPIC_API_KEY`
   - Valeur : une clé créée sur console.anthropic.com (payante à l'usage, quelques centimes par jour en usage perso — à surveiller)
4. Redéployer (**Deploys → Trigger deploy**). Sans clé, l'appli marche quand même avec l'analyse par mots-clés.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | L'appli : la roue, les lentilles, les notes, la feuille « Parler » |
| `voix-navigateur.js` | La dictée du navigateur + l'envoi des phrases à la fonction d'analyse |
| `netlify/functions/analyser.mjs` | Côté serveur : demande à Claude de ranger la phrase (garde la clé secrète) |
| `netlify.toml` | Configuration Netlify |

Tout le code est commenté en français, bloc par bloc.
