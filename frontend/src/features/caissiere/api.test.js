import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  annulerTransaction,
  formaterBon,
  getTransaction,
  payerBon,
} from './api';

const TOKEN_KEY = 'smartcaisse_access_token';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const order = {
  id: 12,
  amount: 2500,
  order_date: '2026-11-29T10:00:00Z',
  beneficiary: {
    id: 1,
    matricule: 'SIAT-001',
    first_name: 'Jane',
    last_name: 'Doe',
    profession: 'Teacher',
    situation: 'permanent',
    is_active: true,
  },
};

describe('caissiere/api — vérification biométrique', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    sessionStorage.setItem(TOKEN_KEY, 'token-123');
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('ne marque un bon comme payé que si le backend a validé l’empreinte', () => {
    expect(formaterBon(order).paye).toBe(false);
    expect(formaterBon(order).fingerStatus).toBeNull();

    const enCours = formaterBon({
      ...order,
      transaction: {
        id: 9,
        company_share: 1000,
        customer_share: 1500,
        finger_status: 'enrolling',
      },
    });
    expect(enCours.paye).toBe(false);
    expect(enCours.fingerStatus).toBe('enrolling');
    expect(enCours.verificationAttempts).toBe(0);

    const valide = formaterBon({
      ...order,
      transaction: {
        id: 9,
        company_share: 1000,
        customer_share: 1500,
        finger_status: 'validated',
      },
    });
    expect(valide.paye).toBe(true);
    expect(valide.fingerStatus).toBe('validated');
  });

  it('interroge le statut de la transaction avec le jeton caissier', async () => {
    fetch.mockResolvedValueOnce(
      json({
        id: 9,
        purchase_order_id: 12,
        beneficiary_id: 1,
        account_id: 3,
        total_amount: 2500,
        customer_share: 1500,
        company_share: 1000,
        finger_status: 'enrolling',
        created_at: '2026-11-29T10:00:00Z',
      })
    );

    const transaction = await getTransaction(9);

    expect(transaction.finger_status).toBe('enrolling');
    expect(fetch.mock.calls[0][0]).toBe('http://localhost:8000/transactions/9');
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
  });

  it('permet d’annuler une vérification en attente', async () => {
    fetch.mockResolvedValueOnce(json({ id: 9, finger_status: 'cancelled' }));

    await annulerTransaction(9);

    expect(fetch.mock.calls[0][0]).toBe(
      'http://localhost:8000/transactions/9/cancel'
    );
    expect(fetch.mock.calls[0][1].method).toBe('POST');
  });

  it('démarre la vérification lors du paiement du bon', async () => {
    fetch.mockResolvedValueOnce(
      json({ id: 9, finger_status: 'enrolling' }, 201)
    );

    const transaction = await payerBon(12);

    expect(transaction.finger_status).toBe('enrolling');
    expect(fetch.mock.calls[0][0]).toBe(
      'http://localhost:8000/cashier/purchase-orders/12/transactions'
    );
  });
});
