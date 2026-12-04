/* ============================================================
   VOIX HORS CLAUDE
   Dans l'artefact Claude, la dictée et l'analyse étaient fournies par Claude.
   Ici, dans l'appli autonome, on les remplace par :
   1) DICTÉE   : la reconnaissance vocale du navigateur (Web Speech API)
                 → gratuite ; marche bien sur Chrome, Edge, Android ;
                   absente de Firefox, peu fiable sur iPhone/Safari
   2) ANALYSE  : notre fonction Netlify (netlify/functions/analyser.mjs)
                 qui demande à Claude de ranger la phrase
   Les deux objets imitent exactement ce que la page attendait de Claude,
   donc index.html n'a presque pas eu besoin de changer.
   ============================================================ */
(function () {

  /* ------------------------------------------------------------
     1. DICTÉE : renvoie un objet { start, stop, active, onPartial, onFinal, onState }
        ou null si le navigateur ne sait pas faire de reconnaissance vocale.
     ------------------------------------------------------------ */
  function dictee() {
    // Chrome/Edge/Android exposent « webkitSpeechRecognition » ; le standard s'appelle « SpeechRecognition »
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;

    let rec = null;            // la reconnaissance en cours (null si on n'écoute pas)
    let etat = 'idle';         // idle / starting / listening / finishing
    let raison = null;         // pourquoi l'écoute s'est arrêtée
    let finStop = null;        // pour prévenir stop() quand les derniers mots sont arrivés

    // Listes des fonctions abonnées (la page s'abonne pour être prévenue)
    const abonnes = { partiel: new Set(), final: new Set(), etat: new Set() };
    const prevenir = (type, valeur) => abonnes[type].forEach((f) => { try { f(valeur); } catch (e) { console.error(e); } });
    const changerEtat = (nouvel, pourquoi) => {
      etat = nouvel;
      prevenir('etat', pourquoi ? { state: nouvel, reason: pourquoi } : { state: nouvel });
    };
    const abonner = (type) => (f) => { abonnes[type].add(f); return () => abonnes[type].delete(f); };

    return {
      // Démarre l'écoute. Doit être appelé directement dans un clic (le navigateur l'exige).
      start() {
        return new Promise((ok, refus) => {
          if (rec) { ok(); return; }                 // déjà en train d'écouter
          rec = new SR();
          rec.lang = 'fr-FR';                        // on parle français
          rec.continuous = true;                     // continue d'écouter entre les phrases
          rec.interimResults = true;                 // donne aussi les mots « provisoires »
          raison = null;

          rec.onstart = () => { changerEtat('listening'); ok(); };

          // Les mots arrivent : les « finaux » ne bougeront plus, les autres sont une devinette en cours
          rec.onresult = (e) => {
            let provisoire = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
              const r = e.results[i];
              if (r.isFinal) prevenir('final', { text: ' ' + r[0].transcript.trim() });
              else provisoire += r[0].transcript;
            }
            prevenir('partiel', { text: provisoire });
          };

          // Erreurs : micro refusé, rien entendu, coupure réseau…
          rec.onerror = (e) => {
            if (e.error === 'not-allowed' || e.error === 'service-not-allowed') raison = 'not_granted';
            else if (e.error === 'no-speech' || e.error === 'aborted') raison = raison || 'stopped';
            else raison = 'upstream_error';
            if (etat === 'starting') refus({ code: raison === 'not_granted' ? 'not_granted' : 'upstream_error', message: e.error });
          };

          // Fin de l'écoute (bouton Arrêter, ou silence prolongé sur mobile)
          rec.onend = () => {
            rec = null;
            prevenir('partiel', { text: '' });
            changerEtat('idle', raison || 'stopped');
            if (finStop) { finStop(); finStop = null; }
          };

          changerEtat('starting');
          try { rec.start(); }
          catch (err) { rec = null; changerEtat('idle', 'upstream_error'); refus({ code: 'upstream_error', message: String(err) }); }
        });
      },

      // Arrête l'écoute ; la promesse se termine quand les derniers mots sont arrivés
      stop() {
        if (!rec) return Promise.resolve();
        changerEtat('finishing');
        return new Promise((ok) => { finStop = ok; rec.stop(); });
      },

      active() { return etat !== 'idle'; },
      onPartial: abonner('partiel'),
      onFinal: abonner('final'),
      onState: abonner('etat'),
    };
  }

  /* ------------------------------------------------------------
     2. ANALYSE : envoie la phrase à la fonction Netlify, qui demande à Claude
        de la découper en éléments (lentille, type, date, heure…).
        En cas d'échec, la page se rabat sur l'analyseur par mots-clés.
     ------------------------------------------------------------ */
  function analyseur() {
    return {
      async phrase(texte, options = {}) {
        let rep;
        try {
          rep = await fetch('/.netlify/functions/analyser', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // On envoie la phrase + la date/heure locale (pour comprendre « demain », « lundi »…)
            body: JSON.stringify({ phrase: texte, maintenant: new Date().toString() }),
            signal: options.signal,
          });
        } catch (e) {
          if (e.name === 'AbortError') throw { code: 'cancelled' };
          // Pas de serveur (ex. fichier ouvert en local) → analyse par mots-clés désormais
          throw { code: 'capability_disabled', message: String(e) };
        }
        // 404 = fonction absente ; 503 = clé d'API non configurée → on n'insiste pas
        if (rep.status === 404 || rep.status === 503) throw { code: 'capability_disabled' };
        if (!rep.ok) throw { code: 'upstream_error', message: 'HTTP ' + rep.status };
        const donnees = await rep.json();
        return donnees.elements;      // tableau d'éléments, même format que dans l'artefact
      },
    };
  }

  // On rend les deux fonctions disponibles pour index.html
  window.VoixNavigateur = { dictee, analyseur };
})();
