'use strict';
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const STE = require('./shared/extract.js');
const Core = require('./shared/core.js');
const DIR = require('./shared/direcciones.js');
const {fail} = require('./security.cjs');
const empty = () => ({version:2,sources:[],visitas:null,pagos:null,ied:null});
function upload(data, input) {
  if (typeof input.gzip !== 'string' || input.gzip.length > 16*1024*1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.gzip)) throw fail(413,'Carga inválida o demasiado grande.');
  let file;
  try { file = JSON.parse(zlib.gunzipSync(Buffer.from(input.gzip,'base64'),{maxOutputLength:64*1024*1024}).toString()); }
  catch { throw fail(400,'El archivo comprimido es inválido o excede 64 MB.'); }
  if (!file || typeof file.name !== 'string' || file.name.length > 180 || !/\.(xlsx|xls|xlsm)$/i.test(file.name) || /[\x00-\x1f/\\]/.test(file.name) || !['liq','vis','pag','ied',null].includes(file.expected ?? null) || !Array.isArray(file.rows) || file.rows.length > Core.MAX_ROWS+15) throw fail(400,'Formato inválido.');
  if (file.matriz != null && (!Array.isArray(file.matriz) || file.matriz.length > Core.MAX_ROWS+15)) throw fail(400,'Formato inválido.');
  let cells = 0;
  for (const row of [...file.rows, ...(file.matriz||[])]) {
    if (!Array.isArray(row) || row.length > 250) throw fail(400,'Columnas inválidas.');
    cells += row.length;
    if (cells > 8000000 || row.some(c => c !== null && !['string','number','boolean'].includes(typeof c) || typeof c === 'string' && c.length > 4000 || typeof c === 'number' && !Number.isFinite(c))) throw fail(400,'Celdas inválidas o excesivas.');
  }
  let p;
  try { p = Core.readImport(file.rows,file.name,file.expected,file.matriz); } catch(e) { throw fail(400,e.message); }
  const s = {id:crypto.randomUUID(),name:file.name,n:p.records.length,cargado:new Date().toISOString()};
  let next;
  if (p.kind === 'liq') {
    const students = new Map();
    p.records.forEach(r=>students.set(r.doc+'|'+r.lote,{...r.est,doc:r.doc,lote:r.lote}));
    Object.assign(s,{type:'liq',lotes:p.lotes,rows:STE.pack(p.records,STE.LIQ_FIELDS),est:STE.pack([...students.values()],STE.EST_FIELDS)});
    next = {...data,sources:Core.replaceLiquidation(data.sources,s)};
  } else if (p.kind === 'ied') {
    Object.assign(s,{type:'ied',rows:STE.pack(p.records,STE.IED_FIELDS),matriz:STE.pack(p.matriz.rows,STE.IEDM_FIELDS),labels:p.matriz.labels,nm:p.matriz.rows.length});
    next = {...data,ied:s};
  } else {
    s.rows = STE.pack(p.records,p.kind==='vis'?STE.VIS_FIELDS:STE.PAG_FIELDS);
    next = {...data,[p.kind==='vis'?'visitas':'pagos']:s};
  }
  if (next.sources.length > 100 || next.sources.reduce((n,x)=>n+x.n,0)+(next.visitas?.n||0)+(next.pagos?.n||0)+(next.ied?.n||0)>600000) throw fail(413,'La base supera el límite de registros.');
  return next;
}
function metadata(data) {
  const meta=s=>s?{name:s.name,n:s.n,cargado:s.cargado,lotes:s.lotes,...(s.type==='ied'?{nm:s.nm}:{})}:null;
  return {sources:data.sources.map(meta),visitas:meta(data.visitas),pagos:meta(data.pagos),ied:meta(data.ied||null)};
}
const CONSULT_CACHE = new WeakMap();
const CAMPO_CACHE = new WeakMap();
const VIS_CACHE = new WeakMap();
function unpackOne(p, i) {
  const o = {};
  for (let k = 0; k < p.fields.length; k++) {
    const f = p.fields[k], x = p.cols[f][i];
    o[f] = x == null ? null : (Array.isArray(x) ? x[0] : p.dict[x]);
  }
  return o;
}
function indexByDoc(p) {
  const map = new Map();
  if (!p || !p.n || !p.cols?.doc) return map;
  const col = p.cols.doc, dict = p.dict;
  for (let i = 0; i < p.n; i++) {
    const x = col[i];
    const doc = x == null ? null : (Array.isArray(x) ? x[0] : dict[x]);
    if (!doc) continue;
    let arr = map.get(doc);
    if (!arr) { arr = []; map.set(doc, arr); }
    arr.push(i);
  }
  return map;
}
function consultIndex(data) {
  let ix = CONSULT_CACHE.get(data);
  if (!ix) {
    ix = {
      sources: data.sources.map(s => ({ rows: indexByDoc(s.rows), est: indexByDoc(s.est) })),
      visitas: data.visitas ? indexByDoc(data.visitas.rows) : null,
      pagos: data.pagos ? indexByDoc(data.pagos.rows) : null
    };
    CONSULT_CACHE.set(data, ix);
  }
  return ix;
}
function consult(data, raw) {
  if (typeof raw !== 'string' || !/^[a-zA-Z0-9.\- ]{3,30}$/.test(raw)) throw fail(400,'Documento inválido.');
  const doc = STE.normDoc(raw), result=empty(), ix = consultIndex(data); let count=0;
  const subset=(s, docMap, fields)=>{
    if(!s||!docMap)return null;
    const idxs=docMap.get(doc);
    if(!idxs||!idxs.length)return null;
    count+=idxs.length;
    const rows=idxs.map(i=>unpackOne(s.rows,i));
    return {name:s.name,n:rows.length,cargado:s.cargado,rows:STE.pack(rows,fields),_rows:rows};
  };
  result.sources=data.sources.flatMap((s,si)=>{
    const part=subset(s,ix.sources[si].rows,STE.LIQ_FIELDS);if(!part)return [];
    const lotes=Object.create(null);part._rows.forEach(r=>lotes[r.lote]=(lotes[r.lote]||0)+1);
    delete part._rows;
    const estIdxs=ix.sources[si].est.get(doc)||[];
    return [{...part,lotes,est:STE.pack(estIdxs.map(i=>unpackOne(s.est,i)),STE.EST_FIELDS)}];
  });
  const vis=subset(data.visitas,ix.visitas,STE.VIS_FIELDS);if(vis)delete vis._rows;
  const pag=subset(data.pagos,ix.pagos,STE.PAG_FIELDS);if(pag)delete pag._rows;
  result.visitas=vis;result.pagos=pag;
  if(count>2000)throw fail(413,'Demasiados registros para consulta individual; solicite revisión al administrador.');
  return result;
}
const norm=s=>{const k=String(s||'SIN DATO').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toUpperCase();return k==='SANTAFE'?'SANTA FE':k||'SIN DATO';};
function dashboard(data, f={}) {
  if (!['vis','ben'].includes(f.unit)||!['res','col'].includes(f.by)||typeof f.loc!=='string'||f.loc.length>120||typeof f.from!=='string'||typeof f.to!=='string'||Core.dateRangeError(f.from,f.to)) throw fail(400,'Filtros inválidos.');
  let visits=data.visitas?STE.unpack(data.visitas.rows):[];
  const loc=v=>norm(f.by==='col'?v.locCol:v.loc);
  const locations=[...new Set(visits.map(loc))].sort();
  visits=visits.filter(v=>{const d=Core.parseDMY(v.fecha); const iso=d?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`:'';return (!f.from||iso&&iso>=f.from)&&(!f.to||iso&&iso<=f.to);});
  if(f.unit==='ben'){const last=new Map();for(const v of visits){const old=last.get(v.doc);if(!old||Core.compareVisits(old,v)<=0)last.set(v.doc,v);} visits=[...last.values()];}
  const group=(list,key)=>{const m=new Map();for(const v of list){const k=key(v)||'Sin dato';if(!m.has(k))m.set(k,{k,n:0,pay:0,nopay:0});const g=m.get(k);g.n++;if(/^PAGAR/i.test(v.recom||''))g.pay++;if(/^NO PAGAR/i.test(v.recom||''))g.nopay++;}return [...m.values()].sort((a,b)=>b.n-a.n);};
  const locality=group(visits,loc);
  if(f.loc)visits=visits.filter(v=>loc(v)===f.loc);
  const distances=visits.map(v=>v.distancia).filter(v=>Number.isFinite(v)&&v>=0);
  const bins=[[0,1,'< 1 km'],[1,2,'1–2 km'],[2,3,'2–3 km'],[3,4,'3–4 km'],[4,5,'4–5 km'],[5,7,'5–7 km'],[7,10,'7–10 km'],[10,Infinity,'≥ 10 km']];
  const distance=group(visits,v=>Number.isFinite(v.distancia)?bins.find(([a,b])=>v.distancia>=a&&v.distancia<b)?.[2]:'Sin dato');
  const reasons=group(visits.filter(v=>/^NO PAGAR/i.test(v.recom||'')),v=>{
    const g=String(v.georef||'').toUpperCase();return /^NO SE PUDO VERIFICAR/.test(g)?'No se pudo verificar (visita no efectiva)':/NO VIVE ALL/.test(g)?'No vive en la dirección registrada':/NO CUMPLE, DISTANCIA MENOR/.test(g)?'No cumple la distancia':'Otra causa';
  });
  return {locations,locality,distance,reasons,quality:Core.qualitySummary(visits),revisits:visits.filter(v=>Number(v.num)>=2).length,notDistance:visits.filter(v=>/NO CUMPLE, DISTANCIA MENOR/i.test(v.georef||'')).length,n:visits.length,docs:new Set(visits.map(v=>v.doc)).size,pay:visits.filter(v=>/^PAGAR/i.test(v.recom||'')).length,nopay:visits.filter(v=>/^NO PAGAR/i.test(v.recom||'')).length,effective:visits.filter(v=>/^EFECTIVA$/i.test(v.estado||'')).length,median:Core.median(distances),average:distances.length?distances.reduce((n,x)=>n+x,0)/distances.length:null,result:group(visits,v=>v.tipoVisita),origin:group(visits,v=>v.origen),week:group(visits,v=>String(v.semana||'Sin dato'))};
}
// Visitas a IED: información institucional (colegios, fechas, equipo y resultado), sin registros de beneficiarios.
function ied(data) {
  const s=data.ied;
  if(!s)return {name:null,n:0,rows:[],matriz:[],labels:[]};
  return {name:s.name,n:s.n,cargado:s.cargado,rows:STE.unpack(s.rows),matriz:STE.unpack(s.matriz),labels:s.labels||[]};
}
// ---------------- Validación de campo (perfil "campo") ----------------
// Devuelve solo lo que el personal de campo necesita: identidad, direcciones, responsable, visitas
// (sticker, fecha, resultado) y hermanos. Nunca liquidación, pagos, recomendación de pago ni georreferenciación.
const DOC_RE = /^[a-zA-Z0-9.\- ]{3,30}$/;
const loteRank = l => { const m = String(l || '').match(/CICLO\s*(\d+)\s*([A-Z])?/i); return m ? Number(m[1]) * 10 + (m[2] ? m[2].charCodeAt(0) - 64 : 0) : -1; };
const respValido = d => !!d && d.length >= 5 && !/^0+$/.test(d);
const atendidaRe = /^ATENDIDA$/i;
function consolidado(data) {
  if (!data.visitas) return null;
  const m = String(data.visitas.name || '').match(/(20\d{2})(\d{2})(\d{2})/);
  return {name:data.visitas.name, cargado:data.visitas.cargado, hasta:m ? `${m[3]}/${m[2]}/${m[1]}` : null};
}
// Índices de una sola pasada (en caché por instancia de dataset): última ficha por persona (PER_ID o documento), visitas por documento y por responsable.
function indices(data) {
  let ix = CAMPO_CACHE.get(data);
  if (ix) return ix;
  const mejor = (a, b) => !a || b._rank > a._rank || b._rank === a._rank && b._orden >= a._orden ? b : a;
  const persona = new Map(), porDoc = new Map(), docsPorPer = new Map();
  data.sources.forEach((s, si) => STE.unpack(s.est).forEach(e => {
    const f = {...e, _rank:loteRank(e.lote), _orden:si, _fuente:s.name, _cargado:s.cargado};
    const k = f.perId ? 'P' + f.perId : 'D' + f.doc;
    persona.set(k, mejor(persona.get(k), f));
    if (!porDoc.has(f.doc)) porDoc.set(f.doc, []);
    porDoc.get(f.doc).push(f);
    if (f.perId) { if (!docsPorPer.has(f.perId)) docsPorPer.set(f.perId, new Set()); docsPorPer.get(f.perId).add(f.doc); }
  }));
  const ultimas = [...persona.values()];
  const porResp = new Map();
  for (const f of ultimas) {
    if (!respValido(f.docResp)) continue;
    if (!porResp.has(f.docResp)) porResp.set(f.docResp, []);
    porResp.get(f.docResp).push(f);
  }
  const visitas = new Map();
  for (const v of data.visitas ? STE.unpack(data.visitas.rows) : []) { if (!visitas.has(v.doc)) visitas.set(v.doc, []); visitas.get(v.doc).push(v); }
  ix = {ultimas, porDoc, visitas, persona, docsPorPer, porResp};
  CAMPO_CACHE.set(data, ix);
  return ix;
}
function visitasIndex(data) {
  let vx = VIS_CACHE.get(data);
  if (vx) return vx;
  const porSticker = new Map(), porVerif = new Map();
  for (const v of data.visitas ? STE.unpack(data.visitas.rows) : []) {
    const st = STE.normDoc(v.sticker);
    if (st) {
      if (!porSticker.has(st)) porSticker.set(st, []);
      porSticker.get(st).push(v);
    }
    const ver = String(v.verificador || '').trim().toUpperCase();
    if (ver) {
      if (!porVerif.has(ver)) porVerif.set(ver, []);
      porVerif.get(ver).push(v);
    }
  }
  vx = {porSticker, porVerif};
  VIS_CACHE.set(data, vx);
  return vx;
}
function visitaAtendida(vis, nombreResp) {
  if (!vis.length) return {estado:'sin visitas registradas'};
  const orden = vis.slice().sort(Core.compareVisits), at = orden.filter(v => atendidaRe.test((v.tipoVisita || '').trim()));
  if (at.length) {
    const v = at[at.length - 1];
    return {estado:'sí', fecha:v.fecha, sticker:v.sticker, vinculo:v.vinculo || 'sin dato',
      recibioResponsable:DIR.recibioResponsable(v.recibe, v.nombreResp || nombreResp)};
  }
  const v = orden[orden.length - 1];
  return {estado:'no', ultimoResultado:v.tipoVisita || 'sin dato', fecha:v.fecha, sticker:v.sticker};
}
const visitaCampo = v => ({sticker:v.sticker, num:v.num, fecha:v.fecha, tipoVisita:v.tipoVisita, estado:v.estado, verificador:v.verificador, dirVisita:v.dirVisita});
function docsDe(ix, f) {
  // Identidad por PER_ID: un beneficiario puede cambiar de documento entre ciclos.
  return new Set([f.doc, ...(f.perId && ix.docsPorPer.get(f.perId) || [])]);
}
function visitasDe(ix, docs) { return [...docs].flatMap(d => ix.visitas.get(d) || []).sort(Core.compareVisits); }
function campo(data, body = {}) {
  if (typeof body.doc !== 'string' || !DOC_RE.test(body.doc)) throw fail(400,'Documento inválido.');
  const indicada = body.direccion == null ? '' : String(body.direccion).trim();
  if (indicada.length > 200) throw fail(400,'La dirección es demasiado larga.');
  const doc = STE.normDoc(body.doc), ix = indices(data);
  const propias = ix.porDoc.get(doc) || [];
  const f = propias.length ? ix.persona.get(propias[0].perId ? 'P' + propias[0].perId : 'D' + doc) : null;
  const docs = f ? docsDe(ix, f) : new Set([doc]);
  const vis = visitasDe(ix, docs);
  if (!f && !vis.length) return {encontrado:false};
  const ultimaVis = vis[vis.length - 1];
  const out = {encontrado:true, consolidado:consolidado(data),
    beneficiario:{nombre:(f && f.nombre) || (ultimaVis && ultimaVis.nombre) || '', tipoDoc:f ? f.tipoDoc : '', doc, otrosDocs:[...docs].filter(d => d !== doc),
      colegio:f ? f.colegio : ultimaVis.colegio, sede:f ? f.sede : ultimaVis.sede, jornada:f ? f.jornada : ultimaVis.jornada,
      grado:f ? f.grado : ultimaVis.grado, locRes:f ? f.locRes : ultimaVis.loc},
    visitas:vis.map(visitaCampo)};
  if (f) {
    out.ficha = {lote:f.lote, fuente:f._fuente, cargado:f._cargado, completa:f.dirMat !== undefined && f.dirMat !== null};
    out.direccion = {simat:f.dirMat || '', beneficio:f.dirBen || '', barrio:f.barrio || ''};
    if (indicada) out.direccion.comparacion = {simat:f.dirMat ? DIR.comparar(f.dirMat, indicada) : null, beneficio:f.dirBen ? DIR.comparar(f.dirBen, indicada) : null};
    out.responsable = {tipoDoc:f.tipoDocResp || '', doc:f.docResp || '', nombre:f.nombreResp || '', telPago:f.telPago || '', telMat:f.telMat || '', tels:f.tels || '',
      telVisita:ultimaVis && ultimaVis.telResp || ''};
    out.hermanos = respValido(f.docResp) ? hermanosDe(ix, f) : {estado:'no se puede determinar'};
  } else {
    out.direccion = {beneficioVisita:ultimaVis.dirBen || ''};
    if (indicada && ultimaVis.dirBen) out.direccion.comparacion = {beneficio:DIR.comparar(ultimaVis.dirBen, indicada)};
    out.responsable = {doc:ultimaVis.docResp || '', nombre:ultimaVis.nombreResp || '', telVisita:ultimaVis.telResp || ''};
    out.hermanos = {estado:'no se puede determinar'};
  }
  out.visitaAtendida = visitaAtendida(vis, out.responsable.nombre);
  return out;
}
function hermanosDe(ix, f) {
  const lista = (ix.porResp.get(f.docResp) || []).filter(g => f.perId ? g.perId !== f.perId : g.doc !== f.doc);
  return {estado:lista.length ? 'sí' : 'no', cantidad:lista.length, hermanos:lista.map(g => ({nombre:g.nombre, tipoDoc:g.tipoDoc, doc:g.doc,
    colegio:g.colegio, sede:g.sede, visitaAtendida:visitaAtendida(visitasDe(ix, docsDe(ix, g)), f.nombreResp).estado}))};
}
function campoVisita(data, body = {}) {
  if (typeof body.sticker !== 'string' || !/^[0-9A-Za-z\-]{1,20}$/.test(body.sticker.trim())) throw fail(400,'Sticker inválido.');
  const st = STE.normDoc(body.sticker);
  const vis = (visitasIndex(data).porSticker.get(st) || []).slice().sort(Core.compareVisits);
  return {consolidado:consolidado(data), visitas:vis.map(v => ({...visitaCampo(v), doc:v.doc, nombre:v.nombre}))};
}
function campoMias(data, body = {}, verificador = '') {
  if (!verificador) throw fail(400,'Su cuenta no tiene un usuario verificador configurado. Pida que lo agreguen en access.json.');
  const desde = String(body.desde || ''), hasta = String(body.hasta || ''), err = Core.dateRangeError(desde, hasta);
  if (err || !desde || !hasta) throw fail(400, err || 'Indique las fechas Desde y Hasta.');
  const iso = v => { const d = Core.parseDMY(v.fecha); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` : ''; };
  const vis = (visitasIndex(data).porVerif.get(verificador) || [])
    .filter(v => { const d = iso(v); return d >= desde && d <= hasta; }).sort(Core.compareVisits);
  const porTipo = {};
  vis.forEach(v => { const k = v.tipoVisita || 'Sin dato'; porTipo[k] = (porTipo[k] || 0) + 1; });
  return {consolidado:consolidado(data), n:vis.length, porTipo, visitas:vis.slice(0, 500).map(v => ({...visitaCampo(v), doc:v.doc, nombre:v.nombre}))};
}
function campoResp(data, body = {}) {
  if (typeof body.doc !== 'string' || !DOC_RE.test(body.doc)) throw fail(400,'Documento inválido.');
  const doc = STE.normDoc(body.doc);
  if (!respValido(doc)) throw fail(400,'Ese documento no sirve para agrupar beneficiarios.');
  const ix = indices(data), lista = ix.porResp.get(doc) || [];
  if (!lista.length) return {encontrado:false};
  return {encontrado:true, consolidado:consolidado(data), responsable:{doc, tipoDoc:lista[0].tipoDocResp || '', nombre:lista[0].nombreResp || ''},
    beneficiarios:lista.map(g => ({nombre:g.nombre, tipoDoc:g.tipoDoc, doc:g.doc, colegio:g.colegio, sede:g.sede,
      visitaAtendida:visitaAtendida(visitasDe(ix, docsDe(ix, g)), g.nombreResp)}))};
}
module.exports={empty,upload,metadata,consult,dashboard,ied,campo,campoVisita,campoMias,campoResp};
