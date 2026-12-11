import { shared } from './next.shared.mjs';

/** All five apps as one deployment: /, /steel, /garments, /retail and /admin. */
export default {
  ...shared,
  env: { NEXT_PUBLIC_SINGLE_DEPLOYMENT: 'true' },
};
