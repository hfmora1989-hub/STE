// Validación de campo: consulta reducida para el perfil "Personal de campo" (y disponible para administradores).
// Toda la información llega del servidor ya filtrada; aquí solo se presenta. Sin manejadores inline (CSP).
let campoEpoch = 0, CAMPO_ROL = null;
const CAMPO_FORMS = {ben: '#cfBen', sticker: '#cfSticker', mias: '#cfMias', resp: '#cfResp'};

function campoChip(estado) {
  const map = {'coincide': ['ok', 'Coincide'], 'diferencias': ['warn', 'Con diferencias'], 'no_determinable': ['info', 'No se puede confirmar'],
    'sí': ['ok', 'Sí'], 'no': ['warn', 'No'], 'sin visitas registradas': ['info', 'Sin visitas registradas'],
    'no se puede determinar': ['info', 'No se puede determinar']};
  const [cls, txt] = map[estado] || ['info', estado || '—'];
  return `<span class="chip ${cls}">${esc(txt)}</span>`;
}
const campoTel = t => {
  const limpio = String(t || '').replace(/[^\d+]/g, '');
  return limpio.length >= 7 ? `<a class="tel" href="tel:${esc(limpio)}">${esc(t)}</a>` : esc(t || '—');
};
const campoFecha = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
function campoFuenteVisitas(c) {
  if (!c) return '<p class="hint">No hay consolidado de visitas cargado: el estado de las visitas queda sin verificar.</p>';
  const hasta = c.hasta ? `información hasta el <b>${esc(c.hasta)}</b>` : `cargado el ${esc(campoFecha(c.cargado))}`;
  return `<p class="hint">Fuente: ${esc(c.name)} · ${hasta}. Lo posterior queda sin verificar: si una visita no aparece, revise en la app si quedó pendiente de envío.</p>`;
}
function campoVerFicha(doc, texto = 'Ver ficha') {
  return `<button type="button" class="link" data-ficha="${esc(doc)}">${esc(texto)}</button>`;
}

