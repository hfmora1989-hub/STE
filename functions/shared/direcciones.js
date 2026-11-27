// Normalización y comparación de direcciones urbanas (formato Bogotá / SED). Compartido servidor y pruebas.
// Reglas: no son diferencia mayúsculas, tildes, puntuación, '#', 'No.' ni abreviaturas equivalentes
// (CL = Calle, KR = Carrera, TO = Torre…). Siempre son diferencia: tipo de vía, números, letras, BIS,
// cuadrante SUR/ESTE y complementos que identifican el inmueble. Lo que no tiene formato urbano
// (vereda, finca, km) se compara como texto y, si difiere, queda "no_determinable".
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.STEDir = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VIAS = {CALLE:'CL',CL:'CL',CLL:'CL',CLLE:'CL',CALL:'CL',CARRERA:'KR',KR:'KR',KRA:'KR',CRA:'KR',CR:'KR',CRR:'KR',CARR:'KR',
    DIAGONAL:'DG',DG:'DG',DIAG:'DG',TRANSVERSAL:'TV',TV:'TV',TRANSV:'TV',TRANV:'TV',TR:'TV',TRV:'TV',TRASVERSAL:'TV',TRANSVERSA:'TV',
    AVENIDA:'AV',AV:'AV',AVDA:'AV',AVE:'AV',AC:'AC',AK:'AK'};
  const NOMBRE_VIA = {CL:'Calle',KR:'Carrera',DG:'Diagonal',TV:'Transversal',AV:'Avenida',AC:'Avenida Calle',AK:'Avenida Carrera'};
  const COMPLEMENTOS = {TORRE:'TORRE',TO:'TORRE',TOR:'TORRE',TRR:'TORRE',APARTAMENTO:'APARTAMENTO',APTO:'APARTAMENTO',AP:'APARTAMENTO',
    APT:'APARTAMENTO',APTOS:'APARTAMENTO',INTERIOR:'INTERIOR',INT:'INTERIOR',IN:'INTERIOR',CASA:'CASA',CA:'CASA',CS:'CASA',
    BLOQUE:'BLOQUE',BL:'BLOQUE',BLQ:'BLOQUE',BQ:'BLOQUE',PISO:'PISO',PI:'PISO',MANZANA:'MANZANA',MZ:'MANZANA',MZA:'MANZANA',
    LOTE:'LOTE',LT:'LOTE',LO:'LOTE',ETAPA:'ETAPA',ET:'ETAPA',CONJUNTO:'CONJUNTO',CONJ:'CONJUNTO',CJ:'CONJUNTO',LOCAL:'LOCAL',LC:'LOCAL',
    LOC:'LOCAL',OFICINA:'OFICINA',OF:'OFICINA',BARRIO:'BARRIO',BRR:'BARRIO',BR:'BARRIO',BARR:'BARRIO'};
  const INFORMATIVOS = new Set(['BARRIO']); // no identifican el inmueble: no se comparan
  const CUADRANTES = {SUR:'SUR',ESTE:'ESTE',ORIENTE:'ESTE'};
  const IGNORAR = new Set(['NORTE','OCCIDENTE','OESTE']);
  const MARCAS = new Set(['N','NO','NRO','NUM','NUMERO']);
  const sinTildes = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '');

  function tokenizar(texto) {
    const t = sinTildes(texto).toUpperCase().replace(/[#°º.,;:\-_/()"']/g, ' ');
    const out = [];
    for (const crudo of t.split(/\s+/).filter(Boolean)) {
      for (const parte of crudo.match(/[A-Z]+|\d+/g) || []) {
        let m;
        if ((m = parte.match(/^([A-Z]|BIS|[A-Z]BIS)(SUR|ESTE)$/))) out.push(...tokenizar(m[1]), m[2]);
        else if ((m = parte.match(/^([A-Z])BIS$/))) out.push(m[1], 'BIS');
        else if ((m = parte.match(/^BIS([A-Z])$/))) out.push('BIS', m[1]);
        else out.push(parte);
      }
    }
    return out;
  }

  function analizar(texto) {
    const d = {original: String(texto == null ? '' : texto), estandar: false, via: '', numeroVia: '', generadora: '', placa: '',
      cuadrantes: new Set(), complementos: [], textoNormalizado: ''};
    const tokens = tokenizar(texto).filter(t => !MARCAS.has(t));
    d.textoNormalizado = tokens.map((t, i) => i === 0 && VIAS[t] ? VIAS[t] : COMPLEMENTOS[t] || t).join(' ');
    if (!tokens.length || !VIAS[tokens[0]]) return d;
    let via = VIAS[tokens[0]], i = 1;
    if (via === 'AV' && tokens.length > 1 && ['CL','KR'].includes(VIAS[tokens[1]])) { via = VIAS[tokens[1]] === 'CL' ? 'AC' : 'AK'; i = 2; }
    const grupos = [[], [], []], cuadrantes = new Set(), comps = [];
    let g = 0, enComp = false;
    for (const tok of tokens.slice(i)) {
      if (CUADRANTES[tok]) { cuadrantes.add(CUADRANTES[tok]); continue; }
      if (IGNORAR.has(tok)) continue;
      if (!enComp) {
        if (/^\d+$/.test(tok)) {
          if (grupos[g].some(x => /^\d+$/.test(x))) {
            g++;
            if (g === 3) { enComp = true; comps.push(['OTRO', tok]); continue; }
          }
          grupos[g].push(tok); continue;
        }
        if ((tok.length === 1 || tok === 'BIS') && grupos[g].length) { grupos[g].push(tok); continue; }
        if (COMPLEMENTOS[tok] && g === 2 && grupos[2].length) { enComp = true; comps.push([COMPLEMENTOS[tok]]); continue; }
        return d; // palabra inesperada en el núcleo: no es formato urbano estándar
      }
      if (COMPLEMENTOS[tok]) comps.push([COMPLEMENTOS[tok]]);
      else if (comps.length) comps[comps.length - 1].push(tok);
    }
    if (!grupos.every(x => x.length)) return d;
    Object.assign(d, {estandar: true, via, numeroVia: grupos[0].join(' '), generadora: grupos[1].join(' '), placa: grupos[2].join(' '),
      cuadrantes, complementos: comps.map(c => [c[0], c.slice(1).join(' ')])});
    return d;
  }

  const cap = s => s.charAt(0) + s.slice(1).toLowerCase();
  function legible(d) {
    if (!d.estandar) return d.original.trim();
    // En calles el SUR va con el número de la vía y el ESTE al final; en carreras y transversales, al revés.
    const conVia = ['CL','AC','DG'].includes(d.via) ? 'SUR' : 'ESTE', alFinal = conVia === 'SUR' ? 'ESTE' : 'SUR';
    let via = NOMBRE_VIA[d.via] + ' ' + d.numeroVia + (d.cuadrantes.has(conVia) ? ' ' + cap(conVia) : '');
    const partes = [via + ' # ' + d.generadora + '-' + d.placa];
    if (d.cuadrantes.has(alFinal)) partes.push(cap(alFinal));
    for (const [t, v] of d.complementos) partes.push((cap(t) + ' ' + v).trim());
    return partes.join(' ');
  }

  function complementosComparables(d) {
    const r = Object.create(null);
    for (const [t, v] of d.complementos) if (!INFORMATIVOS.has(t)) (r[t] = r[t] || []).push(v);
    return r;
  }

  // Devuelve {resultado:'coincide'|'diferencias'|'no_determinable', diferencias:[], viaYPlacaCoinciden, registrada, indicada, motivo?}
  function comparar(registrada, indicada) {
    const a = analizar(registrada), b = analizar(indicada);
    const out = {registrada: legible(a), indicada: legible(b), diferencias: []};
    if (!(a.estandar && b.estandar)) {
      if (a.textoNormalizado && a.textoNormalizado === b.textoNormalizado) out.resultado = 'coincide';
      else { out.resultado = 'no_determinable'; out.motivo = 'Al menos una dirección no tiene formato urbano estándar (vía, número y placa); no es posible confirmar la coincidencia de forma automática.'; }
      return out;
    }
    const dif = out.diferencias;
    if (a.via !== b.via) dif.push(`Tipo de vía: registrada ${NOMBRE_VIA[a.via]}, indicada ${NOMBRE_VIA[b.via]}`);
    if (a.numeroVia !== b.numeroVia) dif.push(`Número de la vía: registrada ${a.numeroVia}, indicada ${b.numeroVia}`);
    if (a.generadora !== b.generadora) dif.push(`Número después del #: registrada ${a.generadora}, indicada ${b.generadora}`);
    if (a.placa !== b.placa) dif.push(`Placa: registrada ${a.placa}, indicada ${b.placa}`);
    for (const q of [...a.cuadrantes].filter(q => !b.cuadrantes.has(q)).sort()) dif.push(`Cuadrante: la registrada dice ${q} y la indicada no`);
    for (const q of [...b.cuadrantes].filter(q => !a.cuadrantes.has(q)).sort()) dif.push(`Cuadrante: la indicada dice ${q} y la registrada no`);
    out.viaYPlacaCoinciden = !dif.length;
    const ca = complementosComparables(a), cb = complementosComparables(b);
    for (const t of [...new Set([...Object.keys(ca), ...Object.keys(cb)])].sort()) {
      const va = ca[t], vb = cb[t], nombre = t === 'OTRO' ? 'Dato adicional' : cap(t);
      if (va && !vb) dif.push(`${nombre}: la registrada incluye ${va.join(', ')} y la indicada no`);
      else if (vb && !va) dif.push(`${nombre}: la indicada incluye ${vb.join(', ')} y la registrada no`);
      else if ([...va].sort().join('|') !== [...vb].sort().join('|')) dif.push(`${nombre}: registrada ${va.join(', ')}, indicada ${vb.join(', ')}`);
    }
    out.resultado = dif.length ? 'diferencias' : 'coincide';
    return out;
  }

  // Coincidencia del nombre de quien recibió la visita con el del responsable registrado (≥ 2 palabras en común).
  const PARTICULAS = new Set(['DEL','LAS','LOS','DE','LA','Y','VDA']);
  const palabras = n => new Set((sinTildes(n).toUpperCase().match(/[A-Z]+/g) || []).filter(x => x.length > 1 && !PARTICULAS.has(x)));
  function recibioResponsable(persona, responsable) {
    const a = palabras(persona), b = palabras(responsable);
    if (!a.size || !b.size) return 'no se puede confirmar (falta el nombre)';
    const comunes = [...a].filter(x => b.has(x)).length;
    if (comunes >= 2) return 'sí';
    if (!comunes) return 'no: quien recibió no coincide con el responsable registrado';
    return 'no se puede confirmar (el nombre coincide solo en parte)';
  }

  return {tokenizar, analizar, legible, comparar, recibioResponsable};
});
