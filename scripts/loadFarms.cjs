/**
 * loadFarms.cjs — carga src/data/farms-australia.json como docs NUEVOS en la colección `farms`
 * y crea los templates de email `farm-email` / `farm-agency-email` si todavía no existen.
 *
 * SOLO crea: cada write lleva currentDocument.exists=false, así que si un id (o template)
 * ya existiera la escritura falla en vez de pisar. No toca ningún documento existente.
 * Dedupe previo contra Firestore por email, dominio web y nombre normalizado.
 *
 * Usa REST + token de gcloud (ver MEMORY.md: el SDK cliente no pasa las rules).
 *
 * Uso:
 *   node scripts/loadFarms.cjs            # dry-run
 *   node scripts/loadFarms.cjs --execute  # aplica
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PROJECT = 'emails---trabajos';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)`;
const DRY_RUN = !process.argv.includes('--execute');

const TEMPLATES = {
  'farm-email': `Hi Team,

Hope you are doing well.

We are Belu and Marco, a hardworking couple looking for farm and harvest work in Australia. We are writing to see if you have any seasonal or casual positions available for the upcoming season (picking, packing, pruning, shed or general farm hand roles).

We have completed 5 vintages combined across Australia and New Zealand (Treasury Wines, Dee Vine, etc.), so we are used to physical outdoor work, long harvest days, machinery and food-safety procedures. We are reliable, learn fast, have our own transport and can start immediately.

Please find our Resumes attached.

Thanks for your time!

Belu & Marco
+64 [BELU_NUMBER] / +64 [MARCO_NUMBER]`,
  'farm-agency-email': `Hi Team,

Hope you are doing well.

We are Belu and Marco, a hardworking couple available for farm and harvest placements anywhere in Australia. We are flexible on location, crop and type of work (picking, packing, pruning, shed work, machinery or general farm hand) and would love to be considered for any of the farms you recruit for.

We have completed 5 vintages combined across Australia and New Zealand (Treasury Wines, Dee Vine, etc.), we are reliable, have our own transport and can start immediately. We are happy to work together on the same farm or be placed wherever you need us most.

Please find our Resumes attached. Let us know if you need anything else to register us.

Thanks for your time!

Belu & Marco
+64 [BELU_NUMBER] / +64 [MARCO_NUMBER]`,
};

const norm = s => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Token OAuth: gcloud si está instalado; si no, la sesión de Firebase CLI (`firebase login`),
// refrescando su refresh_token con el client id/secret del propio paquete firebase-tools.
async function getToken() {
  try {
    return execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    const os = require('os');
    const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8'));
    const refresh = cfg.tokens?.refresh_token;
    if (!refresh) throw new Error('Sin gcloud ni sesión de Firebase CLI: corré `firebase login`');
    const globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
    const api = require(path.join(globalRoot, 'firebase-tools', 'lib', 'api.js'));
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: api.clientId(), client_secret: api.clientSecret() }),
    });
    if (!res.ok) throw new Error(`No se pudo refrescar el token de Firebase CLI (${res.status}): corré \`firebase login --reauth\``);
    console.log(`(auth vía Firebase CLI: ${cfg.user?.email})`);
    return (await res.json()).access_token;
  }
}
let headers;

async function fetchExisting() {
  const docs = []; let pt = '';
  do {
    const url = `${BASE}/documents/farms?pageSize=300&mask.fieldPaths=id&mask.fieldPaths=name&mask.fieldPaths=email&mask.fieldPaths=website${pt ? `&pageToken=${pt}` : ''}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`GET farms ${res.status}: ${await res.text()}`);
    const d = await res.json();
    docs.push(...(d.documents || []));
    pt = d.nextPageToken || '';
  } while (pt);
  return docs.map(d => ({
    id: parseInt(d.fields?.id?.integerValue || '0', 10),
    name: d.fields?.name?.stringValue || '',
    email: (d.fields?.email?.stringValue || '').trim().toLowerCase(),
    website: d.fields?.website?.stringValue || '',
  }));
}

async function templateExists(id) {
  const res = await fetch(`${BASE}/documents/templates/${id}`, { headers });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`GET template ${id} ${res.status}: ${await res.text()}`);
  return true;
}

(async () => {
  headers = { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' };
  const farms =JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'farms-australia.json'), 'utf8'));
  const existing = await fetchExisting();
  const maxId = existing.reduce((m, e) => Math.max(m, e.id), 0);
  const byEmail = new Set(existing.map(e => e.email).filter(Boolean));
  const byDomain = new Set(existing.map(e => domainOf(e.website)).filter(Boolean));
  const byName = new Set(existing.map(e => norm(e.name)));
  console.log(`Farms existentes: ${existing.length} (maxId ${maxId}) · JSON: ${farms.length} entradas`);

  const skipped = [];
  const toCreate = [];
  let nextId = maxId + 1;
  const now = new Date().toISOString();

  for (const f of farms) {
    const email = (f.email || '').trim().toLowerCase();
    const dom = domainOf(f.website || '');
    if (email && byEmail.has(email)) { skipped.push(`${f.name} <${email}> (email ya en la base)`); continue; }
    // El dominio solo deduplica empresas sin email (sedes distintas de una misma empresa
    // comparten web pero tienen email propio, ej. Marquis Bundaberg / Lismore).
    if (!email && dom && byDomain.has(dom)) { skipped.push(`${f.name} (${dom} ya en la base)`); continue; }
    if (byName.has(norm(f.name))) { skipped.push(`${f.name} (nombre ya en la base)`); continue; }
    if (email) byEmail.add(email);
    if (dom) byDomain.add(dom);
    byName.add(norm(f.name));
    toCreate.push({ ...f, id: nextId++, email });
  }

  const templatesToCreate = [];
  for (const id of Object.keys(TEMPLATES)) {
    if (!(await templateExists(id))) templatesToCreate.push(id);
  }

  const byCat = toCreate.reduce((a, f) => ({ ...a, [f.category]: (a[f.category] || 0) + 1 }), {});
  console.log(`\nA crear: ${toCreate.length} (ids ${toCreate[0]?.id}-${toCreate[toCreate.length - 1]?.id}) · Salteadas: ${skipped.length}`);
  console.log('Por categoría:', byCat);
  console.log(`Con email: ${toCreate.filter(f => f.email).length} · verificados: ${toCreate.filter(f => f.emailVerified === true).length}`);
  console.log(`Templates a crear: ${templatesToCreate.join(', ') || 'ninguno (ya existen)'}`);
  skipped.forEach(s => console.log(`   skip: ${s}`));
  console.log('\nMuestra:');
  toCreate.slice(0, 5).forEach(c => console.log(`   ${c.id} [${c.category}] ${c.name} <${c.email}> — ${c.location}`));

  if (DRY_RUN) { console.log('\n🔍 Dry-run: nada escrito. --execute para aplicar.'); return; }

  const docName = (col, id) => `projects/${PROJECT}/databases/(default)/documents/${col}/${id}`;
  const toDoc = c => {
    const fields = {
      id: { integerValue: String(c.id) },
      name: { stringValue: c.name },
      email: { stringValue: c.email },
      emailVerified: c.email ? { booleanValue: c.emailVerified === true } : { nullValue: null },
      location: { stringValue: c.location || '' },
      country: { stringValue: c.country || 'AU' },
      season: { stringValue: c.season || '' },
      category: { stringValue: c.category },
      website: { stringValue: c.website || '' },
      status: { stringValue: 'Pending' },
      notes: { stringValue: c.notes || '' },
      hidden: { booleanValue: false },
      createdAt: { timestampValue: now },
    };
    if (typeof c.lat === 'number' && typeof c.lng === 'number') {
      fields.lat = { doubleValue: c.lat };
      fields.lng = { doubleValue: c.lng };
    }
    return { update: { name: docName('farms', c.id), fields }, currentDocument: { exists: false } };
  };
  const writes = [
    ...templatesToCreate.map(id => ({
      update: { name: docName('templates', id), fields: { content: { stringValue: TEMPLATES[id] } } },
      currentDocument: { exists: false },
    })),
    ...toCreate.map(toDoc),
  ];

  let created = 0, failed = 0;
  for (let i = 0; i < writes.length; i += 400) {
    const chunk = writes.slice(i, i + 400);
    const res = await fetch(`${BASE}/documents:batchWrite`, {
      method: 'POST', headers,
      body: JSON.stringify({ writes: chunk }),
    });
    if (!res.ok) { console.error(`❌ batch ${i / 400 + 1}: ${res.status} ${await res.text()}`); process.exit(1); }
    const out = await res.json();
    out.status.forEach((s, j) => {
      if (s.code) { failed++; console.error(`   ❌ ${chunk[j].update.name.split('/').slice(-2).join('/')}: ${s.message}`); }
      else created++;
    });
    console.log(`   batch ${i / 400 + 1}: ok (acum: ${created} creados, ${failed} fallidos)`);
  }
  console.log(`\n✅ Listo: ${created} docs creados (farms + templates), ${failed} fallidos, ${skipped.length} salteados por duplicado.`);
})().catch(e => { console.error('❌', e); process.exit(1); });