// ---------- ficha del beneficiario ----------
function campoComparacion(titulo, c) {
  if (!c) return '';
  const difs = c.diferencias && c.diferencias.length ? '<ul class="difs">' + c.diferencias.map(d => `<li>${esc(d)}</li>`).join('') + '</ul>' : '';
  const nota = c.resultado === 'diferencias' && c.viaYPlacaCoinciden ? '<p class="hint">La vía y la placa coinciden; la diferencia está en los complementos.</p>'
    : c.resultado === 'no_determinable' ? `<p class="hint">${esc(c.motivo || '')}</p>` : '';
  return `<div class="cmp"><div class="cmp-h">${esc(titulo)} ${campoChip(c.resultado)}</div>
    <div class="cmp-l"><span>Registrada</span>${esc(c.registrada || '—')}</div><div class="cmp-l"><span>Indicada</span>${esc(c.indicada || '—')}</div>${difs}${nota}</div>`;
}
function campoAtendida(va) {
  if (!va) return '—';
  if (va.estado === 'sí') return `${campoChip('sí')} ${esc(va.fecha)} · sticker ${esc(va.sticker || '—')} · recibió: <b>${esc(va.vinculo)}</b>
    <div class="sub">¿La recibió el responsable registrado? ${esc(va.recibioResponsable)}.</div>`;
  if (va.estado === 'no') return `${campoChip('no')} Último resultado: <b>${esc(va.ultimoResultado)}</b> (${esc(va.fecha)}, sticker ${esc(va.sticker || '—')})`;
  return campoChip(va.estado);
}
function campoVisitas(vis) {
  if (!vis.length) return '<div class="empty">No aparece ninguna visita registrada en el consolidado.</div>';
  return `<div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Sticker</th><th class="n">#</th><th>Resultado</th><th>Estado final</th><th>Verificador</th></tr></thead><tbody>${
    vis.map(v => `<tr><td>${esc(v.fecha || '—')}</td><td>${esc(v.sticker || '—')}</td><td class="n">${esc(v.num || '')}</td><td>${esc(v.tipoVisita || '—')}</td><td>${esc(v.estado || '—')}</td><td>${esc(v.verificador || '—')}</td></tr>`).join('')
  }</tbody></table></div>`;
}
function campoRenderFicha(r) {
  const b = r.beneficiario, d = r.direccion || {}, resp = r.responsable || {}, h = r.hermanos || {};
  const facts = [['Colegio', b.colegio], ['Sede', b.sede], ['Jornada / grado', [b.jornada, b.grado].filter(Boolean).join(' · ')], ['Localidad de residencia', b.locRes]];
  const otros = b.otrosDocs && b.otrosDocs.length ? ` · también registrado con ${b.otrosDocs.map(esc).join(', ')}` : '';
  const origen = r.ficha ? `Datos del lote ${esc(r.ficha.lote)} (${esc(r.ficha.fuente)})` : 'Sin liquidación cargada para este documento: datos tomados del consolidado de visitas';
  const aviso = r.ficha && !r.ficha.completa ? '<p class="msg">La liquidación cargada es anterior a esta versión y no trae direcciones ni teléfonos. Vuelva a cargar la liquidación del ciclo para verlos.</p>' : '';
  let dir;
  if (r.ficha) {
    dir = `<div class="facts">
      <div class="fact"><div class="k">Dirección SIMAT (matrícula)</div><div class="v">${esc(d.simat || '— vacía en el registro')}</div></div>
      <div class="fact"><div class="k">Dirección del beneficio</div><div class="v">${esc(d.beneficio || '— vacía en el registro')}</div></div>
      <div class="fact"><div class="k">Barrio</div><div class="v">${esc(d.barrio || '—')}</div></div></div>`;
    if (d.comparacion) dir += '<div class="cmps">' + campoComparacion('Frente a la dirección SIMAT', d.comparacion.simat) + campoComparacion('Frente a la dirección del beneficio', d.comparacion.beneficio) + '</div>';
  } else {
    dir = `<div class="facts"><div class="fact"><div class="k">Dirección del beneficio (según la visita)</div><div class="v">${esc(d.beneficioVisita || '—')}</div></div></div>`;
    if (d.comparacion) dir += '<div class="cmps">' + campoComparacion('Frente a la dirección del beneficio', d.comparacion.beneficio) + '</div>';
  }
  // Cada número aparece una sola vez, con la primera fuente donde está registrado.
  const vistos = new Set(), unico = t => String(t || '').split(' · ').map(x => x.trim()).filter(x => x && !vistos.has(x.replace(/\D/g, '')) && vistos.add(x.replace(/\D/g, ''))).join(' · ');
  const tels = [['Teléfono de pago', resp.telPago], ['Teléfono de matrícula', resp.telMat], ['Otros teléfonos', resp.tels], ['Teléfono en la última visita', resp.telVisita]]
    .map(([k, t]) => [k, unico(t)]).filter(([, t]) => t).map(([k, t]) => `<div class="fact"><div class="k">${k}</div><div class="v">${String(t).split(' · ').map(campoTel).join(' · ')}</div></div>`).join('')
    || '<div class="fact"><div class="k">Teléfono registrado</div><div class="v">El registro no contiene un número</div></div>';
  let herm;
  if (h.estado === 'sí') herm = `<p>${h.cantidad} hermano(s) con el mismo responsable:</p><ul class="hermanos">${h.hermanos.map(x =>
    `<li><b>${esc(x.nombre || 'Sin nombre')}</b> · ${esc(x.tipoDoc || '')} ${esc(x.doc)} · ${esc(x.colegio || '')}<br>Visita atendida: ${campoChip(x.visitaAtendida)} ${campoVerFicha(x.doc)}</li>`).join('')}</ul>`;
  else if (h.estado === 'no') herm = '<p>No tiene hermanos: ningún otro beneficiario tiene el mismo documento de responsable.</p>';
  else herm = '<p>No se pudo verificar: el registro no tiene un documento de responsable válido.</p>';
  return `${aviso}<section class="card"><div class="who"><div>
      <div class="name">${esc(b.nombre || 'Sin nombre registrado')}</div>
      <div class="doc">${esc(b.tipoDoc || 'Documento')} · <b>${esc(b.doc)}</b>${otros}</div></div></div>
      <div class="facts">${facts.map(([k, x]) => `<div class="fact"><div class="k">${k}</div><div class="v">${x ? esc(x) : '—'}</div></div>`).join('')}</div>
      <p class="hint">${origen}.</p></section>
    <section class="card"><h2>Dirección registrada</h2>${dir}<p class="hint">Es el dato registrado en la base del ciclo, no una dirección confirmada.</p></section>
    <section class="card"><h2>Visita atendida y hermanos</h2>
      <div class="facts"><div class="fact"><div class="k">¿Ya tiene visita atendida?</div><div class="v">${campoAtendida(r.visitaAtendida)}</div></div></div>
      <h3 class="sub-h">Hermanos (mismo responsable)</h3>${herm}</section>
    <section class="card"><h2>Responsable</h2>
      <div class="facts"><div class="fact"><div class="k">Nombre</div><div class="v">${esc(resp.nombre || '—')}</div></div>
        <div class="fact"><div class="k">Documento</div><div class="v">${esc([resp.tipoDoc, resp.doc].filter(Boolean).join(' ') || '—')}${/^\d{5,}$/.test(resp.doc || '') && !/^0+$/.test(resp.doc) ? ' ' + campoVerFicha(resp.doc, 'Ver beneficiarios a su cargo').replace('data-ficha', 'data-resp') : ''}</div></div>${tels}</div>
      <p class="hint">Teléfonos registrados en la base; su vigencia no está confirmada.</p></section>
    <section class="card"><h2>Visitas registradas <span class="count">${r.visitas.length} visita(s)</span></h2>${campoVisitas(r.visitas)}${campoFuenteVisitas(r.consolidado)}</section>`;
}

