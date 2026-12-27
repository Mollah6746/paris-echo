// Échos : frôlements et collisions d'un joueur moyen simulé (réaction tardive, trajectoire imprécise, distractions), sur beaucoup de courses.
//   node outils/echos.mjs [courses par circuit] [circuit ...]
import { createServer } from 'vite';

const [nombre = '30', ...noms] = process.argv.slice(2);
const serveur = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const lire = (f) => serveur.ssrLoadModule(f);
const [{ CONFIG }, { piloter }, { Vehicule }, { Course }, { Records }, { CIRCUITS, Piste }, { hasard }] = await Promise.all(['/src/config.ts', '/src/conduite/pilote.ts', '/src/conduite/vehicule.ts', '/src/course/course.ts', '/src/course/records.ts', '/src/monde/piste.ts', '/src/coeur/maths.ts'].map(lire));
const dt = CONFIG.simulation.pas, PROFILS = {
  habitué: { reaction: .5, distrait: .6, leve: .05, marge: 2.5, vif: .35, bruit: .16 },
  débutant: { reaction: .7, distrait: .75, leve: .09, marge: 3, vif: .25, bruit: .3 },
};

/** Une course. Le joueur suit sa ligne, toujours un peu différente, et contourne les échos qu'il a vus à temps. */
function courir(piste, graine, bilan, P) {
  const r = hasard(graine), v = new Vehicule(piste), c = new Course(piste, new Records('simulation', false)), large = piste.demiLargeur - 2.2;
  c.commencer(v);
  let ligne = 0, envie = 0, bruit = 0, cible = 0, leve = 0, dernierChoc = -9, temps = 0;
  const vus = [], choix = new Map(), passages = new Map(), devantDepuis = new Map();
  for (let i = 0; i < 120 * 420 && c.phase !== 'fin'; i++) {
    temps += dt;
    if (i % 12 === 0) {
      // Dix fois par seconde : ce qu'il voit, puis ce qu'il décide d'après l'image d'il y a P.reaction secondes
      vus.push(c.echos.map((e) => ({ e, d: e.distance, l: e.pose.ecart, v: e.pose.vitesse })));
      if (r() < .05) envie = (r() * 2 - 1) * large * .75;
      ligne += (envie - ligne) * .05;
      bruit += (r() * 2 - 1) * P.bruit - bruit * .2;
      if (leve > 0) leve -= .1; else if (r() < P.leve) leve = .2 + r() * .5;
      let but = ligne;
      const image = vus[Math.max(0, vus.length - 1 - Math.round(P.reaction * 10))];
      let pres = 99;
      for (const { e, d, l, v: ve } of image) {
        if (d < -3 || d > 60) { choix.delete(e); continue; }
        // Il s'en occupe quand il se rapproche, à moins de deux secondes, ou quand il le colle
        if (!(d < 12 || (v.vitesse - ve > 1 && d / (v.vitesse - ve) < 2)) || d > pres) continue;
        pres = d;
        if (!choix.has(e)) choix.set(e, { distrait: r() < P.distrait, marge: P.marge + r() * 3, cote: Math.abs(v.repere.ecart - l) > .5 ? Math.sign(v.repere.ecart - l) : r() < .5 ? 1 : -1 });
        const k = choix.get(e);
        if (k.distrait) continue;
        if (Math.abs(l + k.cote * k.marge) > large) k.cote = -k.cote;
        if (Math.abs(but - l) < k.marge) but = l + k.cote * k.marge;
      }
      cible += Math.max(-P.vif, Math.min(P.vif, Math.max(-large, Math.min(large, but)) - cible));
    }
    const cmd = piloter(v, piste, cible);
    cmd.direction = Math.max(-1, Math.min(1, cmd.direction + bruit * .5));
    // Comme un vrai joueur, il garde sa nitro pour remonter sur un écho
    cmd.nitro = c.echos.some((e) => e.distance > 8 && e.distance < 90) && !v.drift && !cmd.frein && !cmd.drift && v.nitro > .1 || c.tour === 1 && cmd.nitro;
    if (leve > 0) { cmd.gaz = 0; cmd.nitro = false; }
    v.avancer(dt, cmd);
    c.avancer(dt, v);
    for (const e of c.echos) {
      // Passage : l'écho traverse la hauteur de la voiture ; on garde le jeu le plus petit
      const p = passages.get(e);
      if (Math.abs(e.devant) < 5 && Math.abs(e.distance) < 9) {
        if (!p) passages.set(e, { mini: e.jeu, solide: e.solide, cote: Math.sign(e.devant), touche: false }); else { p.mini = Math.min(p.mini, e.jeu); p.solide ||= e.solide; }
      } else if (p) { passages.delete(e); if (Math.sign(e.devant) !== p.cote && p.solide) bilan.jeux.push(p.mini); }
      if (e.distance > 0 && e.distance < 30) { if (!devantDepuis.has(e)) devantDepuis.set(e, temps); } else devantDepuis.delete(e);
    }
    for (const e of c.evenements.splice(0)) {
      if (e.type === 'choc') {
        const E = e.echo, voisins = c.echos.filter((x) => x !== E && Math.abs(x.distance - E.distance) < 14).length;
        bilan.chocs.push({ age: E.age, perte: e.perte, suite: temps - dernierChoc < 3, voisins, derriere: E.devant < -1, preavis: temps - (devantDepuis.get(E) ?? temps), cote: Math.abs(E.gauche) > 1.1 });
        dernierChoc = temps;
      } else if (e.type === 'glissement') bilan.glissements++;
      else if (e.type === 'naissance') bilan.ecarts.push(...c.echos.filter((x) => x !== e.echo).map((x) => Math.abs(x.distance)));
    }
  }
  return { total: c.total, frolements: c.frolements, chocs: c.chocs, serie: c.meilleureSerie };
}

