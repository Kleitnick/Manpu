import { engineFrom } from '../src/filter.ts'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
mkdirSync('dist', { recursive: true })
const list = ['easylist', 'russian']
  .map((name) => readFileSync('filters/' + name + '.txt', 'utf8'))
  .join('\n')
writeFileSync('dist/filters.bin', engineFrom(list).serialize())
