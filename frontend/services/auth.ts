import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ── Lightweight session persistence ──────────────────────────────────────────
// Stores a flag so the app can skip the welcome screen after login.
const SESSION_KEY = 'assay_session_v1';
const ACTIVE_USER_KEY = 'assay_active_user_v1';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  pan?: string;
  occupation?: string;
  cityTier?: string;
  scenario?: string;
  avatarUrl?: string;
  createdAt: string;
}

export const DEMO_PERSONAS: Record<string, User> = {
  'rajesh.nair@assay.demo': {
    id: 'U00003',
    name: 'Rajesh Nair',
    email: 'rajesh.nair@assay.demo',
    phone: '+91 98450 11203',
    pan: 'ABCPN3412K',
    occupation: 'Retired',
    cityTier: 'Tier_2',
    scenario: 'stable_income',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  'priya.sharma@assay.demo': {
    id: 'U00008',
    name: 'Priya Sharma',
    email: 'priya.sharma@assay.demo',
    phone: '+91 98112 44808',
    pan: 'BGTPS8821M',
    occupation: 'Self_Employed',
    cityTier: 'Tier_2',
    scenario: 'income_reduction',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  'arjun.mehta@assay.demo': {
    id: 'U00015',
    name: 'Arjun Mehta',
    email: 'arjun.mehta@assay.demo',
    phone: '+91 99201 77415',
    pan: 'CDEPM4509R',
    occupation: 'Professional',
    cityTier: 'Tier_2',
    scenario: 'unexpected_essential_expense',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  'kavya.iyer@assay.demo': {
    id: 'U00023',
    name: 'Kavya Iyer',
    email: 'kavya.iyer@assay.demo',
    phone: '+91 94430 66223',
    pan: 'DFKPI7734L',
    occupation: 'Professional',
    cityTier: 'Tier_3',
    scenario: 'infeasible_savings_target',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  'vikram.deshmukh@assay.demo': {
    id: 'U00029',
    name: 'Vikram Deshmukh',
    email: 'vikram.deshmukh@assay.demo',
    phone: '+91 97654 33929',
    pan: 'EFGPD9182Q',
    occupation: 'Self_Employed',
    cityTier: 'Tier_2',
    scenario: 'high_income_uncertainty',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
};

export async function setActiveUser(user: User): Promise<void> {
  try {
    const raw = JSON.stringify(user);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ACTIVE_USER_KEY, raw);
    }
    await AsyncStorage.setItem(ACTIVE_USER_KEY, raw);
    const { planQueryClient } = await import('./queryClient');
    planQueryClient.clear();
  } catch (_) {}
}

export async function getActiveUser(): Promise<User | null> {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(ACTIVE_USER_KEY);
      if (raw) return JSON.parse(raw) as User;
    }
    const raw = await AsyncStorage.getItem(ACTIVE_USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch (_) {
    return null;
  }
}

export async function updateActiveUser(patch: Partial<User>): Promise<User | null> {
  const existing = (await getActiveUser()) || DEMO_PERSONAS['rajesh.nair@assay.demo'];
  const updated = { ...existing, ...patch };
  await setActiveUser(updated);
  return updated;
}

export async function setSessionFlag(): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SESSION_KEY, '1');
    }
    await AsyncStorage.setItem(SESSION_KEY, '1');
  } catch (_) {}
}

export async function clearSessionFlag(): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SESSION_KEY);
      window.localStorage.removeItem(ACTIVE_USER_KEY);
    }
    await AsyncStorage.removeItem(SESSION_KEY);
    await AsyncStorage.removeItem(ACTIVE_USER_KEY);
    const { planQueryClient } = await import('./queryClient');
    planQueryClient.clear();
  } catch (_) {}
}

export async function hasActiveSession(): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(SESSION_KEY);
      if (val === '1') return true;
    }
    const val = await AsyncStorage.getItem(SESSION_KEY);
    return val === '1';
  } catch (_) {
    return false;
  }
}

export type AuthErrorType = 
  | 'invalid_email'
  | 'incorrect_password'
  | 'account_exists'
  | 'passwords_mismatch'
  | 'weak_password'
  | 'network_error'
  | 'empty_fields'
  | null;

export interface AuthError {
  type: AuthErrorType;
  message: string;
}

