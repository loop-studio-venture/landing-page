/* 404.html: Hinweis auf die App.
   Netlify liefert dieselbe Datei fuer jeden unbekannten Pfad, also entscheidet
   der Browser aus location.pathname. Der Hinweis steht in 404.html mit dem
   Attribut "hidden"; dieses Skript nimmt es nur weg, wenn das erste Pfadsegment
   admin, login oder app ist (ohne Gross-/Kleinschreibung, nach dem
   Prozent-Dekodieren, genau gleich). Das Skript schreibt nichts in die Seite:
   kein Pfad wird angezeigt, der Link-Ziel steht fest im HTML. */
(function () {
  'use strict';

  var APP_PFADE = ['admin', 'login', 'app'];

  function ersterSegment(pfad) {
    var teile = pfad.split('/');
    for (var i = 0; i < teile.length; i++) {
      if (teile[i] !== '') {
        return teile[i];
      }
    }
    return '';
  }

  function dekodiere(segment) {
    try {
      return decodeURIComponent(segment);
    } catch (fehler) {
      // Kaputte Escape-Folge (z. B. %E0%A4%A): zaehlt als kein Treffer.
      return '';
    }
  }

  function istAppPfad(pfad) {
    var segment = dekodiere(ersterSegment(pfad)).toLowerCase();
    return APP_PFADE.indexOf(segment) !== -1;
  }

  if (typeof location !== 'object' || location === null || typeof location.pathname !== 'string') {
    return;
  }
  if (typeof document !== 'object' || document === null || typeof document.getElementById !== 'function') {
    return;
  }

  var hinweis = document.getElementById('app-hinweis');
  if (hinweis && istAppPfad(location.pathname)) {
    hinweis.removeAttribute('hidden');
  }
})();
