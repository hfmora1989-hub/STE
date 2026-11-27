'use strict';
// Perfil "Personal de campo": solo validación de campo, sin liquidación, pagos ni recomendación de pago.
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const S = require('../functions/security.cjs'), D = require('../functions/data.cjs'), STE = require('../src/extract.js');
const {createHandler} = require('../functions/handler.cjs');

// Cuentas ficticias solo para la prueba (se agregan en memoria; access.json real no cambia).
const ACCESS = require('../functions/access.json');
ACCESS['campo.prueba@example.test'] = {upload: true, rol: 'campo', verificador: 'apEREZ'};
ACCESS['campo.sinverificador@example.test'] = {rol: 'campo'};
const ADMIN = Object.keys(ACCESS).find(e => !ACCESS[e].rol);

const keys = {active: 'v1', keys: {v1: crypto.randomBytes(32).toString('base64')}};
const ficha = (o) => ({nombre: '', tipoDoc: 'TI', colegio: 'Colegio Ficticio', sede: 'Sede A', dane: '', jornada: 'MAÑANA', grado: '5',
  locRes: 'SUBA', tipoTrans: '', tipoPago: '2', disc: '', edad: '10', tipoBen: '', estado: 'ACTIVO', perId: '', dirBen: '', dirMat: '',
  barrio: '', tipoDocResp: 'CC', docResp: '', nombreResp: '', telPago: '', telMat: '', tels: '', ...o});
const liq = (name, lote, est) => ({id: name, name, n: est.length, cargado: '2026-11-01T00:00:00Z', lotes: {[lote]: est.length},
  rows: STE.pack(est.map(e => ({doc: e.doc, lote, decision: 'PAGAR', pago: 218400})), STE.LIQ_FIELDS),
  est: STE.pack(est.map(e => ({...e, lote})), STE.EST_FIELDS)});
const sources = [
  liq('CICLO3.xlsx', 'CICLO 3', [
    ficha({doc: '1000000001', perId: 'P1', nombre: 'Sofía Gómez', dirMat: 'CL 10 SUR 5 20 AP 302', dirBen: 'CL 10 SUR 5 20 AP 302',
      docResp: '52000001', nombreResp: 'MARIA GOMEZ RUIZ', telPago: '3001234567', tels: '3001234567 · 6015550000'}),
    ficha({doc: '1000000009', perId: 'P9', nombre: 'Tomás Gómez', docResp: '52000001', nombreResp: 'MARIA GOMEZ RUIZ', dirMat: 'CL 10 SUR 5 20'}),
    ficha({doc: '1000000003', perId: 'P3', nombre: 'Pablo López', docResp: '0', dirMat: 'KR 7 45 10'}),
  ]),
  // Ciclo anterior: la misma persona (PER_ID P1) tenía otro documento y otra dirección.
  liq('CICLO2.xlsx', 'CICLO 2', [ficha({doc: '99887766', perId: 'P1', nombre: 'Sofía Gómez', dirMat: 'CL 99 1 1', docResp: '52000001'})]),
];
const visit = o => ({nombre: '', periodo: '', semana: 'Semana 30', num: 1, fecha: '05/11/2026', tipoVisita: 'Atendida', origen: '',
  distancia: 3.2, sticker: '', verificador: 'APEREZ', dirCorrecta: '', habita: '', estudia: '', estado: 'Efectiva', disc: '', obs: 'OBS-PRIVADA',
  grado: '', jornada: '', georef: 'CUMPLE CON LA DISTANCIA', recom: 'PAGAR (SUJETO A VERIFICACIÓN)', colegio: '', sede: '', loc: 'SUBA', locCol: '',
  lat: 4.7, lon: -74.1, dirVisita: '', dirBen: '', daneSede: '', dirSede: '', docResp: '', nombreResp: '', telResp: '', recibe: '', vinculo: '', ...o});
const visitas = [
  visit({doc: '99887766', sticker: '50001', recibe: 'María Gómez', vinculo: 'Madre', nombreResp: 'MARIA GOMEZ RUIZ', telResp: '3001234567'}),
  visit({doc: '1000000009', sticker: '50002', tipoVisita: 'Ausente', estado: 'No Efectiva', fecha: '06/11/2026', verificador: 'OTRO'}),
  visit({doc: '1000000003', sticker: '50003', fecha: '08/11/2026', recibe: 'Rosa Díaz', vinculo: 'Abuelo(a)', nombreResp: 'PEDRO LOPEZ'}),
];
const dataset = {...D.empty(), sources, visitas: {name: '31. 20261101ConsolidadoVisitasDomiciliarias.xlsx', n: visitas.length,
  cargado: '2026-11-02T00:00:00Z', rows: STE.pack(visitas, STE.VIS_FIELDS)}};

function app(email) {
  let reads = 0;
  const token = {uid: 'U-' + email, email, email_verified: true, steAccess: true, stePasswordChangeRequired: false, firebase: {sign_in_provider: 'password'}};
  const handler = createHandler({auth: {async verifyIdToken() { return token; }},
    store: {async quota() {}, async read() { reads++; return {bytes: S.encrypt(dataset, keys), generation: 1}; }, async write() { throw Error('no'); }},
    keys, auditKey: 'audit-test'});
  return {get reads() { return reads; }, async req(action, body = {}) {
    let code = 200, result; const h = {authorization: 'Bearer ' + '.'.repeat(30), 'content-type': 'application/json'};
    await handler({path: '/api/' + action, method: 'POST', body, get: k => h[k]},
      {set() { return this; }, status(c) { code = c; return this; }, json(v) { result = v; return this; }});
    return {code, result};
  }};
}
const CAMPO = 'campo.prueba@example.test';

