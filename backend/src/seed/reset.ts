import { config } from '../config';
import { seed } from './index';

seed();
console.log(`Database reset: ${config.dataFile}`);
