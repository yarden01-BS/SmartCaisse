import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import AccueilPage from './AccueilPage';

function renderAccueil() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<AccueilPage />} />
        <Route path="/admin" element={<div>Page administration</div>} />
        <Route path="/caisse" element={<div>Page caisse</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('AccueilPage', () => {
  it('présente les deux espaces côte à côte', () => {
    renderAccueil();

    expect(
      screen.getByRole('heading', { name: /Bienvenue sur SmartCaisse/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Administration/ })
    ).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('link', { name: /Caisse/ })).toHaveAttribute(
      'href',
      '/caisse'
    );
  });

  it('ouvre l’espace administration', async () => {
    renderAccueil();
    const user = userEvent.setup();

    await user.click(screen.getByRole('link', { name: /Administration/ }));

    expect(screen.getByText('Page administration')).toBeInTheDocument();
  });

  it('ouvre l’espace caisse', async () => {
    renderAccueil();
    const user = userEvent.setup();

    await user.click(screen.getByRole('link', { name: /Caisse/ }));

    expect(screen.getByText('Page caisse')).toBeInTheDocument();
  });
});
