// Essai sur un vrai téléphone, par le Wi-Fi : sert la version construite, en https (l'inclinaison l'exige) et en http.
//   npm run telephone
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer as serveurHttp } from 'node:http';
import { createServer as serveurHttps } from 'node:https';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const adresses = Object.entries(networkInterfaces()).filter(([n]) => !/vEthernet|WSL|VirtualBox|VMware|Loopback/i.test(n)).flatMap(([, a]) => a).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => a.address);
if (!adresses.length) { console.log('Aucun réseau : connectez le PC au Wi-Fi.'); process.exit(1); }

// Certificat d'essai, valable pour ces adresses seulement ; il reste sur ce PC
const cle = 'certificat/cle.pem', certificat = 'certificat/certificat.pem', openssl = ['C:/Program Files/Git/mingw64/bin/openssl.exe', 'C:/Program Files/Git/usr/bin/openssl.exe'].find(existsSync) ?? 'openssl';
mkdirSync('certificat', { recursive: true });
let securise = true;
try {
  execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-keyout', cle, '-out', certificat, '-subj', '/CN=Paris Echo (essai)', '-addext', `subjectAltName=${adresses.map((a) => `IP:${a}`).join(',')}`], { stdio: 'ignore' });
} catch { securise = false; }

const repondre = (q, r) => {
  const nom = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)), chemin = join('dist', nom.endsWith(sep) ? `${nom}index.html` : nom);
  if (!chemin.startsWith(`dist${sep}`) || !existsSync(chemin) || !extname(chemin)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': TYPES[extname(chemin)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  r.end(readFileSync(chemin));
};
serveurHttp(repondre).listen(5180, '0.0.0.0');
if (securise) serveurHttps({ key: readFileSync(cle), cert: readFileSync(certificat) }, repondre).listen(5443, '0.0.0.0');
console.log('\nSur le téléphone, connecté au même Wi-Fi, ouvrez :\n');
for (const a of adresses) {
  if (securise) console.log(`  https://${a}:5443/   tout, y compris le mode Incliner (acceptez l'avertissement du navigateur)`);
  console.log(`  http://${a}:5180/    joystick seulement, sans avertissement`);
}
console.log('\nCtrl+C pour arrêter.');
