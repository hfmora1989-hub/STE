'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const D = require('../src/direcciones.js');

test('Direcciones equivalentes coinciden (abreviaturas, puntuación, BIS pegado, cuadrantes en otra posición)', () => {
  for (const [a, b] of [
    ['CARRERA 150 C # 143 31', 'KR 150 C 143 31'], ['Calle 10 # 5-20', 'Cl. 10 No. 5 - 20'], ['Calle 10A # 5-20', 'CL 10 A 5 20'],
    ['KR 87 39 A 20 SUR', 'kr 87 # 39a-20 sur'], ['CL 53 ABIS SUR 72 A 53', 'CL 53 A BIS SUR 72 A 53'],
    ['CL 11 A ESTE 8 79 SUR', 'CL 11 A SUR 8 79 ESTE'], ['AV CALLE 68 # 10-20', 'AC 68 10 20'],
    ['Calle 10 # 5-20 Torre 4 Apto 403', 'CL 10 5 20 TO 4 AP 403'], ['Diagonal 62 Sur # 20A-42', 'DG 62 SUR 20 A 42'],
    ['Transversal 5D Bis A # 49C-13 Sur', 'TV 5 D BIS A 49 C 13 SUR'], ['Calle 10 # 5-20 Barrio Kennedy', 'CL 10 5 20'],
    ['Vereda El Rosal, finca La Esperanza', 'vereda el rosal finca la esperanza'],
    ['CLL 9 ASUR 9 9', 'CL 9 A SUR 9 9'], ['CL 80 BISSUR 94 10', 'CL 80 BIS SUR 94 10'], ['DG 9 BIS ASUR 9 9', 'DG 9 BIS A SUR 9 9'],
    ['TRASVERSAL 9 ESTE NO 9 9 SUR', 'TV 9 ESTE 9 9 SUR'], ['CL 9 A 9 9 BQ 9 AP 9', 'CL 9 A 9 9 BLOQUE 9 APTO 9'],
  ]) assert.equal(D.comparar(a, b).resultado, 'coincide', `${a} | ${b}`);
});

test('Diferencias que siempre cuentan: SUR, placa, letras, BIS, tipo de vía y complementos', () => {
  for (const [a, b, frag] of [
    ['Calle 10 # 5-20', 'Calle 10 Sur # 5-20', 'Cuadrante: la indicada dice SUR'],
    ['KR 44 A 75 70 SUR', 'KR 44 A 75 70', 'Cuadrante: la registrada dice SUR'],
    ['CL 6 D 88 20', 'CL 6 D 88 D 59', 'Placa: registrada 20, indicada 59'],
    ['CL 6 D 88 20', 'CL 6 D 88 D 20', 'Número después del #: registrada 88, indicada 88 D'],
    ['CL 68 A BIS 97 14', 'CL 68 A 97 14', 'Número de la vía: registrada 68 A BIS, indicada 68 A'],
    ['CL 10 5 20', 'KR 10 5 20', 'Tipo de vía: registrada Calle, indicada Carrera'],
    ['KR 116 C 77 51', 'KR 116 C 77 51 TORRE 4 APTO 403', 'Torre: la indicada incluye 4'],
    ['CL 15 119 A 40 TO 13 CA 11', 'CL 15 119 A 40 TO 13 CA 12', 'Casa: registrada 11, indicada 12'],
    ['CL 53 A BIS SUR 72 A 53', 'CL 53 A BIS SUR 72 A 53 PI1', 'Piso: la indicada incluye 1'],
  ]) {
    const r = D.comparar(a, b);
    assert.equal(r.resultado, 'diferencias', `${a} | ${b}`);
    assert.ok(r.diferencias.some(d => d.includes(frag)), JSON.stringify(r.diferencias));
  }
  assert.equal(D.comparar('KR 116 C 77 51', 'KR 116 C 77 51 TORRE 4').viaYPlacaCoinciden, true);
  assert.equal(D.comparar('CL 6 D 88 20', 'CL 6 D 88 D 59').viaYPlacaCoinciden, false);
});

test('Direcciones sin formato urbano: no determinable si el texto difiere', () => {
  assert.equal(D.comparar('Vereda El Rosal finca La Esperanza', 'Vereda El Rosal km 3').resultado, 'no_determinable');
  assert.equal(D.comparar('CL 10 5 20', 'Calle diez con quinta').resultado, 'no_determinable');
});

test('Lectura convencional: Calle 11 A Sur # 8-79 Este', () => {
  assert.equal(D.legible(D.analizar('CL 11 A SUR 8 79 ESTE')), 'Calle 11 A Sur # 8-79 Este');
  assert.equal(D.legible(D.analizar('KR 5 B BIS A 52 A 51 SUR')), 'Carrera 5 B BIS A # 52 A-51 Sur');
});

test('Quién recibió la visita frente al responsable registrado', () => {
  assert.equal(D.recibioResponsable('Maria Gomez', 'MARÍA GÓMEZ RUIZ'), 'sí');
  assert.match(D.recibioResponsable('Rosa Diaz', 'Pedro Lopez'), /^no:/);
  assert.match(D.recibioResponsable('Maria Perez', 'Maria Gomez'), /^no se puede confirmar/);
  assert.match(D.recibioResponsable('', 'Maria Gomez'), /^no se puede confirmar/);
});
