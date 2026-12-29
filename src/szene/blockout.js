// Translates a loaded scene into the Blockout document model. Angles are degrees in the format, radians there.
const GRAD = Math.PI / 180
const v = ([x, y, z]) => ({ x, y, z })
const bogen = (g) => g && Object.fromEntries(Object.entries(g).map(([k, w]) => [k, w * GRAD]))

export function nachBlockout(szene, bewegungen = {}) {
  const entities = [], tracks = []
  // Carriers before attached things: otherwise the core only resolves short chains correctly
  const tiefe = (id) => (szene.objekte[id].an ? 1 + tiefe(szene.objekte[id].an) : 0)
  for (const [id, o] of Object.entries(szene.objekte).sort(([a], [b]) => tiefe(a) - tiefe(b))) {
    const params = {}
    for (const [k, w] of Object.entries(o.gelenke ?? {})) params['joint_' + k] = w * GRAD
    if (o.pose) params.pose = o.pose
    const skelett = o.form === 'skelett'
    entities.push({
      id, name: id, assetId: skelett ? 'person.man' : o.kulisse || /^(ding|code)\./.test(o.form) ? 'prim.cube' : o.form, params,
      transform: { position: v(o.ort), rotationY: o.blick * GRAD, scale: o.groesse },
      ...(o.an ? { attachedTo: o.an, attachedLocal: { ...v(o.ort), rotY: o.blick * GRAD } } : {})
    })
    let marks
    if (skelett) { // Path of the hips, so camera and check can follow the figure
      const b = bewegungen[id], huefte = Math.max(0, b.eltern.indexOf(-1)), schritt = Math.max(1, Math.round(b.fps / 2))
      const letztes = b.positionen.length - 1, bilder = b.positionen.map((_, i) => i).filter((i) => i % schritt === 0 && i < letztes)
      marks = [...bilder, letztes].map((i) => ({ t: i / b.fps, ort: [b.positionen[i][huefte][0], 0, b.positionen[i][huefte][2]], gang: 'walk', halten: 0 }))
    } else marks = o.weg
    if (marks.length > 1 && marks[0].blick === undefined) { // already face the walking direction before setting off
      const p = marks[0].ort, z = [...(marks[1].ueber ?? []), marks[1].ort, ...marks.slice(2).map((m) => m.ort)].find((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) > 0.01)
      if (o.blickGesetzt && (marks[0].halten > 0 || marks[0].t > 0)) marks = [{ ...marks[0], blick: o.blick }, ...marks.slice(1)] // is still standing at first
      else if (z) marks = [{ ...marks[0], blick: Math.atan2(p[0] - z[0], p[2] - z[2]) / GRAD }, ...marks.slice(1)]
    }
    if (marks.length) tracks.push({ entityId: id, marks: marks.map((w, i) => ({
      id: id + i, time: w.t, hold: w.halten, position: v(w.ort), gait: w.gang,
      easeIn: !skelett && i === marks.length - 1 ? 0.25 : 0, easeOut: !skelett && i === 0 ? 0.25 : 0,
      ...(w.blick !== undefined ? { arriveHeading: w.blick * GRAD } : {}),
      ...(w.gelenke ? { joints: bogen(w.gelenke) } : {}),
      ...(w.ueber ? { via: w.ueber.map(v) } : {})
    })) })
  }
  const k = szene.kamera
  const scene = { id: 's', name: szene.name, number: 1, environment: {}, entities, shots: [], blocking: [{ id: 'b', name: 'b', tracks }] }
  const shot = {
    id: 'e', name: '1A', duration: szene.dauer, fps: szene.fps, aspect: '16:9', blockingTakeId: 'b',
    camera: { sensorId: 'super35', rig: 'sticks', rigIntensity: 0, // kamerakoerper.js computes the camera's body
      seed: szene.seed, ...(k.folgt ? { trackEntityId: k.folgt } : {}), marks: [] }
  }
  return { scene, shot }
}

/** Camera keys need the position of the target objects, so only after the first evaluation. lage(id, t) -> {x,y,z} */
export function kameraMarken(szene, lage) {
  const ks = szene.kamera.schluessel
  return ks.map((s, i) => {
    const ziel = Array.isArray(s.ziel) ? v(s.ziel) : typeof s.ziel === 'string' ? lage(s.ziel.split('.')[0], s.t) : { x: s.ort[0], y: s.ort[1], z: s.ort[2] - 1 }
    const dx = ziel.x - s.ort[0], dy = ziel.y - s.ort[1], dz = ziel.z - s.ort[2]
    return {
      id: 'k' + i, time: s.t, hold: s.halten, position: v(s.ort), focalLength: s.mm, roll: s.rollen * GRAD,
      pan: Math.atan2(-dx, -dz), tilt: Math.atan2(dy, Math.max(Math.hypot(dx, dz), 1e-4)),
      easeIn: i === ks.length - 1 ? 0.3 : 0, easeOut: i === 0 ? 0.3 : 0
    }
  })
}
