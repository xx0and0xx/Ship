/* Equipo espacial · motor del juego (puro y determinista)
 * Todas las pantallas calculan las mismas instrucciones a partir de la misma semilla,
 * así que no hace falta que nadie "dirija" la partida: el estado compartido es solo
 * la semilla, la hora de inicio y las acciones cumplidas (con hora del servidor).
 */
(function (root) {
  'use strict';

  const CFG = {
    NIVEL_MS: 45000,     // cada 45 s sube el nivel
    DUR_BASE: 15000,     // duración de una instrucción en el nivel 1
    DUR_PASO: 1300,      // cuánto se acorta por nivel
    DUR_MIN: 6500,
    ESCALON: 1600,       // desfase entre la primera instrucción de cada persona
    PRIMERA: 2500,       // cuándo aparece la primera instrucción
    CASCO: 100,
    DANO: 8,             // daño por instrucción vencida
    CURA: 2,             // reparación por instrucción cumplida
    GRACIA: 5500,        // espera antes de dar por perdida una instrucción (latencia de la red)
    TOLERANCIA: 400      // margen al inicio de la ventana de una instrucción
  };

  const NOMBRES = {
    b: ['Cañón de plasma', 'Impulsor iónico', 'Escudo lunar', 'Sello de cabina', 'Disparo cuántico', 'Turbo de cometa', 'Ancla magnética', 'Pulso solar',
        'Cohete de rescate', 'Rayo tractor', 'Eyector de chatarra', 'Chispa de warp', 'Alarma roja', 'Freno de asteroide', 'Sonda lanzadera', 'Arranque en frío'],
    i: ['Antena orbital', 'Radar profundo', 'Luces de popa', 'Filtro de oxígeno', 'Gravedad artificial', 'Cámara de escape', 'Piloto automático', 'Calefacción polar',
        'Escáner de nebulosa', 'Reactor auxiliar', 'Compuerta lateral', 'Brújula estelar', 'Señal de socorro', 'Hélice de fotones', 'Modo sigilo', 'Cortina de humo'],
    s: ['Potencia de motor', 'Nivel de escudo', 'Curso del cohete', 'Temperatura del núcleo', 'Zoom del telescopio', 'Volumen de radio', 'Presión de cabina', 'Ángulo de aletas',
        'Brillo de estrellas', 'Velocidad de warp', 'Foco del láser', 'Ganancia de antena', 'Altitud de órbita', 'Mezcla de combustible', 'Sensibilidad de sensores', 'Rumbo del timón']
  };
  const POR_TIPO = 2;          // controles de cada tipo por persona
  const MAX_JUGADORES = 8;

  function rng(semilla) {
    let a = (semilla >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function barajar(a, r) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  function nivelEn(t) { return 1 + Math.floor(Math.max(0, t) / CFG.NIVEL_MS); }
  function durEn(nivel) { return Math.max(CFG.DUR_MIN, CFG.DUR_BASE - CFG.DUR_PASO * (nivel - 1)); }
  function tiempoDeNivel(n) { return (n - 1) * CFG.NIVEL_MS; }

  /* Paneles: cada persona recibe POR_TIPO controles de cada tipo, sin repetir en la tripulación. */
  function paneles(semilla, ids) {
    const r = rng(semilla ^ 0x9e3779b9);
    const n = Math.min(ids.length, MAX_JUGADORES);
    const bolsas = {};
    ['b', 'i', 's'].forEach(function (t) {
      bolsas[t] = barajar(NOMBRES[t].map(function (nom, k) { return { id: t + k, tipo: t, nombre: nom }; }), r);
    });
    const out = {};
    for (let j = 0; j < n; j++) {
      let lista = [];
      ['b', 'i', 's'].forEach(function (t) { lista = lista.concat(bolsas[t].slice(j * POR_TIPO, (j + 1) * POR_TIPO)); });
      out[ids[j]] = barajar(lista, r);
    }
    return out;
  }

  function textoInstruccion(c, val) {
    if (c.tipo === 'b') return 'Presiona ' + c.nombre;
    if (c.tipo === 'i') return 'Cambia ' + c.nombre;
    return 'Pon ' + c.nombre + ' en ' + val;
  }

  /* Instrucciones de toda la ronda hasta `hasta` ms (relativo al inicio). */
  function instrucciones(semilla, ids, hasta, ritmo) {
    const k = ritmo > 0 ? ritmo : 1;
    const pan = paneles(semilla, ids);
    const dueno = {}, ctl = {};
    const todos = [];
    ids.forEach(function (id) { (pan[id] || []).forEach(function (c) { dueno[c.id] = id; ctl[c.id] = c; todos.push(c.id); }); });
    const r = rng(semilla ^ 0x85ebca6b);
    const orden = barajar(todos, r);

    const lista = [];
    ids.forEach(function (id, j) {
      let t = CFG.PRIMERA + j * CFG.ESCALON;
      while (t <= hasta) {
        const nivel = nivelEn(t), dur = Math.round(durEn(nivel) * k);
        lista.push({ p: id, j: j, ini: t, fin: t + dur, nivel: nivel });
        t += dur;
      }
    });
    lista.sort(function (a, b) { return a.ini - b.ini || a.j - b.j; });

    let ptr = 0;
    lista.forEach(function (s, n) {
      s.n = n;
      let k = ptr, vuelta = 0;
      while (dueno[orden[k % orden.length]] === s.p && vuelta < orden.length) { k++; vuelta++; }
      const a = ptr % orden.length, b = k % orden.length;
      const tmp = orden[a]; orden[a] = orden[b]; orden[b] = tmp;
      const cid = orden[a];
      ptr++;
      const c = ctl[cid];
      s.ctrl = cid;
      s.dueno = dueno[cid];
      s.tipo = c.tipo;
      s.val = c.tipo === 's' ? 1 + Math.floor(r() * 3) : (c.tipo === 'i' ? 'x' : 'b');
      s.texto = textoInstruccion(c, s.val);
    });
    return { paneles: pan, lista: lista, dueno: dueno };
  }

  /* Acciones: [{id, ctrl, val, ts}] con ts relativo al inicio (ms).
   * Devuelve para cada instrucción cuándo se cumplió (o null). */
  function emparejar(lista, acciones) {
    const usadas = new Set();
    const porCtrl = {};
    acciones.forEach(function (a, i) { (porCtrl[a.ctrl] = porCtrl[a.ctrl] || []).push(i); });
    lista.forEach(function (s) {
      s.hecho = null;
      const cand = porCtrl[s.ctrl] || [];
      let mejor = -1;
      for (let k = 0; k < cand.length; k++) {
        const i = cand[k], a = acciones[i];
        if (usadas.has(i) || a.id !== s.dueno || String(a.val) !== String(s.val)) continue;
        if (a.ts < s.ini - CFG.TOLERANCIA || a.ts > s.fin) continue;
        if (mejor < 0 || a.ts < acciones[mejor].ts) mejor = i;
      }
      if (mejor >= 0) { usadas.add(mejor); s.hecho = Math.max(acciones[mejor].ts, s.ini); }
    });
  }

  /* Evalúa la ronda.
   *  rel: ms desde el inicio (puede ser mayor que la duración);  tope: ms máximos de la ronda;
   *  corte: ms en que quien facilita terminó (o null).
   * Devuelve casco provisional, y si la ronda ya terminó (con la espera de la red) el resultado final. */
  function evaluar(lista, acciones, rel, tope, corte, inv) {
    emparejar(lista, acciones);
    const limite = Math.min(tope, corte == null ? Infinity : corte);

    function eventos(horizonte, soloFirmes) {
      const ev = [];
      lista.forEach(function (s) {
        if (s.hecho != null && s.hecho <= horizonte) ev.push({ t: s.hecho, ok: true, s: s });
        else if (s.fin <= horizonte && (!soloFirmes || s.fin <= horizonte)) ev.push({ t: s.fin, ok: false, s: s });
      });
      ev.sort(function (a, b) { return a.t - b.t || (a.ok ? -1 : 1); });
      return ev;
    }
    function recorrer(ev, hasta) {
      let casco = CFG.CASCO, muerte = null;
      for (let i = 0; i < ev.length; i++) {
        if (ev[i].t > hasta) break;
        casco = ev[i].ok ? Math.min(CFG.CASCO, casco + CFG.CURA) : casco - CFG.DANO;
        if (inv) { if (casco < 1) casco = 1; continue; }
        if (casco <= 0) { casco = 0; muerte = ev[i].t; break; }
      }
      return { casco: casco, muerte: muerte };
    }

    // Vista provisional (para la barra del casco): todo lo que se sabe hasta ahora.
    const prov = recorrer(eventos(Math.min(rel, limite), false), limite);

    // Fin oficial: solo con eventos firmes (la hora de la red ya se asentó).
    const firme = rel - CFG.GRACIA;
    const evFirmes = eventos(Math.min(firme, limite), true);
    const of = recorrer(evFirmes, limite);
    let fin = null, causa = null;
    if (of.muerte != null) { fin = of.muerte; causa = 'casco'; }
    else if (firme >= limite) { fin = limite; causa = (corte != null && corte <= tope) ? 'corte' : 'tiempo'; }

    let res = null;
    if (fin != null) {
      let rec = 0, cum = 0;
      const por = {};
      lista.forEach(function (s) {
        if (s.fin > fin && !(s.hecho != null && s.hecho <= fin)) return;
        if (s.ini >= fin) return;
        por[s.p] = por[s.p] || { rec: 0, cum: 0, ayu: 0 };
        por[s.dueno] = por[s.dueno] || { rec: 0, cum: 0, ayu: 0 };
        rec++; por[s.p].rec++;
        if (s.hecho != null && s.hecho <= fin) { cum++; por[s.p].cum++; por[s.dueno].ayu++; }
      });
      res = { fin: fin, causa: causa, nivel: nivelEn(Math.max(0, fin - 1)), seg: Math.round(fin / 1000), rec: rec, cum: cum, fal: rec - cum, por: por };
    }
    return { casco: prov.casco, fin: fin, res: res };
  }

  /* ¿Se alcanzó la meta? meta = {modo:'nivel'|'tiempo', valor} */
  function metaLograda(meta, res) {
    if (!meta || !res) return false;
    if (meta.modo === 'tiempo') return res.seg >= meta.valor;
    return res.nivel >= meta.valor;
  }
  function limitesMeta(maxSeg) {
    return { nivelMax: nivelEn(maxSeg * 1000 - 1), tiempoMax: maxSeg };
  }

  const api = {
    CFG: CFG, NOMBRES: NOMBRES, MAX_JUGADORES: MAX_JUGADORES, rng: rng,
    nivelEn: nivelEn, durEn: durEn, tiempoDeNivel: tiempoDeNivel,
    paneles: paneles, instrucciones: instrucciones, emparejar: emparejar,
    evaluar: evaluar, metaLograda: metaLograda, limitesMeta: limitesMeta
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Motor = api;
})(typeof window !== 'undefined' ? window : globalThis);
