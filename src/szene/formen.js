// Shape tables: the sizes, grips and names of all ready shapes, plus the list printed by "formen".
/** Default [width, height]: the only size with a measured good result. */
export const GROESSE = [768, 512]

// Dimensions of all shapes at size 1, measured on the stage: id:top,width (x),depth (z)[,bottom if not 0]
export const MASSE = Object.fromEntries(`
person.man:1.92,0.48,0.34 person.woman:1.78,0.45,0.32 person.child:1.29,0.33,0.23 person.elderly:1.82,0.46,0.46 animal.dog:0.72,0.34,1.39
animal.cat:0.33,0.16,0.65 animal.horse:1.97,0.92,3.83,0.05 animal.bird:0.18,0.45,0.25 vehicle.sedan:1.6,1.85,4.6 vehicle.suv:1.88,1.95,4.8
vehicle.pickup:1.75,1.95,5.3 vehicle.van:2.28,2,5.4 vehicle.bus:3.2,2.52,12 vehicle.truck:4.1,2.5,13 vehicle.tank:2.4,3.4,7 vehicle.train:3.92,3.02,20
vehicle.motorcycle:1.11,0.55,2.66 vehicle.bicycle:1.15,0.4,2.21 vehicle.plane:5.15,18,20,1.1 vehicle.boat:1.9,2.2,6.9 furniture.bed:0.66,1.6,2
furniture.couch:0.8,2.2,0.9 furniture.armchair:0.9,0.95,0.8 furniture.diningTable:0.76,1.8,0.9 furniture.kitchenTable:0.9,1.2,0.8
furniture.desk:0.75,1.4,0.7 furniture.sideTable:0.55,0.5,0.5 furniture.lamp:1.65,0.43,0.44 furniture.chair:0.9,0.42,0.42
furniture.stool:0.65,0.36,0.36 furniture.bar:1.13,2.5,0.7 furniture.counter:0.98,2.05,0.7 furniture.shelf:1.92,0.95,0.5 furniture.tv:1.03,1.1,0.35
furniture.tableSetting:0.1,0.9,0.4 furniture.door:2.1,1,0.17 furniture.window:1.4,1.2,0.13 furniture.fridge:1.8,0.72,0.75
furniture.stove:0.91,0.72,0.68 furniture.sinkCounter:1.1,1.24,0.64 furniture.toilet:0.75,0.4,0.61 furniture.bathtub:0.62,1.7,0.8
furniture.showerStall:2.05,0.9,0.9 furniture.officeChair:1.23,0.57,0.59 furniture.filingCabinet:1.3,0.45,0.64 furniture.whiteboard:1.8,1.7,0.08
furniture.podium:1.18,0.6,0.45 furniture.monitor:0.58,0.6,0.15 furniture.pianoUpright:1.2,1.5,0.87 furniture.poolTable:0.85,2.5,1.4
furniture.hospitalBed:0.97,0.9,2.08 furniture.wheelchair:1.06,0.68,0.9 furniture.crib:1.03,0.85,1.35,0.32 furniture.fireplace:1.48,1.7,0.7
furniture.chandelier:2.7,0.71,0.8,2.28 furniture.rug:0.01,2,3 furniture.curtain:2.45,1.8,0.19 furniture.bookshelfFull:2.26,0.95,0.5
furniture.doorOpen:2.1,1,0.87 prop.cup:0.1,0.08,0.08 prop.bowl:0.08,0.18,0.18 prop.bottle:0.31,0.08,0.08 prop.book:0.22,0.16,0.04
prop.briefcase:0.39,0.44,0.12 prop.backpack:0.47,0.3,0.29,0.03 prop.baseballBat:0.9,0.07,0.07 prop.candle:0.18,0.09,0.09 prop.clock:0.42,0.44,0.05
prop.ball:0.22,0.22,0.22 prop.balloon:1,0.26,0.25 prop.camera:0.28,0.22,0.3 prop.bush:0.8,1.38,0.94,-0.1 prop.fireHydrant:0.62,0.36,0.32
prop.dumpster:1.3,2.05,1.35 prop.barrier:1.08,2,0.81 prop.fence:2,1.2,0.1 prop.bench:0.82,1.6,0.44 prop.atm:1.6,0.6,0.56 prop.crate:0.81,0.82,0.82
prop.barrel:0.9,0.57,0.58 prop.campfire:0.57,0.64,0.72 prop.fountain:1.7,2.2,2.2 prop.flagpole:6.09,0.5,1.35 prop.bbqGrill:1.09,1.08,0.6
prop.firepit:0.68,1.02,1.02,-0.03 prop.basketballHoop:3.25,1.2,0.96 prop.doghouse:0.9,0.77,0.86 prop.cashRegister:0.38,0.35,0.32
prop.busShelter:2.4,3.05,1.4,0.2 prop.cloud:5.2,3.95,2.57,2.8 prop.laptop:0.03,0.34,0.47,-0.06 prop.mug:0.1,0.13,0.08 prop.newspaper:0.03,0.3,0.4
prop.hat:0.14,0.4,0.4 prop.lantern:0.28,0.14,0.14 prop.mirror:1,0.7,0.06 prop.microphone:1.54,0.25,0.31 prop.guitar:1.06,0.36,0.13,0.04
prop.mailbox:1.26,0.25,0.45 prop.ladder:2.33,0.55,0.64 prop.helicopter:4.38,6,6.65,2.61 prop.hotTub:0.9,1.96,1.96 prop.kiddiePool:0.28,1.75,1.8
prop.gazebo:3.1,5.09,5.09 prop.hammock:1.4,0.6,2.92 prop.lawnmower:0.87,0.56,1.07 prop.kiosk:2.58,2,1.1 prop.gasPump:1.4,0.63,0.45
prop.phone:0.15,0.07,0.01 prop.plate:0.03,0.26,0.26 prop.wineglass:0.15,0.09,0.09 prop.suitcase:0.77,0.45,0.26 prop.umbrella:0.9,0.08,0.11
prop.sword:0.95,0.16,0.05,-0.03 prop.torch:0.21,0.08,0.08 prop.pictureFrame:0.4,0.32,0.04 prop.poster:0.9,0.6,0.02 prop.tripod:1.52,0.66,0.93
prop.tree:3.75,2.35,2.2 prop.rock:1.07,1.76,1.79,-0.37 prop.streetlightSingle:3.94,0.35,1.43 prop.trafficLight:3.2,0.28,0.4 prop.stopSign:2.2,0.6,0.08
prop.trashcan:0.91,0.51,0.52 prop.trafficCone:0.49,0.3,0.3 prop.phoneBooth:2.53,1.1,1.1 prop.vendingMachine:1.9,0.9,0.78
prop.shoppingCart:0.96,0.5,0.82 prop.scaffold:5.03,2.08,1.28 prop.pallet:0.14,1.2,1.2 prop.tent:1.21,1.9,1.62,-0.05 prop.poolWater:0.05,3,2
prop.poolLounger:0.73,0.6,1.71 prop.patioUmbrellaTable:2.5,2.6,2.6 prop.picnicTable:0.77,1.6,1.52,0.03 prop.swingSet:2.35,1.9,1.85,0.03
prop.slide:2.03,0.75,2.48 prop.seesaw:1.11,0.3,3.19 prop.sandbox:0.25,1.62,1.62 prop.trampoline:2.45,3,3 prop.soccerGoal:2.5,3.78,2.08
prop.shed:2.41,2.08,1.6 prop.parkingMeter:1.35,0.14,0.11 prop.slotMachine:1.7,0.63,0.41 prop.squirtGun:0.41,0.24,0.41
env.houseInterior:2.7,20.15,20.08 env.houseExterior:6.21,20,20 env.cityStreet:20,30,30 env.store:3.5,20.15,20.08 env.nightclub:4,20.15,20.08
env.office:2.8,20.15,20.08 env.warehouse:6,24.2,24.1 env.carInterior:1.05,1.8,3.2 env.busInterior:1.6,2.52,11 env.planeCabin:2.2,3.59,12
env.field:0.75,30,30,-0.05 env.desert:3,30,30,-1.05 env.parkingLot:0.03,20,20 env.alley:8,5.3,20 env.rooftop:2.4,12.2,12.2
env.restaurant:3,20.15,20.08 env.hospitalRoom:2.8,16.15,16.08 env.classroom:2.8,20.15,20.08 env.gym:3.5,20.15,20.08 env.courtroom:4,20.15,20.08
env.subwayPlatform:5.2,20,30 env.beach:2.6,30,30 env.forest:4.5,30,30,-0.07 env.bar:3,20.15,20.08 env.stage:5,20,20 env.trainInterior:2.4,3.14,16.08
env.boatInterior:2.2,4.58,10.08 env.postOffice:3,16.15,16.08 env.supermarket:4,24.15,24.08 env.movieTheater:7,20.4,20,-0.17 env.indoorMall:6,28.4,28
env.hotelLobby:4,20.15,20.08 env.hotelRoom:2.7,16.15,16.08 env.diner:3,16.15,16.08 env.coffeeShop:3,16.15,16.08 env.policeStation:3,20.15,20.08
env.church:6,22.15,22.08 env.schoolHallway:3,5.15,20 env.airportTerminal:5,30,30.08 env.casino:3.5,20.15,20.08 env.parkingGarage:2.75,28,28,-0.07
env.stripMall:6.1,40,40 env.outdoorMall:5,36,36 env.residentialStreet:5,36,36 env.downtown:14,36,37.1 env.trainStation:4.6,20,30
env.gasStation:4.7,24,24 env.park:4.44,32,32 env.playgroundPark:2.35,22,22 env.backyard:3.5,24,24,-0.03 env.constructionSite:6.15,26,26,-0.4
env.cemetery:7,26.1,26 env.stadium:12.6,30,31.5 env.sky:26.4,120,120,-30 env.houseFull:2.4,16.12,12.06 prim.cube:1,1,1 prim.cylinder:1,1,1
prim.ramp:1,1,1 prim.wall:2.7,3,0.15 prim.stairs:2,1.2,2
`.trim().split(/\s+/).map((e) => { const [id, m] = e.split(':'); return [id, m.split(',').map(Number)] }))

