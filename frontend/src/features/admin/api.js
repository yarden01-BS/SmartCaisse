const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(
  /\/$/,
  ''
);
const ACCESS_TOKEN_KEY = 'smartcaisse_admin_access_token';

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function getAccessToken() {
  return sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

function setAccessToken(token) {
  sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
}

function clearAccessToken() {
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
}

async function refreshAccessToken() {
  try {
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!response.ok) return false;
    const payload = await response.json().catch(() => null);
    if (!payload?.access_token) return false;
    setAccessToken(payload.access_token);
    return true;
  } catch {
    return false;
  }
}

async function apiRequest(
  path,
  { method = 'GET', body, authenticated = false, _retryAuth = true } = {}
) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const token = getAccessToken();
  if (authenticated && token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Serveur SmartCaisse inaccessible.', 0);
  }

  if (!response.ok) {
    // Le jeton d'accès expire après 30 min : le cookie de rafraîchissement
    // permet de poursuivre une session sans afficher une fausse erreur capteur.
    if (response.status === 401 && authenticated && _retryAuth) {
      if (await refreshAccessToken()) {
        return apiRequest(path, {
          method,
          body,
          authenticated,
          _retryAuth: false,
        });
      }
      clearAccessToken();
      throw new ApiError(
        'Session expirée. Reconnectez-vous à l’espace administrateur.',
        401
      );
    }
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail;
    const message =
      response.status === 404
        ? `Ressource introuvable (${path}). Vérifiez que le backend est à jour et redémarré.`
        : response.status === 503 &&
            typeof detail === 'string' &&
            /biometric agent/i.test(detail)
          ? 'Lecteur biométrique non connecté : démarrez l’agent local puis réessayez.'
          : typeof detail === 'string'
            ? detail
            : `Erreur serveur (${response.status}).`;
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return null;
  return response.json();
}

function formaterAdmin(user) {
  const prenom = user.profile?.first_name ?? '';
  const nom = user.profile?.last_name ?? '';
  return {
    accountId: user.account_id,
    email: user.email,
    role: user.role,
    prenom,
    nom: [prenom, nom].filter(Boolean).join(' ').trim() || user.email,
    matricule: user.profile?.matricule ?? '',
    profession: user.profile?.profession ?? '',
  };
}

function formaterBeneficiaire(beneficiaire) {
  return {
    id: beneficiaire.id,
    matricule: beneficiaire.matricule,
    nom: beneficiaire.last_name,
    prenom: beneficiaire.first_name,
    profession: beneficiaire.profession,
    situation: beneficiaire.situation,
    isActive: beneficiaire.is_active,
    fingerStatus: beneficiaire.finger_status ?? null,
    createdAt: beneficiaire.created_at,
  };
}

function formaterCompte(compte) {
  return {
    id: compte.id,
    nom: compte.nom,
    prenom: compte.prenom,
    email: compte.email,
    matricule: compte.matricule ?? '',
    profession: compte.profession ?? '',
    societe: compte.company ?? '',
    role: compte.role === 'admin' ? 'Administrateur' : 'Caissière',
    statut: compte.is_active ? 'actif' : 'suspendu',
  };
}

function formaterCaissier(caissier) {
  return {
    id: caissier.id,
    prenom: caissier.first_name,
    nom: caissier.last_name,
    societe: caissier.company,
    isActive: caissier.is_active,
    hasAccount: Boolean(caissier.has_account),
  };
}

export async function loginAdmin(email, motDePasse) {
  let result;
  try {
    result = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password: motDePasse },
    });
  } catch (error) {
    if (error.status === 401) {
      throw new Error('Email ou mot de passe incorrect.');
    }
    throw error;
  }

  if (result.role !== 'admin') {
    throw new Error('Seuls les comptes administrateur peuvent ouvrir cet espace.');
  }

  setAccessToken(result.access_token);
  try {
    return formaterAdmin(await apiRequest('/me', { authenticated: true }));
  } catch (error) {
    clearAccessToken();
    throw error;
  }
}

export async function restoreAdminSession() {
  if (!getAccessToken()) return null;

  try {
    const user = await apiRequest('/me', { authenticated: true });
    if (user.role !== 'admin') {
      clearAccessToken();
      return null;
    }
    return formaterAdmin(user);
  } catch {
    clearAccessToken();
    return null;
  }
}

export async function logoutAdmin() {
  try {
    await apiRequest('/auth/logout', { method: 'POST', authenticated: true });
  } finally {
    clearAccessToken();
  }
}

export async function getBeneficiaires() {
  const beneficiaires = await apiRequest('/beneficiaries?sort=recent', {
    authenticated: true,
  });
  return beneficiaires.map(formaterBeneficiaire);
}

export async function getBeneficiairesValides() {
  const beneficiaires = await apiRequest('/beneficiaries/validated?sort=recent', {
    authenticated: true,
  });
  return beneficiaires.map(formaterBeneficiaire);
}

export async function getBeneficiairesEnAttente() {
  const beneficiaires = await apiRequest('/beneficiaries/pending?sort=recent', {
    authenticated: true,
  });
  return beneficiaires.map(formaterBeneficiaire);
}

export async function getBeneficiaire(id) {
  return formaterBeneficiaire(
    await apiRequest(`/beneficiaries/${id}`, { authenticated: true })
  );
}

