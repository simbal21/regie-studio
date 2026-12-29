// What makes a sound in this shot. Not a module of its own: buendel() in lauf.js appends this text to buehne.js, so B, stelle, glieder and THREE exist.
// That keeps buehne.js unchanged and this file out of a run's id: it changes no frame, so finished videos stay valid.
import { hoerort, schritte, stoesse, stuerze, vorbei } from './toene.js'

/** On the shot clock: steps, shocks, grabs, pass-bys, effects, each with side and distance to the camera. Crowds and set pieces are left to the ambience. */
window.regie.toene = () => {
  // A shot from "szenen" is also read 0.2 s earlier and later: otherwise neither of the two sees what lands exactly on the cut
  const h = 1 / 48, n = Math.max(2, Math.ceil(B.szene.dauer / h)); let vor = B.szene.fenster ? 9 : 0, m = B.szene.fenster ? 10 : 0
  while (vor && !(zeitAn(-vor * h) >= 0)) vor-- // before the start of the scene there is nothing, not even a number
  while (m && zeitAn((n + m - 1) * h) > B.dauer) m-- // and at its end everything stops, that would be an impact for every driving car
  m += vor + n; const film = (i) => (i - vor) * h
  const v = new THREE.Vector3(), kasten = new THREE.Box3(), kameras = [], aus = [], uhr = []
  // people, animals and vehicles count from their origin: legs and wheels shift the center of their box with every step
  const dinge = B.dinge.filter((d) => !d.o.kulisse && !d.o.schwarm && (d.verfolgt || d.o.an || d.o.physik)).map((d) => ({ d, mensch: !!d.skelett || d.o.form.startsWith('person.'), selbst: !!d.skelett || /^(person|animal|vehicle)\./.test(d.o.form), traeger: d.o.an && B.nach.get(d.o.an), bahn: [], hand: [], fussL: [], fussR: [], huefte: [] }))
  for (let i = 0; i < m; i++) {
    const z = zeitAn(film(i)); stelle(film(i), true); uhr.push(z); kameras.push(B.kamera.matrixWorldInverse.toArray())
    for (const x of dinge) {
      const { d } = x, da = daIst(d, z), hand = da && !!haengt(d, z)
      x.hand.push(!x.traeger || daIst(x.traeger, z) ? hand : null) // null: the carrier is not there right now, then nobody grabs either
      x.bahn.push(da ? (x.selbst ? d.wurzel.position : kasten.setFromObject(d.wurzel).getCenter(v)).toArray() : null)
      if (x.mensch) { const g = da && !hand ? glieder(d, z) : {}; for (const k of ['fussL', 'fussR', 'huefte']) x[k].push(g[k] ?? null) } // whoever drives or is carried takes no steps
    }
  }
  const ort = (p, i) => { const { grad, meter } = hoerort(p, kameras[i]); return { grad: Math.round(grad), meter: +meter.toFixed(1) } }, sek = (i) => +film(i).toFixed(3)
  const lege = (i, art, wer, p, mehr = {}) => { if (i >= vor - 2 && i < vor + n + 2) aus.push({ t: sek(i), uhr: +uhr[i].toFixed(3), art, wer, ...(p ? ort(p, i) : { grad: 0, meter: 0 }), ...mehr }) }
  // In code, catching means: the flying thing stops, one in the hand starts. That is a grab and not an impact
  const gefangen = (bahn, i) => dinge.some((y) => y.hand.some((da, j) => da && !y.hand[j - 1] && j >= i - 2 && (j - i) * h < 0.07 && Math.hypot(...y.bahn[j].map((x, k) => x - bahn[i][k])) < 0.6))
  for (const { d, mensch, selbst, bahn, hand, fussL, fussR, huefte } of dinge) {
    const steht = (i) => uhr[i] > B.dauer - 0.01 // the last milliseconds of a scene: everything is already at its goal, in slow motion that would look like an impact
    const schwer = selbst ? { uhr, fall: 2.5, fahrt: 3 } : { uhr } // fall, impact or landing after a jump, ordinary running stays below this
    if (mensch) {
      for (const s of schritte([fussL, fussR], bahn, h, uhr)) lege(s.i, 'schritt', d.id, s.ort, { wucht: s.wucht, ...(B.szene.pfuetzen?.length && leben.inPfuetze(B.szene.pfuetzen, s.ort[0], s.ort[2]) ? { pfuetze: true } : {}) })
      const unten = fussL.map((p, i) => p && fussR[i] ? (p[1] < fussR[i][1] ? p : fussR[i]) : bahn[i]), mitte = huefte.map((p, i) => steht(i) ? null : p)
      for (const s of [...stoesse(mitte, h, schwer), ...stuerze(mitte, unten, h, uhr)].filter((s, k, l) => !l.slice(0, k).some((y) => Math.abs(y.i - s.i) * h < 0.25))) lege(s.i, 'stoss', d.id, s.ort, { wucht: s.wucht })
      continue
    }
    const frei = bahn.map((p, i) => hand[i] || steht(i) ? undefined : p)
    for (const s of stoesse(frei, h, schwer)) if (!gefangen(bahn, s.i)) lege(s.i, 'stoss', d.id, s.ort, { wucht: s.wucht })
    if (selbst || !d.o.an) for (const s of vorbei(frei.map((p, i) => p ? hoerort(p, kameras[i]).meter : null), h)) lege(s.i, 'vorbei', d.id, bahn[s.i], { wucht: s.wucht })
    for (let i = 1; i < m; i++) if (hand[i] && hand[i - 1] === false) lege(i, 'griff', d.id, bahn[i], { text: 'in ' + d.o.an }); else if (hand[i - 1] && hand[i] === false) lege(i, 'los', d.id, bahn[i] ?? bahn[i - 1], { text: 'from ' + d.o.an })
  }
  for (const [nr, s] of B.stoesse.entries()) { const i = uhr.findIndex((z) => z >= s.t); if (i > 0 || (i === 0 && s.t >= uhr[0] - 1e-6)) lege(i, 'stoss', 'stoesse' + (nr ? nr + 1 : ''), s.ort, { wucht: +(4 * (s.staerke ?? 1)).toFixed(2) }) }
  for (const d of B.effekte) {
    const e = d.lampe || !d.e.handlung ? d.e : { ...d.e, ...d.e.handlung }, z = d.lampe ? film : (i) => uhr[i], an = []; for (let i = vor; i < vor + n; i++) if (z(i) >= e.start && z(i) <= ende(e)) an.push(i)
    if (!an.length) continue
    const i = an[0], x = e.an && B.nach.get(e.an), p = weit(e) ? null : x ? (stelle(film(i), true), x.wurzel.position.toArray()) : e.ort, voll = an.find((i) => z(i) >= e.start + e.anstieg) ?? an.at(-1)
    aus.push({ t: sek(i), uhr: +z(i).toFixed(3), bis: sek(an.at(-1)), art: 'effekt', wer: e.id, ...(p ? ort(p, i) : { grad: 0, meter: 0 }), voll: sek(voll), text: e.art + (e.text ? ': ' + e.text : ''), ...(i === vor && z(i) - e.start > 1.5 * h ? { weiter: true } : {}) })
  }
  return aus.sort((a, b) => a.t - b.t)
}
