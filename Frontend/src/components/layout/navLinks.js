// The site's sections, in the order the header's category row, the Explore page and their tests use.
// One list so a new page is added in one place. `feature` hides a link while its switch is off;
// `match` decides which link is the current page (aria-current) from the location.
const isEquipment = ({ pathname, search }) => (
  pathname.startsWith('/equipment/') || (pathname === '/marketplace' && new URLSearchParams(search).get('category') === 'equipment')
);
const startsWith = (path) => ({ pathname }) => pathname === path || pathname.startsWith(`${path}/`);

export const NAV_SECTIONS = [
  {
    key: 'market',
    links: [
      { key: 'liveAnimals', to: '/marketplace', match: (location) => (location.pathname === '/marketplace' || location.pathname.startsWith('/posts/')) && !isEquipment(location) },
      { key: 'equipment', to: '/marketplace?category=equipment', match: isEquipment },
      { key: 'feeders', to: '/feeders', match: startsWith('/feeders') },
      { key: 'hatches', to: '/hatches', match: startsWith('/hatches') },
      { key: 'wanted', to: '/wanted', match: startsWith('/wanted') },
      { key: 'rehoming', to: '/rehoming', match: startsWith('/rehoming') },
      { key: 'auctions', to: '/auctions', feature: 'auctions', match: startsWith('/auctions') },
    ],
  },
  {
    key: 'learn',
    links: [
      { key: 'morphs', to: '/morphs', match: startsWith('/morphs') },
      { key: 'quiz', to: '/which-reptile', match: startsWith('/which-reptile') },
      { key: 'pairing', to: '/tools/pairing-calculator', match: startsWith('/tools/pairing-calculator') },
    ],
  },
  {
    key: 'local',
    links: [
      { key: 'lostFound', to: '/lost-found', match: startsWith('/lost-found') },
      { key: 'boarding', to: '/boarding', match: startsWith('/boarding') },
      { key: 'expos', to: '/expos', match: startsWith('/expos') },
      { key: 'vets', to: '/vets', match: startsWith('/vets') },
    ],
  },
];

// The sections with the links whose feature is off left out.
export function visibleSections(isOn) {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    links: section.links.filter((link) => !link.feature || isOn(link.feature)),
  }));
}
