/**
 * Equipo espacial · backend en Google Sheets
 * Pega este código en Extensiones > Apps Script de una hoja de cálculo nueva.
 * 1) Cambia la clave de abajo.  2) Ejecuta configurar() una vez.  3) Implementa como aplicación web
 *    (Ejecutar como: tú · Quién tiene acceso: Cualquier usuario).
 */

// Clave para entrar como facilitador (en la página: agrega #facilitar al final del enlace).
const CLAVE_FACILITADOR = 'cambia-esta-clave';

const HOJAS = {
  estado:        { nombre: 'Estado',        columnas: ['clave', 'valor_json'] },
  participantes: { nombre: 'Participantes', columnas: ['id', 'nombre', 'orden'] },
  acciones:      { nombre: 'Acciones',      columnas: ['id', 'ronda', 'ctrl', 'val', 'ts'] }
};
const CACHE_KEY = 'ship-snap';
const MAX_TRIPULANTES = 8;
const TOTAL_RONDAS = 3;
const NIVEL_MS = 45000; // debe coincidir con motor.js

/* ---------- instalación ---------- */
function configurar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HOJAS).forEach(function (k) {
    const h = HOJAS[k];
    let sh = ss.getSheetByName(h.nombre);
    if (!sh) sh = ss.insertSheet(h.nombre);
    sh.getRange(1, 1, 1, h.columnas.length).setValues([h.columnas]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  invalidar();
}

/* ---------- web app ---------- */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.accion === 'verificar') return json({ ok: p.clave === CLAVE_FACILITADOR });
  return json({ ok: true, datos: leerTodo(), ahora: Date.now() });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'mensaje inválido' }); }
  const admin = ['despegar', 'repetir', 'pausar', 'terminar', 'config', 'mejora', 'quitar', 'reiniciar'];
  const esAdmin = b.clave === CLAVE_FACILITADOR;
  if (admin.indexOf(b.accion) >= 0 && !esAdmin) return json({ ok: false, error: 'clave' });
  if (admin.indexOf(b.accion) < 0 && !idValido(b.id)) return json({ ok: false, error: 'identificador inválido' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return json({ ok: false, error: 'la hoja está ocupada, intenta de nuevo' });
  let rapido = false;
  try {
    const est = leerEstado();
    switch (b.accion) {
      case 'unirse': {
        const nombre = texto(b.nombre, 30);
        if (!nombre) return json({ ok: false, error: 'falta el nombre' });
        const prev = buscarFila('participantes', b.id);
        if (!prev && filas('participantes').length >= MAX_TRIPULANTES) return json({ ok: false, error: 'La nave ya tiene ' + MAX_TRIPULANTES + ' tripulantes.' });
        guardarFila('participantes', b.id, [b.id, nombre, prev ? prev.valores[2] : Date.now()]);
        break;
      }
      case 'meta': {
        if (!esAdmin && !buscarFila('participantes', b.id)) return json({ ok: false, error: 'Súbete a la nave para fijar la meta.' });
        if (est.fase !== 'lobby' && est.fase !== 'analisis') return json({ ok: false, error: 'La meta se fija entre rondas.' });
        const r = est.fase === 'analisis' ? est.ronda + 1 : est.ronda;
        if (r > TOTAL_RONDAS) return json({ ok: false, error: 'La misión ya terminó.' });
        const modo = b.modo === 'tiempo' ? 'tiempo' : 'nivel';
        const maxSeg = est.maxSeg;
        const nivelMax = 1 + Math.floor((maxSeg * 1000 - 1) / NIVEL_MS);
        let valor = Math.round(Number(b.valor));
        if (!isFinite(valor)) valor = modo === 'tiempo' ? 120 : 3;
        valor = modo === 'tiempo' ? Math.min(maxSeg, Math.max(30, valor)) : Math.min(nivelMax, Math.max(2, valor));
        const quien = esAdmin ? 'Facilitación' : (buscarFila('participantes', b.id).valores[1]);
        est.metas[r] = { modo: modo, valor: valor, por: String(quien) };
        guardarEstado(est);
        break;
      }
      case 'mejora': {
        if (est.fase !== 'lobby' && est.fase !== 'analisis') return json({ ok: false, error: 'Las mejoras se anotan entre rondas.' });
        const r = est.fase === 'analisis' ? est.ronda + 1 : est.ronda;
        if (r > TOTAL_RONDAS) return json({ ok: false, error: 'La misión ya terminó.' });
        if (b.op === 'del') {
          est.mejoras = est.mejoras.filter(function (m) { return m.id !== b.mid; });
        } else {
          const t = texto(b.texto, 120);
          if (!t) return json({ ok: false, error: 'Escribe la mejora.' });
          if (est.mejoras.filter(function (m) { return m.r === r; }).length >= 8) return json({ ok: false, error: 'Máximo 8 mejoras por ronda.' });
          if (est.mejoras.length >= 30) return json({ ok: false, error: 'Ya hay demasiadas mejoras en la lista.' });
          est.mejoras.push({ id: Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), r: r, t: t, ok: false });
        }
        guardarEstado(est);
        break;
      }
      case 'marcar': {
        if (!esAdmin && !buscarFila('participantes', b.id)) return json({ ok: false, error: 'Súbete a la nave primero.' });
        est.mejoras.forEach(function (m) { if (m.id === b.mid) m.ok = !!b.ok; });
        guardarEstado(est);
        break;
      }
      case 'config': {
        if (est.fase === 'jugando') return json({ ok: false, error: 'No se puede cambiar durante la ronda.' });
        const m = Math.round(Number(b.maxSeg));
        if (isFinite(m)) est.maxSeg = Math.min(420, Math.max(120, m));
        if (b.ritmo !== undefined) { const r = Number(b.ritmo); est.ritmo = (r === 1.5 || r === 2.5) ? r : 1; }
        if (b.inv !== undefined) est.inv = !!b.inv;
        guardarEstado(est);
        break;
      }
      case 'despegar': {
        if (est.fase !== 'lobby' && est.fase !== 'analisis') return json({ ok: false, error: 'Ya hay una ronda en marcha.' });
        const r = est.fase === 'analisis' ? est.ronda + 1 : est.ronda;
        if (r > TOTAL_RONDAS) return json({ ok: false, error: 'La misión ya terminó. Reinicia para jugar de nuevo.' });
        const err = iniciarRonda(est, r);
        if (err) return json({ ok: false, error: err });
        break;
      }
      case 'repetir': {
        if (est.fase !== 'jugando' && est.fase !== 'analisis') return json({ ok: false, error: 'Primero despega la ronda.' });
        delete est.resultados[est.ronda];
        const err = iniciarRonda(est, est.ronda);
        if (err) return json({ ok: false, error: err });
        break;
      }
      case 'pausar': {
        if (est.fase !== 'jugando') return json({ ok: false, error: 'No hay ronda en marcha.' });
        const ps = est.pausas;
        const ult = ps.length ? ps[ps.length - 1] : null;
        if (ult && ult.h == null) ult.h = Date.now();
        else { ps.push({ d: Date.now(), h: null }); if (ps.length > 60) ps.shift(); }
        guardarEstado(est);
        break;
      }
      case 'hecho': {
        rapido = true;
        if (est.fase !== 'jugando' || est.jugadores.indexOf(b.id) < 0 || enPausa(est)) return json({ ok: true, ignorado: true });
        if (typeof b.ctrl !== 'string' || !/^[bis]\d{1,2}$/.test(b.ctrl)) return json({ ok: false, error: 'control inválido' });
        const val = String(b.val).slice(0, 3);
        const ahora = Date.now();
        const t = Number(b.t);
        const ts = Math.min(ahora, Math.max(isFinite(t) ? t : ahora, ahora - 20000));
        const dup = filas('acciones').some(function (f) {
          return String(f[0]) === b.id && String(f[2]) === b.ctrl && String(f[3]) === val && Math.abs(Number(f[4]) - ts) < 1500;
        });
        if (!dup) hoja('acciones').appendRow([b.id, est.ronda, b.ctrl, val, ts]);
        break;
      }
      case 'terminar': {
        if (est.fase !== 'jugando') return json({ ok: false, error: 'No hay ronda en marcha.' });
        est.corte = Math.max(0, efectivo(est, Date.now()));
        guardarEstado(est);
        break;
      }
      case 'cerrar': {
        if (est.fase !== 'jugando' || Number(b.ronda) !== est.ronda) break; // ya lo cerró otra pantalla
        if (est.jugadores.indexOf(b.id) < 0) return json({ ok: false, error: 'No estás en esta ronda.' });
        const r = b.res || {};
        const num = function (x, mx) { const n = Math.round(Number(x)); return isFinite(n) ? Math.min(mx, Math.max(0, n)) : 0; };
        const por = {};
        const pin = r.por && typeof r.por === 'object' ? r.por : {};
        Object.keys(pin).slice(0, MAX_TRIPULANTES).forEach(function (id) {
          if (est.jugadores.indexOf(id) < 0) return;
          por[id] = { rec: num(pin[id].rec, 999), cum: num(pin[id].cum, 999), ayu: num(pin[id].ayu, 999) };
        });
        est.resultados[est.ronda] = {
          fin: num(r.fin, 999999), seg: num(r.seg, 999), nivel: Math.max(1, num(r.nivel, 99)),
          rec: num(r.rec, 9999), cum: num(r.cum, 9999), fal: num(r.fal, 9999),
          causa: r.causa === 'casco' || r.causa === 'corte' ? r.causa : 'tiempo', por: por
        };
        // Meta sugerida para la siguiente ronda: sube un paso si se logró la actual; si no, se mantiene.
        const mt = est.metas[est.ronda];
        if (est.ronda < TOTAL_RONDAS && !est.metas[est.ronda + 1] && mt) {
          const res = est.resultados[est.ronda];
          const lograda = mt.modo === 'tiempo' ? res.seg >= mt.valor : res.nivel >= mt.valor;
          const tope = mt.modo === 'tiempo' ? est.maxSeg : 1 + Math.floor((est.maxSeg * 1000 - 1) / NIVEL_MS);
          est.metas[est.ronda + 1] = { modo: mt.modo, valor: lograda ? Math.min(tope, mt.valor + (mt.modo === 'tiempo' ? 30 : 1)) : mt.valor, por: 'sugerida' };
        }
        est.fase = 'analisis';
        guardarEstado(est);
        break;
      }
      case 'quitar': {
        ['participantes'].forEach(function (k) { borrarFila(k, b.quitarId); });
        break;
      }
      case 'reiniciar': {
        vaciarHoja('acciones');
        if (b.todo) vaciarHoja('participantes');
        guardarEstado(estadoBase());
        break;
      }
      default:
        return json({ ok: false, error: 'acción desconocida' });
    }
    invalidar();
  } finally {
    lock.releaseLock();
  }
  if (rapido) return json({ ok: true, ahora: Date.now() });
  return json({ ok: true, datos: leerTodo(), ahora: Date.now() });
}

