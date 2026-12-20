// Nombre que va en los emails ({nombre}): si el perfil es de pareja, los dos.
export const isCouple = (profile) => !!(profile?.couple && profile?.partnerName?.trim());

export const fullName = (profile) => {
  const me = profile?.displayName?.trim() || '';
  return isCouple(profile) ? `${me} & ${profile.partnerName.trim()}` : me;
};

// Para la app (en español): "Martín y Ana"
export const greetingName = (profile) => {
  const me = profile?.displayName?.trim() || '';
  return isCouple(profile) ? `${me} y ${profile.partnerName.trim()}` : me;
};

// De quién es un CV en un perfil de pareja ('me' | 'partner')
export const personName = (profile, person) =>
  person === 'partner' ? profile?.partnerName?.trim() || 'tu pareja' : profile?.displayName?.trim() || 'vos';
