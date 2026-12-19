const farmEnabled = import.meta.env.VITE_ENABLE_LEGACY_FARM === 'true';

export const featureFlags = {
  telegramRunner: !farmEnabled,
  farming: farmEnabled,
  construction: farmEnabled,
  wallet: farmEnabled,
  pepperInvites: import.meta.env.VITE_ENABLE_PEPPER_INVITES !== 'false',
} as const;
