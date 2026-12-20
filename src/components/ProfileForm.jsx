import { useState } from 'react';
import { Loader2, Check } from 'lucide-react';
import { useResources } from '../hooks/useResources';

const inputClass = 'w-full px-4 py-3 bg-surface border border-line rounded-xl text-sm outline-none focus:border-primary focus:bg-card';

// Nombre (para el saludo de la app), pareja opcional, firma y teléfono que van en los emails
const ProfileForm = ({ onSaved, submitLabel = 'Guardar' }) => {
  const { profile, saveProfile } = useResources();
  const [form, setForm] = useState({
    displayName: profile?.displayName || '',
    couple: !!profile?.couple,
    partnerName: profile?.partnerName || '',
    signature: profile?.signature || '',
    phone: profile?.phone || '',
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (k) => (e) => {
    setSaved(false);
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };

  const toggleCouple = () => {
    setSaved(false);
    setForm((f) => ({ ...f, couple: !f.couple }));
  };

  const missingPartner = form.couple && !form.partnerName.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (!form.displayName.trim() || missingPartner) return;
    try {
      setSaving(true);
      await saveProfile({
        displayName: form.displayName.trim(),
        couple: form.couple,
        partnerName: form.couple ? form.partnerName.trim() : '',
        signature: form.signature.trim(),
        phone: form.phone.trim(),
      });
      setSaved(true);
      onSaved?.();
    } catch (err) {
      console.error('Error guardando perfil:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="block text-xs font-medium text-muted mb-1.5">¿Cómo te llamamos?</span>
        <input value={form.displayName} onChange={set('displayName')} maxLength={80} placeholder="Ej. Martín" className={inputClass} required />
      </label>
      <button
        type="button"
        role="switch"
        aria-checked={form.couple}
        onClick={toggleCouple}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-surface border border-line rounded-xl text-left"
      >
        <span>
          <span className="block text-sm font-medium">Aplicamos en pareja</span>
          <span className="block text-xs text-muted">Los emails hablan de los dos y se adjuntan los CVs de ambos.</span>
        </span>
        <span className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${form.couple ? 'bg-primary' : 'bg-line'}`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${form.couple ? 'left-[22px]' : 'left-0.5'}`} />
        </span>
      </button>
      {form.couple && (
        <label className="block">
          <span className="block text-xs font-medium text-muted mb-1.5">¿Cómo se llama tu pareja?</span>
          <input value={form.partnerName} onChange={set('partnerName')} maxLength={80} placeholder="Ej. Ana" className={inputClass} required />
        </label>
      )}
      <label className="block">
        <span className="block text-xs font-medium text-muted mb-1.5">Firma de tus emails</span>
        <textarea value={form.signature} onChange={set('signature')} maxLength={500} rows={3} placeholder={form.couple ? 'Ej.\nMartín & Ana\n+61 ...' : 'Ej.\nMartín García\nHousekeeping & Barista'} className={`${inputClass} resize-none`} />
      </label>
      <label className="block">
        <span className="block text-xs font-medium text-muted mb-1.5">Teléfono (opcional)</span>
        <input value={form.phone} onChange={set('phone')} maxLength={60} placeholder="+61 ..." className={inputClass} />
      </label>
      <button type="submit" disabled={saving || !form.displayName.trim() || missingPartner} className="w-full py-3 rounded-2xl bg-primary text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
        {saving ? <Loader2 size={16} className="animate-spin" /> : saved ? <Check size={16} /> : null}
        {saved ? 'Guardado' : submitLabel}
      </button>
    </form>
  );
};

export default ProfileForm;