/** Models from vorrat/dinge: {name: {en, tags, platz, mass: [b, h, t], art, ...}}. Empty until ladeDinge gets the list. */
export const DINGE = {}
export function ladeDinge(liste) {
  Object.assign(DINGE, liste)
  for (const [n, { mass: [b, h, t] }] of Object.entries(liste)) MASSE['ding.' + n] = [h, b, t] // what hangs is also a "form", with the bottom edge at "ort"
}

/** Freely written things (code.js): {name: {name, text, mass: [b, h, t], griffe}}. GRIFFE: shape → {name: [x, y, z]}, spots where something can be hung and that can be aimed at. */
export const CODE = {}, GRIFFE = {}
export function kenneCode(liste) {
  for (const d of Object.values(liste ?? {})) { const [b, h, t] = d.mass; CODE[d.name] = d; MASSE['code.' + d.name] = [h, b, t]; GRIFFE['code.' + d.name] = d.griffe }
}

/** Vehicles of the kit and the models that take their place once the stock is there. Same dimensions, front -z. */
export const AUTOS = { 'vehicle.sedan': ['auto_limousine', 'auto_kleinwagen'], 'vehicle.suv': ['auto_kombi'], 'vehicle.van': ['auto_lieferwagen'], 'vehicle.pickup': ['auto_pritsche'], 'vehicle.bus': ['auto_bus'], 'vehicle.truck': ['auto_lkw'], 'vehicle.bicycle': ['auto_fahrrad'], 'vehicle.motorcycle': ['auto_motorroller'] }