export interface PasswordStrength {
  score: number; // 0 to 3 (0: None/Too weak, 1: Weak, 2: Moderate, 3: Strong)
  label: 'Weak' | 'Moderate' | 'Strong' | '';
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumberOrSpecial: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return {
      score: 0,
      label: '',
      hasMinLength: false,
      hasLetter: false,
      hasNumberOrSpecial: false,
    };
  }

  const hasMinLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumberOrSpecial = /[\d!@#$%^&*(),.?":{}|<>]/.test(password);
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);

  let score = 0;
  if (password.length >= 6) score++;
  if (hasMinLength && (hasLetter && hasNumberOrSpecial)) score++;
  if (password.length >= 10 && hasMixedCase && hasNumberOrSpecial) score++;

  let label: 'Weak' | 'Moderate' | 'Strong' = 'Weak';
  if (score >= 3) {
    label = 'Strong';
  } else if (score === 2) {
    label = 'Moderate';
  }

  return {
    score: Math.min(score, 3),
    label,
    hasMinLength,
    hasLetter,
    hasNumberOrSpecial,
  };
}

export function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
}

// Simulated mock database
const MOCK_REGISTERED_EMAILS = new Set([
  'ashishpanda@email.com',
  'user@assay.finance',
  'demo@assay.com',
]);

export async function loginUser(email: string, password: string, simulateError?: AuthErrorType): Promise<{ user?: User; error?: AuthError }> {
  // Artificial delay for realistic premium interaction (450ms)
  await new Promise((resolve) => setTimeout(resolve, 500));

  if (simulateError) {
    return { error: getAuthError(simulateError) };
  }

  if (!email || !password) {
    return { error: { type: 'empty_fields', message: 'Please enter both email and password.' } };
  }

  if (!validateEmail(email)) {
    return { error: { type: 'invalid_email', message: 'Please enter a valid email address.' } };
  }

  // Simulated credential checking
  if (password === 'wrong' || password === 'error') {
    return { error: { type: 'incorrect_password', message: 'The password you entered is incorrect. Please try again.' } };
  }

  if (email.toLowerCase().includes('network')) {
    return { error: { type: 'network_error', message: 'Unable to reach ASSAY servers. Please check your network connection.' } };
  }

  const normalizedEmail = email.trim().toLowerCase();
  const persona = DEMO_PERSONAS[normalizedEmail];
  if (persona && password !== 'DemoUser@123') {
    return { error: { type: 'incorrect_password', message: 'The password you entered is incorrect. Use DemoUser@123 for demo accounts.' } };
  }
  const loggedInUser: User = persona || {
    id: 'U00003',
    name: normalizedEmail.split('@')[0].replace('.', ' '),
    email: normalizedEmail,
    phone: '+91 98765 43210',
    pan: 'ABCDE1234F',
    createdAt: new Date().toISOString(),
  };
  await setActiveUser(loggedInUser);
  return { user: loggedInUser };
}

export async function registerUser(
  name: string,
  email: string,
  password: string,
  confirmPassword: string,
  simulateError?: AuthErrorType
): Promise<{ user?: User; error?: AuthError }> {
  await new Promise((resolve) => setTimeout(resolve, 600));

  if (simulateError) {
    return { error: getAuthError(simulateError) };
  }

  if (!name.trim() || !email.trim() || !password) {
    return { error: { type: 'empty_fields', message: 'Please fill in all required fields.' } };
  }

  if (!validateEmail(email)) {
    return { error: { type: 'invalid_email', message: 'Please enter a valid email address.' } };
  }

  if (password !== confirmPassword) {
    return { error: { type: 'passwords_mismatch', message: 'Passwords do not match. Please verify.' } };
  }

  if (password.length < 8) {
    return { error: { type: 'weak_password', message: 'Password must be at least 8 characters long.' } };
  }

  if (MOCK_REGISTERED_EMAILS.has(email.trim().toLowerCase()) || email.toLowerCase().includes('exists')) {
    return { error: { type: 'account_exists', message: 'An account with this email address already exists.' } };
  }

  if (email.toLowerCase().includes('network')) {
    return { error: { type: 'network_error', message: 'Unable to reach ASSAY servers. Please check your network connection.' } };
  }

  const newUser: User = {
    id: 'U00003',
    name: name.trim(),
    email: email.trim().toLowerCase(),
    phone: '+91 98765 43210',
    pan: 'ABCDE1234F',
    createdAt: new Date().toISOString(),
  };
  await setActiveUser(newUser);
  return { user: newUser };
}

export function getAuthError(type: AuthErrorType): AuthError {
  switch (type) {
    case 'invalid_email':
      return { type, message: 'Please enter a valid email address.' };
    case 'incorrect_password':
      return { type, message: 'The password you entered is incorrect. Please try again.' };
    case 'account_exists':
      return { type, message: 'An account with this email address already exists.' };
    case 'network_error':
      return { type, message: 'Unable to reach ASSAY servers. Please check your connection.' };
    case 'passwords_mismatch':
      return { type, message: 'Passwords do not match. Please verify.' };
    case 'weak_password':
      return { type, message: 'Password must be at least 8 characters long.' };
    default:
      return { type: 'empty_fields', message: 'Please complete all required fields.' };
  }
}