/* ---------- estado ---------- */
function estadoBase() {
  return { fase: 'lobby', ronda: 1, total: TOTAL_RONDAS, maxSeg: 300, metas: { 1: { modo: 'nivel', valor: 3, por: 'sugerida' } }, resultados: {}, mejoras: [], jugadores: [], corte: null, pausas: [], ritmo: 1, inv: false };
}
function enPausa(est) { const p = est.pausas || []; return p.length > 0 && p[p.length - 1].h == null; }
// Tiempo de juego transcurrido (ms) descontando las pausas.
function efectivo(est, t) {
  let pausado = 0;
  (est.pausas || []).forEach(function (x) { const h = x.h == null ? Infinity : x.h; if (t > x.d) pausado += Math.min(t, h) - x.d; });
  return t - est.inicio - pausado;
}
function iniciarRonda(est, r) {
  const ps = filas('participantes').sort(function (a, c) { return Number(a[2]) - Number(c[2]); }).slice(0, MAX_TRIPULANTES);
  if (ps.length < 2) return 'Se necesitan al menos 2 tripulantes.';
  if (!est.metas[r]) est.metas[r] = { modo: 'nivel', valor: 3, por: 'Facilitación' };
  vaciarHoja('acciones');
  est.ronda = r;
  est.fase = 'jugando';
  est.semilla = 1 + Math.floor(Math.random() * 2000000000);
  est.inicio = Date.now() + 7000;
  est.jugadores = ps.map(function (f) { return String(f[0]); });
  est.corte = null;
  est.pausas = [];
  guardarEstado(est);
  return null;
}
function leerEstado() {
  const f = buscarFila('estado', 'estado');
  const e = f ? parse(f.valores[1], null) : null;
  const base = estadoBase();
  if (!e || typeof e !== 'object') return base;
  Object.keys(base).forEach(function (k) { if (e[k] === undefined) e[k] = base[k]; });
  return e;
}
function guardarEstado(e) { guardarFila('estado', 'estado', ['estado', JSON.stringify(e)]); }