test('Campo: no entra al tablero, la consulta completa, Visitas IED ni la carga, y ni siquiera lee la base', async () => {
  const a = app(CAMPO);
  for (const action of ['metadata', 'dashboard', 'consult', 'upload', 'ied']) {
    const r = await a.req(action, {doc: '1000000001'});
    assert.equal(r.code, 403, action);
    assert.match(r.result.error, /perfil/);
  }
  assert.equal(a.reads, 0);
});

test('Campo: la sesión informa el perfil y nunca permite cargar, aunque access.json diga upload', async () => {
  const r = await app(CAMPO).req('session');
  assert.equal(r.result.rol, 'campo'); assert.equal(r.result.upload, false); assert.equal(r.result.verificador, true);
  assert.equal(S.identity({uid: 'x', email: CAMPO, steAccess: true, firebase: {sign_in_provider: 'password'}}).upload, false);
});

test('Campo: la ficha no trae pagos, recomendación, georreferenciación ni observaciones de la visita', async () => {
  const r = await app(CAMPO).req('campo', {doc: '1000000001'});
  assert.equal(r.code, 200);
  const json = JSON.stringify(r.result);
  for (const prohibido of ['PAGAR', '218400', 'CUMPLE CON LA DISTANCIA', 'OBS-PRIVADA', 'recom', 'georef', 'distancia'])
    assert.ok(!json.includes(prohibido), prohibido);
});

test('Campo: identidad por PER_ID (documento anterior), última ficha, dirección SIMAT y comparación', async () => {
  const {result: r} = await app(CAMPO).req('campo', {doc: '1000000001', direccion: 'Calle 10 # 5-20 apto 302'});
  assert.equal(r.beneficiario.nombre, 'Sofía Gómez');
  assert.deepEqual(r.beneficiario.otrosDocs, ['99887766']);
  assert.equal(r.ficha.lote, 'CICLO 3');
  assert.equal(r.direccion.simat, 'CL 10 SUR 5 20 AP 302');
  assert.equal(r.direccion.comparacion.simat.resultado, 'diferencias');
  assert.ok(r.direccion.comparacion.simat.diferencias.some(d => /SUR/.test(d)));
  assert.equal(r.visitas.length, 1, 'la visita quedó con el documento anterior');
  assert.equal(r.visitas[0].sticker, '50001');
  assert.equal(r.responsable.telPago, '3001234567');
});

test('Campo: visita atendida (quién recibió) y hermanos por documento del responsable', async () => {
  const {result: r} = await app(CAMPO).req('campo', {doc: '1000000001'});
  assert.deepEqual(r.visitaAtendida, {estado: 'sí', fecha: '05/11/2026', sticker: '50001', vinculo: 'Madre', recibioResponsable: 'sí'});
  assert.equal(r.hermanos.estado, 'sí'); assert.equal(r.hermanos.cantidad, 1);
  assert.deepEqual(r.hermanos.hermanos.map(h => [h.doc, h.visitaAtendida]), [['1000000009', 'no']]);
  const {result: p} = await app(CAMPO).req('campo', {doc: '1000000003'});
  assert.equal(p.hermanos.estado, 'no se puede determinar');
  assert.match(p.visitaAtendida.recibioResponsable, /^no:/);
});

test('Campo: documento inexistente e inválido', async () => {
  assert.deepEqual((await app(CAMPO).req('campo', {doc: '5555555'})).result, {encontrado: false});
  for (const doc of ['*', ['1'], '', {$ne: 1}]) assert.equal((await app(CAMPO).req('campo', {doc})).code, 400);
});

test('Campo: por responsable lista los beneficiarios a cargo; documento 0 no agrupa', async () => {
  const {result: r} = await app(CAMPO).req('campoResp', {doc: '52.000.001'});
  assert.equal(r.responsable.nombre, 'MARIA GOMEZ RUIZ');
  assert.deepEqual(r.beneficiarios.map(b => b.doc).sort(), ['1000000001', '1000000009']);
  assert.equal((await app(CAMPO).req('campoResp', {doc: '00000'})).code, 400);
});

test('Campo: mis visitas usa solo el verificador de la cuenta y exige configurarlo', async () => {
  const {result: r} = await app(CAMPO).req('campoMias', {desde: '2026-11-01', hasta: '2026-11-30', verificador: 'OTRO'});
  assert.equal(r.n, 2); assert.deepEqual(r.porTipo, {Atendida: 2});
  assert.equal(r.consolidado.hasta, '01/11/2026');
  assert.equal((await app('campo.sinverificador@example.test').req('campoMias', {desde: '2026-11-01', hasta: '2026-11-30'})).code, 400);
  assert.equal((await app(CAMPO).req('campoMias', {desde: '2026-11-30', hasta: '2026-11-01'})).code, 400);
});

test('Campo: visita por sticker', async () => {
  const {result: r} = await app(CAMPO).req('campoVisita', {sticker: '50002'});
  assert.equal(r.visitas.length, 1); assert.equal(r.visitas[0].tipoVisita, 'Ausente');
  assert.equal((await app(CAMPO).req('campoVisita', {sticker: '<script>'})).code, 400);
});

test('Administradores conservan todo y también pueden usar la validación de campo', async () => {
  const a = app(ADMIN);
  assert.equal((await a.req('campo', {doc: '1000000001'})).code, 200);
  assert.equal((await a.req('consult', {doc: '1000000001'})).code, 200);
  assert.equal((await a.req('session')).result.rol, 'admin');
});
