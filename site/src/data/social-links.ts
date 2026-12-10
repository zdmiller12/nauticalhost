export type SocialIcon =
  | { d: string; kind: 'path' }
  | { kind: 'image'; src: string };

export interface SocialLink {
  brandColor: string;
  icon: SocialIcon;
  label: string;
  url: string;
}

// `brandColor` is the destination's own mark color (simple-icons), applied as an
// inline style rather than a Tailwind class: Tailwind only emits utilities it can
// see as literal strings, so an interpolated `bg-[#...]` would silently render
// with no background. Email has no brand, so it borrows the site's clay token and
// follows the theme.
export const socialLinks: SocialLink[] = [
  {
    brandColor: '#181717',
    icon: { d: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12', kind: 'path' },
    label: 'GitHub',
    url: 'https://github.com/zdmiller12',
  },
  {
    brandColor: '#74ac00',
    // iNaturalist is not in simple-icons; this is the same white bird the
    // compendium's observation button uses.
    icon: { kind: 'image', src: '/images/inaturalist-bird-white.png' },
    label: 'iNaturalist',
    url: 'https://www.inaturalist.org/people/zachary_miller',
  },
  {
    brandColor: '#0a66c2',
    icon: { d: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z', kind: 'path' },
    label: 'LinkedIn',
    url: 'https://linkedin.com/in/zdmiller12',
  },
  {
    brandColor: '#248bfb',
    icon: { d: 'M11.955.005C5.425-.152-.091 5.485.007 11.805c-.235 6.756 5.537 12.25 12.052 12.196C18.621 23.9 23.912 18.595 24 12.03 24.031 5.483 18.505-.18 11.955.005zm-.047 1.701a10.276 10.276 0 0 1 7.36 17.529 10.275 10.275 0 0 1-17.556-7.287C1.71 6.308 6.268 1.728 11.907 1.706zm-5.55 4.781c-.322 0-.358.033-.358.361v2.248c0 .351.04.391.398.391h3.823c.274 0 .274.004.274.265v9.736a.176.176 0 0 0 .051.146c.04.038.093.059.148.053h2.555c.247-.003.283-.035.283-.28v-9.32c0-.124.004-.239 0-.39s.055-.21.218-.21h3.9c.319.004.35-.032.35-.344V6.855c0-.34-.024-.363-.37-.363h-5.626z', kind: 'path' },
    label: 'Thingiverse',
    url: 'https://www.thingiverse.com/zdmiller12',
  },
  {
    brandColor: 'var(--color-clay)',
    icon: { d: 'M2 5h20v14H2z M3.6 6.4 12 13.1l8.4-6.7z', kind: 'path' },
    label: 'Email',
    url: 'mailto:zdmiller12@gmail.com',
  },
];
