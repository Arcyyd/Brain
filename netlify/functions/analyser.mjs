/* ============================================================
   FONCTION NETLIFY : /.netlify/functions/analyser
   Reçoit une phrase dictée, demande à Claude (API Anthropic) de la ranger,
   et renvoie une liste d'éléments : { lens, type, texte, date, heure, repete }.

   Pourquoi passer par ici et pas directement depuis la page ?
   → La clé d'API doit rester SECRÈTE. Elle est stockée dans Netlify
     (variable d'environnement ANTHROPIC_API_KEY), jamais dans le code de la page.
   ============================================================ */

// Modèle rapide et peu cher, suffisant pour classer une phrase
const MODELE = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';

// Limite simple contre les abus : phrase de 2000 caractères maximum
const LONGUEUR_MAX = 2000;

/* ------------------------------------------------------------
   La consigne donnée à Claude (même logique que dans l'artefact)
   ------------------------------------------------------------ */
function consigne(phrase, maintenant) {
  return `Tu ranges ce qu'une personne a dit à voix haute dans son calendrier.
Date et heure locales de la personne : ${maintenant}.

Lentilles et types possibles :
- agenda : "evt" (rendez-vous, événement prévu), "rappel" (chose à ne pas oublier), "journal" (ce qui s'est passé : récit du passé, bilan de la journée)
- cycle : "symptome", "humeur", "rappel", ou "debut_regles" (seulement si la personne dit que ses règles ont commencé)
- rituels : "rituel" (habitude, pratique régulière), "gratitude"
- atelier : "idee", "tache", "souvenir" — l'atelier est destiné à un groupe : ne l'utilise que pour des idées ou tâches de projet

Règles :
- Découpe en autant d'éléments que la personne mentionne de choses distinctes.
- Résous les dates relatives (hier, demain, lundi prochain, le 28…) en date exacte AAAA-MM-JJ. Sans date : aujourd'hui.
- "heure" au format HH:MM, ou "" si aucune heure.
- "texte" : une note courte (120 caractères max), en français, sans répéter la date ni l'heure.
- "repete" : "quotidien" ou "hebdo" si c'est une habitude, sinon "".

Réponds uniquement par un tableau JSON, par exemple :
[{"lens":"agenda","type":"rappel","texte":"Appeler le garage","date":"2026-01-15","heure":"09:00","repete":""}]

Ce que la personne a dit : """${phrase}"""`;
}

// Petite fonction pour répondre en JSON
const json = (statut, corps) => new Response(JSON.stringify(corps), {
  status: statut,
  headers: { 'Content-Type': 'application/json' },
});

/* ------------------------------------------------------------
   Le point d'entrée : Netlify appelle cette fonction à chaque requête
   ------------------------------------------------------------ */
export default async (req) => {
  // 1. On n'accepte que les envois (POST)
  if (req.method !== 'POST') return json(405, { erreur: 'Méthode non autorisée' });

  // 2. Sans clé d'API configurée, on prévient la page (elle passera aux mots-clés)
  const cle = process.env.ANTHROPIC_API_KEY;
  if (!cle) return json(503, { erreur: 'ANTHROPIC_API_KEY non configurée dans Netlify' });

  // 3. On lit et on vérifie la phrase
  let phrase = '', maintenant = '';
  try {
    const corps = await req.json();
    phrase = String(corps.phrase || '').trim();
    maintenant = String(corps.maintenant || new Date().toString()).slice(0, 100);
  } catch (e) {
    return json(400, { erreur: 'Requête illisible' });
  }
  if (!phrase) return json(400, { erreur: 'Phrase vide' });
  if (phrase.length > LONGUEUR_MAX) return json(413, { erreur: 'Phrase trop longue' });

  // 4. On appelle l'API de Claude
  let reponse;
  try {
    reponse = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': cle,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODELE,
        max_tokens: 1024,
        messages: [{ role: 'user', content: consigne(phrase, maintenant) }],
      }),
    });
  } catch (e) {
    return json(502, { erreur: 'API Claude injoignable' });
  }
  if (!reponse.ok) {
    console.error('Erreur API Claude', reponse.status, await reponse.text());
    return json(502, { erreur: 'Erreur API Claude ' + reponse.status });
  }

  // 5. On récupère le texte de la réponse et on en extrait le tableau JSON
  const donnees = await reponse.json();
  const texte = (donnees.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  const debut = texte.indexOf('['), fin = texte.lastIndexOf(']');
  if (debut < 0 || fin < debut) return json(502, { erreur: 'Réponse non comprise' });
  let elements;
  try { elements = JSON.parse(texte.slice(debut, fin + 1)); }
  catch (e) { return json(502, { erreur: 'Réponse non comprise' }); }
  if (!Array.isArray(elements)) return json(502, { erreur: 'Réponse non comprise' });

  // 6. On renvoie au maximum 12 éléments (la page les vérifie et les nettoie ensuite)
  return json(200, { elements: elements.slice(0, 12) });
};