/** Leaves and paper drifting in the wind ("treiben"), as real leaves and scraps: [model, size], one of them per part. The video model turns little plates made of basic shapes into floating plastic. null: something else. */
export function kleinzeug(o) {
  if (o.schwarm?.art !== 'treiben' || !/^(prim\.|ding\.(blatt_|papier_flug))/.test(o.form)) return null
  const t = (o.tags ?? []).map((g) => g.text).join(' ').toLowerCase(), laub = /lea(f|ves)\b|foliage/.test(t) || o.form.startsWith('ding.blatt_'), papier = /paper|leaflet|flyer|litter|receipt/.test(t) || o.form === 'ding.papier_flug'
  const da = [...(laub ? [['blatt_braun', 0.7], ['blatt_gelb', 0.8], ['blatt_braun', 0.6], ['blatt_rot', 0.65]] : []), ...(papier ? [['papier_flug', 0.45]] : [])].filter(([n]) => DINGE[n])
  return da.length ? da : null
}

/** At blick 0 the front faces -z. These shapes show it towards +z: door, screen, clock face, keys. */
const VORN_HINTEN = new Set(('furniture.fridge furniture.stove furniture.sinkCounter furniture.filingCabinet furniture.whiteboard furniture.fireplace furniture.pianoUpright furniture.door furniture.window '
  + 'prop.phone prop.laptop prop.mirror prop.poster prop.pictureFrame prop.clock prop.trafficLight prop.vendingMachine prop.atm').split(' '))
