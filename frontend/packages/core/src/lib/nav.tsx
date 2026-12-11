'use client';

import React from 'react';
import NextLink from 'next/link';
import { usePathname as useFullPathname } from 'next/navigation';

/**
 * The apps run in two layouts: each on its own address, or all in one
 * deployment under /steel, /garments, /retail and /admin. Pages always write
 * links as if their app sat at the root; these helpers add the prefix.
 */
export const SINGLE_DEPLOYMENT = process.env.NEXT_PUBLIC_SINGLE_DEPLOYMENT === 'true';

const prefixOf = (pathname: string) =>
  (SINGLE_DEPLOYMENT && /^\/(steel|garments|retail|admin)(?=\/|$)/.exec(pathname)?.[0]) || '';

const join = (prefix: string, path: string) => (path === '/' ? prefix || '/' : prefix + path);

/** For full page loads (window.location). Browser only. */
export const appPath = (path: string) => join(prefixOf(window.location.pathname), path);

/** The path inside the current app, without the prefix. */
export function usePathname() {
  const full = useFullPathname();
  return full.slice(prefixOf(full).length) || '/';
}

export default function Link({ href, ...props }: Omit<React.ComponentProps<typeof NextLink>, 'href'> & { href: string }) {
  const prefix = prefixOf(useFullPathname());
  return <NextLink {...props} href={href.startsWith('/') ? join(prefix, href) : href} />;
}
