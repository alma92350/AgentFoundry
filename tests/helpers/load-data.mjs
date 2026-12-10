import { readFile } from 'node:fs/promises';
import { loadAll } from '../../src/data/load.js';

export const loadData = () => loadAll((p) => readFile(p, 'utf8'));
