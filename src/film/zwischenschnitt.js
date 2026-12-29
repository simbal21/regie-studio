// Separate process next to the computing: cuts the film as far as it is (film.js, "alles"). Usage: node zwischenschnitt.js <film.json> <ziel.mp4>
import { readFile, rename } from 'node:fs/promises'
import { schneideFilm } from './film.js'

const [quelle, ziel] = process.argv.slice(2)
await rename((await schneideFilm(JSON.parse(await readFile(quelle, 'utf8')))).ziel, ziel)
