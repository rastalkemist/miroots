/* Écran « Ouvrir un bon ».

   CE QU'IL FAIT. Fait entrer la personne par le code reçu sur son adresse,
   puis lit par la fonction `bon-de-marche` les articles, l'équipe, le plafond
   et le barème, et enregistre le bon par la même fonction.

   CE QU'IL NE DÉCIDE PAS. Le droit d'ouvrir un bon et le nom de l'auteur sont
   établis par la base, derrière la fonction. Les sommes affichées ici sont
   recalculées par le programme du classeur avant d'être écrites : l'écran
   aide à saisir, il ne fait pas foi.

   CE QUI CASSERAIT SI ON LE MODIFIAIT. Écrire dans la page autrement que par
   `textContent` ou des éléments créés laisserait un nom d'article ou de
   personne injecter du balisage. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var D = { articles: [], equipe: [], plafond: 0, bareme: [], comptes: [] };
  var bon = { compte: '', lignes: [], fraisTouche: false };
  var courriel = '';
  /* Rangs qui ouvrent un bon, du plus bas au plus haut. L'ecran s'en sert pour
     ne proposer que ce que la base accepterait ; c'est elle qui decide. */
  var RANGS_OUVREURS = ['concierge', 'dirigeant', 'admin'];
  var organisation = null;

  var francs = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' F'; };
  var entier = function (v) { var n = Math.round(Number(String(v || '').replace(/\s/g, ''))); return n > 0 ? n : 0; };

  function creer(balise, classe, texte) {
    var e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }
  function voir(id) {
    ['entree', 'refus', 'saisie', 'fait'].forEach(function (s) { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
  }
  function dire(id, texte) { $(id).hidden = !texte; $(id).textContent = texte || ''; }
  function motDe(e) { return (e && e.message) ? String(e.message) : 'L’opération n’a pas abouti.'; }

  /* ---------- Entrée ---------- */
  function montrerEntree(texte) {
    voir('entree');
    $('qui').hidden = true;
    $('etapeCourriel').hidden = false;
    $('etapeCode').hidden = true;
    dire('erreurEntree', texte);
    $('courriel').focus();
  }

  $('btnCode').addEventListener('click', function () {
    courriel = $('courriel').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(courriel)) { dire('erreurEntree', 'Adresse invalide.'); return; }
    var b = this; b.disabled = true; dire('erreurEntree', '');
    Roots.db.demanderCodeCourriel(courriel).then(function () {
      $('etapeCourriel').hidden = true;
      $('etapeCode').hidden = false;
      $('codeEnvoye').textContent = 'Un code part vers ' + courriel + '. Il est valable dix minutes.';
      $('code').focus();
    }, function (e) { dire('erreurEntree', motDe(e)); }).then(function () { b.disabled = false; });
  });

  function entrer() {
    var b = $('btnEntrer'); b.disabled = true; dire('erreurEntree', '');
    Roots.db.ouvrirSessionParCode(courriel, $('code').value.trim()).then(charger, function (e) {
      dire('erreurEntree', motDe(e));
    }).then(function () { b.disabled = false; });
  }
  $('btnEntrer').addEventListener('click', entrer);
  $('code').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') entrer(); });

  $('sortir').addEventListener('click', function () {
    Roots.db.fermerSession().then(function () { montrerEntree(''); });
  });

  /* ---------- Données ---------- */
  /* Retient la seule organisation non personnelle ou le rang ouvre un bon.
     Zero ou plusieurs : refus, l'ecran ne choisit pas a la place de la personne. */
  function choisirOrganisation() {
    return Roots.db.mesOrganisations().then(function (liste) {
      var possibles = (liste || []).filter(function (o) {
        return !o.personnelle && RANGS_OUVREURS.indexOf(o.rang) >= 0;
      });
      if (possibles.length !== 1) {
        var e = new Error(possibles.length ? 'Plusieurs organisations : choisis-la depuis Mi Space.' : 'Ton compte n’a pas l’accès aux bons.');
        e.code = 403;
        throw e;
      }
      organisation = possibles[0];
      return organisation;
    });
  }

  function charger() {
    return choisirOrganisation().then(function () {
      return Roots.db.bonDeMarche('donnees', null, organisation.id);
    }).then(function (d) {
      D = d;
      $('quiNom').textContent = d.nom + ' · ' + organisation.nom;
      $('qui').hidden = false;
      dessinerAcheteurs(); dessinerComptes(); dessinerLignes(); dessinerCatalogue(); calculer();
      voir('saisie');
    }, function (e) {
      if (e && e.code === 403) {
        $('qui').hidden = false;
        $('quiNom').textContent = '';
        $('refusDit').textContent = motDe(e);
        voir('refus');
      } else if (e && e.code === 401) {
        montrerEntree('');
      } else {
        montrerEntree(motDe(e));
      }
    });
  }

  function dessinerAcheteurs() {
    var s = $('acheteur');
    s.innerHTML = '';
    s.appendChild(new Option('Choisir', ''));
    D.equipe.forEach(function (n) { s.appendChild(new Option(n, n)); });
    s.appendChild(new Option('Autre personne', '__autre'));
  }

  function dessinerComptes() {
    var zone = $('comptes');
    zone.innerHTML = '';
    D.comptes.forEach(function (nom, i) {
      var r = creer('input');
      r.type = 'radio'; r.name = 'compte'; r.id = 'compte' + i; r.value = nom; r.autocomplete = 'off';
      r.checked = bon.compte === nom;
      r.addEventListener('change', function () {
        bon.compte = nom;
        $('blocFrais').hidden = nom !== D.comptes[0];
        calculer();
      });
      var l = creer('label', 'btn btn-check btn-outline theme-inverse btn-lg');
      l.appendChild(r);
      l.appendChild(document.createTextNode(nom));
      zone.appendChild(l);
    });
  }

  function dessinerCatalogue() {
    var filtre = $('cherche').value.trim().toLowerCase();
    var zone = $('catalogue');
    zone.innerHTML = '';
    var familles = {};
    D.articles.forEach(function (a) {
      if (filtre && a.article.toLowerCase().indexOf(filtre) < 0) return;
      (familles[a.famille] = familles[a.famille] || []).push(a);
    });
    Object.keys(familles).forEach(function (f) {
      zone.appendChild(creer('p', 'etiquette famille', f));
      familles[f].forEach(function (a) {
        var pris = bon.lignes.some(function (l) { return l.article === a.article && !l.libre; });
        var b = creer('button', 'btn btn-outline theme-inverse btn-lg article' + (pris ? ' active' : ''));
        b.type = 'button';
        b.setAttribute('aria-pressed', String(pris));
        b.appendChild(creer('span', '', a.article));
        b.appendChild(creer('span', 'unite', pris ? 'ajouté' : (a.unite || '')));
        b.addEventListener('click', function () { ajouter(a); });
        zone.appendChild(b);
      });
    });
    if (!zone.children.length) zone.appendChild(creer('p', 'aide', 'Aucun article à ce nom.'));
  }

  function ajouter(a) {
    var deja = bon.lignes.filter(function (l) { return l.article === a.article && !l.libre; })[0];
    if (!deja) {
      bon.lignes.push({ famille: a.famille, article: a.article, unite: a.unite, habituel: a.habituel, quantite: '', montant: '', libre: false });
      dessinerLignes(); dessinerCatalogue();
    }
    var champs = $('lignes').querySelectorAll('input[data-champ="quantite"]');
    var i = bon.lignes.indexOf(deja || bon.lignes[bon.lignes.length - 1]);
    if (champs[i]) champs[i].focus();
  }

  function champ(ligne, cle, libelle, mode, indice) {
    var boite = creer('div', 'form-field');
    var e = creer('label', 'form-label', libelle);
    var i = creer('input', 'form-control form-control-lg');
    if (mode !== 'text') i.inputMode = mode;
    i.autocomplete = 'off';
    if (indice) i.placeholder = indice;
    i.value = ligne[cle];
    i.dataset.champ = cle;
    i.addEventListener('input', function () { ligne[cle] = i.value; calculer(); });
    i.id = 'l' + Math.random().toString(36).slice(2, 9);
    e.htmlFor = i.id;
    boite.appendChild(e);
    boite.appendChild(i);
    return boite;
  }

  function dessinerLignes() {
    var zone = $('lignes');
    zone.innerHTML = '';
    $('vide').hidden = bon.lignes.length > 0;
    bon.lignes.forEach(function (l, i) {
      var bloc = creer('div', 'ligne-bon');
      var tete = creer('div', 'tete');
      tete.appendChild(creer('span', 'nom', l.libre ? 'Autre article' : l.article));
      var x = creer('button', 'btn btn-text theme-inverse btn-lg', 'Retirer');
      x.type = 'button';
      x.setAttribute('aria-label', 'Retirer ' + (l.article || 'cet article'));
      x.addEventListener('click', function () { bon.lignes.splice(i, 1); dessinerLignes(); dessinerCatalogue(); calculer(); });
      tete.appendChild(x);
      bloc.appendChild(tete);
      if (l.libre) {
        var libre = creer('div', 'duo');
        libre.appendChild(champ(l, 'article', 'Nom de l’article', 'text'));
        libre.appendChild(champ(l, 'unite', 'Unité', 'text'));
        bloc.appendChild(libre);
      }
      var champs = creer('div', 'duo');
      champs.appendChild(champ(l, 'quantite', 'Combien' + (l.unite && !l.libre ? ' de ' + l.unite : '') + ' ?', 'decimal'));
      champs.appendChild(champ(l, 'montant', 'Montant (F)', 'numeric', l.habituel ? 'habituel ' + l.habituel : ''));
      bloc.appendChild(champs);
      zone.appendChild(bloc);
    });
  }

  function fraisDuBareme(somme) {
    for (var i = 0; i < D.bareme.length; i++) if (somme <= D.bareme[i][0]) return D.bareme[i][1];
    return 0;
  }

  function calculer() {
    var marchandises = bon.lignes.reduce(function (s, l) { return s + entier(l.montant); }, 0);
    var hors = marchandises + entier($('transport').value) + entier($('pourCompteMontant').value);
    var avecFrais = bon.compte === D.comptes[0];
    if (avecFrais && !bon.fraisTouche && D.bareme.length) $('frais').value = fraisDuBareme(hors) || '';
    var frais = avecFrais ? entier($('frais').value) : 0;
    var total = hors + frais;
    $('total').textContent = francs(total);
    $('detail').textContent = 'Marchandises ' + francs(marchandises) +
      (hors - marchandises ? ' · autres ' + francs(hors - marchandises) : '') + (frais ? ' · frais ' + francs(frais) : '');
    dire('plafond', D.plafond && total > D.plafond
      ? 'Ce bon dépasse ' + francs(D.plafond) + '. Tu peux l’ouvrir ; la direction en sera informée.' : '');
    $('ouvrir').disabled = !(total > 0);
  }

  function saisie() {
    var s = $('acheteur').value;
    var autre = s === '__autre';
    return {
      acheteur: autre ? $('autreNom').value : s,
      telephone: autre ? $('autreTel').value : '',
      whatsapp: $('waOui').checked,
      compte: bon.compte,
      lignes: bon.lignes.map(function (l) {
        return { famille: l.libre ? 'Autre' : l.famille, article: l.article, unite: l.unite, quantite: l.quantite, montant: l.montant };
      }),
      transport: $('transport').value, transportPour: $('transportPour').value,
      pourCompteDe: $('pourCompteDe').value, pourCompteMontant: $('pourCompteMontant').value,
      frais: $('frais').value
    };
  }

  $('ouvrir').addEventListener('click', function () {
    var b = this;
    dire('erreur', '');
    b.disabled = true; b.textContent = 'Enregistrement…';
    Roots.db.bonDeMarche('ouvrir', saisie(), organisation.id).then(montrer, function (e) {
      if (e && e.code === 401) { montrerEntree('Ta session a expiré. Entre à nouveau.'); return; }
      dire('erreur', motDe(e));
    }).then(function () { b.disabled = false; b.textContent = 'Ouvrir le bon'; });
  });

  function montrer(r) {
    var remis = r.compte !== D.comptes[0];
    $('faitNumero').textContent = 'Bon ' + r.numero + ' · ' + r.acheteur + ' · ouvert';
    $('faitLibelle').textContent = remis ? 'À remettre' : 'À envoyer';
    $('faitSomme').textContent = francs(r.aEnvoyer);
    $('faitPlafond').hidden = !r.auDessusDuPlafond;
    $('faitMessage').textContent = r.message;
    $('blocEnvoyer').hidden = !r.lien;
    $('sansNumero').hidden = Boolean(r.lien);
    $('envoyer').href = r.lien || '#';
    $('envoyer').textContent = r.canal === 'sms' ? 'Envoyer le bon par SMS' : 'Envoyer le bon';
    $('faitSuite').textContent = remis
      ? 'Quand la personne a dit « OK », remets-lui ' + francs(r.aEnvoyer) + '.'
      : 'Quand la personne a répondu « OK », envoie ' + francs(r.aEnvoyer) + ' sur son numéro. En référence, écris ' + r.numero + '.';
    voir('fait');
  }

  $('acheteur').addEventListener('change', function () { $('autre').hidden = this.value !== '__autre'; });
  $('cherche').addEventListener('input', dessinerCatalogue);
  $('libre').addEventListener('click', function () {
    bon.lignes.push({ famille: 'Autre', article: '', unite: '', habituel: 0, quantite: '', montant: '', libre: true });
    dessinerLignes();
    var noms = $('lignes').querySelectorAll('input[data-champ="article"]');
    noms[noms.length - 1].focus();
  });
  ['transport', 'pourCompteMontant'].forEach(function (id) { $(id).addEventListener('input', calculer); });
  $('frais').addEventListener('input', function () { bon.fraisTouche = true; calculer(); });
  $('nouveau').addEventListener('click', function () {
    bon = { compte: '', lignes: [], fraisTouche: false };
    ['transport', 'transportPour', 'pourCompteDe', 'pourCompteMontant', 'frais', 'autreNom', 'autreTel', 'cherche'].forEach(function (id) { $(id).value = ''; });
    $('acheteur').value = '';
    $('autre').hidden = true;
    $('blocFrais').hidden = false;
    dessinerComptes(); dessinerLignes(); dessinerCatalogue(); calculer();
    voir('saisie');
  });

  if (Roots.db.estConnecte()) { charger(); } else { montrerEntree(''); }
})();
