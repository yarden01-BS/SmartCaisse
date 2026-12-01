import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import EmpreinteVerification from './EmpreinteVerification';

describe('EmpreinteVerification', () => {
  it('demande un client avant de scanner', () => {
    render(
      <EmpreinteVerification
        client={null}
        isScanning={false}
        empreinteValidee={false}
        feedback=""
        feedbackErreur={false}
        onVerifier={vi.fn()}
        onAnnuler={vi.fn()}
      />
    );

    expect(
      screen.getByRole('button', { name: /Scanner l’empreinte digitale/ })
    ).toBeDisabled();
    expect(
      screen.getByText(/Sélectionnez d’abord un travailleur/)
    ).toBeInTheDocument();
  });

  it('permet de scanner et d’annuler l’attente', async () => {
    const user = userEvent.setup();
    const onVerifier = vi.fn();
    const onAnnuler = vi.fn();
    render(
      <EmpreinteVerification
        client={{ nom: 'Jane Doe' }}
        isScanning
        empreinteValidee={false}
        feedback="En attente du capteur"
        feedbackErreur={false}
        onVerifier={onVerifier}
        onAnnuler={onAnnuler}
      />
    );

    await user.click(screen.getByRole('button', { name: /Annuler l’attente/ }));

    expect(onAnnuler).toHaveBeenCalledTimes(1);
    expect(onVerifier).not.toHaveBeenCalled();
    expect(screen.getByText('En attente du capteur')).toBeInTheDocument();
  });
});