export const vornHinten = (id) => VORN_HINTEN.has(id)

const schlicht = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
const worte = (id) => { const d = id.startsWith('ding.') && DINGE[id.slice(5)]; return schlicht(d ? [id, d.tags, ...d.en].join(' ') : id) }
/** Shapes for a search word: part of the name, for ding.* also English name and tag. Several words must all match. */
export const sucheFormen = (suche = '') => { const s = schlicht(suche).split(/\s+/); return Object.keys(MASSE).filter((id) => { const w = worte(id); return s.every((x) => w.includes(x)) }) }
/** Up to four shapes that could be meant by a wrong name. */
export function aehnliche(id) {
  const kern = (x) => schlicht(x).split('.').pop(), w = kern(id).slice(0, 40), art = id.split('.')[0]
  const abstand = (a, b) => { let z = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(n[j - 1] + 1, z[j] + 1, z[j - 1] + (a[i - 1] !== b[j - 1])); z = n } return z[b.length] }
  const haupt = w.split('_')[0], auch = (x) => haupt.length > 2 && worte(x).split(/[ ._]/).includes(haupt)
  const wert = (x) => { const k = kern(x), nah = Math.min(k.length, w.length) > 2 && (k.includes(w) || w.includes(k)); return (k === w ? 0 : nah ? 1 : Math.min(auch(x) ? 1.5 : 9, 1 + abstand(k, w))) + (x.split('.')[0] === art ? 0 : 0.4) }
  return Object.keys(MASSE).map((x) => [wert(x), x]).filter(([n]) => n <= 1.9 + Math.min(2, w.length / 4)).sort((a, b) => a[0] - b[0]).slice(0, 4).map(([, x]) => x)
}

/** Without a search word only the names, that saves tokens. With a search word width × height × depth and where the front faces. */
export function formenListe(suche = '') {
  const da = sucheFormen(suche)
  if (!suche) return da.filter((id) => !id.startsWith('ding.')).join(' ') + (Object.keys(DINGE).length ? '\nReady models, "ding.<name>": ' + Object.keys(DINGE).join(' ') : '')
  if (!da.length) return ''
  const zahl = (x) => +x.toFixed(2)
  return ['width × height × depth in m at groesse 1. Front faces -z at blick 0, with * it faces +z', ...da.map((id) => {
    const [oben, b, t, unten = 0] = MASSE[id], d = DINGE[id.slice(5)]
    return `${id} ${zahl(b)} × ${zahl(oben - unten)} × ${zahl(t)}${vornHinten(id) ? ' *' : ''}${unten > 0.05 ? ` (bottom edge ${unten} m above the floor)` : ''}${id.startsWith('ding.') ? `, ${d.en[0]}${{ wand: ', back against the wall at "ort"', decke: ', hangs, bottom edge at "ort"' }[d.platz] ?? ''}` : ''}`
  })].join('\n')
}