// ---------- otras consultas ----------
function campoRenderLista(r, titulo) {
  if (!r.visitas.length) return `<div class="msg">No aparece ninguna visita ${esc(titulo)}.</div>${campoFuenteVisitas(r.consolidado)}`;
  const resumen = r.porTipo ? '<div class="kpis">' + Object.entries(r.porTipo).map(([k, n]) => `<div class="kpi"><div class="k">${esc(k)}</div><div class="v">${n}</div></div>`).join('') + '</div>' : '';
  return `${resumen}<section class="card"><h2>Visitas ${esc(titulo)} <span class="count">${r.n != null ? r.n : r.visitas.length} visita(s)</span></h2>
    <div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Sticker</th><th class="n">#</th><th>Beneficiario</th><th>Resultado</th><th>Estado final</th><th></th></tr></thead><tbody>${
      r.visitas.map(v => `<tr><td>${esc(v.fecha || '—')}</td><td>${esc(v.sticker || '—')}</td><td class="n">${esc(v.num || '')}</td><td>${esc(v.nombre || '')}<div class="sub">${esc(v.doc)}</div></td><td>${esc(v.tipoVisita || '—')}</td><td>${esc(v.estado || '—')}</td><td>${campoVerFicha(v.doc)}</td></tr>`).join('')
    }</tbody></table></div>${r.n > r.visitas.length ? `<p class="hint">Se muestran las primeras ${r.visitas.length}.</p>` : ''}${campoFuenteVisitas(r.consolidado)}</section>`;
}
function campoRenderResp(r) {
  if (!r.encontrado) return '<div class="msg">Ningún beneficiario tiene registrado ese documento de responsable.</div>';
  return `<section class="card"><h2>${esc(r.responsable.nombre || 'Responsable')} <span class="count">${esc(r.responsable.tipoDoc)} ${esc(r.responsable.doc)} · ${r.beneficiarios.length} beneficiario(s) a cargo</span></h2>
    <ul class="hermanos">${r.beneficiarios.map(b => `<li><b>${esc(b.nombre || 'Sin nombre')}</b> · ${esc(b.tipoDoc || '')} ${esc(b.doc)} · ${esc(b.colegio || '')}<br>Visita atendida: ${campoAtendida(b.visitaAtendida)} ${campoVerFicha(b.doc)}</li>`).join('')}</ul>
    ${campoFuenteVisitas(r.consolidado)}</section>`;
}