/* ---------- lectura ---------- */
function leerTodo() {
  const cache = CacheService.getScriptCache();
  const c = cache.get(CACHE_KEY);
  if (c) return JSON.parse(c);

  const estado = leerEstado();
  const datos = { estado: estado, participantes: {}, acciones: [] };
  filas('participantes').forEach(function (r) { datos.participantes[r[0]] = { nombre: String(r[1]), orden: Number(r[2]) || 0 }; });
  if (estado.fase === 'jugando' || estado.fase === 'analisis') {
    filas('acciones').forEach(function (r) {
      if (Number(r[1]) === estado.ronda) datos.acciones.push([String(r[0]), String(r[2]), String(r[3]), Number(r[4])]);
    });
  }
  try { cache.put(CACHE_KEY, JSON.stringify(datos), 3); } catch (err) { /* demasiado grande para la caché */ }
  return datos;
}

/* ---------- utilidades de hoja ---------- */
function hoja(k) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJAS[k].nombre);
  if (!sh) throw new Error('Falta la pestaña ' + HOJAS[k].nombre + '. Ejecuta configurar().');
  return sh;
}
function filas(k) {
  const sh = hoja(k);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, HOJAS[k].columnas.length).getValues()
    .filter(function (r) { return r[0] !== '' && r[0] !== null; });
}
function buscarFila(k, id) {
  const sh = hoja(k);
  const n = sh.getLastRow() - 1;
  if (n < 1) return null;
  const vals = sh.getRange(2, 1, n, HOJAS[k].columnas.length).getValues();
  for (let i = 0; i < vals.length; i++) if (String(vals[i][0]) === String(id)) return { fila: i + 2, valores: vals[i] };
  return null;
}
function guardarFila(k, id, valores) {
  const sh = hoja(k);
  const f = buscarFila(k, id);
  if (f) sh.getRange(f.fila, 1, 1, valores.length).setValues([valores]);
  else sh.appendRow(valores);
}
function borrarFila(k, id) {
  const f = buscarFila(k, id);
  if (f) hoja(k).deleteRow(f.fila);
}
function vaciarHoja(k) {
  const sh = hoja(k);
  const n = sh.getLastRow() - 1;
  if (n > 0) sh.getRange(2, 1, n, HOJAS[k].columnas.length).clearContent();
}
function invalidar() { CacheService.getScriptCache().remove(CACHE_KEY); }

function idValido(id) { return typeof id === 'string' && /^[a-zA-Z0-9_-]{6,64}$/.test(id); }
// Evita que un texto que empiece por = + - @ se interprete como fórmula.
function texto(s, max) {
  let t = typeof s === 'string' ? s.trim().slice(0, max) : '';
  if (/^[=+\-@]/.test(t)) t = "'" + t;
  return t;
}
function parse(s, def) { try { return JSON.parse(s); } catch (e) { return def; } }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
