import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import TabBar from './TabBar';

const renderAt = (path, props) => render(<MemoryRouter initialEntries={[path]}><TabBar signInHref="/signin?next=%2F" {...props} /></MemoryRouter>);

describe('TabBar', () => {
  it('has the five tabs, and the last one signs in for visitors', () => {
    renderAt('/', { signedIn: false });
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/', '/marketplace', '/sell', '/explore', '/signin?next=%2F']);
    expect(links[4]).toHaveTextContent('Sign in');
  });

  it('opens My account for signed-in users and says how much is waiting', () => {
    renderAt('/', { signedIn: true, waiting: 3 });
    expect(screen.getByRole('link', { name: /My account.*3 things waiting for you/ })).toHaveAttribute('href', '/account');
  });

  it('lights the tab of the section being viewed', () => {
    for (const [path, name] of [['/', 'Home'], ['/posts/3', 'Marketplace'], ['/lost-found/2', 'Explore'], ['/my-listings', 'My account']]) {
      const { unmount } = renderAt(path, { signedIn: true });
      expect(screen.getByRole('link', { current: 'page' }), path).toHaveTextContent(name);
      unmount();
    }
  });
});