async function campoConsultar(action, body, render) {
  const id = ++campoEpoch, e = epoch, out = $('#campoOut');
  out.textContent = 'Consultando…';
  try {
    const r = await api(action, body);
    if (e !== epoch || id !== campoEpoch || !session) return;
    out.innerHTML = render(r);
  } catch (err) { if (e === epoch && id === campoEpoch) out.textContent = err.message; }
}
function campoFicha(doc, direccion) {
  return campoConsultar('campo', {doc: String(doc).trim(), ...(direccion ? {direccion} : {})},
    r => r.encontrado ? campoRenderFicha(r) : `<div class="msg bad">No se encontró el documento <b>${esc(STE.normDoc(doc))}</b> en las liquidaciones ni en el consolidado de visitas.</div>`);
}
function campoModo(modo) {
  if (modo === 'mias' && session && !session.verificador) modo = 'ben';
  document.querySelectorAll('.campo-modos button').forEach(b => b.setAttribute('aria-pressed', b.dataset.modo === modo ? 'true' : 'false'));
  Object.entries(CAMPO_FORMS).forEach(([k, sel]) => { $(sel).hidden = k !== modo; });
  $('#cHint').hidden = modo !== 'ben';
  $('#campoOut').textContent = '';
}
// Ajusta la interfaz al perfil: el personal de campo solo ve esta pestaña.
function campoRol(s) {
  CAMPO_ROL = s ? s.rol : null;
  const soloCampo = CAMPO_ROL === 'campo';
  document.querySelectorAll('nav.tabs button').forEach(b => { b.hidden = soloCampo && b.dataset.view !== 'campo'; });
  $('.campo-modos button[data-modo="mias"]').hidden = !(s && s.verificador);
  if (soloCampo) { $('#btnDatos').hidden = true; $('#dataStatus').textContent = 'Perfil personal de campo · validación de dirección, visitas, responsable y hermanos'; }
}
function campoReset() { campoEpoch++; CAMPO_ROL = null; ['#cDoc', '#cDir', '#cSticker', '#cResp'].forEach(s => { if ($(s)) $(s).value = ''; }); if ($('#campoOut')) $('#campoOut').textContent = ''; }
function initCampo() {
  const hoy = new Date(), hace = new Date(hoy.getTime() - 6 * 86400000), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  $('#cDesde').value = iso(hace); $('#cHasta').value = iso(hoy);
  document.querySelectorAll('.campo-modos button').forEach(b => b.addEventListener('click', () => campoModo(b.dataset.modo)));
  $('#cfBen').addEventListener('submit', ev => { ev.preventDefault(); campoFicha($('#cDoc').value, $('#cDir').value.trim()); });
  $('#cfSticker').addEventListener('submit', ev => { ev.preventDefault(); campoConsultar('campoVisita', {sticker: $('#cSticker').value.trim()}, r => campoRenderLista(r, 'con ese sticker')); });
  $('#cfMias').addEventListener('submit', ev => {
    ev.preventDefault(); const desde = $('#cDesde').value, hasta = $('#cHasta').value;
    campoConsultar('campoMias', {desde, hasta}, r => campoRenderLista(r, `del ${campoFecha(desde)} al ${campoFecha(hasta)}`));
  });
  $('#cfResp').addEventListener('submit', ev => { ev.preventDefault(); campoConsultar('campoResp', {doc: $('#cResp').value.trim()}, campoRenderResp); });
  // Enlaces "Ver ficha" y "Ver beneficiarios a su cargo" dentro de los resultados.
  $('#campoOut').addEventListener('click', ev => {
    const f = ev.target.closest('[data-ficha]'), r = ev.target.closest('[data-resp]');
    if (f) { campoModo('ben'); $('#cDoc').value = f.dataset.ficha; $('#cDir').value = ''; campoFicha(f.dataset.ficha); window.scrollTo(0, 0); }
    if (r) { campoModo('resp'); $('#cResp').value = r.dataset.resp; campoConsultar('campoResp', {doc: r.dataset.resp}, campoRenderResp); window.scrollTo(0, 0); }
  });
}
