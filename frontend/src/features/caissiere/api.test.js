import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formaterBon, getTransaction, payerBon } from './api';

const TOKEN_KEY = 'smartcaisse_access_token';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('caissiere/api', () => {
  beforeEach(() => {
    sessionStorage.setItem(TOKEN_KEY, 'token-caissier');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    vi.unstubAllGlobals();
  });

  it('ne marque un bon comme payé que lorsque l’empreinte est validée', () => {
    const order = {
      id: 3,
      order_date: '2026-11-29T08:00:00Z',
      amount: 1000,
      beneficiary: {
        id: 1,
        first_name: 'Jane',
        last_name: 'Doe',
        matricule: 'SIAT-001',
        profession: 'Teacher',
        situation: 'permanent',
      },
      transaction: {
        company_share: 500,
        customer_share: 500,
        finger_status: 'enrolling',
        verification_attempts: 1,
      },
    };

    const bon = formaterBon(order);

    expect(bon.fingerStatus).toBe('enrolling');
    expect(bon.verificationAttempts).toBe(1);
    expect(bon.paye).toBe(false);
    expect(formaterBon({ ...order, transaction: null }).paye).toBe(false);
    expect(
      formaterBon({
        ...order,
        transaction: { ...order.transaction, finger_status: 'validated' },
      }).paye
    ).toBe(true);
  });

  it('démarre la vérification et expose le suivi de la transaction', async () => {
    const transaction = {
      id: 22,
      purchase_order_id: 3,
      finger_status: 'enrolling',
      verification_attempts: 0,
    };
    fetch
      .mockResolvedValueOnce(json(transaction, 201))
      .mockResolvedValueOnce(json({ ...transaction, finger_status: 'validated' }));

    const demarree = await payerBon(3);
    const suivie = await getTransaction(22);

    expect(demarree).toEqual({
      id: 22,
      orderId: 3,
      fingerStatus: 'enrolling',
      verificationAttempts: 0,
    });
    expect(suivie.fingerStatus).toBe('validated');
    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['http://localhost:8000/cashier/purchase-orders/3/transactions', 'POST'],
      ['http://localhost:8000/transactions/22', 'GET'],
    ]);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer token-caissier');
  });
});
