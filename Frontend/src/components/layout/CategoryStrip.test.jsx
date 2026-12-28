import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import CategoryStrip from './CategoryStrip';
import { setFeatures } from '../../hooks/useFeature';

const renderAt = (path) => render(<MemoryRouter initialEntries={[path]}><CategoryStrip /></MemoryRouter>);
const hrefs = (group) => within(screen.getByRole('list', { name: group })).getAllByRole('link').map((link) => link.getAttribute('href'));

describe('CategoryStrip', () => {
  it('lists every section in three groups', () => {
    renderAt('/');
    expect(hrefs('Marketplace')).toEqual(['/marketplace', '/marketplace?category=equipment', '/feeders', '/hatches', '/wanted', '/rehoming', '/auctions']);
    expect(hrefs('Learn')).toEqual(['/morphs', '/which-reptile', '/tools/pairing-calculator']);
    expect(hrefs('Near you')).toEqual(['/lost-found', '/boarding', '/expos', '/vets']);
  });

  it('leaves out auctions while they are switched off', () => {
    setFeatures({ auctions: false });
    renderAt('/');
    expect(screen.queryByRole('link', { name: 'Auctions' })).not.toBeInTheDocument();
  });

  it('marks the section of the page being viewed', () => {
    const cases = [
      ['/marketplace', 'Live animals'],
      ['/posts/4', 'Live animals'],
      ['/marketplace?category=equipment', 'Equipment'],
      ['/equipment/2', 'Equipment'],
      ['/morphs/12', 'Morph gallery'],
      ['/boarding?tab=requests', 'Boarding'],
    ];
    for (const [path, name] of cases) {
      const { unmount } = renderAt(path);
      const current = screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page');
      expect(current.map((link) => link.textContent), path).toEqual([name]);
      unmount();
    }
  });
});