export async function demarrerEnrolement(id) {
  return formaterBeneficiaire(
    await apiRequest(`/beneficiaries/${id}/start-enrollment`, {
      method: 'POST',
      authenticated: true,
    })
  );
}

export async function annulerEnrolement(id) {
  return formaterBeneficiaire(
    await apiRequest(`/beneficiaries/${id}/cancel-enrollment`, {
      method: 'POST',
      authenticated: true,
    })
  );
}

export const demarrerEnrolementBeneficiaire = demarrerEnrolement;
export const annulerEnrolementBeneficiaire = annulerEnrolement;

export async function creerBeneficiaire({
  matricule,
  nom,
  prenom,
  profession,
  situation,
}) {
  const matriculeNormalise = String(matricule || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!/^[A-Z]{2}\d{4}$/.test(matriculeNormalise)) {
    throw new Error('Le matricule doit être au format AA1234 (ex. SA7206).');
  }
  return formaterBeneficiaire(
    await apiRequest('/beneficiaries', {
      method: 'POST',
      authenticated: true,
      body: {
        matricule: matriculeNormalise,
        first_name: String(prenom || '').trim(),
        last_name: String(nom || '').trim(),
        profession: String(profession || '').trim(),
        situation,
      },
    })
  );
}

export async function modifierBeneficiaire(beneficiaire) {
  return formaterBeneficiaire(
    await apiRequest(`/beneficiaries/${beneficiaire.id}`, {
      method: 'PATCH',
      authenticated: true,
      body: {
        first_name: String(beneficiaire.prenom || '').trim(),
        last_name: String(beneficiaire.nom || '').trim(),
        profession: String(beneficiaire.profession || '').trim(),
        situation: beneficiaire.situation,
      },
    })
  );
}

export async function suspendreBeneficiaire(id) {
  return formaterBeneficiaire(
    await apiRequest(`/beneficiaries/${id}/suspend`, {
      method: 'POST',
      authenticated: true,
    })
  );
}

export async function reactiverBeneficiaire(id) {
  return formaterBeneficiaire(
    await apiRequest(`/beneficiaries/${id}`, {
      method: 'PATCH',
      authenticated: true,
      body: { is_active: true },
    })
  );
}

export async function supprimerBeneficiaire(id) {
  return apiRequest(`/beneficiaries/${id}`, {
    method: 'DELETE',
    authenticated: true,
  });
}

export async function getComptes() {
  const comptes = await apiRequest('/admin/accounts', { authenticated: true });
  return comptes.map(formaterCompte);
}

export async function creerCompte({ profileType, profileId, email, motDePasse, statut }) {
  return formaterCompte(
    await apiRequest('/admin/accounts', {
      method: 'POST',
      authenticated: true,
      body: {
        profile_type: profileType,
        profile_id: profileId,
        email: email.trim().toLowerCase(),
        password: motDePasse,
        is_active: statut !== 'suspendu',
      },
    })
  );
}

export async function creerCaissier({ prenom, nom, societe, actif }) {
  return formaterCaissier(
    await apiRequest('/admin/cashiers', {
      method: 'POST',
      authenticated: true,
      body: {
        first_name: prenom.trim(),
        last_name: nom.trim(),
        company: societe.trim(),
        is_active: actif !== false,
      },
    })
  );
}

export async function getCaissiers() {
  const caissiers = await apiRequest('/admin/cashiers', {
    authenticated: true,
  });
  return caissiers.map(formaterCaissier);
}

export async function modifierCaissier(caissier) {
  return formaterCaissier(
    await apiRequest(`/admin/cashiers/${caissier.id}`, {
      method: 'PATCH',
      authenticated: true,
      body: {
        first_name: caissier.prenom.trim(),
        last_name: caissier.nom.trim(),
        company: caissier.societe.trim(),
      },
    })
  );
}

export async function supprimerCaissier(id) {
  return apiRequest(`/admin/cashiers/${id}`, {
    method: 'DELETE',
    authenticated: true,
  });
}

export async function modifierProfilCaissier(compte) {
  return formaterCompte(
    await apiRequest(`/admin/accounts/${compte.id}`, {
      method: 'PATCH',
      authenticated: true,
      body: {
        nom: compte.nom,
        email: compte.email,
        company: compte.societe,
      },
    })
  );
}

export async function getCaissiersNonLies() {
  const caissiers = await apiRequest('/admin/cashiers/unlinked', {
    authenticated: true,
  });
  return caissiers.map(formaterCaissier);
}

export async function getBeneficiairesNonLies() {
  return apiRequest('/admin/beneficiaries/unlinked', { authenticated: true });
}

export async function changerMotDePasse({ currentPassword, newPassword, confirmPassword }) {
  return apiRequest('/me/password', {
    method: 'POST',
    authenticated: true,
    body: {
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    },
  });
}

export async function modifierCompte(compte, motDePasse) {
  const body = {
    nom: compte.nom,
    email: compte.email,
    is_active: compte.statut !== 'suspendu',
  };
  if (compte.matricule) body.matricule = compte.matricule;
  if (compte.profession) body.profession = compte.profession;
  if (motDePasse) body.password = motDePasse;

  return formaterCompte(
    await apiRequest(`/admin/accounts/${compte.id}`, {
      method: 'PATCH',
      authenticated: true,
      body,
    })
  );
}

export async function supprimerCompte(id) {
  return apiRequest(`/admin/accounts/${id}`, {
    method: 'DELETE',
    authenticated: true,
  });
}