const moyenne = (l) => l.reduce((a, x) => a + x, 0) / Math.max(l.length, 1), part = (l, f) => `${Math.round(100 * l.filter(f).length / Math.max(l.length, 1))} %`;
for (const [profil, P] of Object.entries(PROFILS)) for (const d of CIRCUITS.filter((x) => !noms.length || noms.includes(x.cle) || (x.quai && noms.includes('quais')))) {
  const piste = new Piste(d), bilan = { chocs: [], glissements: 0, jeux: [], ecarts: [] }, l = Array.from({ length: Number(nombre) }, (_, i) => courir(piste, 1000 + i * 77, bilan, P));
  const f = moyenne(l.map((x) => x.frolements)), k = moyenne(l.map((x) => x.chocs));
  console.log(`${profil.padEnd(9)}${d.nom.padEnd(16)} ${l.length} courses de ${moyenne(l.map((x) => x.total)).toFixed(0)} s : ${f.toFixed(1)} frôlements, ${k.toFixed(1)} collisions, ${(bilan.glissements / l.length).toFixed(1)} frottements | courses avec au moins autant de frôlements que de collisions : ${part(l, (x) => x.frolements >= x.chocs)}`);
  console.log(`   courses avec au moins n frôlements : ${Array.from({ length: 16 }, (_, i) => `${i + 1} ${part(l, (x) => x.frolements > i)}`).join(', ')}`);
  const C = bilan.chocs;
  console.log(`   collisions : perte ${(moyenne(C.map((x) => x.perte)) * 3.6).toFixed(0)} km/h ; moins de 3 s après la précédente ${part(C, (x) => x.suite)} ; écho âgé de moins de 6 s ${part(C, (x) => x.age < 6)} ; autre écho à moins de 14 m ${part(C, (x) => x.voisins)} ; vu depuis moins de 1 s ${part(C, (x) => x.preavis < 1)} ; par l'arrière ${part(C, (x) => x.derriere)} ; de flanc ${part(C, (x) => x.cote)}`);
  console.log(`   dépassements : ${(bilan.jeux.length / l.length).toFixed(1)} par course, dont jeu mini < 0 : ${part(bilan.jeux, (x) => x < 0)}, 0 à 1,95 m : ${part(bilan.jeux, (x) => x >= 0 && x < 1.95)}, 1,95 à 3 m : ${part(bilan.jeux, (x) => x >= 1.95 && x < 3)}`);
}
await serveur.close();
