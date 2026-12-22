// Relève les comptes SoloQ des pros sur dpm.lol, pour : python pros_site.py --dpm comptes_dpm.json
// dpm.lol refuse les requêtes des scripts : on lit ses pages dans le navigateur. Ouvrir https://dpm.lol, coller ce
// fichier dans la console (F12), avec la liste des noms à chercher dans NOMS (python pros_site.py --manquants les donne).
// Chaque page /pro/<nom> est chargée l'une après l'autre (environ 3 s par pro), puis comptes_dpm.json est téléchargé :
// {nom: [titre de la page, [["Nom#TAG", parties de la saison, serveur], ...]]}
const NOMS = [];   // ex. ["Gumayusi", "Keria"]
(async () => {
  const read = doc => {
    const seen = new Set();
    const acc = [...doc.querySelectorAll('a[href]')].filter(a => /\d+W - \d+L/.test(a.textContent)).map(a => {
      const id = decodeURIComponent(a.getAttribute('href').slice(1)), i = id.lastIndexOf('-');
      const w = a.textContent.match(/(\d+)W - (\d+)L/), r = a.textContent.match(/([A-Z]{2,4})\s*$/);
      return [id.slice(0, i) + '#' + id.slice(i + 1), +w[1] + +w[2], r && r[1]];
    }).filter(x => !seen.has(x[0]) && seen.add(x[0]));
    return [doc.querySelector('h1')?.innerText || null, acc];
  };
  const out = {};
  for (const n of NOMS) {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-3000px;width:1200px;height:900px';
    f.src = '/pro/' + encodeURIComponent(n);
    document.body.appendChild(f);
    await new Promise(r => { f.onload = r; setTimeout(r, 15000); });
    await new Promise(r => setTimeout(r, 1500));
    try { out[n] = read(f.contentDocument); } catch (e) { out[n] = [null, []]; }
    f.remove();
    console.log(Object.keys(out).length + '/' + NOMS.length, n, out[n][1].length + ' compte(s)');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], {type: 'application/json'}));
  a.download = 'comptes_dpm.json';
  a.click();
})();
