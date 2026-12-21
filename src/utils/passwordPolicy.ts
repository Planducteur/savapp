/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const PASSWORD_MIN_LENGTH = 13;

export interface PasswordRuleStatus {
  key: 'length' | 'lowercase' | 'uppercase' | 'digit' | 'special';
  label: string;
  met: boolean;
}

export function getPasswordRules(password: string): PasswordRuleStatus[] {
  const pwd = String(password || '');
  return [
    { key: 'length', label: `${PASSWORD_MIN_LENGTH} caractères minimum`, met: pwd.length >= PASSWORD_MIN_LENGTH },
    { key: 'lowercase', label: 'Une minuscule (a-z)', met: /[a-z]/.test(pwd) },
    { key: 'uppercase', label: 'Une majuscule (A-Z)', met: /[A-Z]/.test(pwd) },
    { key: 'digit', label: 'Un chiffre (0-9)', met: /[0-9]/.test(pwd) },
    { key: 'special', label: 'Un caractère spécial (!@#$...)', met: /[^a-zA-Z0-9\s]/.test(pwd) },
  ];
}

export function validateStrongPassword(password: string): { valid: boolean; message?: string } {
  const pwd = String(password || '');
  if (pwd.length < PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      message: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.`,
    };
  }
  if (!/[a-z]/.test(pwd) || !/[A-Z]/.test(pwd) || !/[0-9]/.test(pwd) || !/[^a-zA-Z0-9\s]/.test(pwd)) {
    return {
      valid: false,
      message:
        'Le mot de passe doit contenir au moins une majuscule, une minuscule, un chiffre et un caractère spécial.',
    };
  }
  return { valid: true };
}
